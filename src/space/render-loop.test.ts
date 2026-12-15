import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RenderLoop, type FrameScheduler } from './render-loop';

/** A stand-in for requestAnimationFrame that only runs frames when told to. */
class FakeScheduler implements FrameScheduler {
	private waiting = new Map<number, (time: number) => void>();
	private nextId = 1;
	request(callback: (time: number) => void): number {
		const id = this.nextId++;
		this.waiting.set(id, callback);
		return id;
	}
	cancel(id: number): void {
		this.waiting.delete(id);
	}
	get pending(): number {
		return this.waiting.size;
	}
	/** Runs the frames that are waiting, as if the screen refreshed at `time` ms. */
	frame(time: number): void {
		const callbacks = [...this.waiting.values()];
		this.waiting.clear();
		for (const callback of callbacks) callback(time);
	}
}

function setup() {
	const scheduler = new FakeScheduler();
	const frames: number[] = [];
	const loop = new RenderLoop(scheduler, (seconds) => frames.push(seconds));
	return { scheduler, frames, loop };
}

test('draws nothing until it is told the tab is visible', () => {
	const { scheduler, frames } = setup();
	scheduler.frame(16);
	assert.equal(scheduler.pending, 0);
	assert.deepEqual(frames, []);
});

test('draws every frame while visible, passing the time since the last frame', () => {
	const { scheduler, frames, loop } = setup();
	loop.setActive(true);
	scheduler.frame(1000);
	scheduler.frame(1016);
	scheduler.frame(1048);
	assert.equal(frames.length, 3);
	assert.equal(frames[0], 0);
	assert.ok(Math.abs(frames[1]! - 0.016) < 1e-9);
	assert.ok(Math.abs(frames[2]! - 0.032) < 1e-9);
	assert.equal(scheduler.pending, 1, 'the next frame should be booked');
});

test('stops drawing as soon as the tab is hidden', () => {
	const { scheduler, frames, loop } = setup();
	loop.setActive(true);
	scheduler.frame(1000);
	loop.setActive(false);
	assert.equal(scheduler.pending, 0, 'the booked frame should be cancelled');
	scheduler.frame(1016);
	assert.equal(frames.length, 1);
});

test('after being hidden for a while, it does not jump ahead', () => {
	const { scheduler, frames, loop } = setup();
	loop.setActive(true);
	scheduler.frame(1000);
	loop.setActive(false);
	loop.setActive(true);
	scheduler.frame(60000);
	assert.equal(frames[1], 0);
});

test('a long pause between frames counts as at most a tenth of a second', () => {
	const { scheduler, frames, loop } = setup();
	loop.setActive(true);
	scheduler.frame(1000);
	scheduler.frame(5000);
	assert.equal(frames[1], 0.1);
});

test('telling it twice that the tab is visible does not book two frames', () => {
	const { scheduler, loop } = setup();
	loop.setActive(true);
	loop.setActive(true);
	assert.equal(scheduler.pending, 1);
});

test('once stopped for good, it never draws again', () => {
	const { scheduler, frames, loop } = setup();
	loop.setActive(true);
	loop.dispose();
	assert.equal(scheduler.pending, 0);
	loop.setActive(true);
	scheduler.frame(16);
	assert.deepEqual(frames, []);
});
