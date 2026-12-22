/**
 * The heart of the project's small system: a blue glowing core with a ring of
 * light that ripples like a voice, the rings its files are on, and the faint
 * path it follows round the galaxy. The core shows what the project is doing,
 * if it says so (see core-mood.ts). The files themselves are drawn together
 * with the notes (see galaxy-objects.ts).
 */
import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	CustomBlending,
	LineLoop,
	Mesh,
	OneFactor,
	OneMinusSrcAlphaFactor,
	PlaneGeometry,
	ShaderMaterial,
	Vector3,
	type IUniform,
	type Object3D,
} from 'three';
import type { ProjectLayout } from '../galaxy/project-layout';
import { BEHIND_HOLE } from './black-hole';
import { bothSides, sideUniform, SIDES } from './both-sides';
import type { Point } from './camera-rig';
import type { CoreMood } from './core-mood';

/** The colour of everything that belongs to the project, for the shaders. */
export const PROJECT_BLUE = 'vec3(0.36, 0.69, 1.0)';

/** How faint its rings and its path round the galaxy are. */
const LINES = { ring: 0.3, path: 0.1 };

/** How far the light round the core reaches, in core sizes. */
const EXTENT = 3.6;

const LINE_VERTEX = /* glsl */ `
	uniform vec3 uCenter;
	varying vec3 vPlace;
	void main() {
		vPlace = uCenter + position;
		gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
	}
`;

const LINE_FRAGMENT = /* glsl */ `
	uniform vec3 uCameraPosition;
	uniform float uOpacity;
	varying vec3 vPlace;
	${BEHIND_HOLE}
	${SIDES}
	void main() {
		if (isOnOtherSide(vPlace)) discard;
		gl_FragColor = vec4(${PROJECT_BLUE}, uOpacity * seenPastHole(vPlace));
	}
`;

/** A square that always faces the camera. */
const CORE_VERTEX = /* glsl */ `
	uniform vec3 uCenter;
	uniform float uSize;
	uniform vec3 uCameraPosition;
	varying vec2 vPoint;   // the place on the square, in core sizes
	varying float vSeen;
	${BEHIND_HOLE}
	${SIDES}
	void main() {
		vPoint = position.xy * ${EXTENT.toFixed(2)};
		vSeen = seenPastHole(uCenter);
		vec4 view = viewMatrix * vec4(uCenter, 1.0);
		view.xy += vPoint * uSize;
		gl_Position = projectionMatrix * view;
		if (isOnOtherSide(uCenter)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // off the screen
	}
`;

const CORE_FRAGMENT = /* glsl */ `
	uniform float uClock;
	uniform float uLight;   // how bright it is: its share of appearing, dimmed or not, and the settings
	uniform float uPulse;   // 1 at the moment something in the project changes, dying away
	uniform float uKnown;   // 1 if the project says what it's doing, or 0
	uniform float uRipple;  // how far its ring ripples then
	uniform float uTurned;  // how far the arcs have turned
	uniform float uArcs;    // how bright they are
	varying vec2 vPoint;
	varying float vSeen;

	float hash(vec3 p) {
		p = fract(p * vec3(0.1031, 0.1030, 0.0973));
		p += dot(p, p.yxz + 33.33);
		return fract((p.x + p.y) * p.z);
	}
	float noise(vec3 p) {
		vec3 i = floor(p);
		vec3 f = fract(p);
		f = f * f * (3.0 - 2.0 * f);
		return mix(
			mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
				mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
			mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
				mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
			f.z);
	}

	float pixel;  // the size of one pixel, in core sizes
	float line(float away, float width) {
		float w = max(width, pixel * 0.9);
		return exp(-away * away / (w * w)) * min(1.0, width / w + 0.25);
	}

	void main() {
		float d = length(vPoint);
		float angle = atan(vPoint.y, vPoint.x);
		pixel = fwidth(d);
		vec3 light = vec3(0.0);

		// The core: a ball of energy, white-hot in the middle, with fine threads of light winding through it.
		float inside = 1.0 - smoothstep(1.0 - 2.0 * pixel - 0.02, 1.0, d);
		if (inside > 0.0) {
			vec3 ball = vec3(vPoint, sqrt(max(0.0, 1.0 - d * d)));
			vec3 turned = ball * 1.9 + vec3(uClock * 0.13, uClock * 0.04, uClock * 0.2);
			turned += 0.7 * (noise(turned * 1.3 + 11.0) - 0.5);
			// Each thread is a fold in the noise: thin and bright where it crosses the middle.
			float fold = 1.0 - abs(2.0 * noise(turned * 1.6) - 1.0);
			float fine = 1.0 - abs(2.0 * noise(turned * 3.7 + 5.0) - 1.0);
			float threads = pow(fold, 7.0) + 0.55 * pow(fine, 8.0);
			vec3 gas = vec3(0.03, 0.17, 0.46) + vec3(0.08, 0.26, 0.5) * noise(turned * 2.2 + 3.0);
			gas += vec3(0.42, 0.78, 1.0) * threads * (0.5 + 0.5 * ball.z);
			gas += vec3(0.62, 0.86, 1.0) * pow(ball.z, 3.0) * 0.5 + vec3(0.9, 0.97, 1.0) * pow(ball.z, 14.0) * 0.75;
			gas += vec3(0.2, 0.55, 1.0) * pow(1.0 - ball.z, 2.0) * 0.75;
			light += gas * inside;
		}

		// A soft glow around it, gone before the edge of the square.
		float fades = 1.0 - smoothstep(1.6, ${(EXTENT - 0.1).toFixed(2)}, d);
		light += ${PROJECT_BLUE} * (1.0 - inside) * exp(-(d - 1.0) * 2.1) * 0.5 * fades;

		// The voice: a thin ring that ripples as the project talks, or by itself, sometimes quietly and
		// sometimes lively, if the project never says what it's doing.
		float talk = 0.5 + 0.5 * sin(uClock * 0.53) * sin(uClock * 0.31 + 1.3);
		talk = mix(0.15 + 0.85 * talk * talk, uRipple, uKnown) + 1.2 * uPulse;
		float wave = 0.5 * sin(angle * 9.0 + uClock * 3.1) + 0.35 * sin(angle * 14.0 - uClock * 4.3) + 0.4 * sin(angle * 5.0 + uClock * 1.9);
		light += vec3(0.55, 0.82, 1.0) * line(d - 1.58 - 0.085 * talk * wave, 0.022) * 0.95;
		light += ${PROJECT_BLUE} * line(d - 1.58 + 0.085 * talk * wave, 0.016) * 0.45;

		// Two thin arcs that turn slowly around everything.
		float arcs = smoothstep(0.1, 0.25, sin(angle * 2.0 + uTurned));
		light += ${PROJECT_BLUE} * line(d - 2.05, 0.02) * arcs * uArcs;

		light *= 0.94 + 0.06 * sin(uClock * 1.1) + 0.7 * uPulse;
		gl_FragColor = vec4(light, inside) * uLight * vSeen;
	}
`;

