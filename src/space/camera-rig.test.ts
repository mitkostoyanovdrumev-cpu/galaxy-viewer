import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CameraRig, START_VIEW, LIMITS } from './camera-rig';

const FRAME = 1 / 60;

/** Runs the rig for a number of seconds at 60 frames a second. */
function run(rig: CameraRig, seconds: number): void {
	for (let t = 0; t < seconds; t += FRAME) rig.update(FRAME);
}

function near(actual: number, expected: number, epsilon = 1e-3): void {
	assert.ok(Math.abs(actual - expected) < epsilon, `${actual} is not close to ${expected}`);
}

test('starts at the start view', () => {
	const rig = new CameraRig();
	assert.deepEqual(rig.view, START_VIEW);
});

test('position is on a sphere around the center, y pointing up', () => {
	const rig = new CameraRig();
	const [x, y, z] = rig.position();
	const { radius, polar, azimuth } = START_VIEW;
	near(x, radius * Math.sin(polar) * Math.sin(azimuth));
	near(y, radius * Math.cos(polar));
	near(z, radius * Math.sin(polar) * Math.cos(azimuth));
	near(Math.hypot(x, y, z), radius);
});

test('dragging turns the camera smoothly, not in one jump', () => {
	const rig = new CameraRig();
	rig.drag(100, 0);
	rig.update(FRAME);
	const afterOneFrame = START_VIEW.azimuth - rig.view.azimuth;
	run(rig, 3);
	const total = START_VIEW.azimuth - rig.view.azimuth;
	assert.ok(afterOneFrame > 0, 'dragging right should turn the camera');
	assert.ok(afterOneFrame < total * 0.5, 'the first frame should only do part of the turn');
	near(total, 100 * LIMITS.rotatePerPixel);
});

test('dragging up and down never flips the camera over the top or bottom', () => {
	const rig = new CameraRig();
	rig.drag(0, 100000);
	run(rig, 3);
	near(rig.view.polar, LIMITS.minPolar);
	rig.drag(0, -100000);
	run(rig, 3);
	near(rig.view.polar, LIMITS.maxPolar);
});

test('the wheel zooms smoothly and stays within limits', () => {
	const rig = new CameraRig();
	rig.zoom(-100);
	rig.update(FRAME);
	const afterOneFrame = rig.view.radius;
	run(rig, 3);
	assert.ok(rig.view.radius < START_VIEW.radius, 'wheel up should zoom in');
	assert.ok(afterOneFrame > rig.view.radius, 'zoom should ease in over several frames');

	rig.zoom(-1e6);
	run(rig, 5);
	near(rig.view.radius, LIMITS.minRadiusAtCenter);
	rig.zoom(1e6);
	run(rig, 5);
	near(rig.view.radius, LIMITS.maxRadius);
});

test('reset glides back to the start view', () => {
	const rig = new CameraRig();
	rig.drag(300, 120);
	rig.zoom(400);
	run(rig, 2);
	rig.reset();
	rig.update(FRAME);
	assert.notDeepEqual(rig.view, START_VIEW, 'reset should glide, not jump');
	run(rig, 3);
	near(rig.view.radius, START_VIEW.radius);
	near(rig.view.polar, START_VIEW.polar);
	near(rig.view.azimuth, START_VIEW.azimuth);
});

test('reset takes the short way round', () => {
	const rig = new CameraRig();
	// Turn almost a full circle: the short way back is a small turn forward.
	rig.drag(-(2 * Math.PI - 0.2) / LIMITS.rotatePerPixel, 0);
	run(rig, 4);
	rig.reset();
	let biggestTurn = 0;
	for (let t = 0; t < 3; t += FRAME) {
		const before = rig.view.azimuth;
		rig.update(FRAME);
		biggestTurn = Math.max(biggestTurn, Math.abs(rig.view.azimuth - before));
	}
	const offBy = Math.abs(Math.atan2(Math.sin(rig.view.azimuth), Math.cos(rig.view.azimuth)));
	near(offBy, 0);
	assert.ok(biggestTurn < 0.05, `turned ${biggestTurn} in one frame: went the long way`);
});

