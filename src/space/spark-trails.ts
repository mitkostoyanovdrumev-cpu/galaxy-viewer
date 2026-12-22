/**
 * Draws the sparks: tiny bright dots with a thin, fading tail that travel from
 * star to star. Where they fly is decided in galaxy/sparks.ts; here they are
 * put on screen, following their stars wherever those are at the moment.
 */
import {
	AdditiveBlending,
	BufferGeometry,
	DynamicDrawUsage,
	Float32BufferAttribute,
	Group,
	LineSegments,
	Points,
	ShaderMaterial,
	type BufferAttribute,
	type IUniform,
	type Vector3,
} from 'three';
import { arcPoint, SPARKS, type Spark } from '../galaxy/sparks';
import { bothSides, sideUniform, SIDES } from './both-sides';
import type { Point } from './camera-rig';
import { PROJECT_BLUE } from './project-system';

/** How many short lines make up a tail. */
const TAIL_PIECES = 28;

/** The size of a spark's dot, in galaxy units, and the smallest it gets on screen, in pixels. */
const DOT = { size: 1.5, minPixels: 4.5 };

/** How bright sparks are: normally, when something else is being pointed out, and when they were sent on purpose. */
const STRENGTH = { normal: 0.75, dimmed: 0.12, sent: 2 };

/** How much bigger the dot of a spark is that was sent on purpose. */
const SENT_SIZE = 2.4;

/** Near the black hole, sparks glow orange; further out than this they are white. */
const WARM = { within: 110, until: 230 };

export class SparkTrails {
	readonly group = new Group();
	private readonly tails: LineSegments<BufferGeometry, ShaderMaterial>;
	private readonly dots: Points<BufferGeometry, ShaderMaterial>;

	/** @param most the most sparks there can be at the same time. */
	constructor(most: number, brightness: IUniform<number>, cameraPosition: IUniform<Vector3>) {
		const tails = new BufferGeometry();
		addAttribute(tails, 'position', most * TAIL_PIECES * 2, 3);
		addAttribute(tails, 'aStrength', most * TAIL_PIECES * 2, 1);
		addAttribute(tails, 'aTint', most * TAIL_PIECES * 2, 1);
		this.tails = new LineSegments(
			tails,
			new ShaderMaterial({
				uniforms: { uGalaxyBrightness: brightness, uCameraPosition: cameraPosition, ...sideUniform() },
				vertexShader: /* glsl */ `
					attribute float aStrength;
					attribute float aTint;
					varying vec4 vLight;
					varying vec3 vPlace;
					void main() {
						vPlace = position;
						vLight = vec4(mix(vec3(1.0, 0.6, 0.3), vec3(1.0), smoothstep(${WARM.within}.0, ${WARM.until}.0, length(position))), aStrength);
						vLight.rgb = mix(vLight.rgb, ${PROJECT_BLUE}, aTint);
						gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
					}
				`,
				fragmentShader: /* glsl */ `
					uniform float uGalaxyBrightness;
					uniform vec3 uCameraPosition;
					varying vec4 vLight;
					varying vec3 vPlace;
					${SIDES}
					void main() {
						if (isOnOtherSide(vPlace)) discard;
						gl_FragColor = vec4(vLight.rgb, vLight.a * uGalaxyBrightness);
					}
				`,
				transparent: true,
				depthWrite: false,
				blending: AdditiveBlending,
			}),
		);

		const dots = new BufferGeometry();
		addAttribute(dots, 'position', most, 3);
		addAttribute(dots, 'aStrength', most, 1);
		addAttribute(dots, 'aSize', most, 1);
		addAttribute(dots, 'aTint', most, 1);
		this.dots = new Points(
			dots,
			new ShaderMaterial({
				uniforms: {
					uGalaxyBrightness: brightness,
					uCameraPosition: cameraPosition,
					uScale: { value: 1 },
					uMinPixels: { value: 1 },
					...sideUniform(),
				},
				vertexShader: /* glsl */ `
					attribute float aStrength;
					attribute float aSize;
					attribute float aTint;
					uniform float uScale;
					uniform float uMinPixels;
					uniform vec3 uCameraPosition;
					varying vec4 vLight;
					${SIDES}
					void main() {
						vLight = vec4(mix(vec3(1.0, 0.66, 0.36), vec3(1.0), smoothstep(${WARM.within}.0, ${WARM.until}.0, length(position))), aStrength);
						vLight.rgb = mix(vLight.rgb, vec3(0.6, 0.84, 1.0), aTint);
						vec4 view = modelViewMatrix * vec4(position, 1.0);
						gl_Position = projectionMatrix * view;
						gl_PointSize = max(${DOT.size} * uScale / -view.z, uMinPixels) * aSize;
						if (isOnOtherSide(position)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // off the screen
					}
				`,
				fragmentShader: /* glsl */ `
					uniform float uGalaxyBrightness;
					varying vec4 vLight;
					void main() {
						float d = length(gl_PointCoord - 0.5) * 2.0;
						float light = exp(-d * d * 9.0) + exp(-d * d * 3.0) * 0.35;
						gl_FragColor = vec4(vLight.rgb, vLight.a * light * (1.0 - smoothstep(0.8, 1.0, d)) * uGalaxyBrightness);
					}
				`,
				transparent: true,
				depthWrite: false,
				blending: AdditiveBlending,
			}),
		);

		for (const object of [this.tails, this.dots]) {
			object.frustumCulled = false; // they move all the time
			this.group.add(...bothSides(object));
		}
	}