export class ProjectSystem {
	/** Everything to add to the scene. */
	readonly objects: Object3D[];
	private readonly center = { value: new Vector3() };
	private readonly core: ShaderMaterial;
	private readonly rings: ShaderMaterial;
	private readonly path: ShaderMaterial;
	private readonly disposables: { dispose(): void }[] = [];

	constructor(
		layout: ProjectLayout,
		private readonly brightness: IUniform<number>,
		cameraPosition: IUniform<Vector3>,
		shadowRadius: IUniform<number>,
	) {
		const shared = () => ({ uCameraPosition: cameraPosition, uShadowRadius: shadowRadius, ...sideUniform() });
		const lines = (center: IUniform<Vector3>) =>
			new ShaderMaterial({
				uniforms: { ...shared(), uCenter: center, uOpacity: { value: 0 } },
				vertexShader: LINE_VERTEX,
				fragmentShader: LINE_FRAGMENT,
				transparent: true,
				depthWrite: false,
				blending: AdditiveBlending,
			});
		this.rings = lines(this.center);
		this.path = lines({ value: new Vector3() });
		this.core = new ShaderMaterial({
			uniforms: {
				...shared(),
				uCenter: this.center,
				uSize: { value: layout.coreRadius },
				uClock: { value: 0 },
				uLight: { value: 0 },
				uPulse: { value: 0 },
				uKnown: { value: 0 },
				uRipple: { value: 0 },
				uTurned: { value: 0 },
				uArcs: { value: 0 },
			},
			vertexShader: CORE_VERTEX,
			fragmentShader: CORE_FRAGMENT,
			transparent: true,
			depthTest: false,
			depthWrite: false,
			// Its glow adds light, but you can't look through the ball itself.
			blending: CustomBlending,
			blendSrc: OneFactor,
			blendDst: OneMinusSrcAlphaFactor,
		});
		const square = new PlaneGeometry(2, 2);
		this.disposables.push(this.core, this.rings, this.path, square);

		this.objects = [
			...bothSides(this.circle(layout.center.radius, this.path)),
			...layout.rings.flatMap((ring) => bothSides(this.circle(ring, this.rings))),
			...bothSides(new Mesh(square, this.core)),
		];
		for (const object of this.objects) object.frustumCulled = false; // the shader moves them
	}

	/**
	 * @param center where the core is now.
	 * @param clock how long the galaxy has been on show, in seconds: the core never stands still.
	 * @param shown how far it has appeared in the time-lapse, from 0 to 1.
	 * @param pulse 1 at the moment something in the project changes, dying away.
	 * @param dimmed true while something else is pointed out.
	 * @param mood what the project is doing.
	 */
	update(center: Point, clock: number, shown: number, pulse: number, dimmed: boolean, mood: CoreMood): void {
		this.center.value.set(...center);
		const light = shown * this.brightness.value;
		this.core.uniforms.uClock!.value = clock;
		this.core.uniforms.uLight!.value = light * mood.light * (dimmed ? 0.3 : 1);
		this.core.uniforms.uPulse!.value = Math.max(pulse, mood.flash);
		this.core.uniforms.uKnown!.value = mood.known;
		this.core.uniforms.uRipple!.value = mood.ripple;
		this.core.uniforms.uTurned!.value = mood.turned % (2 * Math.PI);
		this.core.uniforms.uArcs!.value = mood.arcs;
		this.rings.uniforms.uOpacity!.value = LINES.ring * light * (dimmed ? 0.4 : 1) * (1 + pulse);
		this.path.uniforms.uOpacity!.value = LINES.path * light;
	}

	dispose(): void {
		for (const item of this.disposables) item.dispose();
	}

	private circle(radius: number, material: ShaderMaterial): LineLoop<BufferGeometry, ShaderMaterial> {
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
		return new LineLoop(geometry, material);
	}
}
