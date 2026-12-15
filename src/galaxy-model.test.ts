import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGalaxy, statsText, totalsText, type Galaxy } from './galaxy-model';

const files = [
	{ path: 'Home.md', basename: 'Home' },
	{ path: 'Projects/Plan.md', basename: 'Plan' },
	{ path: 'Projects/Old/Archive.md', basename: 'Archive' },
	{ path: 'Learning/Git.md', basename: 'Git' },
	{ path: 'Inbox.md', basename: 'Inbox' },
];

/** The galaxy's links as [from path, to path], sorted, for easy comparing. */
function linkPaths(galaxy: Galaxy): string[][] {
	return galaxy.links
		.map((link) => [galaxy.notes[link.from]!.path, galaxy.notes[link.to]!.path])
		.sort((a, b) => a.join('>').localeCompare(b.join('>')));
}

test('every note gets its top-level folder; notes in the main folder get none', () => {
	const galaxy = buildGalaxy(files, {});
	assert.deepEqual(
		galaxy.notes.map((note) => [note.path, note.name, note.orbit]),
		[
			['Home.md', 'Home', null],
			['Projects/Plan.md', 'Plan', 'Projects'],
			['Projects/Old/Archive.md', 'Archive', 'Projects'],
			['Learning/Git.md', 'Git', 'Learning'],
			['Inbox.md', 'Inbox', null],
		],
	);
});

test('one orbit per top-level folder that holds notes, sorted by name', () => {
	assert.deepEqual(buildGalaxy(files, {}).orbits, ['Learning', 'Projects']);
});

test('each link from one note to another counts once; a link back counts too', () => {
	const galaxy = buildGalaxy(files, {
		'Home.md': { 'Projects/Plan.md': 1, 'Learning/Git.md': 3 },
		'Projects/Plan.md': { 'Home.md': 1 },
	});
	assert.deepEqual(linkPaths(galaxy), [
		['Home.md', 'Learning/Git.md'],
		['Home.md', 'Projects/Plan.md'],
		['Projects/Plan.md', 'Home.md'],
	]);
});

test('ignores links to itself, to attachments, to missing notes and from non-notes', () => {
	const galaxy = buildGalaxy(files, {
		'Home.md': { 'Home.md': 1, 'pic.png': 1, 'Gone.md': 1 },
		'Board.canvas': { 'Home.md': 1 },
	});
	assert.deepEqual(galaxy.links, []);
});

test('totals line reads like "5 notes · 2 orbits · 2 links"', () => {
	const links = { 'Home.md': { 'Inbox.md': 1, 'Learning/Git.md': 1 } };
	assert.equal(totalsText(buildGalaxy(files, links)), '5 notes · 2 orbits · 2 links');
});

test('totals line uses "1 note", "1 orbit", "1 link" for one', () => {
	const one = [
		{ path: 'A/x.md', basename: 'x' },
		{ path: 'y.md', basename: 'y' },
	];
	assert.equal(
		totalsText(buildGalaxy(one.slice(0, 1), {})),
		'1 note · 1 orbit · 0 links',
	);
	assert.equal(
		totalsText(buildGalaxy(one, { 'y.md': { 'A/x.md': 1 } })),
		'2 notes · 1 orbit · 1 link',
	);
});

test('an empty vault gives zeros', () => {
	assert.equal(totalsText(buildGalaxy([], {})), '0 notes · 0 orbits · 0 links');
});

test('the stats line under the center reads like "5 notes · 2 orbits"', () => {
	assert.equal(statsText(buildGalaxy(files, {})), '5 notes · 2 orbits');
	assert.equal(statsText(buildGalaxy([{ path: 'x.md', basename: 'x' }], {})), '1 note · 0 orbits');
});
