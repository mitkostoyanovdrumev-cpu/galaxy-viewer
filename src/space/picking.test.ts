import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickPoint, wasClick, type ScreenPoint } from './picking';

const point = (id: number, x: number, y: number, radius = 10, visible = true): ScreenPoint => ({
	id,
	x,
	y,
	radius,
	visible,
});

test('picks the point under the mouse', () => {
	assert.equal(pickPoint([point(1, 100, 100), point(2, 300, 300)], 104, 97), 1);
});

test('picks nothing when the mouse is away from every point', () => {
	assert.equal(pickPoint([point(1, 100, 100), point(2, 300, 300)], 200, 200), null);
});

test('when two points overlap the mouse, picks the closer one', () => {
	assert.equal(pickPoint([point(1, 100, 100, 20), point(2, 112, 100, 20)], 109, 100), 2);
});

test('a bigger point can be hovered from further away', () => {
	assert.equal(pickPoint([point(1, 100, 100, 30)], 125, 100), 1);
	assert.equal(pickPoint([point(1, 100, 100, 10)], 125, 100), null);
});

test('ignores points that are not visible (behind the camera)', () => {
	assert.equal(pickPoint([point(1, 100, 100, 10, false)], 100, 100), null);
});

test('the hovered point stays hovered until the mouse moves clearly away', () => {
	const points = [point(1, 100, 100, 10), point(2, 130, 100, 10)];
	// 15 px away: too far to start hovering, but close enough to keep hovering.
	assert.equal(pickPoint(points, 115, 100), null);
	assert.equal(pickPoint(points, 115, 100, 1), 1);
	// Over another point: that one wins.
	assert.equal(pickPoint(points, 129, 100, 1), 2);
	// Far away: let go.
	assert.equal(pickPoint(points, 100, 140, 1), null);
});

test('a press and release in about the same place is a click', () => {
	assert.equal(wasClick({ x: 100, y: 100, time: 0 }, { x: 102, y: 101, time: 150 }), true);
});

test('moving the mouse while pressed is a drag, not a click', () => {
	assert.equal(wasClick({ x: 100, y: 100, time: 0 }, { x: 130, y: 100, time: 150 }), false);
});

test('holding the button down for a long time is not a click', () => {
	assert.equal(wasClick({ x: 100, y: 100, time: 0 }, { x: 100, y: 100, time: 2000 }), false);
});
