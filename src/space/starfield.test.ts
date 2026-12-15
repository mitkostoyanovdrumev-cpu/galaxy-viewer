import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAND, makeDistantGalaxies, makeStarfield, STARFIELD } from './starfield';
import { LAYOUT } from '../galaxy/layout';
import { LIMITS } from './camera-rig';

test('makes the right number of stars, each with a position, size and brightness', () => {
	const stars = makeStarfield();
	assert.equal(stars.positions.length, STARFIELD.count * 3);
	assert.equal(stars.sizes.length, STARFIELD.count);
	assert.equal(stars.brightness.length, STARFIELD.count);
});

test('every star is far away, in a shell around the center', () => {
	const { positions } = makeStarfield();
	for (let i = 0; i < positions.length; i += 3) {
		const distance = Math.hypot(positions[i]!, positions[i + 1]!, positions[i + 2]!);
		assert.ok(distance >= STARFIELD.minRadius - 1e-3 && distance <= STARFIELD.maxRadius + 1e-3);
	}
});

test('the camera can never fly into the stars', () => {
	// It can be this far from a star at the very edge of the galaxy.
	assert.ok(STARFIELD.minRadius > (LIMITS.maxRadius + LAYOUT.maxRadius) * 1.2);
});

test('stars are spread over the whole sky', () => {
	const { positions } = makeStarfield();
	for (let axis = 0; axis < 3; axis++) {
		let positive = 0;
		for (let i = axis; i < positions.length; i += 3) if (positions[i]! > 0) positive++;
		const share = positive / STARFIELD.count;
		assert.ok(share > 0.45 && share < 0.55, `axis ${axis}: ${share} of stars on one side`);
	}
});

test('sizes and brightness stay in range, and most stars are tiny', () => {
	const { sizes, brightness } = makeStarfield();
	// The values are stored as 32-bit floats, which round slightly (0.35 → 0.3499999…).
	const inRange = (value: number, min: number, max: number) =>
		value >= min - 1e-6 && value <= max + 1e-6;
	for (const size of sizes) assert.ok(inRange(size, STARFIELD.minSize, STARFIELD.maxSize));
	for (const b of brightness) assert.ok(inRange(b, STARFIELD.minBrightness, STARFIELD.maxBrightness));
	const middle = (STARFIELD.minSize + STARFIELD.maxSize) / 2;
	const small = [...sizes].filter((size) => size < middle).length;
	assert.ok(small > STARFIELD.count * 0.75, `only ${small} small stars`);
});

test('more stars lie along the Milky Way than anywhere else', () => {
	const { positions } = makeStarfield();
	let near = 0;
	for (let i = 0; i < positions.length; i += 3) {
		const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
		const away = (x * BAND.pole[0] + y * BAND.pole[1] + z * BAND.pole[2]) / Math.hypot(x, y, z);
		if (Math.abs(away) < 0.2) near++;
	}
	// Spread evenly, a fifth of all stars would be this close to it.
	const share = near / STARFIELD.count;
	assert.ok(share > 0.35 && share < 0.65, `${share} of the stars are in the band`);
});

test('stars have real star colours: mostly near white, some bluer, some more orange', () => {
	const { colors } = makeStarfield();
	let blue = 0;
	let orange = 0;
	for (let i = 0; i < colors.length; i += 3) {
		const [r, g, b] = [colors[i]!, colors[i + 1]!, colors[i + 2]!];
		assert.ok(Math.min(r, g, b) > 0.5 && Math.max(r, g, b) <= 1, 'no garish colours');
		if (b > r + 0.1) blue++;
		if (r > b + 0.1) orange++;
	}
	assert.ok(blue > STARFIELD.count * 0.1 && orange > STARFIELD.count * 0.1);
});

test('there are a few distant galaxies, far away, small and seen from all angles', () => {
	const galaxies = makeDistantGalaxies();
	assert.ok(galaxies.sizes.length >= 10 && galaxies.sizes.length <= 60);
	for (const squash of galaxies.squash) assert.ok(squash >= 0.2 && squash <= 1);
	assert.deepEqual(makeDistantGalaxies(), makeDistantGalaxies());
});

test('the same seed always gives the same sky; another seed gives another', () => {
	assert.deepEqual(makeStarfield(7).positions, makeStarfield(7).positions);
	assert.notDeepEqual(makeStarfield(7).positions, makeStarfield(8).positions);
});
