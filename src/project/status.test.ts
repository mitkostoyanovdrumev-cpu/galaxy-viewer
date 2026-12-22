import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityNow, notesUsedSince, readStatus } from './status';

const NOW = 1_766_400_000;
const text = (changes: object) => JSON.stringify({ state: 'speaking', time: NOW, notes: [], ...changes });

test('reads what the project is doing and which notes it used, oldest first', () => {
	const status = readStatus(text({
		notes: [{ path: 'B.md', time: NOW - 1 }, { path: 'A.md', time: NOW - 5.5, did: 'read' }],
	}));
	assert.deepEqual(status, {
		activity: 'speaking',
		time: NOW,
		notes: [{ path: 'A.md', time: NOW - 5.5 }, { path: 'B.md', time: NOW - 1 }],
	});
});

test('anything that is not a proper status is refused', () => {
	for (const bad of ['', '{', 'null', '[]', '"speaking"', text({ state: 'dancing' }), text({ state: 'toString' }),
		text({ time: '5' }), text({ time: null })]) {
		assert.equal(readStatus(bad), null, bad);
	}
});

test('leaves out notes that make no sense, and keeps at most the five newest', () => {
	const odd = [null, 5, {}, { path: 7, time: 1 }, { path: '', time: 1 }, { path: 'x', time: 'now' }];
	assert.deepEqual(readStatus(text({ notes: odd }))!.notes, []);
	assert.deepEqual(readStatus(text({ notes: 'A.md' }))!.notes, []);
	const many = Array.from({ length: 9 }, (_, i) => ({ path: `${i}.md`, time: NOW + i }));
	assert.deepEqual(readStatus(text({ notes: many }))!.notes.map((note) => note.path), ['4.md', '5.md', '6.md', '7.md', '8.md']);
});

test('a status that has not been renewed for a while means asleep, so a crash never leaves it talking', () => {
	const status = readStatus(text({}));
	assert.equal(activityNow(status, NOW + 12), 'speaking');
	assert.equal(activityNow(status, NOW + 31), 'asleep');
	assert.equal(activityNow(status, NOW - 300), 'asleep', 'after the clock was changed');
	assert.equal(activityNow(null, NOW), null, 'a project that says nothing');
});

test('only notes used since last time count', () => {
	const status = readStatus(text({ notes: [{ path: 'A.md', time: NOW - 9 }, { path: 'B.md', time: NOW - 1 }] }));
	assert.deepEqual(notesUsedSince(status, NOW - 9).map((note) => note.path), ['B.md']);
	assert.deepEqual(notesUsedSince(status, NOW), []);
	assert.deepEqual(notesUsedSince(null, 0), []);
});
