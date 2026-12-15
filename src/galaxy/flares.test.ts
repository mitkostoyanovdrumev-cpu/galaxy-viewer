import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLARES, flareAt } from './flares';

const DISC = { inner: 2.45, outer: 12 };

test('flares light up and fade smoothly, without jumps', () => {
	for (let slot = 0; slot < FLARES.slots; slot++) {
		let before = flareAt(0, slot, DISC).strength;
		let brightest = 0;
		for (let t = 0; t < 200; t += 1 / 60) {
			const { strength } = flareAt(t, slot, DISC);
			assert.ok(strength >= 0 && strength <= 1);
			assert.ok(Math.abs(strength - before) < 0.06, `jumps from ${before} to ${strength} at ${t}`);
			brightest = Math.max(brightest, strength);
			before = strength;
		}
		assert.ok(brightest > 0.8);
	}
});

test('flares are in the disc, each time somewhere else', () => {
	const places = new Set<string>();
	for (let t = 0; t < 300; t += 1) {
		const { radius, strength, start } = flareAt(t, 0, DISC);
		assert.ok(radius > DISC.inner && radius < DISC.outer);
		if (strength > 0) places.add(`${radius.toFixed(3)} ${start.toFixed(3)}`);
	}
	assert.ok(places.size > 10);
});

test('the disc is quiet some of the time', () => {
	let quiet = 0;
	for (let t = 0; t < 300; t += 0.5) {
		const total = Array.from({ length: FLARES.slots }, (_, slot) => flareAt(t, slot, DISC).strength);
		if (Math.max(...total) < 0.05) quiet++;
	}
	assert.ok(quiet > 30, `only quiet ${quiet} of 600 times`);
});
