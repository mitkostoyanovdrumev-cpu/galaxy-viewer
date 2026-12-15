/**
 * The distant background stars: where they are, how big and how bright.
 * Plain numbers with no Three.js parts, so they can be tested on their own.
 */

export const STARFIELD = {
	count: 9000,
	/** The stars sit in a thick shell this far from the center, well beyond the camera. */
	minRadius: 1350,
	maxRadius: 3000,
	/** Size on screen, in pixels (before the soft edge fades out). */
	minSize: 1.9,
	maxSize: 6,
	/** 0 is invisible, 1 is pure white. */
	minBrightness: 0.3,
	maxBrightness: 1,
} as const;

/** The Milky Way: a band of faint stars and clouds right round the sky. */
export const BAND = {
	/** The direction straight away from the band. Turned so that the band passes behind the galaxy in the start view. */
	pole: [-0.477, 0.879, 0.007] as const,
	/** How many of the stars are in the band, and how wide it is. */
	share: 0.42,
	width: 0.13,
};

export interface StarfieldData {
	/** x, y, z for each star, one after the other. */
	positions: Float32Array;
	sizes: Float32Array;
	brightness: Float32Array;
	/** Red, green and blue for each star, from 0 to 1. */
	colors: Float32Array;
}

/** Makes the star field. The same seed always gives the same sky. */
export function makeStarfield(seed = 1): StarfieldData {
	const random = seededRandom(seed);
	const { count, minRadius, maxRadius, minSize, maxSize, minBrightness, maxBrightness } =
		STARFIELD;
	const positions = new Float32Array(count * 3);
	const sizes = new Float32Array(count);
	const brightness = new Float32Array(count);
	const colors = new Float32Array(count * 3);

	for (let i = 0; i < count; i++) {
		const inBand = random() < BAND.share;
		const distance = minRadius + (maxRadius - minRadius) * random();
		const direction = inBand ? bandDirection(random) : anyDirection(random);
		direction.forEach((v, axis) => (positions[i * 3 + axis] = v * distance));

		// Raising to a power keeps most stars small and dim, with a few bigger, brighter ones.
		// The band is far away, so its stars are fainter still.
		sizes[i] = minSize + (maxSize - minSize) * random() ** (inBand ? 12 : 7);
		brightness[i] = minBrightness + (maxBrightness - minBrightness) * random() ** (inBand ? 4 : 2);
		colors.set(starColor(random()), i * 3);
	}

	return { positions, sizes, brightness, colors };
}

/** Other galaxies, so far away that they are only small smudges. */
export interface DistantGalaxies {
	positions: Float32Array;
	/** Length on screen in pixels, how round it looks (1 is a circle), and which way it's turned, in radians. */
	sizes: Float32Array;
	squash: Float32Array;
	angles: Float32Array;
	colors: Float32Array;
}

export function makeDistantGalaxies(): DistantGalaxies {
	const random = seededRandom(5);
	const count = 34;
	const data: DistantGalaxies = {
		positions: new Float32Array(count * 3),
		sizes: new Float32Array(count),
		squash: new Float32Array(count),
		angles: new Float32Array(count),
		colors: new Float32Array(count * 3),
	};
	for (let i = 0; i < count; i++) {
		anyDirection(random).forEach((v, axis) => (data.positions[i * 3 + axis] = v * STARFIELD.maxRadius));
		data.sizes[i] = 9 + 26 * random() ** 3;
		data.squash[i] = 0.25 + 0.7 * random();
		data.angles[i] = Math.PI * random();
		data.colors.set(starColor(0.1 + 0.8 * random()), i * 3);
	}
	return data;
}

type Direction = [number, number, number];

/** A random direction, evenly spread over the whole sky. */
function anyDirection(random: () => number): Direction {
	const up = 2 * random() - 1;
	const around = 2 * Math.PI * random();
	const flat = Math.sqrt(1 - up * up);
	return [flat * Math.cos(around), up, flat * Math.sin(around)];
}

/** A random direction close to the Milky Way: any direction, flattened towards the band. */
function bandDirection(random: () => number): Direction {
	const direction = anyDirection(random);
	const { pole } = BAND;
	const away = direction[0] * pole[0] + direction[1] * pole[1] + direction[2] * pole[2];
	// Bunched around 0 (right in the band), thinning out on both sides.
	const target = ((random() + random() + random()) / 1.5 - 1) * BAND.width * 2;
	const flattened = direction.map((v, axis) => v + pole[axis]! * (target - away)) as Direction;
	const length = Math.hypot(...flattened) || 1;
	return flattened.map((v) => v / length) as Direction;
}

/** A star's colour from its temperature: 0 is a cool orange star, 0.5 is white, 1 is a hot blue one. */
function starColor(temperature: number): Direction {
	const blend = (a: Direction, b: Direction, t: number) => a.map((v, i) => v + (b[i]! - v) * t) as Direction;
	const orange: Direction = [1, 0.78, 0.56];
	const white: Direction = [1, 0.98, 0.96];
	const blue: Direction = [0.68, 0.8, 1];
	return temperature < 0.5
		? blend(orange, white, Math.sqrt(temperature * 2))
		: blend(white, blue, (temperature * 2 - 1) ** 2);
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
