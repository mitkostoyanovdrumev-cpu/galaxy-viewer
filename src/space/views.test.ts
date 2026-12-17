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
	assert.deepEqual(cameraFor('tilted', 150, 1.6), START_VIEW);
});

test('top-down looks from above, far enough to see the whole galaxy', () => {
	for (const aspect of [1.6, 0.8]) {
		const view = cameraFor('top-down', 150, aspect);
		assert.equal(view.polar, LIMITS.minPolar);
		const halfHeight = view.radius * Math.tan((25 * Math.PI) / 180);
		assert.ok(Math.min(halfHeight, halfHeight * aspect) >= 150, `does not fit at ${aspect}`);
		assert.ok(view.radius <= LIMITS.maxRadius);
	}
});

test('what goes round outside the galaxy always fits: from above, and all the way to the side', () => {
	for (const aspect of [2.2, 1.6, 1]) {
		const halfHeight = Math.tan((25 * Math.PI) / 180);
		const top = cameraFor('top-down', 270, aspect, 340);
		assert.ok(340 / top.radius < halfHeight * Math.min(0.88, aspect), `top-down does not fit at ${aspect}`);
		const { radius } = cameraFor('tilted', 270, aspect, 340);
		assert.ok(340 / Math.sqrt(radius ** 2 - 340 ** 2) < halfHeight * aspect, `tilted does not fit at ${aspect}`);
		assert.ok(radius >= cameraFor('tilted', 270, aspect).radius);
	}
});

test('side looks almost along the disc', () => {
	const { polar } = cameraFor('side', 150, 1.6);
	assert.ok(polar > 1.4 && polar < Math.PI / 2);
});

test('tilted and side move back for a very big galaxy or a narrow tab', () => {
	for (const name of ['tilted', 'side'] as const) {
		const normal = cameraFor(name, 150, 1.6).radius;
		assert.ok(cameraFor(name, 230, 1.6).radius > normal * 1.1);
		assert.ok(cameraFor(name, 150, 0.8).radius > normal * 1.5);
		assert.ok(cameraFor(name, 230, 0.2).radius <= LIMITS.maxRadius);
		assert.equal(cameraFor(name, 30, 1.6).radius, normal);
	}
});
