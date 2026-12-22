import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Activity } from '../project/status';
import { CoreMood } from './core-mood';

const STEP = 1 / 60;

/** Lets the core settle into an activity and gives its average look over the next few seconds. */
function lookOf(activity: Activity | null, mood = new CoreMood()) {
	for (let t = 0; t < 4; t += STEP) mood.update(STEP, activity);
	const turned = mood.turned;
	const sum = { light: 0, ripple: 0, least: Infinity, most: 0 };
	let count = 0;
	for (let t = 0; t < 5; t += STEP, count++) {
		mood.update(STEP, activity);
		sum.light += mood.light;
		sum.ripple += mood.ripple;
		sum.least = Math.min(sum.least, mood.ripple);
		sum.most = Math.max(sum.most, mood.ripple);
	}
	return { light: sum.light / count, ripple: sum.ripple / count, least: sum.least, most: sum.most, turn: (mood.turned - turned) / (count * STEP), known: mood.known };
}

test('asleep is dim and nearly still, listening is bright', () => {
	const [asleep, listening] = [lookOf('asleep'), lookOf('listening')];
	assert.ok(asleep.light < 0.65 * listening.light);
	assert.ok(asleep.ripple < 0.1 && listening.ripple > 2 * asleep.ripple);
});

test('talking ripples most, in bursts like speech; working turns the arcs fastest', () => {
	const looks = { asleep: lookOf('asleep'), listening: lookOf('listening'), working: lookOf('working'), speaking: lookOf('speaking') };
	const { speaking, working, ...calm } = looks;
	for (const other of [working, ...Object.values(calm)]) assert.ok(speaking.ripple > 2 * other.ripple);
	assert.ok(speaking.most > 2 * speaking.least);
	for (const other of [speaking, ...Object.values(calm)]) assert.ok(working.turn > 3 * other.turn);
});

test('a project that never says what it is doing looks the way it always did', () => {
	const look = lookOf(null);
	assert.equal(look.known, 0);
	assert.ok(Math.abs(look.light - 1) < 1e-6);
	assert.ok(Math.abs(look.turn - 0.35) < 1e-6);
});

test('it changes gradually, and starts out right away in the activity it finds', () => {
	const mood = new CoreMood();
	mood.update(STEP, 'asleep');
	const dim = mood.light;
	assert.ok(dim < 0.65, 'no slow dimming when the galaxy opens');
	let before = mood.light;
	for (let t = 0; t < 3; t += STEP) {
		mood.update(STEP, 'speaking');
		assert.ok(Math.abs(mood.light - before) < 0.12, 'no sudden jump');
		before = mood.light;
	}
	assert.ok(mood.light > dim + 0.3);
});

test('it flashes once as it wakes up, not when it carries on or when the galaxy opens', () => {
	const mood = new CoreMood();
	mood.update(STEP, 'listening');
	assert.equal(mood.flash, 0);
	mood.update(STEP, 'asleep');
	mood.update(STEP, 'listening');
	assert.ok(mood.flash > 0.9);
	for (let t = 0; t < 5; t += STEP) mood.update(STEP, 'listening');
	assert.ok(mood.flash < 0.02);
	mood.update(STEP, 'speaking');
	assert.ok(mood.flash < 0.02);
});
