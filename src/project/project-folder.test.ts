import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { Project } from './project';
import { ProjectFolder, readProjectFiles } from './project-folder';
import { STATUS_FILE, type ProjectStatus } from './status';

// Inside Obsidian, timers belong to a window.
Object.assign(global, { window: global });

/** A made-up project on the disk, which is gone again after the test. */
function makeProject(): string {
	const folder = mkdtempSync(join(tmpdir(), 'galaxy-viewer-'));
	mkdirSync(join(folder, 'tools'));
	mkdirSync(join(folder, '__pycache__'));
	writeFileSync(join(folder, 'main.py'), '"""Starts it."""\nfrom tools import apps\n');
	writeFileSync(join(folder, 'tools', 'apps.py'), '"""Opens apps."""\n');
	writeFileSync(join(folder, 'key.dat'), 'secret');
	writeFileSync(join(folder, '__pycache__', 'main.py'), 'made by the computer');
	return folder;
}

/** Follows a folder and lets a test wait for the next time it has been read. */
function follow(t: TestContext, folder: string) {
	const seen: { project: Project | null; changed: string[] }[] = [];
	let wake = () => {};
	const project = new ProjectFolder(folder, (now, changed) => {
		seen.push({ project: now, changed });
		wake();
	});
	t.after(() => project.stop()); // also when the test fails
	const next = async (count: number) => {
		const deadline = Date.now() + 8000;
		while (seen.length < count) {
			assert.ok(Date.now() < deadline, `only ${seen.length} of ${count} changes were noticed`);
			await new Promise<void>((resolve) => {
				wake = resolve;
				window.setTimeout(resolve, 200);
			});
		}
		return seen[count - 1]!;
	};
	return { project, seen, next };
}

const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

test('reads code and descriptions, and nothing else', async () => {
	const folder = makeProject();
	const files = await readProjectFiles(folder);
	assert.deepEqual(files!.map((file) => file.path).sort(), ['main.py', 'tools/apps.py']);
	assert.ok(files!.every((file) => file.created > 0));
	rmSync(folder, { recursive: true });
	assert.equal(await readProjectFiles(folder), null, 'a folder that is not there');
});

test('looking again only opens the files that were saved since', async () => {
	const folder = makeProject();
	const first = new Map((await readProjectFiles(folder))!.map((file) => [file.path, file]));
	writeFileSync(join(folder, 'tools', 'apps.py'), '"""Closes apps."""\n');
	const second = new Map((await readProjectFiles(folder, first))!.map((file) => [file.path, file]));
	assert.equal(second.get('main.py'), first.get('main.py'), 'the very same as before');
	assert.equal(second.get('tools/apps.py')!.text, '"""Closes apps."""\n');
	rmSync(folder, { recursive: true });
});

test('reading and following changes nothing in the folder', async (t) => {
	const folder = makeProject();
	const look = () => (readdirSync(folder, { recursive: true }) as string[]).sort()
		.map((name) => `${name} ${statSync(join(folder, name)).mtimeMs} ${statSync(join(folder, name)).size}`);
	const before = look();
	const { project, next } = follow(t, folder);
	await project.start();
	await next(1);
	await pause(700);
	project.stop();
	assert.deepEqual(look(), before);
	rmSync(folder, { recursive: true });
});

