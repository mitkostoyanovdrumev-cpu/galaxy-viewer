import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGalaxy, type Galaxy, type LinkIndex } from '../galaxy-model';
import { LAYOUT, layoutGalaxy, pickHome, starPosition } from './layout';

/** A made-up vault: `folders` maps a folder name to how many notes it holds. */
function vault(folders: Record<string, number>, rootNotes: string[] = ['Home'], links: LinkIndex = {}): Galaxy {
	const files = rootNotes.map((name) => ({ path: `${name}.md`, basename: name }));
	for (const [folder, count] of Object.entries(folders)) {
		for (let i = 0; i < count; i++) files.push({ path: `${folder}/Note ${i}.md`, basename: `Note ${i}` });
	}
	return buildGalaxy(files, links);
}

const SIX = { Projects: 19, Learning: 31, Ideas: 20, Resources: 15, Journal: 17, Untitled: 1 };

test('the center is Home.md in the main folder', () => {
	const galaxy = vault(SIX, ['Inbox', 'Home']);
	assert.equal(galaxy.notes[pickHome(galaxy)!]!.path, 'Home.md');
});

test('without Home.md, the center is the note with the most links', () => {
	const galaxy = vault({ A: 3 }, ['Inbox'], {
		'A/Note 0.md': { 'A/Note 1.md': 1, 'Inbox.md': 1 },
		'A/Note 2.md': { 'A/Note 1.md': 1 },
		'Inbox.md': { 'A/Note 1.md': 1 },
	});
	assert.equal(galaxy.notes[pickHome(galaxy)!]!.path, 'A/Note 1.md');
});

test('an empty vault has no center', () => {
	assert.equal(pickHome(vault({}, [])), null);
});

test('one orbit per folder, smaller folders inside, each further out than the last', () => {
	const layout = layoutGalaxy(vault(SIX));
	assert.deepEqual(
		layout.orbits.map((orbit) => orbit.name),
		['Untitled', 'Resources', 'Journal', 'Projects', 'Ideas', 'Learning'],
	);
	for (let i = 1; i < layout.orbits.length; i++) {
		const gap = layout.orbits[i]!.radius - layout.orbits[i - 1]!.radius;
		assert.ok(gap >= LAYOUT.orbitGap * 0.99, `orbits ${i - 1} and ${i} are only ${gap} apart`);
	}
});

test('the dust belt sits between the inner and the outer orbits', () => {
	const layout = layoutGalaxy(vault(SIX));
	const radii = layout.orbits.map((orbit) => orbit.radius);
	assert.ok(layout.belt.inner > radii[2]! + LAYOUT.scatter);
	assert.ok(layout.belt.outer < radii[3]! - LAYOUT.scatter);
	assert.ok(layout.belt.outer > layout.belt.inner);
});

test('with a single folder, the belt goes outside its orbit', () => {
	const layout = layoutGalaxy(vault({ Notes: 10 }));
	assert.ok(layout.belt.inner > layout.orbits[0]!.radius + LAYOUT.scatter);
});

test('every note but the center is a star; folder notes sit on their orbit', () => {
	const galaxy = vault(SIX, ['Home', 'Inbox', 'Today']);
	const layout = layoutGalaxy(galaxy);
	assert.equal(layout.stars.length, galaxy.notes.length - 1);
	assert.ok(!layout.stars.some((star) => star.note === layout.home), 'the center is not a star');
	for (const star of layout.stars) {
		const folder = galaxy.notes[star.note]!.orbit;
		if (folder === null) {
			assert.equal(star.orbit, -1);
			assert.ok(star.radius <= LAYOUT.coreRadius, 'main-folder notes sit close to the center');
			assert.ok(star.radius > LAYOUT.holeRadius, 'but not inside the black hole');
		} else {
			const orbit = layout.orbits[star.orbit]!;
			assert.equal(orbit.name, folder);
			assert.ok(Math.abs(star.radius - orbit.radius) <= LAYOUT.scatter + 1e-9);
			assert.ok(Math.abs(star.height) <= LAYOUT.heightScatter + 1e-9);
		}
	}
});

test('notes with more links are bigger, brighter stars', () => {
	const galaxy = vault({ A: 4 }, ['Home'], {
		'A/Note 0.md': { 'A/Note 1.md': 1, 'A/Note 2.md': 1, 'A/Note 3.md': 1 },
		'A/Note 1.md': { 'A/Note 2.md': 1 },
	});
	const layout = layoutGalaxy(galaxy);
	const byName = (name: string) => layout.stars.find((s) => galaxy.notes[s.note]!.path === name)!;
	const [most, some, few] = [byName('A/Note 0.md'), byName('A/Note 2.md'), byName('A/Note 3.md')];
	assert.equal(most.links, 3);
	assert.ok(most.size > some.size && some.size > few.size);
	assert.ok(most.brightness > some.brightness && some.brightness > few.brightness);
	for (const star of layout.stars) {
		assert.ok(star.size >= LAYOUT.minStarSize && star.size <= LAYOUT.maxStarSize);
	}
});

test('inner orbits turn faster than outer ones, and all of them slowly', () => {
	const layout = layoutGalaxy(vault(SIX));
	for (let i = 1; i < layout.orbits.length; i++) {
		assert.ok(layout.orbits[i]!.speed < layout.orbits[i - 1]!.speed);
	}
	const fastestLap = (2 * Math.PI) / layout.orbits[0]!.speed;
	assert.ok(fastestLap >= 60, `the inner orbit goes round in ${fastestLap} s`);
});

test('a star moves along its orbit as time passes', () => {
	const star = layoutGalaxy(vault(SIX)).stars[0]!;
	const [x0, y0, z0] = starPosition(star, 0);
	const [x1, y1, z1] = starPosition(star, 10);
	assert.ok(Math.abs(Math.hypot(x0, z0) - star.radius) < 1e-9);
	assert.ok(Math.abs(Math.hypot(x1, z1) - star.radius) < 1e-9);
	assert.equal(y0, star.height);
	assert.equal(y1, star.height);
	const turned = Math.atan2(z1, x1) - Math.atan2(z0, x0);
	const expected = star.speed * 10;
	assert.ok(Math.abs(Math.atan2(Math.sin(turned - expected), Math.cos(turned - expected))) < 1e-9);
});

test('the same vault always gives the same galaxy', () => {
	assert.deepEqual(layoutGalaxy(vault(SIX)), layoutGalaxy(vault(SIX)));
});

test('the galaxy grows with the vault, but never past the size the camera can show', () => {
	const small = layoutGalaxy(vault({ A: 5, B: 5 })).radius;
	const medium = layoutGalaxy(vault(SIX)).radius;
	const folders: Record<string, number> = {};
	for (let i = 0; i < 40; i++) folders[`Folder ${i}`] = 150;
	const huge = layoutGalaxy(vault(folders)).radius;
	assert.ok(small < medium && medium < huge);
	assert.ok(huge <= LAYOUT.maxRadius);
});
