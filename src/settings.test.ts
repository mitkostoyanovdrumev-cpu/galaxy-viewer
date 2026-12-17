import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFolder, DEFAULT_SETTINGS, readSettings } from './settings';

test('without saved settings, uses the defaults', () => {
	assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
	assert.deepEqual(readSettings({}), DEFAULT_SETTINGS);
});

test('keeps saved settings', () => {
	const saved = { brightness: 1.2, rotationSpeed: 0, quality: 'low' };
	assert.deepEqual(readSettings(saved), { ...DEFAULT_SETTINGS, ...saved });
});

test('repairs values that make no sense', () => {
	assert.deepEqual(readSettings({ brightness: 'bright', rotationSpeed: 99, quality: 'ultra' }), {
		...DEFAULT_SETTINGS,
		rotationSpeed: 3,
	});
	assert.deepEqual(readSettings('nonsense'), DEFAULT_SETTINGS);
});

test('a project folder is tidied up; a whole drive or half a path is refused', () => {
	assert.equal(cleanFolder(' "C:\\Jarvis\\" '), 'C:\\Jarvis');
	assert.equal(cleanFolder('C:/Work/Robot/'), 'C:/Work/Robot');
	assert.equal(cleanFolder('  '), '');
	for (const wrong of ['C:', 'C:\\', 'c:/', '/', 'Jarvis', '..\\Jarvis', '""\\']) assert.ok(!cleanFolder(wrong), wrong);
	assert.equal(readSettings({ projectFolder: 'C:\\Jarvis', showProject: false }).projectFolder, 'C:\\Jarvis');
	assert.equal(readSettings({ projectFolder: 'C:\\Jarvis', showProject: false }).showProject, false);
	assert.equal(readSettings({ projectFolder: 7 }).projectFolder, '');
	assert.equal(readSettings({}).showProject, true);
});
