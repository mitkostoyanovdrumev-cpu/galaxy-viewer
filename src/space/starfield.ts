/**
 * The distant background stars: where they are, how big and how bright.
 * Plain numbers with no Three.js parts, so they can be tested on their own.
 */

export const STARFIELD = {
	count: 2500,
	/** The stars sit in a thick shell this far from the center, well beyond the camera. */
	minRadius: 600,
	maxRadius: 2000,
	/** Size on screen, in pixels (before the soft edge fades out). */
	minSize: 2,
	maxSize: 5,
	/** 0 is invisible, 1 is pure white. */
	minBrightness: 0.35,
	maxBrightness: 1,
} as const;

export interface StarfieldData {
	/** x, y, z for each star, one after the other. */
	positions: Float32Array;
	sizes: Float32Array;
	brightness: Float32Array;
}

/** Makes the star field. The same seed always gives the same sky. */
export function makeStarfield(seed = 1): StarfieldData {
	const random = seededRandom(seed);
	const { count, minRadius, maxRadius, minSize, maxSize, minBrightness, maxBrightness } =
		STARFIELD;
	const positions = new Float32Array(count * 3);
	const sizes = new Float32Array(count);
	const brightness = new Float32Array(count);

	for (let i = 0; i < count; i++) {
		// A random direction, evenly spread over the whole sky.
		const up = 2 * random() - 1;
		const around = 2 * Math.PI * random();
		const flat = Math.sqrt(1 - up * up);
		const distance = minRadius + (maxRadius - minRadius) * random();
		positions[i * 3] = distance * flat * Math.cos(around);
		positions[i * 3 + 1] = distance * up;
		positions[i * 3 + 2] = distance * flat * Math.sin(around);

		// Raising to a power keeps most stars small and dim, with a few bigger, brighter ones.
		sizes[i] = minSize + (maxSize - minSize) * random() ** 4;
		brightness[i] = minBrightness + (maxBrightness - minBrightness) * random() ** 2;
	}

	return { positions, sizes, brightness };
}

/** A small random number generator (mulberry32) that repeats for the same seed. */
export function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
