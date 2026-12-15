import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, readSettings } from './settings';

test('without saved settings, uses the defaults', () => {
	assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
	assert.deepEqual(readSettings({}), DEFAULT_SETTINGS);
});

test('keeps saved settings', () => {
	const saved = { brightness: 1.2, rotationSpeed: 0, quality: 'low' };
	assert.deepEqual(readSettings(saved), saved);
});

test('repairs values that make no sense', () => {
	assert.deepEqual(readSettings({ brightness: 'bright', rotationSpeed: 99, quality: 'ultra' }), {
		...DEFAULT_SETTINGS,
		rotationSpeed: 3,
	});
	assert.deepEqual(readSettings('nonsense'), DEFAULT_SETTINGS);
});
