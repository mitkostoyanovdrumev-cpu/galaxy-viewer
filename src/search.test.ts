import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMatches, matchCountText } from './search';

const names = ['Backups', 'Git Basics', 'GitHub', 'Digital Garden', 'Café Ideas', 'Git', 'Learn Git'];
const find = (query: string) => findMatches(names, query).map((i) => names[i]);

test('finds notes by part of their name, whatever the case', () => {
	assert.deepEqual(find('BACK'), ['Backups']);
});

test('best match first: exact, then start of the name, then start of a word, then anywhere', () => {
	assert.deepEqual(find('git'), ['Git', 'GitHub', 'Git Basics', 'Learn Git', 'Digital Garden']);
});

test('several words can be in any order, but all must match', () => {
	assert.deepEqual(find('basics git'), ['Git Basics']);
	assert.deepEqual(find('git missing'), []);
});

test('accents do not matter', () => {
	assert.deepEqual(find('cafe'), ['Café Ideas']);
});

test('spaces around the search do not matter', () => {
	assert.deepEqual(find('  github '), ['GitHub']);
});

test('an empty search finds nothing', () => {
	assert.deepEqual(find(''), []);
	assert.deepEqual(find('   '), []);
});

test('the count reads naturally', () => {
	assert.equal(matchCountText(0), 'no matches');
	assert.equal(matchCountText(1), '1 match');
	assert.equal(matchCountText(5), '5 matches');
});
