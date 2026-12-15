/**
 * The 3D scene inside the galaxy tab: sets up Three.js, turns mouse input into
 * camera moves, keeps the picture sized to the tab, and only draws while the
 * tab can be seen.
 */
import { LinearSRGBColorSpace, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Galaxy } from '../galaxy-model';
import { LAYOUT, type GalaxyLayout } from '../galaxy/layout';
import type { GalaxySettings, Quality } from '../settings';
import { CameraRig } from './camera-rig';
import { Comet } from './comet';
import { GalaxyObjects, MIDDLE } from './galaxy-objects';
import { Glow } from './glow';
import { pickPoint, wasClick, type PointerMoment, type ScreenPoint } from './picking';
import { RenderLoop } from './render-loop';
import { cameraFor, FIELD_OF_VIEW, type ViewName } from './views';
import { createDistantGalaxies, createNebula, createStars, NEBULA_RADIUS, type Nebula } from './sky';

/** What the quality setting changes. More than twice the screen's pixel density isn't visible, just slower. */
const QUALITY = {
	high: { maxPixelRatio: 2, dustShare: 1, glow: true },
	low: { maxPixelRatio: 1, dustShare: 0.4, glow: false },
} as const;

/** How far the picture is shifted up, as a share of its height, to leave room for the key bar. */
const SHIFT_UP = 0.06;

/** Gap between the black hole and its label, in pixels. */
const LABEL_GAP = 8;

/**
 * The label's height, in pixels, how much room there must be under it before it
 * moves back up to the hole, and how quickly it glides there and back.
 */
const LABEL_HEIGHT = 28;
const LABEL_ROOM = 8;
const LABEL_GLIDE = 7;

/** How quickly the galaxy slows to a stop while a star is hovered, and speeds up again after. */
const HOVER_BRAKING = 6;

/**
 * The black hole turns with the galaxy and slows down with it, but never below
 * this share of its speed: up close, a frozen one would look dead.
 */
const HOLE_IDLE = 0.65;

/** How close the camera gets to a star it flies to, and to the much bigger black hole. */
const FLY_DISTANCE = { star: 80, center: 330 };

/** The auto tour: how long each flight and each stop takes (in seconds), and how fast it drifts round a star. */
const TOUR = { flySeconds: 3.5, staySeconds: 3, drift: 0.05 };

/** The time-lapse carries on for this many notes after the last, so its last flashes can fade. */
const TIMELAPSE_TAIL = 10;

/** Where a star's name sits, relative to the star, in pixels. */
const HOVER_LABEL_OFFSET = { x: 12, y: -8 };

/** A window, including the observer classes that belong to it. */
type TabWindow = Window & {
	ResizeObserver: typeof ResizeObserver;
	IntersectionObserver: typeof IntersectionObserver;
};

/** The auto tour, while it runs. */
interface Tour {
	route: readonly number[];
	/** Which stop it's at or flying to, and how long it has been there, in seconds. */
	stop: number;
	stayed: number;
	onStop: (stop: number) => void;
	onEnd: () => void;
}

/** The time-lapse, while it plays. */
interface Timelapse {
	notes: number;
	/** How many notes have appeared (with a fraction), and how many appear each second. */
	shown: number;
	perSecond: number;
	onAppear: (shown: number) => void;
	onEnd: () => void;
}

/** What the center's label says. */
export interface CenterLabel {
	/** The center note's name. */
	name: string;
	/** The stats line under it, e.g. "104 notes · 6 orbits". */
	stats: string;
}

