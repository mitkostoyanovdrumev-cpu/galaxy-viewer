/**
 * The flares in the black hole's disc: a spot lights up, is stretched into a
 * streak as it is carried round, and fades. Plain math with no Three.js parts,
 * so it can be tested on its own.
 */
import { seededRandom } from '../space/starfield';

export const FLARES = {
	/** How many there can be at the same time. */
	slots: 2,
	/** Seconds from one flare to the next in the same slot, and how long each one lasts. */
	every: 13,
	lasts: 7,
};

export interface Flare {
	/** Distance from the hole, in hole sizes. */
	radius: number;
	/** Where in the disc it lit up, in radians, and how long ago, in seconds. */
	start: number;
	age: number;
	/** 0 is not there, 1 is at its brightest. */
	strength: number;
}

/** The flare in a slot at a given time. The same time always gives the same flare. */
export function flareAt(seconds: number, slot: number, disc: { inner: number; outer: number }): Flare {
	const time = seconds / FLARES.every + slot / FLARES.slots + 0.2;
	const turn = Math.floor(time);
	const age = (time - turn) * FLARES.every;
	const random = seededRandom(turn * 31 + slot * 1009 + 7);
	// Most flares happen in the hot inner half.
	const radius = disc.inner * 1.15 + (disc.outer * 0.6 - disc.inner * 1.15) * random();
	const start = random() * 2 * Math.PI;
	// Up quickly, down slowly.
	const t = Math.min(1, age / FLARES.lasts);
	const strength = smooth(t / 0.2) * (1 - smooth((t - 0.2) / 0.8));
	return { radius, start, age, strength };
}

function smooth(t: number): number {
	const x = Math.min(1, Math.max(0, t));
	return x * x * (3 - 2 * x);
}
