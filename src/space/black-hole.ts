/**
 * The center of the galaxy: a black hole with a glowing disc, like TON 618.
 *
 * Nothing here is a picture. For every pixel, the shader (in
 * black-hole-shader.ts) sends out a ray of light and follows it as the hole's
 * gravity bends it, adding up the glow of the disc wherever the ray crosses
 * it. That is why you see the far side of the disc arch over the top and under
 * the bottom, from any angle.
 *
 * The disc lies exactly flat with the galaxy. If it leaned even a little, its
 * arches would flip over at another moment than the galaxy does when you turn
 * the camera, which looks like the hole is tilting by itself.
 *
 * Distances in the shader are in "hole sizes": 1 is the radius of the hole
 * itself (its event horizon).
 */
import {
	BackSide,
	CustomBlending,
	Group,
	Matrix4,
	Mesh,
	OneFactor,
	OneMinusSrcAlphaFactor,
	ShaderMaterial,
	SphereGeometry,
	Vector3,
	Vector4,
	type IUniform,
	type PerspectiveCamera,
} from 'three';
import { FLARES, flareAt } from '../galaxy/flares';
import { LAYOUT } from '../galaxy/layout';
import type { Quality } from '../settings';
import { HOLE_VERTEX, holeFragment } from './black-hole-shader';
import { Embers } from './embers';

/** The disc's inner and outer edge, and how far away light starts to bend, in hole sizes. */
const DISC = { inner: 2.45, outer: 12 };
const REACH = 15;

/** Light that passes closer than this falls in, so this is how big the dark shadow looks, in hole sizes. */
const SHADOW = 2.6;

/** The size of the hole in galaxy units, in a galaxy that wasn't shrunk to fit. */
const UNIT = LAYOUT.holeRadius / DISC.outer;

/**
 * How fast the disc turns at a distance of 1, in radians per second. It
 * follows the same law as planets: the closer in, the faster. It starts from
 * the speed of the galaxy's innermost orbit, but a bit quicker, so that you
 * can see the gas flow.
 */
const SPIN = 1.7 * ((2 * Math.PI) / LAYOUT.innerLapSeconds) * (LAYOUT.firstOrbit / UNIT) ** 1.5;

/** How long a flare's streak gets, in radians: it starts short and is drawn out as it goes round. */
const STREAK = { shortest: 0.12, perSecond: 0.16 };

/** How precisely light rays are followed: more, smaller steps look smoother but take longer. */
const PRECISION: Record<Quality, { steps: number; stepSize: number; smoke: boolean; embers: number }> = {
	high: { steps: 110, stepSize: 0.1, smoke: true, embers: 420 },
	low: { steps: 64, stepSize: 0.17, smoke: false, embers: 160 },
};

export class BlackHole {
	/** The hole with its disc, and the embers falling in. */
	readonly group = new Group();
	private readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
	private readonly embers: Embers;
	/** How big the dark shadow is, in galaxy units. */
	readonly shadowRadius: number;
	/** How far the bright part reaches above and below the center in the start view, in galaxy units. */
	readonly visibleRadius: number;
	private readonly toHole = new Matrix4();

	/** @param scale how much the galaxy was shrunk to fit. */
	constructor(scale: number, quality: Quality, brightness: IUniform<number>) {
		const { steps, stepSize, smoke, embers } = PRECISION[quality];
		const unit = UNIT * scale;
		const material = new ShaderMaterial({
			defines: { STEPS: steps, STEP_SIZE: stepSize.toFixed(3), ...(smoke ? { SMOKE: '' } : {}) },
			uniforms: {
				uEye: { value: new Vector3() },
				uTime: { value: 0 },
				uDim: { value: 1 },
				uGalaxyBrightness: brightness,
				uFlares: { value: Array.from({ length: FLARES.slots }, () => new Vector4(1, 0, 0, 1)) },
			},
			vertexShader: HOLE_VERTEX,
			fragmentShader: holeFragment({ ...DISC, reach: REACH, shadow: SHADOW, spin: SPIN }),
			side: BackSide, // so it's still there when the camera is close
			transparent: true,
			depthTest: false,
			depthWrite: false,
			// Adds its light to the sky, and hides the sky as much as its "cover" says.
			blending: CustomBlending,
			blendSrc: OneFactor,
			blendDst: OneMinusSrcAlphaFactor,
		});
		this.mesh = new Mesh(new SphereGeometry(REACH, 48, 32), material);
		this.embers = new Embers(embers, unit, SPIN, brightness);
		this.group.add(this.mesh, this.embers.points);
		this.group.scale.setScalar(unit);
		this.group.updateMatrixWorld();
		this.toHole.copy(this.group.matrixWorld).invert();
		this.shadowRadius = SHADOW * unit;
		this.visibleRadius = this.shadowRadius * 2.1;
	}

	/**
	 * @param seconds how long the disc has been turning.
	 * @param pixels screen pixels per galaxy unit, one unit away from the camera.
	 */
	update(seconds: number, camera: PerspectiveCamera, pixels: number, pixelRatio: number): void {
		const { uniforms } = this.mesh.material;
		uniforms.uTime!.value = seconds;
		(uniforms.uEye!.value as Vector3).copy(camera.position).applyMatrix4(this.toHole);
		(uniforms.uFlares!.value as Vector4[]).forEach((value, slot) => {
			const { radius, start, age, strength } = flareAt(seconds, slot, DISC);
			const angle = start + SPIN * radius ** -1.5 * age;
			value.set(radius, angle % (2 * Math.PI), strength, STREAK.shortest + STREAK.perSecond * age);
		});
		this.embers.update(seconds, pixels, pixelRatio);
	}

	/** Dims the hole while a search is looking for something else. */
	set dim(value: number) {
		this.mesh.material.uniforms.uDim!.value = value;
		this.embers.dim = value;
	}

	dispose(): void {
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
		this.embers.dispose();
	}
}

/**
 * For the shaders of everything around the hole: how much of a point you can
 * see, from 0 (it is behind the dark shadow or the bright ring around it) to 1. Needs uCameraPosition.
 */
export const BEHIND_HOLE = /* glsl */ `
	uniform float uShadowRadius;  // 0 if there is no hole
	float seenPastHole(vec3 place) {
		vec3 way = place - uCameraPosition;
		float distance = length(way);
		float closest = dot(-uCameraPosition, way) / distance;
		if (uShadowRadius <= 0.0 || closest > distance || closest < 0.0) return 1.0;
		float miss = length(uCameraPosition + way / distance * closest);
		return smoothstep(uShadowRadius * 1.85, uShadowRadius * 2.1, miss);
	}
`;
