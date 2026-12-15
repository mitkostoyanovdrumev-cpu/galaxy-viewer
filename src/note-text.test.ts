import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteBody, noteMeta } from './note-text';

const NOTE = `---
tags:
  - starter
---
# Backups

Keep copies of important folders.

## Related
- [[Git Basics]]
`;
const FRONTMATTER_END = NOTE.indexOf('# Backups') - 1; // where Obsidian says the frontmatter ends

test('leaves out the frontmatter and a first heading that repeats the title', () => {
	assert.equal(
		noteBody(NOTE, 'Backups', FRONTMATTER_END),
		'Keep copies of important folders.\n\n## Related\n- [[Git Basics]]\n',
	);
});

test('keeps a first heading that says something else', () => {
	assert.equal(noteBody('# Plan for May\n\nText', 'Backups'), '# Plan for May\n\nText');
});

test('a note without frontmatter or heading is shown as it is', () => {
	assert.equal(noteBody('Just text.', 'Backups'), 'Just text.');
});

test('the title heading is matched whatever its case', () => {
	assert.equal(noteBody('#  backups \nText', 'Backups'), 'Text');
});

test('an empty note gives empty text', () => {
	assert.equal(noteBody('', 'Untitled'), '');
});

test('the meta line names the folder and counts the links', () => {
	assert.equal(noteMeta('Learning', 7), 'Learning · 7 links');
	assert.equal(noteMeta(null, 1), 'Main folder · 1 link');
	assert.equal(noteMeta('Untitled', 0), 'Untitled · no links');
});
