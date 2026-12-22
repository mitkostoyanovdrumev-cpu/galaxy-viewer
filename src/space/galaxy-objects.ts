/**
 * The galaxy as Three.js objects: the black hole in the center, the orbit
 * lines, a star for each note, the dust belt, the lines between linked notes
 * and the sparks that travel along them. Stars, dust
 * and link lines turn on the graphics card: each one knows its distance,
 * starting angle and speed, and the shader works out where it is from the time.
 */
import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Group,
	LineLoop,
	LineSegments,
	Points,
	ShaderMaterial,
	type IUniform,
	type PerspectiveCamera,
	Vector3,
} from 'three';
import type { Galaxy } from '../galaxy-model';
import { makeDust } from '../galaxy/dust';
import { LAYOUT, starPosition, starScaleFor, type GalaxyLayout, type StarPlacement } from '../galaxy/layout';
import { linkedNotes, linkFaintness, linkPairs, type LinkPair } from '../galaxy/links';
import { appearanceOrder } from '../galaxy/modes';
import { SPARKS, SparkTraffic, sparkLimit, type Spark } from '../galaxy/sparks';
import type { Quality } from '../settings';
import { BEHIND_HOLE, BlackHole } from './black-hole';
import { bothSides, sideUniform, SIDES } from './both-sides';
import type { Point } from './camera-rig';
import type { ScreenPoint } from './picking';
import type { CoreMood } from './core-mood';
import { PROJECT_BLUE, ProjectSystem } from './project-system';
import { SparkTrails } from './spark-trails';

/** How faint the orbit lines are (0 is invisible, 1 is white). */
const ORBIT_OPACITY = 0.13;

/** How bright link lines are: normally, when lit by a hovered star, and when another star is hovered. */
const LINK_OPACITY = { normal: 0.05, lit: 0.6, dimmed: 0.015 };

/** The smallest distance, in pixels, at which the mouse counts as over a star. */
const MIN_HOVER_PIXELS = 9;

/** How long stars take to glide to their new orbits when the grouping changes, in seconds. */
const REGROUP_SECONDS = 1.8;

/** More than any vault has notes: every star has appeared. */
const ALL_SHOWN = 1e9;

/** How quickly the light of a star that has just changed dies away, per second. */
const PULSE_FADE = 0.7;

/** The time between two sparks that are sent together, in seconds. */
const SENT_GAP = 0.35;

/** Before any pulse: long enough ago to be dark. */
const NO_PULSE = -1e4;

/** A place on an orbit, round the center or round something else: all the shader needs to work out where something is. */
export type Place = Pick<StarPlacement, 'radius' | 'angle' | 'height' | 'speed' | 'around'>;

/** The very middle, where new notes fly out from. */
export const MIDDLE: Place = { radius: 0, angle: 0, height: 0, speed: 0 };

/**
 * Shared by the shaders of everything that turns: where it is at the current
 * time, on its way from its old orbit to its new one, and whether it has
 * appeared yet in the time-lapse.
 */
const ORBITING = /* glsl */ `
	attribute float aRadius;
	attribute float aAngle;
	attribute float aHeight;
	attribute float aSpeed;
	attribute vec4 aAround;     // the same four for what it goes round, or zeros for the center of the galaxy
	attribute vec4 aFrom;       // the same four for the orbit it comes from
	attribute float aOrder;     // its turn in the time-lapse
	attribute float aPulse;     // when it last changed, by the clock
	uniform float uClock;       // seconds since the galaxy opened; it never stands still
	uniform float uTime;
	uniform float uMove;        // 0: still on its old orbit, 1: arrived on its new one
	uniform float uShown;       // how many notes have appeared in the time-lapse

	vec3 onOrbit(float radius, float angle, float height, float speed) {
		float now = angle + speed * uTime;
		return vec3(radius * cos(now), height, radius * sin(now));
	}
	vec3 currentPlace() {
		vec3 around = onOrbit(aAround.x, aAround.y, aAround.z, aAround.w);
		return mix(onOrbit(aFrom.x, aFrom.y, aFrom.z, aFrom.w), around + onOrbit(aRadius, aAngle, aHeight, aSpeed), uMove);
	}
	// 0 before its turn, fading in to 1.
	float appeared() {
		return smoothstep(0.0, 1.0, uShown - aOrder);
	}
	// 1 at the moment it appears, dying away over the next few notes.
	float flash() {
		return exp(-max(uShown - aOrder, 0.0) * 0.4);
	}
	// 1 at the moment it changes, dying away over the next seconds.
	float pulse() {
		return exp(-max(uClock - aPulse, 0.0) * ${PULSE_FADE});
	}
	// Whatever the project lights up is blue, also a note's star; it turns white again as the light dies away.
	float tintNow(float tint) {
		return max(tint, min(1.0, 1.5 * pulse()));
	}
`;

