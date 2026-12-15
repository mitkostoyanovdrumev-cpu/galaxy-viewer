import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appearanceOrder, timelapseSeconds, tourRoute } from './modes';

test('the tour starts at the center, follows links, and visits every note once', () => {
	// 0 links to 1 and 2; 2 links to 3; 4 stands alone.
	const route = tourRoute(5, [[0, 1], [0, 2], [2, 3]], 0);
	assert.deepEqual(route, [0, 2, 3, 1, 4]);
});

test('without a center, the tour starts at the most linked note', () => {
	assert.equal(tourRoute(4, [[1, 2], [2, 3]], null)[0], 2);
});

test('an empty vault has an empty tour', () => {
	assert.deepEqual(tourRoute(0, [], null), []);
});

test('notes appear in the order they were created, then by path', () => {
	const order = appearanceOrder([
		{ path: 'c.md', created: 300 },
		{ path: 'b.md', created: 100 },
		{ path: 'a.md', created: 100 },
	]);
	assert.deepEqual(order, [2, 1, 0]);
});

test('the time-lapse is never too short or too long', () => {
	assert.equal(timelapseSeconds(3), 8);
	assert.ok(timelapseSeconds(104) > 12 && timelapseSeconds(104) < 25);
	assert.equal(timelapseSeconds(10000), 40);
});
