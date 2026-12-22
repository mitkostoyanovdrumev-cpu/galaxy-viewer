import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNote, readRequest } from './request';

test('a link can ask for a note, the tour, the time-lapse or the whole galaxy', () => {
	assert.deepEqual(readRequest({ action: 'galaxy-viewer', vault: 'V', note: ' Learning/Three.js.md ' }), {
		show: 'note',
		note: 'Learning/Three.js.md',
	});
	assert.deepEqual(readRequest({ show: 'tour' }), { show: 'tour' });
	assert.deepEqual(readRequest({ show: 'Time-Lapse' }), { show: 'time-lapse' });
	assert.deepEqual(readRequest({ show: 'all' }), { show: 'all' });
});

test('any other link only opens the galaxy', () => {
	for (const params of [{}, { note: '  ' }, { show: 'delete' }, { show: 'note' }, { show: 'constructor' }]) {
		assert.equal(readRequest(params as Record<string, string>), null);
	}
});

const notes = [
	{ path: 'Home.md', name: 'Home' },
	{ path: 'Learning/Three.js.md', name: 'Three.js' },
	{ path: 'Ideas/Café.md', name: 'Café' },
	{ path: 'Old/Plan.md', name: 'Plan' },
	{ path: 'Projects/Plan.md', name: 'Plan' },
	{ path: 'project:main.py', name: 'main.py', project: true },
];

test('finds a note by its path, with or without .md, or else by its name', () => {
	assert.equal(findNote(notes, 'Learning/Three.js.md'), 1);
	assert.equal(findNote(notes, 'Learning/Three.js'), 1);
	assert.equal(findNote(notes, 'Learning\\Three.js.md'), 1);
	assert.equal(findNote(notes, 'three.js'), 1);
	assert.equal(findNote(notes, 'Projects/Plan'), 4);
	assert.equal(findNote(notes, 'plan'), 3);
	assert.equal(findNote(notes, 'Cafe\u0301'), 2, 'the same letter, written in two pieces');
});

test('finds nothing that is not a note in the vault', () => {
	assert.equal(findNote(notes, 'Three'), null);
	assert.equal(findNote(notes, 'main.py'), null);
	assert.equal(findNote(notes, ''), null);
	assert.equal(findNote([], 'Home'), null);
});