/**
 * Shared vertex shader for stars and dust: places each point on its orbit for
 * the current time, and sizes it by its distance from the camera.
 */
const ORBITING_POINTS_VERTEX = /* glsl */ `
	${ORBITING}
	attribute float aSize;
	attribute float aBrightness;
	attribute float aTint;      // 0 is white, 1 is the project's blue
	attribute float aHighlight; // 0: dimmed, 1: lit, 2: lit and bigger (only matters while highlighting)
	uniform float uHovering;    // 1 while highlighting: a star is hovered, or a search is on
	uniform float uFade;        // 0 to 1: fades in the dust of a new galaxy
	uniform float uGalaxyBrightness; // from the settings
	uniform float uScale;      // pixels per galaxy unit, one unit away from the camera
	uniform float uMinPixels;  // the smallest a point may get on screen
	uniform float uSpriteScale; // how much bigger the drawn square is than the point, for its glow
	uniform vec3 uCameraPosition;
	uniform float uNearBoost;  // 0: same brightness all round; 1: much brighter on the camera's side
	uniform float uGalaxyRadius;
	varying float vBrightness;
	varying float vTint;
	${BEHIND_HOLE}
	${SIDES}

	void main() {
		vTint = tintNow(aTint);
		// Notes are bigger stars than the project's files, so they need less to stand out.
		float pulsing = pulse() * mix(0.55, 1.0, aTint);
		vec3 position = currentPlace();
		vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
		gl_Position = projectionMatrix * viewPosition;
		// The hovered star, or the first match of a search, grows a little.
		float grow = 1.0 + 0.5 * step(1.5, aHighlight) * uHovering + flash() + 1.6 * pulsing;
		gl_PointSize = max(aSize * grow * uSpriteScale * uScale / -viewPosition.z, uMinPixels);
		if (isOnOtherSide(position)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // off the screen

		// Points on the side of the galaxy nearer the camera shine brighter.
		float centerDistance = length(uCameraPosition);
		float nearness = clamp(0.5 + (centerDistance - distance(position, uCameraPosition)) / (2.0 * uGalaxyRadius), 0.0, 1.0);
		vBrightness = aBrightness * mix(1.0, mix(0.3, 1.15, nearness), uNearBoost);

		// While highlighting, the lit stars stay bright and the rest dim.
		vBrightness *= mix(1.0, aHighlight > 0.5 ? 1.3 : 0.3, uHovering);
		vBrightness *= uGalaxyBrightness * uFade * appeared() * (1.0 + flash()) * seenPastHole(position);
		vBrightness += 1.6 * pulsing * uGalaxyBrightness * seenPastHole(position);
	}
`;

/** Places each end of a link line on its star's orbit for the current time. */
const LINK_VERTEX = /* glsl */ `
	${ORBITING}
	attribute float aTint;
	attribute float aHighlight; // 1 if the line belongs to the hovered star
	uniform float uGalaxyBrightness;
	uniform float uHovering;
	uniform float uNormal;
	uniform float uLit;
	uniform float uDimmed;
	varying float vOpacity;
	varying float vLit;
	varying float vTint;
	varying vec3 vPlace;
	void main() {
		vTint = tintNow(aTint);
		vLit = uHovering * aHighlight;
		vPlace = currentPlace();
		gl_Position = projectionMatrix * modelViewMatrix * vec4(vPlace, 1.0);
		vOpacity = uHovering > 0.5 ? (aHighlight > 0.5 ? uLit : uDimmed) : uNormal;
		vOpacity = (vOpacity + 0.5 * uLit * (flash() + pulse())) * appeared() * uGalaxyBrightness;
	}
`;

const LINK_FRAGMENT = /* glsl */ `
	uniform vec3 uCameraPosition;
	uniform float uDiscRadius;    // 0 if there is no hole
	varying float vOpacity;
	varying float vLit;
	varying float vTint;
	varying vec3 vPlace;
	${BEHIND_HOLE}
	${SIDES}
	void main() {
		if (isOnOtherSide(vPlace)) discard;
		// Links glow orange near the black hole and fade out before they reach its disc, so
		// they don't scribble over it. Only lit ones run on into the glow.
		float out_ = length(vPlace);
		float reaches = uDiscRadius > 0.0
			? smoothstep(uDiscRadius * mix(0.9, 0.25, vLit), uDiscRadius * mix(1.35, 0.55, vLit), out_)
			: 1.0;
		vec3 colour = mix(vec3(1.0, 0.62, 0.34), vec3(1.0), smoothstep(110.0, 230.0, out_));
		colour = mix(colour, ${PROJECT_BLUE}, vTint);
		gl_FragColor = vec4(colour, vOpacity * reaches * seenPastHole(vPlace));
	}
`;

