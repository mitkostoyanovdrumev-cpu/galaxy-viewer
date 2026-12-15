import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DUST, dustCount, makeDust } from './dust';
import { LAYOUT, orbitSpeed } from './layout';

const BELT = { inner: 58, outer: 78 };

test('more notes give more dust, within limits', () => {
	assert.equal(dustCount(0), DUST.minParticles);
	assert.ok(dustCount(104) > dustCount(50));
	assert.equal(dustCount(1_000_000), DUST.maxParticles);
});

test('every particle is inside the belt, close to the disc', () => {
	const dust = makeDust(BELT, 104);
	assert.equal(dust.radius.length, dustCount(104));
	for (let i = 0; i < dust.radius.length; i++) {
		assert.ok(dust.radius[i]! >= BELT.inner - 1e-3 && dust.radius[i]! <= BELT.outer + 1e-3);
		assert.ok(Math.abs(dust.height[i]!) <= DUST.thickness + 1e-3);
	}
});

test('the belt is densest in the middle', () => {
	const dust = makeDust(BELT, 104);
	const width = BELT.outer - BELT.inner;
	let middle = 0;
	let edges = 0;
	for (const r of dust.radius) {
		const t = (r - BELT.inner) / width;
		if (t > 0.4 && t < 0.6) middle++;
		if (t < 0.1 || t > 0.9) edges++;
	}
	assert.ok(middle > edges * 1.5, `middle ${middle}, edges ${edges}`);
});

test('each particle goes round at the speed for its distance', () => {
	const dust = makeDust(BELT, 104);
	for (let i = 0; i < 50; i++) {
		assert.ok(Math.abs(dust.speed[i]! - orbitSpeed(dust.radius[i]!)) < 1e-6);
	}
});

test('the same belt always gives the same dust', () => {
	assert.deepEqual(makeDust(BELT, 104), makeDust(BELT, 104));
});

test('in a narrower belt the specks are smaller, so it does not turn solid white', () => {
	const average = (values: Float32Array) => values.reduce((a, b) => a + b, 0) / values.length;
	const wide = average(makeDust({ inner: 60, outer: 60 + LAYOUT.beltWidth }, 104).size);
	const narrow = average(makeDust({ inner: 60, outer: 60 + LAYOUT.beltWidth / 2 }, 104).size);
	assert.ok(Math.abs(narrow / wide - 0.5) < 0.01);
});
