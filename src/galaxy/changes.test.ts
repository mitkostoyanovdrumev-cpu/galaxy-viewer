import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGalaxy } from '../galaxy-model';
import { carryOver, RenameLog, sameGalaxy } from './changes';

const file = (path: string, tags: string[] = []) => ({ path, basename: path.replace('.md', ''), tags, created: 1 });

test('spots added, deleted, renamed, linked and retagged notes, and nothing else', () => {
	const base = () => buildGalaxy([file('a.md'), file('b.md')], { 'a.md': { 'b.md': 1 } });
	assert.equal(sameGalaxy(base(), base()), true);
	assert.equal(sameGalaxy(base(), buildGalaxy([file('a.md'), file('b.md')], { 'a.md': { 'b.md': 5 } })), true);
	for (const changed of [
		buildGalaxy([file('a.md'), file('b.md'), file('c.md')], { 'a.md': { 'b.md': 1 } }),
		buildGalaxy([file('a.md')], {}),
		buildGalaxy([file('a.md'), file('z.md')], { 'a.md': { 'z.md': 1 } }),
		buildGalaxy([file('a.md'), file('b.md')], { 'b.md': { 'a.md': 1 } }),
		buildGalaxy([file('a.md', ['#x']), file('b.md')], { 'a.md': { 'b.md': 1 } }),
	]) {
		assert.equal(sameGalaxy(base(), changed), false);
	}
});

test('the order Obsidian lists files and links in does not matter', () => {
	const one = buildGalaxy([file('a.md'), file('b.md')], { 'a.md': { 'b.md': 1 }, 'b.md': { 'a.md': 1 } });
	const two = buildGalaxy([file('b.md'), file('a.md')], { 'b.md': { 'a.md': 1 }, 'a.md': { 'b.md': 1 } });
	assert.equal(sameGalaxy(one, two), true);
});

test('finds each note in the old galaxy, also after a rename; new notes are not there', () => {
	const renames = new RenameLog();
	renames.add('b.md', 'B2.md');
	assert.deepEqual(carryOver(['a.md', 'b.md', 'c.md'], ['c.md', 'B2.md', 'new.md'], renames), [2, 1, null]);
});

test('follows a note that was renamed twice, and back again', () => {
	const renames = new RenameLog();
	renames.add('a.md', 'b.md');
	renames.add('b.md', 'c.md');
	assert.equal(renames.oldPath('c.md'), 'a.md');
	renames.add('c.md', 'a.md');
	assert.equal(renames.oldPath('a.md'), 'a.md');
	renames.clear();
	assert.equal(renames.oldPath('c.md'), 'c.md');
});
