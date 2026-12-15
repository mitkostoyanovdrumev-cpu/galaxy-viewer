import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, START_VIEW } from './camera-rig';
import { cameraFor, nextView } from './views';

test('O goes tilted, top-down, side and round again', () => {
	assert.equal(nextView('tilted'), 'top-down');
	assert.equal(nextView('top-down'), 'side');
	assert.equal(nextView('side'), 'tilted');
});

test('tilted is the start view', () => {
	assert.deepEqual(cameraFor('tilted', 116, 1.6), START_VIEW);
});

test('top-down looks from above, far enough to see the whole galaxy', () => {
	for (const aspect of [1.6, 0.8]) {
		const view = cameraFor('top-down', 116, aspect);
		assert.equal(view.polar, LIMITS.minPolar);
		const halfHeight = view.radius * Math.tan((25 * Math.PI) / 180);
		assert.ok(Math.min(halfHeight, halfHeight * aspect) >= 116, `does not fit at ${aspect}`);
		assert.ok(view.radius <= LIMITS.maxRadius);
	}
});

test('side looks almost along the disc', () => {
	const { polar } = cameraFor('side', 116, 1.6);
	assert.ok(polar > 1.4 && polar < Math.PI / 2);
});

test('tilted and side move back for a very big galaxy or a narrow tab', () => {
	for (const name of ['tilted', 'side'] as const) {
		const normal = cameraFor(name, 116, 1.6).radius;
		assert.ok(cameraFor(name, 140, 1.6).radius > normal * 1.1);
		assert.ok(cameraFor(name, 116, 0.8).radius > normal * 1.5);
		assert.ok(cameraFor(name, 140, 0.2).radius <= LIMITS.maxRadius);
		assert.equal(cameraFor(name, 30, 1.6).radius, normal);
	}
});