export class SpaceScene {
	private readonly win: TabWindow;
	private readonly canvas: HTMLCanvasElement;
	private readonly renderer: WebGLRenderer;
	private readonly scene = new Scene();
	private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, NEBULA_RADIUS * 2);
	private readonly rig = new CameraRig();
	private readonly stars;
	private readonly distantGalaxies;
	private readonly nebula: Nebula;
	private readonly comet: Comet;
	private readonly loop: RenderLoop;

	/** From the settings. The brightness is shared by everything that is drawn. */
	private readonly brightness = { value: 1 };
	private rotationSpeed = 1;
	private quality: Quality;
	/** Draws the glow, when the quality is high. */
	private glow: Glow | null = null;

	/** What is on show, to show it again when the quality changes. */
	private shown: { galaxy: Galaxy; layout: GalaxyLayout; label: CenterLabel | null } | null = null;

	/** The galaxy, once the vault has been read, and how far it has turned (in seconds). */
	private galaxy: GalaxyObjects | null = null;
	private galaxyTime = 0;
	/** The same for the black hole's disc. */
	private holeTime = 40;
	/** How fast galaxy time runs: 1 normally, easing to 0 while the stars should hold still. */
	private timeSpeed = 1;

	/** The center note's name and stats, shown under the black hole. */
	private readonly label: HTMLElement;
	private readonly labelName: HTMLElement;
	private readonly labelStats: HTMLElement;
	private readonly center = new Vector3();
	/** Whether the label belongs below the galaxy instead of under the hole, and how far it has got there (0 to 1). */
	private labelBelow = false;
	private labelShift = 0;

	/** The notes' names, the star under the mouse, and the label with its name. */
	private noteNames: string[] = [];
	private homeNote: number | null = null;
	private hovered: number | null = null;
	private readonly hoverLabel: HTMLElement;
	/** The note whose name is on the hover label, if any. */
	private named: number | null = null;
	/** The notes a search found (best first), or null when there is no search. */
	private matches: readonly number[] | null = null;
	/** The note the camera flew to, until it goes back to the start view. */
	private focused: number | null = null;
	/** The note whose links are lit: the hovered one, or the one the tour is at. */
	private lit: number | null = null;
	private tour: Tour | null = null;
	private timelapse: Timelapse | null = null;
	/** The galaxy's outer edge. */
	private galaxyRadius = 0;
	/** The dust belt's inner edge. */
	private beltInner = 0;
	/** The outer edge of the black hole's disc. */
	private discRadius = 0;
	/** The view of the whole galaxy the camera was last sent to. */
	private view: ViewName = 'tilted';
	/** Where the mouse is over the picture, in CSS pixels, or null when it's elsewhere. */
	private pointer: { x: number; y: number } | null = null;

	/** Switches off every input listener at once when the scene is disposed. */
	private readonly listeners = new AbortController();
	private readonly resizeObserver: ResizeObserver;
	private readonly visibilityObserver: IntersectionObserver;

	/** Whether the tab is on screen, and whether it has any size. Drawing needs both. */
	private onScreen = false;
	private hasSize = false;
	/** Whether the camera has been put in its starting place. */
	private placed = false;
	/** The tab's size in CSS pixels, and the screen's pixel density. */
	private width = 0;
	private height = 0;
	private currentPixelRatio = 1;
	/** The pointer that is dragging the camera, if any, where it went down, and whether it has moved since. */
	private dragPointer: number | null = null;
	private pressedAt: PointerMoment | null = null;
	private dragged = false;

	/**
	 * @param onSelect is called with a note (its position in `galaxy.notes`) when its star is clicked.
	 */
	constructor(
		private readonly container: HTMLElement,
		settings: GalaxySettings,
		private readonly onSelect: (note: number) => void = () => {},
	) {
		// The tab may live in a pop-out window, so use that window, not the main one.
		this.win = container.win as TabWindow;

		this.canvas = container.createEl('canvas', { cls: 'galaxy-viewer-canvas' });
		container.prepend(this.canvas); // behind the text on top
		this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true });
		this.renderer.setClearColor(0x020203, 1);
		// Our shaders already work in screen colours, so nothing needs converting.
		this.renderer.outputColorSpace = LinearSRGBColorSpace;
		this.brightness.value = settings.brightness;
		this.rotationSpeed = settings.rotationSpeed;
		this.quality = settings.quality;
		this.glow = this.createGlow();

		this.label = container.createDiv({ cls: 'galaxy-viewer-center-label' });
		this.labelName = this.label.createDiv({ cls: 'galaxy-viewer-center-name' });
		this.labelStats = this.label.createDiv({ cls: 'galaxy-viewer-center-stats' });
		this.label.hide();
		this.hoverLabel = container.createDiv({ cls: 'galaxy-viewer-hover-label' });
		this.hoverLabel.hide();

		this.nebula = createNebula(this.renderer, this.brightness);
		this.stars = createStars(this.pixelRatio(), this.brightness);
		this.distantGalaxies = createDistantGalaxies(this.pixelRatio(), this.brightness);
		this.comet = new Comet(this.brightness);
		this.comet.line.renderOrder = -1;
		this.scene.add(this.nebula.mesh, this.stars, this.distantGalaxies, this.comet.line);

		this.loop = new RenderLoop(
			{
				request: (callback) => this.win.requestAnimationFrame(callback),
				cancel: (id) => this.win.cancelAnimationFrame(id),
			},
			(seconds) => this.frame(seconds),
		);

		this.resizeObserver = new this.win.ResizeObserver(() => this.resize());
		this.resizeObserver.observe(container);
		this.visibilityObserver = new this.win.IntersectionObserver((entries) => {
			const latest = entries[entries.length - 1];
			if (latest) this.onScreen = latest.isIntersecting;
			this.updateDrawing();
		});
		this.visibilityObserver.observe(container);

		this.listenToInput();
	}

	private createGlow(): Glow | null {
		return QUALITY[this.quality].glow ? new Glow(this.renderer, this.scene, this.camera) : null;
	}

	/** Takes over changed settings right away. */
	applySettings({ brightness, rotationSpeed, quality }: GalaxySettings): void {
		this.brightness.value = brightness;
		this.rotationSpeed = rotationSpeed;
		if (quality === this.quality) return;

		this.quality = quality;
		this.glow?.dispose();
		this.glow = this.createGlow();
		this.resize();
		if (this.shown) {
			// The same galaxy again, with more or less dust.
			const { galaxy, layout, label } = this.shown;
			this.setGalaxy(galaxy, layout, label, galaxy.notes.map((_, i) => i), true);
		}
	}

	/**
	 * Shows this galaxy, replacing the one shown before (if any).
	 * @param origins for each note, its position in the galaxy shown before, or
	 * null if it's new. The stars then glide from their old places to their new
	 * ones, and new notes fly out from the middle. Without it, they just appear.
	 * @param stay true to keep the camera at the star it flew to.
	 */
	setGalaxy(
		galaxy: Galaxy,
		layout: GalaxyLayout,
		label: CenterLabel | null,
		origins: readonly (number | null)[] | null = null,
		stay = false,
	): void {
		this.stopTour();
		this.stopTimelapse();
		const before = this.shown?.layout;
		const places = origins && this.galaxy ? this.galaxy.currentPlaces(this.galaxyTime) : null;
		const from = places && origins ? origins.map((old) => (old === null ? MIDDLE : places[old])) : null;
		const wasAt = this.focused === null ? null : this.galaxy?.notePosition(this.focused, this.galaxyTime);
		const focused = stay && origins && this.focused !== null ? origins.indexOf(this.focused) : -1;
		this.shown = { galaxy, layout, label };
		if (this.galaxy) {
			this.scene.remove(this.galaxy.group);
			this.galaxy.dispose();
		}
		this.galaxy = new GalaxyObjects(galaxy, layout, {
			brightness: this.brightness,
			quality: this.quality,
			dustShare: QUALITY[this.quality].dustShare,
			from,
			fadeIn: !before || !sameOrbits(before, layout),
		});
		this.galaxyRadius = layout.radius;
		this.beltInner = layout.belt.inner;
		this.discRadius = layout.home === null ? 0 : LAYOUT.holeRadius * layout.scale;
		this.scene.add(this.galaxy.group);
		this.noteNames = galaxy.notes.map((note) => note.name);
		this.homeNote = layout.home;
		this.hovered = null;
		this.lit = null;
		this.named = null;
		this.hoverLabel.hide();
		// Positions in the old galaxy mean nothing in the new one.
		this.matches = null;
		if (focused !== -1) {
			this.focused = focused;
			const nowAt = this.galaxy.notePosition(focused, this.galaxyTime);
			const moved = wasAt && nowAt ? Math.hypot(...wasAt.map((v, i) => v - nowAt[i]!)) : 0;
			if (moved > 0.5) this.flyTo(focused); // follow it to its new place
		} else if (this.focused !== null) {
			this.resetView();
		}

		if (label) {
			this.labelName.setText(label.name);
			this.labelStats.setText(label.stats);
			this.label.show();
		} else {
			this.label.hide();
		}
		if (this.placed) this.draw();
		else this.resize();
	}

	/**
	 * Lights up the notes a search found (best first) and dims the rest, holding
	 * the galaxy still meanwhile; null ends the search.
	 */
	setMatches(matches: readonly number[] | null): void {
		this.matches = matches;
		this.galaxy?.highlight(this.lit, matches);
	}

	/** Flies the camera to a note's star and holds the galaxy still. */
	flyTo(note: number, seconds?: number): void {
		this.timeSpeed = 0; // at once, so the star is still there on arrival
		const position = this.galaxy?.notePosition(note, this.galaxyTime);
		if (!position) return;
		this.focused = note;
		const distance = note === this.homeNote ? FLY_DISTANCE.center : FLY_DISTANCE.star;
		this.rig.flyTo(position, distance, seconds);
	}

	/** True if the camera flew to a star and hasn't gone back since. */
	get isFocused(): boolean {
		return this.focused !== null;
	}

	/** Glides back to the start view. */
	resetView(): void {
		this.lookFrom('tilted');
	}

	get currentView(): ViewName {
		return this.view;
	}

	/** Glides to one of the three views of the whole galaxy. */
	lookFrom(view: ViewName): void {
		this.stopTour();
		this.focused = null;
		this.view = view;
		this.rig.lookFrom(cameraFor(view, this.galaxyRadius, this.camera.aspect));
	}

	/**
	 * Starts the auto tour along these notes, over and over.
	 * @param onStop is called with each stop (its position in `route`) as the camera sets off for it.
	 * @param onEnd is called when the tour stops, whatever stopped it.
	 */
	startTour(route: readonly number[], onStop: (stop: number) => void, onEnd: () => void): void {
		this.stopTour();
		if (route.length === 0) return;
		this.tour = { route, stop: 0, stayed: 0, onStop, onEnd };
		this.flyToStop(this.tour);
	}

	/** Stops the tour where it is. */
	stopTour(): void {
		const tour = this.tour;
		this.tour = null;
		tour?.onEnd();
	}

	get isTouring(): boolean {
		return this.tour !== null;
	}

	private flyToStop(tour: Tour): void {
		tour.stayed = 0;
		this.flyTo(tour.route[tour.stop]!, TOUR.flySeconds);
		tour.onStop(tour.stop);
	}

	/** Drifts slowly round the star the tour is at, and sets off for the next one when it's time. */
	private updateTour(seconds: number): void {
		const tour = this.tour;
		if (!tour || this.rig.isFlying) return;
		this.rig.turn(seconds * TOUR.drift);
		tour.stayed += seconds;
		if (tour.stayed < TOUR.staySeconds) return;
		tour.stop = (tour.stop + 1) % tour.route.length;
		this.flyToStop(tour);
	}

	/**
	 * Plays the time-lapse: notes appear one by one, oldest first.
	 * @param onAppear is called with how many notes have appeared, each time that changes.
	 * @param onEnd is called when it's over, or when something stops it.
	 */
	playTimelapse(notes: number, seconds: number, onAppear: (shown: number) => void, onEnd: () => void): void {
		this.stopTimelapse();
		if (notes === 0) return;
		this.timelapse = { notes, shown: 0, perSecond: notes / seconds, onAppear, onEnd };
		this.galaxy?.setShown(0);
		onAppear(0);
	}

	/** Stops the time-lapse and shows every note again. */
	stopTimelapse(): void {
		const timelapse = this.timelapse;
		this.timelapse = null;
		this.galaxy?.setShown(null);
		timelapse?.onEnd();
	}

	get isPlayingTimelapse(): boolean {
		return this.timelapse !== null;
	}

	private updateTimelapse(seconds: number): void {
		const timelapse = this.timelapse;
		if (!timelapse) return;
		const before = Math.min(timelapse.notes, Math.floor(timelapse.shown));
		timelapse.shown += seconds * timelapse.perSecond;
		const now = Math.min(timelapse.notes, Math.floor(timelapse.shown));
		if (now !== before) timelapse.onAppear(now);
		if (timelapse.shown >= timelapse.notes + TIMELAPSE_TAIL) this.stopTimelapse();
		else this.galaxy?.setShown(timelapse.shown);
	}

	/** Stops drawing for good and frees the graphics memory: called when the tab closes. */
	dispose(): void {
		this.tour = null;
		this.timelapse = null;
		this.loop.dispose();
		this.listeners.abort();
		this.resizeObserver.disconnect();
		this.visibilityObserver.disconnect();
		this.galaxy?.dispose();
		for (const { geometry, material } of [this.stars, this.distantGalaxies]) {
			geometry.dispose();
			material.dispose();
		}
		this.nebula.dispose();
		this.comet.dispose();
		this.glow?.dispose();
		this.renderer.dispose();
		this.renderer.forceContextLoss();
		this.canvas.remove();
		this.label.remove();
		this.hoverLabel.remove();
	}

	/** One frame: turn the galaxy and move the camera on, then draw. */
	private frame(seconds: number): void {
		// Stars drift, so the galaxy glides to a stop while one is hovered, during
		// a search, and while the camera is at a star it flew to.
		const holdStill = this.hovered !== null || this.matches !== null || this.focused !== null;
		const targetSpeed = holdStill ? 0 : 1;
		this.timeSpeed += (targetSpeed - this.timeSpeed) * (1 - Math.exp(-seconds * HOVER_BRAKING));
		this.galaxyTime += seconds * this.timeSpeed * this.rotationSpeed;
		this.holeTime += seconds * Math.max(HOLE_IDLE, this.timeSpeed) * this.rotationSpeed;
		this.rig.update(seconds);
		this.updateTour(seconds);
		this.updateTimelapse(seconds);
		this.galaxy?.advance(seconds, this.galaxyTime);
		this.comet.update(seconds, this.galaxyRadius);
		this.updateHover();
		this.labelShift += (Number(this.labelBelow) - this.labelShift) * (1 - Math.exp(-seconds * LABEL_GLIDE));
		this.draw();
	}

	private draw(): void {
		const [x, y, z] = this.rig.position();
		this.camera.position.set(x, y, z);
		this.camera.lookAt(...this.rig.target);
		this.nebula.mesh.position.copy(this.camera.position);
		this.galaxy?.update(
			this.galaxyTime,
			this.holeTime,
			this.camera,
			this.pixelsPerUnit() * this.currentPixelRatio,
			this.currentPixelRatio,
		);
		if (this.glow) {
			// The closer you are to the black hole, the less glow it needs: otherwise it fogs up the picture.
			const holeShare = ((this.galaxy?.centerRadius ?? 0) * this.pixelsPerUnit()) / this.camera.position.length() / this.height;
			const closeness = Math.min(1, Math.max(0, (holeShare - 0.03) / 0.15));
			this.glow.setShare(1 - 0.82 * closeness);
			this.glow.render();
		} else {
			this.renderer.render(this.scene, this.camera);
		}
		this.placeLabel();
	}

	/**
	 * Finds the star under the mouse (stars move, so this runs every frame) and,
	 * when it changes, lights up its links. Shows the name of that star, or else
	 * of the star the camera flew to.
	 */
	private updateHover(): void {
		if (!this.galaxy) return;
		let found: number | null = null;
		let points: ScreenPoint[] = [];
		const mouse = this.dragged ? null : this.pointer;
		if (mouse || this.focused !== null) {
			points = this.galaxy.screenPoints(
				this.galaxyTime,
				this.camera,
				this.width,
				this.height,
				this.pixelsPerUnit(),
			);
			if (mouse) found = pickPoint(points, mouse.x, mouse.y, this.hovered);
		}

		if (found !== this.hovered) {
			this.hovered = found;
			this.canvas.toggleClass('is-pointing', found !== null);
		}
		const lit = found ?? (this.tour ? this.focused : null);
		if (lit !== this.lit) {
			this.lit = lit;
			this.galaxy.highlight(lit, this.matches);
		}
		this.showName(points.find((point) => point.id === (found ?? this.focused)));
	}

	/** Puts the name of a star next to it, or hides the name. */
	private showName(star: ScreenPoint | undefined): void {
		// The center note already has its name under the black hole.
		const named = star?.visible && star.id !== this.homeNote ? star.id : null;
		if (named !== this.named) {
			this.named = named;
			this.hoverLabel.setText(named === null ? '' : (this.noteNames[named] ?? ''));
			this.hoverLabel.toggle(named !== null);
		}
		if (star && named !== null) {
			this.hoverLabel.setCssProps({
				'--galaxy-viewer-hover-x': `${(star.x + HOVER_LABEL_OFFSET.x).toFixed(1)}px`,
				'--galaxy-viewer-hover-y': `${(star.y + HOVER_LABEL_OFFSET.y).toFixed(1)}px`,
			});
		}
	}

	/**
	 * Keeps the center's label just under the black hole, wherever the camera
	 * is. Seen from the side, the dust belt covers that spot, so there the label
	 * glides down to just below the galaxy. It never stays in between, where
	 * the stars are.
	 */
	private placeLabel(): void {
		if (!this.galaxy) return;
		this.center.set(0, 0, 0).project(this.camera);
		// Near a star, the center can end up behind the camera.
		this.label.toggleClass('is-behind', this.center.z > 1);
		const x = ((this.center.x + 1) / 2) * this.width;
		const y = ((1 - this.center.y) / 2) * this.height;
		const holeOnScreen = (this.galaxy.centerRadius * this.pixelsPerUnit()) / this.camera.position.length();
		// Seen from above, the disc reaches further down than the ring around the shadow.
		const disc = this.lowestOnScreen(this.discRadius * 0.95) ?? 0;
		let top = Math.max(y + holeOnScreen, disc) + LABEL_GAP;
		const belt = this.lowestOnScreen(this.beltInner);
		const edge = this.lowestOnScreen(this.galaxyRadius);
		if (belt !== null && edge !== null) {
			const room = belt - top - LABEL_HEIGHT;
			if (room < 0) this.labelBelow = true;
			else if (room > LABEL_ROOM) this.labelBelow = false;
			top += (edge + LABEL_GAP * 2 - top) * this.labelShift;
		}
		this.label.setCssProps({
			'--galaxy-viewer-label-x': `${x.toFixed(1)}px`,
			'--galaxy-viewer-label-y': `${top.toFixed(1)}px`,
		});
	}

	/**
	 * How far down the picture a circle around the center reaches, in CSS pixels,
	 * or null if part of it is behind the camera.
	 */
	private lowestOnScreen(radius: number): number | null {
		const { x, z } = this.camera.position;
		const flat = Math.hypot(x, z) || 1;
		let lowest = -Infinity;
		for (const side of [1, -1]) { // the point nearest the camera, and the one furthest away
			this.center.set((side * radius * x) / flat, 0, (side * radius * z) / flat).project(this.camera);
			if (this.center.z > 1) return null;
			lowest = Math.max(lowest, ((1 - this.center.y) / 2) * this.height);
		}
		return lowest;
	}

	/** CSS pixels per galaxy unit, one unit away from the camera. */
	private pixelsPerUnit(): number {
		return this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
	}

	/** Draw only while the tab is on screen and has a size. */
	private updateDrawing(): void {
		this.loop.setActive(this.onScreen && this.hasSize);
	}

	/** Matches the picture to the tab's size (also when moved to a screen with other pixel density). */
	private resize(): void {
		this.width = this.container.clientWidth;
		this.height = this.container.clientHeight;
		this.hasSize = this.width > 0 && this.height > 0;
		if (this.hasSize) {
			this.currentPixelRatio = this.pixelRatio();
			this.renderer.setPixelRatio(this.currentPixelRatio);
			this.renderer.setSize(this.width, this.height, false);
			this.glow?.setSize(this.width, this.height, this.currentPixelRatio);
			for (const { material } of [this.stars, this.distantGalaxies]) {
				material.uniforms.uPixelRatio!.value = this.currentPixelRatio;
			}
			this.camera.aspect = this.width / this.height;
			this.camera.setViewOffset(
				this.width, this.height, 0, this.height * SHIFT_UP, this.width, this.height,
			); // also updates the camera's projection
			if (!this.placed && this.galaxy) {
				// The first time there is something to see: start where the whole galaxy fits.
				this.placed = true;
				this.rig.jumpTo(cameraFor('tilted', this.galaxyRadius, this.camera.aspect));
				this.draw();
				this.labelShift = Number(this.labelBelow); // start in the right place, without gliding
			}
			this.draw(); // redraw at once, so resizing never flashes an empty frame
		}
		this.updateDrawing();
	}

	private pixelRatio(): number {
		return Math.min(this.win.devicePixelRatio || 1, QUALITY[this.quality].maxPixelRatio);
	}

	/** Drag to orbit, wheel to zoom, double-click to go back to the start view. */
	private listenToInput(): void {
		const canvas = this.canvas;
		const options = { signal: this.listeners.signal };

		canvas.addEventListener(
			'pointerdown',
			(event) => {
				if (event.button !== 0 || this.dragPointer !== null) return;
				this.stopTour(); // you're taking over the camera
				this.dragPointer = event.pointerId;
				this.pressedAt = { x: event.offsetX, y: event.offsetY, time: event.timeStamp };
				this.dragged = false;
				canvas.setPointerCapture(event.pointerId);
				canvas.addClass('is-dragging');
			},
			options,
		);
		canvas.addEventListener(
			'pointermove',
			(event) => {
				this.pointer = { x: event.offsetX, y: event.offsetY };
				if (event.pointerId !== this.dragPointer) return;
				this.rig.drag(event.movementX, event.movementY);
				// Once the mouse really moves, it's a drag: stop hovering until it's let go.
				if (this.pressedAt && !wasClick(this.pressedAt, { ...this.pointer, time: this.pressedAt.time })) {
					this.dragged = true;
				}
			},
			options,
		);
		const endDrag = (event: PointerEvent) => {
			if (event.pointerId !== this.dragPointer) return;
			const pressedAt = this.pressedAt;
			this.dragPointer = null;
			this.pressedAt = null;
			this.dragged = false;
			// Pressed and let go in about the same place, over a star: that's a click on it.
			const released = { x: event.offsetX, y: event.offsetY, time: event.timeStamp };
			if (event.type === 'pointerup' && pressedAt && wasClick(pressedAt, released)) {
				// Look again right now: a quick click or tap can come before the next frame.
				this.pointer = { x: released.x, y: released.y };
				this.updateHover();
				if (this.hovered !== null) this.onSelect(this.hovered);
			}
			if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
			canvas.removeClass('is-dragging');
		};
		canvas.addEventListener('pointerup', endDrag, options);
		canvas.addEventListener('pointercancel', endDrag, options);
		canvas.addEventListener('pointerleave', () => (this.pointer = null), options);

		canvas.addEventListener(
			'wheel',
			(event) => {
				event.preventDefault(); // don't scroll anything else
				this.stopTour();
				// Some mice report lines or pages instead of pixels.
				const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
				this.rig.zoom(event.deltaY * scale);
			},
			{ ...options, passive: false },
		);

		canvas.addEventListener('dblclick', () => this.resetView(), options);
	}
}

/** True if the orbit lines and the dust belt are in the same places in both. */
function sameOrbits(a: GalaxyLayout, b: GalaxyLayout): boolean {
	return (
		a.belt.inner === b.belt.inner &&
		a.belt.outer === b.belt.outer &&
		a.orbits.length === b.orbits.length &&
		a.orbits.every((orbit, i) => orbit.radius === b.orbits[i]!.radius)
	);
}