/** The orbit lines stay where they are, so they only need to know about the black hole. */
const ORBIT_VERTEX = /* glsl */ `
	varying vec3 vPlace;
	void main() {
		vPlace = position;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	}
`;

const ORBIT_FRAGMENT = /* glsl */ `
	uniform vec3 uCameraPosition;
	uniform float uOpacity;
	varying vec3 vPlace;
	${BEHIND_HOLE}
	${SIDES}
	void main() {
		if (isOnOtherSide(vPlace)) discard;
		gl_FragColor = vec4(vec3(1.0), uOpacity * seenPastHole(vPlace));
	}
`;

/** Where the center note sits: in the middle, not moving. */
const CENTER: Omit<StarPlacement, 'note'> = {
	orbit: -1,
	radius: 0,
	angle: 0,
	height: 0,
	speed: 0,
	links: 0,
	size: 0,
	brightness: 0,
};

/** How a galaxy is drawn and where it comes from. */
export interface GalaxyOptions {
	/** The brightness from the settings, shared by everything that is drawn. */
	brightness: IUniform<number>;
	/** How precisely to draw the black hole, and how much of the dust, from 0 to 1. */
	quality: Quality;
	dustShare: number;
	/**
	 * Where each note is now, to let the stars glide from there to their new
	 * orbits; null to show them in place at once.
	 */
	from: (Place | undefined)[] | null;
	/** Whether the orbit lines and the dust fade in, because they are not where they were. */
	fadeIn: boolean;
	/** Where the clock of the galaxy shown before had got to, so nothing jumps. */
	clock: number;
	/** What the project is doing, kept up to date by the scene. */
	mood: CoreMood;
	/** Sparks that were sent in the galaxy shown before and are still on their way. */
	sparks: readonly Spark[];
}

export class GalaxyObjects {
	readonly group = new Group();
	private readonly layout: GalaxyLayout;
	private readonly pairs: LinkPair[];
	/** Where each note sits, by its position in `galaxy.notes`: its star, or the center. */
	private readonly placements: (Omit<StarPlacement, 'note'> | undefined)[];
	/** The center note, unless the vault is empty. */
	private readonly hole: BlackHole | null;
	private readonly traffic: SparkTraffic;
	private readonly trails: SparkTrails;
	/** The note that is lit, and whether anything else (a search) is being pointed out. */
	private lit: number | null = null;
	private searching = false;
	/** Shared by all shaders: where the camera is, and how big the black hole's shadow is. */
	private readonly cameraPosition = { value: new Vector3() };
	private readonly shadowRadius = { value: 0 };
	private readonly orbitMaterial = new ShaderMaterial({
		uniforms: {
			uCameraPosition: this.cameraPosition,
			uShadowRadius: this.shadowRadius,
			uOpacity: { value: ORBIT_OPACITY },
			...sideUniform(),
		},
		vertexShader: ORBIT_VERTEX,
		fragmentShader: ORBIT_FRAGMENT,
		transparent: true,
		depthWrite: false,
	});
	private readonly pointMaterials: ShaderMaterial[] = [];
	/** Where each note comes from when the grouping has just changed, and how far it has got (0 to 1). */
	private readonly from: (Place | undefined)[] | null;
	private moved: number;
	/** Each note's turn in the time-lapse, and how many have appeared. */
	private readonly order: number[];
	private shown = ALL_SHOWN;
	private readonly linkMaterial: ShaderMaterial;
	/** The highlight flags of the stars and of the link lines' ends, changed when hovering. */
	private readonly starHighlight: BufferAttribute;
	private readonly linkHighlight: BufferAttribute;
	/** When each star and each end of a link line last changed, by the clock. */
	private readonly starPulse: BufferAttribute;
	private readonly linkPulse: BufferAttribute;
	private clock: number;
	private lastPulse = NO_PULSE;
	/** The project's core and rings, if there is a project, and whether something else is pointed out. */
	private readonly project: ProjectSystem | null;
	private projectDimmed = false;
	private readonly disposables: { dispose(): void }[] = [this.orbitMaterial];
	private readonly scratch = new Vector3();