test('follows saved, new, renamed and deleted files, and ignores logs', async (t) => {
	const folder = makeProject();
	const { project, seen, next } = follow(t, folder);
	await project.start();
	assert.deepEqual((await next(1)).changed, [], 'nothing has changed the first time');

	writeFileSync(join(folder, 'log.txt'), 'he said hello');
	writeFileSync(join(folder, 'session.json'), '{}');
	mkdirSync(join(folder, 'browser_profile', 'Default'), { recursive: true });
	writeFileSync(join(folder, 'browser_profile', 'Default', 'page.js'), '// from a website');
	mkdirSync(join(folder, 'missions'));
	writeFileSync(join(folder, 'missions', 'headsets.md'), '# Headsets');
	await pause(900);
	assert.equal(seen.length, 1, 'logs and saved data should not matter');

	writeFileSync(join(folder, 'tools', 'apps.py'), '"""Opens and closes apps."""\n');
	const saved = await next(2);
	assert.deepEqual(saved.changed, ['tools/apps.py']);
	assert.equal(saved.project!.parts.find((part) => part.name === 'apps.py')!.about, 'Opens and closes apps.');

	writeFileSync(join(folder, 'tools', 'web.py'), 'from tools import apps\n');
	const added = await next(3);
	assert.deepEqual(added.changed, ['tools/web.py']);
	assert.equal(added.project!.parts.length, 3);

	renameSync(join(folder, 'tools'), join(folder, 'skills'));
	const moved = await next(4);
	assert.deepEqual(moved.project!.parts.map((part) => part.path), ['main.py', 'skills/apps.py', 'skills/web.py']);

	rmSync(join(folder, 'main.py'));
	assert.equal((await next(5)).project!.parts.length, 2);

	project.stop();
	writeFileSync(join(folder, 'main.py'), 'back again');
	await pause(900);
	assert.equal(seen.length, 5, 'after stop() it should be quiet');
	rmSync(folder, { recursive: true });
});

test('says at once what the project is doing, each time its status file is swapped for a new one', async (t) => {
	const folder = makeProject();
	const file = join(folder, STATUS_FILE);
	const say = (state: string, time: number) => {
		writeFileSync(`${file}.tmp`, JSON.stringify({ state, time, notes: [] }));
		renameSync(`${file}.tmp`, file);
	};
	const seen: (ProjectStatus | null)[] = [];
	let projects = 0;
	const project = new ProjectFolder(folder, () => projects++, (status) => seen.push(status));
	t.after(() => project.stop());
	const until = async (test: () => boolean, what: string) => {
		for (let waited = 0; !test(); waited += 20) {
			assert.ok(waited < 5000, what);
			await pause(20);
		}
	};
	const last = () => seen[seen.length - 1];

	say('asleep', 1);
	await project.start();
	await until(() => last()?.activity === 'asleep', 'it should read the status when it starts');
	for (const [time, state] of ['listening', 'working', 'speaking', 'listening'].entries()) {
		say(state, 10 + time);
		await until(() => last()?.time === 10 + time, `it should notice "${state}"`);
		assert.equal(last()!.activity, state);
	}

	const count = seen.length;
	writeFileSync(file, '{"state": "spea');
	await pause(300);
	assert.equal(last()!.activity, 'listening', 'a half-written file changes nothing');
	writeFileSync(file, JSON.stringify({ state: 'speaking', time: 20, more: 'x'.repeat(20_000) }));
	await pause(300);
	assert.equal(seen.length, count, 'something that big is not a status');

	rmSync(file);
	await until(() => last() === null, 'without the file, nothing is known');
	await pause(600);
	assert.equal(projects, 1, 'the status is not a star, so the galaxy stays the same');

	project.stop();
	const after = seen.length;
	say('speaking', 30);
	await pause(300);
	assert.equal(seen.length, after, 'after stop() it should be quiet');
	rmSync(folder, { recursive: true });
});

test('stays calm when the whole folder is deleted', async (t) => {
	const folder = makeProject();
	const { project, next } = follow(t, folder);
	await project.start();
	await next(1);
	rmSync(folder, { recursive: true });
	assert.equal((await next(2)).project, null);
	// Windows repeats the name of a deleted folder for ever to whoever is still watching it.
	const before = performance.eventLoopUtilization();
	await pause(500);
	assert.ok(performance.eventLoopUtilization(before).utilization < 0.5, 'it should not keep the computer busy');
});

test('a folder that is not there is no project', async (t) => {
	const { project, next } = follow(t, join(tmpdir(), 'galaxy-viewer-not-there'));
	await project.start();
	assert.equal((await next(1)).project, null);
	project.stop();
});
