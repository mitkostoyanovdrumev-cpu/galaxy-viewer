import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partInfo } from './part-info';
import { buildProject } from './project';

const file = (path: string, text = '') => ({ path, text, created: 1 });
const project = buildProject('Robot', [
	file('README.md', '# Robot\n\nA helper.'),
	file('main.py', '"""Starts him.\n\nAnd stops him."""\nfrom tools import apps'),
	file('start.bat', 'py main.py'),
	file('tools/apps.py'),
	file('alone.py'),
]);

test('a file: what it does, what it uses and what uses it', () => {
	assert.deepEqual(partInfo(project, 'main.py'), {
		title: 'main.py',
		meta: 'Robot · 2 connections',
		about: ['Starts him.', 'And stops him.'],
		lists: [
			{ label: 'Uses', parts: [{ path: 'tools/apps.py', name: 'apps.py' }] },
			{ label: 'Used by', parts: [{ path: 'start.bat', name: 'start.bat' }] },
		],
	});
	assert.equal(partInfo(project, 'tools/apps.py')!.meta, 'Robot › tools · 1 connection');
});

test('a file that says nothing and is connected to nothing', () => {
	const info = partInfo(project, 'alone.py')!;
	assert.equal(info.meta, 'Robot · no connections');
	assert.equal(info.about.length, 1);
	assert.deepEqual(info.lists, []);
});

test('the project itself: its introduction and all its files, the main ones first', () => {
	const info = partInfo(project, null)!;
	assert.equal(info.meta, 'Project · 5 files');
	assert.deepEqual(info.about, ['Robot', 'A helper.']);
	assert.deepEqual(info.lists.map(({ label, parts }) => [label, parts.length]), [['Main files', 4], ['tools', 1]]);
});

test('a file that is gone', () => {
	assert.equal(partInfo(project, 'gone.py'), null);
});
