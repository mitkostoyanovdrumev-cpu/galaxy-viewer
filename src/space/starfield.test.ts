import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStarfield, STARFIELD } from './starfield';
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
	assert.ok(STARFIELD.minRadius > LIMITS.maxRadius * 1.2);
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

test('the same seed always gives the same sky; another seed gives another', () => {
	assert.deepEqual(makeStarfield(7).positions, makeStarfield(7).positions);
	assert.notDeepEqual(makeStarfield(7).positions, makeStarfield(8).positions);
});