	/**
	 * Puts the sparks where they are now.
	 * @param placeOf where a note is right now, or null if it isn't there.
	 * @param lit whether something is pointed out, and whether it's one of this spark's two notes.
	 * @param blue whether a spark belongs to the project.
	 * @param scale screen pixels per galaxy unit, one unit away from the camera.
	 */
	update(
		sparks: readonly Spark[],
		placeOf: (note: number) => Point | null,
		lit: (spark: Spark) => boolean,
		blue: (spark: Spark) => boolean,
		scale: number,
		pixelRatio: number,
	): void {
		const tailPlaces = attribute(this.tails, 'position');
		const tailStrengths = attribute(this.tails, 'aStrength');
		const dotPlaces = attribute(this.dots, 'position');
		const dotStrengths = attribute(this.dots, 'aStrength');
		const dotSizes = attribute(this.dots, 'aSize');
		const tailTints = attribute(this.tails, 'aTint');
		const dotTints = attribute(this.dots, 'aTint');
		let shown = 0;

		for (const spark of sparks) {
			if (spark.delay) continue; // it hasn't set off yet
			const from = placeOf(spark.from);
			const to = placeOf(spark.to);
			if (!from || !to) continue;
			const strength = spark.sent ? STRENGTH.sent : lit(spark) ? STRENGTH.normal : STRENGTH.dimmed;
			const tint = blue(spark) ? 1 : 0;
			const head = Math.min(1, spark.progress);
			const end = Math.max(0, spark.progress - SPARKS.tail);

			// The tail: brightest at the dot, fading to nothing at its end.
			let before = arcPoint(from, to, end);
			for (let i = 0; i < TAIL_PIECES; i++) {
				const after = arcPoint(from, to, end + ((head - end) * (i + 1)) / TAIL_PIECES);
				const at = (shown * TAIL_PIECES + i) * 2;
				tailPlaces.setXYZ(at, ...before);
				tailPlaces.setXYZ(at + 1, ...after);
				tailStrengths.setX(at, strength * 0.7 * (i / TAIL_PIECES) ** 1.6);
				tailStrengths.setX(at + 1, strength * 0.7 * ((i + 1) / TAIL_PIECES) ** 1.6);
				tailTints.setX(at, tint);
				tailTints.setX(at + 1, tint);
				before = after;
			}

			// The dot: fades in as it leaves, and lights up its star for a moment as it arrives.
			const arrived = Math.max(0, spark.progress - 1) / SPARKS.tail;
			const leaving = Math.min(1, spark.progress / 0.08);
			dotPlaces.setXYZ(shown, ...before);
			dotTints.setX(shown, tint);
			dotSizes.setX(shown, (spark.sent ? SENT_SIZE : 1) * (1 + 1.6 * Math.sin(Math.PI * Math.min(1, arrived * 1.4))));
			dotStrengths.setX(shown, strength * 1.3 * leaving * (1 - arrived) ** 2);
			shown++;
		}

		const changed = [tailPlaces, tailStrengths, tailTints, dotPlaces, dotStrengths, dotSizes, dotTints];
		for (const values of changed) values.needsUpdate = true;
		this.tails.geometry.setDrawRange(0, shown * TAIL_PIECES * 2);
		this.dots.geometry.setDrawRange(0, shown);
		this.dots.material.uniforms.uScale!.value = scale;
		this.dots.material.uniforms.uMinPixels!.value = DOT.minPixels * pixelRatio;
	}

	dispose(): void {
		for (const { geometry, material } of [this.tails, this.dots]) {
			geometry.dispose();
			material.dispose();
		}
	}
}

/** Adds room for numbers that change every frame. */
function addAttribute(geometry: BufferGeometry, name: string, count: number, each: number): void {
	geometry.setAttribute(name, new Float32BufferAttribute(count * each, each).setUsage(DynamicDrawUsage));
}

function attribute(object: { geometry: BufferGeometry }, name: string): BufferAttribute {
	return object.geometry.getAttribute(name) as BufferAttribute;
}