test('dragging during a reset stops the reset', () => {
	const rig = new CameraRig();
	rig.zoom(400);
	run(rig, 2);
	rig.reset();
	run(rig, 0.1);
	rig.drag(50, 0);
	run(rig, 3);
	assert.ok(Math.abs(rig.view.radius - START_VIEW.radius) > 1, 'reset should have stopped');
});

test('isMoving is false once the camera has settled', () => {
	const rig = new CameraRig();
	assert.equal(rig.isMoving(), false);
	rig.drag(40, 0);
	assert.equal(rig.isMoving(), true);
	run(rig, 3);
	assert.equal(rig.isMoving(), false);
});

test('flying to a star ends up looking at it from close by', () => {
	const rig = new CameraRig();
	rig.flyTo([30, 1, 40], 45);
	rig.update(FRAME);
	assert.ok(Math.hypot(...rig.target) < 5, 'the flight should start gently, not jump');
	run(rig, 4);
	near(rig.target[0], 30);
	near(rig.target[1], 1);
	near(rig.target[2], 40);
	const [x, y, z] = rig.position();
	near(Math.hypot(x - 30, y - 1, z - 40), 45);
	// From the outside, so the rest of the galaxy is behind the star.
	assert.ok(Math.hypot(x, z) > Math.hypot(30, 40), 'the camera should be further out than the star');
	assert.equal(rig.isMoving(), false);
});

test('after flying to a star, dragging and zooming go around that star', () => {
	const rig = new CameraRig();
	rig.flyTo([30, 1, 40], 45);
	run(rig, 4);
	rig.drag(200, 50);
	run(rig, 3);
	const [x, y, z] = rig.position();
	near(Math.hypot(x - 30, y - 1, z - 40), 45);
});

test('reset after flying to a star looks at the center again', () => {
	const rig = new CameraRig();
	rig.flyTo([30, 1, 40], 45);
	run(rig, 4);
	rig.reset();
	run(rig, 4);
	near(Math.hypot(...rig.target), 0);
	near(rig.view.radius, START_VIEW.radius);
});

test('flying to the center keeps the direction you were looking from', () => {
	const rig = new CameraRig();
	rig.drag(100, 0);
	run(rig, 3);
	const azimuth = rig.view.azimuth;
	rig.flyTo([0, 0, 0], 45);
	run(rig, 4);
	near(rig.view.azimuth, azimuth);
});

test('flying between far stars rises on the way, to show where you are', () => {
	const rig = new CameraRig();
	rig.flyTo([100, 0, 0], 45);
	run(rig, 4);
	rig.flyTo([-100, 0, 0], 45, 3);
	run(rig, 1.5);
	assert.ok(rig.view.radius > 60, `only ${rig.view.radius} away halfway`);
	assert.equal(rig.isFlying, true);
	run(rig, 2);
	near(rig.view.radius, 45);
	assert.equal(rig.isFlying, false);
});

test('look from another view glides there, looking at the center', () => {
	const rig = new CameraRig();
	rig.flyTo([30, 1, 40], 45);
	run(rig, 4);
	rig.lookFrom({ radius: 300, polar: 0.05, azimuth: 0 });
	run(rig, 3);
	near(rig.view.radius, 300);
	near(rig.view.polar, 0.05);
	near(Math.hypot(...rig.target), 0);
});

test('jumping to a view gets there at once', () => {
	const rig = new CameraRig();
	rig.jumpTo({ radius: 300, polar: 1, azimuth: 2 });
	assert.deepEqual(rig.view, { radius: 300, polar: 1, azimuth: 2 });
	assert.equal(rig.isMoving(), false);
});

test('zooming in on the center stops outside the glare of the black hole; at a star you can get closer', () => {
	const rig = new CameraRig();
	rig.zoom(-1e6);
	run(rig, 5);
	near(rig.view.radius, LIMITS.minRadiusAtCenter);
	rig.flyTo([80, 0, 0], 45);
	run(rig, 4);
	rig.zoom(-1e6);
	run(rig, 5);
	near(rig.view.radius, LIMITS.minRadius);
});
