/**
 * The dust belt: thousands of tiny particles in a band between the inner and
 * outer orbits, like an asteroid belt. Plain numbers with no Three.js parts,
 * so they can be tested on their own.
 */
import { LAYOUT, orbitSpeed } from './layout';
import { seededRandom } from '../space/starfield';

export const DUST = {
	/** Particles for an empty vault, extra particles per note, and the most there can be. */
	minParticles: 3000,
	perNote: 80,
	maxParticles: 20000,
	/** How far a particle may sit above or below the disc, in the middle of the belt. */
	thickness: 1.4,
	/** Particle size in galaxy units, and brightness (0 to 1). */
	minSize: 0.25,
	maxSize: 0.7,
	minBrightness: 0.28,
	maxBrightness: 0.9,
} as const;

export interface DustData {
	/** For each particle: distance from the center, angle at time 0, height above the disc. */
	radius: Float32Array;
	angle: Float32Array;
	height: Float32Array;
	/** How fast it goes round, in radians per second. */
	speed: Float32Array;
	size: Float32Array;
	brightness: Float32Array;
}

/** How many particles the belt gets for a vault with this many notes. */
export function dustCount(notes: number): number {
	return Math.min(DUST.maxParticles, DUST.minParticles + DUST.perNote * notes);
}

/**
 * Makes the belt's particles. The same belt always gives the same dust.
 * @param share how much of the dust to make, from 0 to 1.
 */
export function makeDust(belt: { inner: number; outer: number }, notes: number, share = 1): DustData {
	const count = Math.round(dustCount(notes) * share);
	const random = seededRandom(2);
	const data: DustData = {
		radius: new Float32Array(count),
		angle: new Float32Array(count),
		height: new Float32Array(count),
		speed: new Float32Array(count),
		size: new Float32Array(count),
		brightness: new Float32Array(count),
	};
	// In a galaxy that was shrunk to fit, the belt is narrower and needs smaller specks.
	const scale = Math.min(1, (belt.outer - belt.inner) / LAYOUT.beltWidth);
	const middle = (belt.inner + belt.outer) / 2;
	const halfWidth = (belt.outer - belt.inner) / 2;

	for (let i = 0; i < count; i++) {
		// Averaging three random numbers bunches the particles towards the middle of the band.
		const across = (random() + random() + random()) / 1.5 - 1; // -1 to 1, mostly near 0
		const radius = middle + across * halfWidth;
		data.radius[i] = radius;
		data.angle[i] = random() * 2 * Math.PI;
		// Thickest in the middle of the band, thinning towards its edges.
		data.height[i] = (random() * 2 - 1) * DUST.thickness * (1 - Math.abs(across) * 0.7);
		data.speed[i] = orbitSpeed(radius);
		data.size[i] = (DUST.minSize + (DUST.maxSize - DUST.minSize) * random() ** 3) * scale;
		data.brightness[i] = DUST.minBrightness + (DUST.maxBrightness - DUST.minBrightness) * random() ** 1.5;
	}
	return data;
}