	/** How bright link lines are in a galaxy with this many, and how big its stars are compared to full size. */
	private readonly faintness: number;
	private readonly starScale: number;

	constructor(
		private readonly galaxy: Galaxy,
		layout: GalaxyLayout,
		private readonly options: GalaxyOptions,
	) {
		this.layout = layout;
		this.from = options.from;
		this.moved = options.from ? 0 : 1;
		this.clock = options.clock;
		this.order = appearanceOrder(galaxy.notes);
		this.pairs = linkPairs(galaxy.links);
		// The project has its own corner, so it doesn't make the vault's part any more crowded.
		const ofVault = (note: number) => !galaxy.notes[note]!.project;
		this.faintness = linkFaintness(this.pairs.filter(([a]) => ofVault(a)).length);
		this.starScale = starScaleFor(galaxy.notes.filter((_, i) => ofVault(i)).length);
		this.placements = galaxy.notes.map(() => undefined);
		for (const star of layout.stars) this.placements[star.note] = star;
		if (layout.home !== null) this.placements[layout.home] = CENTER;
		if (layout.project) this.placements[layout.project.core] = { ...CENTER, around: layout.project.center };

		this.hole = layout.home === null ? null : new BlackHole(layout.scale, options.quality, options.brightness);
		if (this.hole) {
			this.shadowRadius.value = this.hole.shadowRadius;
			this.disposables.push(this.hole);
			this.group.add(this.hole.group);
		}
		for (const orbit of layout.orbits) this.group.add(...bothSides(this.createOrbitLine(orbit.radius)));
		this.group.add(...bothSides(this.createDust(layout, galaxy.notes.length)));

		const links = this.createLinkLines();
		this.linkMaterial = links.material;
		this.linkHighlight = links.geometry.getAttribute('aHighlight') as BufferAttribute;
		this.linkPulse = links.geometry.getAttribute('aPulse') as BufferAttribute;
		this.group.add(...bothSides(links));

		const stars = this.createStars(layout);
		this.starHighlight = stars.geometry.getAttribute('aHighlight') as BufferAttribute;
		this.starPulse = stars.geometry.getAttribute('aPulse') as BufferAttribute;
		this.group.add(...bothSides(stars));

		this.project = layout.project && new ProjectSystem(layout.project, options.brightness, this.cameraPosition, this.shadowRadius);
		if (this.project) {
			this.disposables.push(this.project);
			this.group.add(...this.project.objects);
		}

		const limit = sparkLimit(this.pairs.length);
		this.traffic = new SparkTraffic(this.pairs, limit);
		this.traffic.allow((note) => note === layout.home || this.order[note]! < this.shown);
		this.traffic.sparks.push(...options.sparks);
		this.trails = new SparkTrails(limit + SPARKS.mostSent, options.brightness, this.cameraPosition);
		this.disposables.push(this.trails);
		this.group.add(this.trails.group);
	}

	/** How far the center reaches above and below the middle, in galaxy units. */
	get centerRadius(): number {
		return this.hole?.visibleRadius ?? 0;
	}

	/**
	 * Moves everything on to `seconds` of galaxy time.
	 * @param holeSeconds how long the black hole's disc has been turning.
	 * @param scale pixels per galaxy unit, one unit away from the camera.
	 */
	update(seconds: number, holeSeconds: number, camera: PerspectiveCamera, scale: number, pixelRatio: number): void {
		this.cameraPosition.value.copy(camera.position);
		this.hole?.update(holeSeconds, camera, scale, pixelRatio);
		for (const material of this.pointMaterials) {
			material.uniforms.uTime!.value = seconds;
			material.uniforms.uScale!.value = scale;
			material.uniforms.uMinPixels!.value = (material.userData.minPixels as number) * pixelRatio;
		}
		this.linkMaterial.uniforms.uTime!.value = seconds;
		const fade = this.options.fadeIn ? this.moved : 1;
		for (const material of [...this.pointMaterials, this.linkMaterial]) {
			material.uniforms.uClock!.value = this.clock;
			material.uniforms.uMove!.value = this.moveShare();
			if (material.userData.appears) material.uniforms.uShown!.value = this.shown;
			if (material.userData.fadesIn) material.uniforms.uFade!.value = fade;
		}
		this.orbitMaterial.uniforms.uOpacity!.value = ORBIT_OPACITY * fade * this.options.brightness.value;
		const core = this.layout.project?.core;
		const middle = core === undefined ? null : this.placeNow(core, seconds);
		if (core !== undefined && middle) {
			const shown = Math.min(1, Math.max(0, this.shown - this.order[core]!));
			const pulse = Math.exp(-Math.max(0, this.clock - this.lastPulse) * PULSE_FADE);
			this.project?.update(middle, this.clock, shown, pulse, this.projectDimmed, this.options.mood);
		}
		this.trails.update(
			this.traffic.sparks,
			(note) => this.placeNow(note, seconds),
			({ from, to }) => (this.lit === null ? !this.searching : from === this.lit || to === this.lit),
			({ from }) => this.galaxy.notes[from]!.project === true,
			scale,
			pixelRatio,
		);
	}

