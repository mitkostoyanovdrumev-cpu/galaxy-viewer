import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGalaxy } from '../galaxy-model';
import { addProject } from '../project/in-galaxy';
import { buildProject } from '../project/project';
import { sameGalaxy } from './changes';
import { groupsOf, type Grouping } from './grouping';
import { LAYOUT, layoutGalaxy, starPosition } from './layout';
import { PROJECT } from './project-layout';

const vaultFiles = [{ path: 'Home.md', basename: 'Home' }];
for (const folder of ['A', 'B', 'C']) {
	for (let i = 0; i < 8; i++) vaultFiles.push({ path: `${folder}/N${i}.md`, basename: `N${i}` });
}
const vault = buildGalaxy(vaultFiles, { 'Home.md': { 'A/N0.md': 1 } });

/** A project with files like these, where main.py uses them all. */
function robot(paths: string[], created = 5) {
	const names = paths.filter((path) => path.endsWith('.py')).map((path) => path.slice(0, -3).split('/').join('.'));
	const text = names.map((name) => `import ${name}`).join('\n');
	return buildProject('Robot', [{ path: 'main.py', text, created }, ...paths.map((path) => ({ path, text: '', created }))]);
}
const PATHS = ['brain.py', 'start.bat', 'tools/a.py', 'tools/b.py', 'tools/c.py', 'tools/d.py', 'tests/t.py'];
const galaxy = addProject(vault, robot(PATHS));
const GROUPINGS: Grouping[] = ['folders', 'tags', 'none'];

test('the project and each of its files become stars after the notes', () => {
	assert.equal(galaxy.core, vault.notes.length);
	assert.equal(galaxy.notes[vault.notes.length]!.name, 'Robot');
	assert.equal(galaxy.notes.length, vault.notes.length + 1 + 8);
	assert.deepEqual(galaxy.notes.slice(0, vault.notes.length), vault.notes);
	assert.deepEqual(galaxy.orbits, vault.orbits, 'its folders are not orbits');
	const linked = galaxy.links.filter((link) => link.from === galaxy.core).length;
	assert.equal(linked, 8, 'every file is linked to the project itself');
	assert.ok(galaxy.links.every((link) => galaxy.notes[link.from] && galaxy.notes[link.to]));
});

test('without a project nothing changes', () => {
	assert.equal(addProject(vault, null), vault);
	assert.equal(addProject(vault, buildProject('Empty', [])), vault);
	const layout = layoutGalaxy(vault);
	assert.equal(layout.project, null);
	assert.equal(layout.reach, layout.radius);
});

test('the notes stay exactly where they were, however they are grouped', () => {
	for (const grouping of GROUPINGS) {
		const [without, withIt] = [layoutGalaxy(vault, grouping), layoutGalaxy(galaxy, grouping)];
		assert.deepEqual(withIt.stars.slice(0, without.stars.length), without.stars);
		assert.deepEqual(withIt.orbits, without.orbits);
		assert.deepEqual(withIt.belt, without.belt);
		assert.equal(withIt.home, without.home);
		assert.equal(withIt.radius, without.radius);
		assert.equal(withIt.stars.length, without.stars.length + 8);
		assert.ok(groupsOf(galaxy, grouping).slice(galaxy.core).every((group) => group === null));
	}
});

test('the center is a note, even when the project has more links', () => {
	const bare = buildGalaxy([{ path: 'A/x.md', basename: 'x' }, { path: 'A/y.md', basename: 'y' }], { 'A/x.md': { 'A/y.md': 1 } });
	assert.equal(layoutGalaxy(addProject(bare, robot(PATHS))).home, 0);
});

test('the main files are on the inner ring; the tools, and folders too small for their own ring, outside', () => {
	const layout = layoutGalaxy(galaxy);
	const { rings } = layout.project!;
	assert.equal(rings.length, 2);
	const ringOf = (path: string) => {
		const note = galaxy.notes.findIndex((n) => n.path === `project:${path}`);
		return rings.indexOf(layout.stars.find((star) => star.note === note)!.radius);
	};
	assert.deepEqual(['main.py', 'brain.py', 'start.bat'].map(ringOf), [0, 0, 0]);
	assert.deepEqual(['tools/a.py', 'tests/t.py'].map(ringOf), [1, 1]);
});

test('the system never touches the galaxy, all the way round', () => {
	const layout = layoutGalaxy(galaxy);
	const { center, radius } = layout.project!;
	assert.ok(center.radius - radius > layout.radius);
	assert.ok(Math.abs(center.radius + radius - layout.reach) < 1e-9);
	for (const seconds of [0, 50, 170, 400]) {
		const [x, y, z] = starPosition(center, seconds);
		for (const star of layout.stars.filter((s) => s.around)) {
			const place = starPosition(star, seconds);
			assert.ok(Math.hypot(place[0] - x, place[1] - y, place[2] - z) <= radius);
			assert.ok(Math.hypot(place[0], place[2]) > layout.radius);
		}
	}
});

test('a much bigger project still fits, with stars that do not touch', () => {
	const many = Array.from({ length: 300 }, (_, i) => `part${i % 7}/f${i}.py`);
	const layout = layoutGalaxy(addProject(vault, robot(many)));
	const { radius, rings } = layout.project!;
	assert.ok(radius <= PROJECT.maxRadius + 1e-9);
	assert.ok(rings.length <= PROJECT.mostRings);
	assert.ok(rings.every((ring, i) => i === 0 || ring > rings[i - 1]!));
	for (const ring of rings) {
		const stars = layout.stars.filter((star) => star.around && star.radius === ring);
		const room = (2 * Math.PI * ring) / stars.length;
		assert.ok(room > Math.max(...stars.map((star) => star.size)), 'stars on this ring touch each other');
	}
	assert.ok(layout.reach < LAYOUT.maxRadius + 2 * PROJECT.maxRadius + PROJECT.gap + 1);
});

test('only a real change counts: not a new date, but a new connection does', () => {
	assert.ok(sameGalaxy(galaxy, addProject(vault, robot(PATHS, 99))), 'saving can give a file a new date');
	assert.ok(!sameGalaxy(galaxy, addProject(vault, robot([...PATHS, 'new.py']))));
	const other = robot(PATHS);
	other.parts[0]!.uses = [];
	assert.ok(!sameGalaxy(galaxy, addProject(vault, { ...other, parts: other.parts.map((p) => ({ ...p, uses: [] })) })));
});
