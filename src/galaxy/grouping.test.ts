import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGalaxy } from '../galaxy-model';
import { groupingStats, groupsOf, nextGrouping } from './grouping';
import { LAYOUT, layoutGalaxy } from './layout';

const note = (path: string, ...tags: string[]) => ({
	path,
	basename: path.split('/').pop()!.replace('.md', ''),
	tags,
});

const galaxy = buildGalaxy(
	[
		note('Home.md', '#starter'),
		note('A/One.md', '#starter', '#code'),
		note('A/Two.md', '#starter'),
		note('B/Three.md', '#starter', '#Code/web'),
		note('B/Four.md'),
	],
	{},
);

test('G goes folders, tags, none and round again', () => {
	assert.equal(nextGrouping('folders'), 'tags');
	assert.equal(nextGrouping('tags'), 'none');
	assert.equal(nextGrouping('none'), 'folders');
});

test('by folder, notes in the main folder have no group', () => {
	assert.deepEqual(groupsOf(galaxy, 'folders'), [null, 'A', 'A', 'B', 'B']);
});

test('by tag: a tag on every tagged note only counts if there is no other; case and subtags do not matter', () => {
	assert.deepEqual(groupsOf(galaxy, 'tags'), ['starter', 'code', 'starter', 'code', 'untagged']);
});

test('without grouping, no note has a group', () => {
	assert.deepEqual(groupsOf(galaxy, 'none'), [null, null, null, null, null]);
});

test('the stats line says what the orbits are', () => {
	assert.equal(groupingStats(galaxy, 'folders'), '5 notes · 2 orbits');
	assert.equal(groupingStats(galaxy, 'tags'), '5 notes · 2 tags');
	assert.equal(groupingStats(galaxy, 'none'), '5 notes');
});

test('grouped by tag, there is an orbit per tag and every note but the center has a star', () => {
	const layout = layoutGalaxy(galaxy, 'tags');
	assert.deepEqual(layout.orbits.map((orbit) => orbit.name).sort(), ['code', 'starter', 'untagged']);
	assert.equal(layout.stars.length, 4);
});

test('without grouping, stars fill the disc with no orbits, the most linked nearest the center', () => {
	const files = Array.from({ length: 200 }, (_, i) => note(`N${i}.md`));
	const links = Object.fromEntries(files.slice(1).map((f) => [f.path, { 'N0.md': 1, 'N1.md': 1 }]));
	const layout = layoutGalaxy(buildGalaxy([note('Home.md'), ...files], links), 'none');
	assert.equal(layout.orbits.length, 0);
	assert.equal(layout.stars.length, 200);
	const radii = layout.stars.map((star) => star.radius);
	assert.ok(Math.min(...radii) > LAYOUT.coreRadius * layout.scale, 'stars should stay clear of the center');
	assert.ok(Math.max(...radii) < layout.belt.inner, 'the belt should be outside the stars');
	assert.ok(layout.radius <= LAYOUT.maxRadius);
	const closest = layout.stars.reduce((a, b) => (a.radius < b.radius ? a : b));
	assert.equal(closest.links, Math.max(...layout.stars.map((star) => star.links)));
});

test('a huge vault without grouping still fits', () => {
	const files = Array.from({ length: 5000 }, (_, i) => note(`N${i}.md`));
	assert.ok(layoutGalaxy(buildGalaxy(files, {}), 'none').radius <= LAYOUT.maxRadius);
});