	/** Where a note is right now, or null if it isn't in the galaxy. */
	private placeNow(note: number, seconds: number): Point | null {
		const placement = this.placements[note];
		return placement ? this.positionOf(note, placement, seconds) : null;
	}

	/**
	 * Moves the stars on towards their new orbits, after the grouping changed,
	 * and the sparks along their way.
	 * @param galaxySeconds the current galaxy time, to see how far apart stars are.
	 */
	advance(seconds: number, galaxySeconds: number): void {
		this.clock += seconds;
		this.moved = Math.min(1, this.moved + seconds / REGROUP_SECONDS);
		const reached = this.traffic.update(seconds, (a, b) => {
			const [from, to] = [this.placeNow(a, galaxySeconds), this.placeNow(b, galaxySeconds)];
			return from && to ? Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]) : 0;
		});
		this.pulse(new Set(reached));
	}

	/** Sends a spark from the project's core to each of these notes, one after the other. */
	sendSparks(notes: readonly number[]): void {
		const core = this.layout.project?.core;
		if (core === undefined) return;
		notes.forEach((note, i) => this.traffic.send(core, note, i * SENT_GAP));
	}

	/** The sparks that were sent and are still on their way. */
	get sentSparks(): readonly Spark[] {
		return this.traffic.sparks.filter((spark) => spark.sent);
	}

	/** How far along the way the stars are, starting and stopping gently. */
	private moveShare(): number {
		const t = this.moved;
		return t * t * (3 - 2 * t);
	}

	/** Time-lapse: shows only the first notes that were created; null shows them all. */
	setShown(count: number | null): void {
		this.shown = count ?? ALL_SHOWN;
	}

	/** Seconds since the galaxy opened. */
	get seconds(): number {
		return this.clock;
	}

	/** Lights up the stars of these notes for a moment, with their links, because they have just changed. */
	pulse(notes: ReadonlySet<number>): void {
		if (notes.size === 0) return;
		this.layout.stars.forEach((star, i) => {
			if (notes.has(star.note)) this.starPulse.setX(i, this.clock);
		});
		this.pairs.forEach(([a, b], i) => {
			if (!notes.has(a) && !notes.has(b)) return;
			this.linkPulse.setX(i * 2, this.clock);
			this.linkPulse.setX(i * 2 + 1, this.clock);
		});
		this.starPulse.needsUpdate = true;
		this.linkPulse.needsUpdate = true;
		if ([...notes].some((note) => this.galaxy.notes[note]?.project)) this.lastPulse = this.clock;
	}

	/** Where every note is right now, for the next galaxy to glide from. */
	currentPlaces(seconds: number): (Place | undefined)[] {
		return this.placements.map((placement, note) => {
			if (!placement) return undefined;
			const [x, y, z] = this.positionOf(note, placement, seconds);
			const { speed } = placement.around ?? placement;
			return { radius: Math.hypot(x, z), angle: Math.atan2(z, x) - speed * seconds, height: y, speed };
		});
	}

	/** Where a note is right now, also while it glides to a new orbit. */
	private positionOf(note: number, placement: Place, seconds: number): Point {
		const to = starPosition(placement, seconds);
		const from = this.moved < 1 ? this.from?.[note] : undefined;
		if (!from) return to;
		const old = starPosition(from, seconds);
		const t = this.moveShare();
		return [old[0] + (to[0] - old[0]) * t, old[1] + (to[1] - old[1]) * t, old[2] + (to[2] - old[2]) * t];
	}

	/**
	 * Lights up some stars and dims the rest. A hovered note lights up with its
	 * links and the stars they lead to. Otherwise, the matches of a search (best
	 * first) light up. With neither, everything looks normal.
	 */
	highlight(hovered: number | null, matches: readonly number[] | null): void {
		const highlighting = hovered !== null || matches !== null ? 1 : 0;
		for (const material of this.pointMaterials) {
			if (material.userData.highlights) material.uniforms.uHovering!.value = highlighting;
		}
		this.linkMaterial.uniforms.uHovering!.value = highlighting;

		const home = this.layout.home;
		const dimCenter = hovered === null && matches !== null && home !== null && !matches.includes(home);
		if (this.hole) this.hole.dim = dimCenter ? 0.25 : 1;
		this.lit = hovered;
		this.searching = matches !== null;
		this.traffic.only(hovered);
		const lit = hovered === null ? new Set(matches) : linkedNotes(this.pairs, hovered);
		const core = this.layout.project?.core;
		this.projectDimmed = highlighting === 1 && core !== undefined && hovered !== core && !lit.has(core);
		if (!highlighting) return;

		const biggest = hovered ?? matches?.[0] ?? null;
		// A note with a great many links would otherwise light up as one white fan.
		const fan = Math.min(1, (60 / Math.max(1, lit.size)) ** 0.6);
		this.linkMaterial.uniforms.uLit!.value = LINK_OPACITY.lit * fan;
		this.layout.stars.forEach((star, i) => {
			this.starHighlight.setX(i, star.note === biggest ? 2 : lit.has(star.note) ? 1 : 0);
		});
		this.pairs.forEach(([a, b], i) => {
			const lit = hovered !== null && (a === hovered || b === hovered) ? 1 : 0;
			this.linkHighlight.setX(i * 2, lit);
			this.linkHighlight.setX(i * 2 + 1, lit);
		});
		this.starHighlight.needsUpdate = true;
		this.linkHighlight.needsUpdate = true;
	}

	/** Where a note is (or ends up, if it's gliding to a new orbit), or null if it isn't in the galaxy. */
	notePosition(note: number, seconds: number): Point | null {
		const placement = this.placements[note];
		return placement ? starPosition(placement, seconds) : null;
	}

	/**
	 * Where every note is on screen at `seconds` of galaxy time, in CSS pixels,
	 * and how close the mouse must get to count as over it.
	 */
	screenPoints(
		seconds: number,
		camera: PerspectiveCamera,
		width: number,
		height: number,
		pixelsPerUnit: number,
	): ScreenPoint[] {
		const points: ScreenPoint[] = [];
		this.placements.forEach((placement, note) => {
			if (!placement) return;
			const [x, y, z] = this.positionOf(note, placement, seconds);
			const hasAppeared = placement === CENTER || this.order[note]! < this.shown;
			const distance = camera.position.distanceTo(this.scratch.set(x, y, z));
			const onScreen = this.scratch.project(camera);
			const project = this.layout.project;
			const size = placement === CENTER ? this.centerRadius
				: note === project?.core ? project.coreRadius * 1.6
				: placement.size * 0.8;
			points.push({
				id: note,
				x: ((onScreen.x + 1) / 2) * width,
				y: ((1 - onScreen.y) / 2) * height,
				radius: Math.max(MIN_HOVER_PIXELS, (size * pixelsPerUnit) / distance),
				visible: hasAppeared && onScreen.z > -1 && onScreen.z < 1,
			});
		});
		return points;
	}

	dispose(): void {
		for (const item of this.disposables) item.dispose();
		this.group.clear();
	}

	/** A hair-thin line for each pair of linked notes, whose ends move with the stars. */
	private createLinkLines(): LineSegments<BufferGeometry, ShaderMaterial> {
		const notes = this.pairs.flat();
		const ends = notes.map((note) => this.placements[note] ?? CENTER);
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new BufferAttribute(new Float32Array(ends.length * 3), 3));
		geometry.setAttribute('aRadius', new BufferAttribute(Float32Array.from(ends, (e) => e.radius), 1));
		geometry.setAttribute('aAngle', new BufferAttribute(Float32Array.from(ends, (e) => e.angle), 1));
		geometry.setAttribute('aHeight', new BufferAttribute(Float32Array.from(ends, (e) => e.height), 1));
		geometry.setAttribute('aSpeed', new BufferAttribute(Float32Array.from(ends, (e) => e.speed), 1));
		geometry.setAttribute('aAround', aroundAttribute(ends));
		geometry.setAttribute('aFrom', this.fromAttribute(notes, ends));
		geometry.setAttribute('aTint', this.tintAttribute(notes));
		geometry.setAttribute('aPulse', new BufferAttribute(new Float32Array(ends.length).fill(NO_PULSE), 1));
		// A line appears together with the newer of its two notes.
		const order = this.pairs.flatMap(([a, b]) => {
			const newer = Math.max(this.order[a]!, this.order[b]!);
			return [newer, newer];
		});
		geometry.setAttribute('aOrder', new BufferAttribute(Float32Array.from(order), 1));
		geometry.setAttribute('aHighlight', new BufferAttribute(new Float32Array(ends.length), 1));
		const material = new ShaderMaterial({
			uniforms: {
				uClock: { value: 0 },
				uTime: { value: 0 },
				uMove: { value: 1 },
				uShown: { value: ALL_SHOWN },
				uHovering: { value: 0 },
				uGalaxyBrightness: this.options.brightness,
				uCameraPosition: this.cameraPosition,
				uShadowRadius: this.shadowRadius,
				uDiscRadius: { value: this.hole ? LAYOUT.holeRadius * this.layout.scale : 0 },
				...sideUniform(),
				uNormal: { value: LINK_OPACITY.normal * this.faintness },
				uLit: { value: LINK_OPACITY.lit },
				uDimmed: { value: LINK_OPACITY.dimmed * this.faintness },
			},
			vertexShader: LINK_VERTEX,
			fragmentShader: LINK_FRAGMENT,
			transparent: true,
			depthWrite: false,
			blending: AdditiveBlending,
		});
		material.userData.appears = true;
		this.disposables.push(geometry, material);
		const lines = new LineSegments(geometry, material);
		lines.frustumCulled = false; // the shader moves the lines, so Three.js can't tell where they are
		return lines;
	}

	/** White for notes, blue for what belongs to the project. */
	private tintAttribute(notes: readonly number[]): BufferAttribute {
		return new BufferAttribute(Float32Array.from(notes, (note) => (this.galaxy.notes[note]!.project ? 1 : 0)), 1);
	}

	/** The orbits these notes glide from: their old ones, or their new ones if they don't glide. */
	private fromAttribute(notes: readonly number[], places: readonly Place[]): BufferAttribute {
		const values = places.flatMap((place, i) => {
			const from = this.from?.[notes[i]!] ?? place.around ?? place;
			return [from.radius, from.angle, from.height, from.speed];
		});
		return new BufferAttribute(Float32Array.from(values), 4);
	}

	/** A hairline circle at this distance from the center. */
	private createOrbitLine(radius: number): LineLoop<BufferGeometry, ShaderMaterial> {
		const segments = 256;
		const points = new Float32Array(segments * 3);
		for (let i = 0; i < segments; i++) {
			const angle = (i / segments) * 2 * Math.PI;
			points[i * 3] = radius * Math.cos(angle);
			points[i * 3 + 2] = radius * Math.sin(angle);
		}
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new BufferAttribute(points, 3));
		this.disposables.push(geometry);
		return new LineLoop(geometry, this.orbitMaterial);
	}

	/** A star for every note but the center one. */
	private createStars(layout: GalaxyLayout): Points<BufferGeometry, ShaderMaterial> {
		const stars = layout.stars;
		const points = this.createOrbitingPoints(
			{
				radius: Float32Array.from(stars, (s) => s.radius),
				angle: Float32Array.from(stars, (s) => s.angle),
				height: Float32Array.from(stars, (s) => s.height),
				speed: Float32Array.from(stars, (s) => s.speed),
				size: Float32Array.from(stars, (s) => s.size),
				brightness: Float32Array.from(stars, (s) => s.brightness),
			},
			{
				spriteScale: 3,
				minPixels: 3 * this.starScale,
				nearBoost: 0,
				highlights: true,
				galaxyRadius: layout.radius,
				fragment: /* glsl */ `
					varying float vBrightness;
					varying float vTint;
					void main() {
						// A bright core inside a soft, gentle glow.
						float d = length(gl_PointCoord - 0.5) * 2.0;
						float core = exp(-d * d * 18.0);
						float glow = exp(-d * d * 4.0) * 0.3;
						float edge = 1.0 - smoothstep(0.8, 1.0, d);
						vec3 colour = mix(vec3(1.0), mix(${PROJECT_BLUE}, vec3(0.86, 0.95, 1.0), core * core), vTint);
						gl_FragColor = vec4(colour, vBrightness * (core + glow) * edge);
					}
				`,
			},
		);
		const notes = stars.map((star) => star.note);
		points.geometry.setAttribute('aAround', aroundAttribute(stars));
		points.geometry.setAttribute('aFrom', this.fromAttribute(notes, stars));
		points.geometry.setAttribute('aTint', this.tintAttribute(notes));
		const order = Float32Array.from(notes, (note) => this.order[note]!);
		points.geometry.setAttribute('aOrder', new BufferAttribute(order, 1));
		points.material.userData.appears = true;
		return points;
	}

	/** The dust belt: thousands of tiny specks, brighter on the side nearer the camera. */
	private createDust(layout: GalaxyLayout, noteCount: number): Points<BufferGeometry, ShaderMaterial> {
		const points = this.createOrbitingPoints(makeDust(layout.belt, noteCount, this.options.dustShare), {
			spriteScale: 2,
			minPixels: 1.2,
			nearBoost: 1,
			highlights: false,
			galaxyRadius: layout.belt.outer,
			fragment: /* glsl */ `
				varying float vBrightness;
				void main() {
					float d = length(gl_PointCoord - 0.5) * 2.0;
					gl_FragColor = vec4(vec3(1.0), vBrightness * exp(-d * d * 5.0) * (1.0 - smoothstep(0.85, 1.0, d)));
				}
			`,
		});
		// The dust doesn't glide from the old belt to the new one: it fades in.
		points.material.userData.fadesIn = true;
		return points;
	}

	/**
	 * Points that go round the center: used for both the stars and the dust.
	 * Only points with `highlights` light up and dim when a star is hovered.
	 * They are always there, and don't glide from anywhere, unless the caller
	 * gives them other values for aOrder and aFrom.
	 */
	private createOrbitingPoints(
		data: {
			radius: Float32Array;
			angle: Float32Array;
			height: Float32Array;
			speed: Float32Array;
			size: Float32Array;
			brightness: Float32Array;
		},
		look: {
			spriteScale: number;
			minPixels: number;
			nearBoost: number;
			highlights: boolean;
			galaxyRadius: number;
			fragment: string;
		},
	): Points<BufferGeometry, ShaderMaterial> {
		const geometry = new BufferGeometry();
		// Three.js needs a position for every point; the shader works out the real one.
		geometry.setAttribute('position', new BufferAttribute(new Float32Array(data.radius.length * 3), 3));
		geometry.setAttribute('aRadius', new BufferAttribute(data.radius, 1));
		geometry.setAttribute('aAngle', new BufferAttribute(data.angle, 1));
		geometry.setAttribute('aHeight', new BufferAttribute(data.height, 1));
		geometry.setAttribute('aSpeed', new BufferAttribute(data.speed, 1));
		geometry.setAttribute('aSize', new BufferAttribute(data.size, 1));
		geometry.setAttribute('aBrightness', new BufferAttribute(data.brightness, 1));
		geometry.setAttribute('aHighlight', new BufferAttribute(new Float32Array(data.radius.length), 1));

		const count = data.radius.length;
		geometry.setAttribute('aOrder', new BufferAttribute(new Float32Array(count), 1));
		geometry.setAttribute('aTint', new BufferAttribute(new Float32Array(count), 1));
		geometry.setAttribute('aPulse', new BufferAttribute(new Float32Array(count).fill(NO_PULSE), 1));
		geometry.setAttribute('aAround', new BufferAttribute(new Float32Array(count * 4), 4));
		const from = new Float32Array(count * 4);
		for (let i = 0; i < count; i++) {
			from.set([data.radius[i]!, data.angle[i]!, data.height[i]!, data.speed[i]!], i * 4);
		}
		geometry.setAttribute('aFrom', new BufferAttribute(from, 4));

		const material = new ShaderMaterial({
			uniforms: {
				uHovering: { value: 0 },
				uClock: { value: 0 },
				uTime: { value: 0 },
				uMove: { value: 1 },
				uShown: { value: ALL_SHOWN },
				uFade: { value: 1 },
				uGalaxyBrightness: this.options.brightness,
				uScale: { value: 1 },
				uMinPixels: { value: look.minPixels },
				uSpriteScale: { value: look.spriteScale },
				uCameraPosition: this.cameraPosition,
				uShadowRadius: this.shadowRadius,
				...sideUniform(),
				uNearBoost: { value: look.nearBoost },
				uGalaxyRadius: { value: look.galaxyRadius },
			},
			vertexShader: ORBITING_POINTS_VERTEX,
			fragmentShader: look.fragment,
			transparent: true,
			depthWrite: false,
			blending: AdditiveBlending,
		});
		material.userData.minPixels = look.minPixels;
		material.userData.highlights = look.highlights;
		this.pointMaterials.push(material);
		this.disposables.push(geometry, material);

		const points = new Points(geometry, material);
		points.frustumCulled = false; // the shader moves the points, so Three.js can't tell where they are
		return points;
	}
}

/** What each of these goes round, or zeros for the center of the galaxy. */
function aroundAttribute(places: readonly Place[]): BufferAttribute {
	const values = places.flatMap(({ around }) => (around ? [around.radius, around.angle, around.height, around.speed] : [0, 0, 0, 0]));
	return new BufferAttribute(Float32Array.from(values), 4);
}
