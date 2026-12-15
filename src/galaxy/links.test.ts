import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkedNotes, linkPairs } from './links';

test('one line per pair of linked notes, even when they link both ways', () => {
	const pairs = linkPairs([
		{ from: 0, to: 1 },
		{ from: 1, to: 0 },
		{ from: 2, to: 0 },
		{ from: 1, to: 3 },
	]);
	assert.deepEqual(pairs, [
		[0, 1],
		[0, 2],
		[1, 3],
	]);
});

test('no links, no lines', () => {
	assert.deepEqual(linkPairs([]), []);
});

test('the notes linked to a note, in either direction', () => {
	const pairs = linkPairs([
		{ from: 0, to: 1 },
		{ from: 2, to: 0 },
		{ from: 1, to: 3 },
	]);
	assert.deepEqual([...linkedNotes(pairs, 0)].sort(), [1, 2]);
	assert.deepEqual([...linkedNotes(pairs, 3)], [1]);
	assert.deepEqual([...linkedNotes(pairs, 4)], []);
});
