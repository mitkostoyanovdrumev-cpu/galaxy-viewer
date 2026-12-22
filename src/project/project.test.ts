import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProject, describeFile, isProjectPart } from './project';

const file = (path: string, text = '') => ({ path, text, created: 1 });
const uses = (path: string, files: ReturnType<typeof file>[]) =>
	buildProject('Robot', files).parts.find((part) => part.path === path)!.uses;

test('code, start files and descriptions are parts', () => {
	for (const path of ['main.py', 'tools/apps.py', 'start.bat', 'bridge.gs', 'CLAUDE.md', 'README.txt', 'README']) {
		assert.ok(isProjectPart(path), path);
	}
});

test('keys, logins, logs and saved data are never opened', () => {
	const closed = [
		'gemini_key.dat', '.spotify_token', 'google_config.json', 'session.json', 'conversation_log.txt', 'memory.json',
		'.env', 'secrets.py', 'credentials.js', 'token.py', 'cert.pem', 'notes.txt', 'wake_model/hey.onnx',
	];
	for (const path of closed) assert.equal(isProjectPart(path), false, path);
	assert.ok(isProjectPart('gemini_key.py'), 'code that only looks up a key is fine');
});

test('installed packages, hidden folders and build output are left out', () => {
	for (const path of ['node_modules/x/index.js', '.git/hook.py', 'venv/lib/a.py', 'tools/__pycache__/a.py', 'dist/app.js', 'lib.min.js']) {
		assert.equal(isProjectPart(path), false, path);
	}
});

test('what Jarvis saves while he works is left out, but not the code that saves it', () => {
	for (const path of ['browser_profile/Default/Extensions/x/1.0_0/page.js', 'missions/2026-12-22 Headsets.md']) {
		assert.equal(isProjectPart(path), false, path);
	}
	for (const path of ['tools/browser.py', 'tools/missions.py', 'mission_control.html']) assert.ok(isProjectPart(path), path);
});

test('a file that is not a part never gets into the project, whatever it says', () => {
	const project = buildProject('Robot', [file('main.py'), file('gemini_key.dat', 'AIza-very-secret')]);
	assert.deepEqual(project.parts.map((part) => part.path), ['main.py']);
	assert.ok(!JSON.stringify(project).includes('very-secret'));
});

test('a Python file is described by its docstring, with wrapped lines joined', () => {
	assert.equal(describeFile('a.py', '"""Opens apps.\nAnd closes\nthem.\n\nMore here."""\nimport os'), 'Opens apps. And closes them.\n\nMore here.');
	assert.equal(describeFile('a.py', '#!/usr/bin/env python\n# Opens apps.\n# And closes them.\nimport os'), 'Opens apps. And closes them.');
	assert.equal(describeFile('a.py', '"""In C:\\\\Robot."""'), 'In C:\\Robot.');
	assert.equal(describeFile('a.py', 'import os\nX = """not a description"""'), '');
});

test('other files are described by their first comment, title or paragraph', () => {
	assert.equal(describeFile('a.gs', '// The bridge.\n// It answers.\nvar x;'), 'The bridge. It answers.');
	assert.equal(describeFile('a.ts', '/**\n * Finds notes\n * by name.\n */\nexport {}'), 'Finds notes by name.');
	assert.equal(describeFile('a.md', '# Robot - a helper\n\nLives in `C:\\Robot`.\nTalks.\n\n## Files\n- x'), 'Robot - a helper\n\nLives in C:\\Robot. Talks.');
	assert.equal(describeFile('README.txt', 'ROBOT\r\n=====\r\n\r\nEvery day\r\n  start.bat   talk\r\n'), 'ROBOT\n\nEvery day start.bat talk');
	assert.equal(describeFile('a.css', 'body {}'), '');
});

test('a start file says its title and what it runs', () => {
	const text = '@echo off\r\ncd /d "%~dp0"\r\ntitle Robot check\r\npy -3.12 main.py check\r\npause\r\n';
	assert.equal(describeFile('check.bat', text), 'Robot check. Runs main.py check.');
	const setup = 'title Setup\npy -3.12 -m pip install -r requirements.txt\npy -3.12 main.py check\n';
	assert.equal(describeFile('setup.bat', setup), 'Setup. Runs main.py check.', 'installing packages is not running a file');
	assert.equal(describeFile('b.bat', '@echo off\r\nrem Starts it.\r\nnode app.js\r\n'), 'Starts it. Runs app.js.');
});

test('a very long description is cut off after a word', () => {
	const about = describeFile('a.py', `"""${'word '.repeat(400)}"""`);
	assert.ok(about.length < 710 && about.endsWith('word …'));
});

test('Python: which file uses which', () => {
	const files = [
		file('main.py', 'import os\nimport brain, audio as a\nfrom settings import (\n  VOICE,  # the voice\n  SPEED)\n'),
		file('brain.py', 'from tools import (apps, web,  # noqa\n    confirmations)\n'),
		file('audio.py'),
		file('settings.py'),
		file('tools/__init__.py', 'import settings\n\ndef load():\n    from tools import apps\n'),
		file('tools/apps.py', 'from tools import tool\nfrom tools.windows import find\n'),
		file('tools/web.py', 'from . import apps\nfrom .windows import x\nfrom .. import settings\n'),
		file('tools/windows.py'),
	];
	assert.deepEqual(uses('main.py', files), ['audio.py', 'brain.py', 'settings.py']);
	assert.deepEqual(uses('brain.py', files), ['tools/__init__.py', 'tools/apps.py', 'tools/web.py']);
	assert.deepEqual(uses('tools/__init__.py', files), ['settings.py', 'tools/apps.py']);
	assert.deepEqual(uses('tools/apps.py', files), ['tools/__init__.py', 'tools/windows.py']);
	assert.deepEqual(uses('tools/web.py', files), ['settings.py', 'tools/apps.py', 'tools/windows.py']);
});

test('scripts: which file uses which', () => {
	const files = [
		file('src/app.ts', `import { x } from './lib/util';\nimport 'three';\nconst y = require("../tool.js");`),
		file('src/lib/util.ts'),
		file('tool.js'),
	];
	assert.deepEqual(uses('src/app.ts', files), ['src/lib/util.ts', 'tool.js']);
});

test('start files and descriptions use the files they name; code only other kinds of files', () => {
	const files = [
		file('start.bat', 'py -3.12 main.py'),
		file('README.txt', 'start.bat starts him. See tools\\apps.py, and x.py.'),
		file('main.py', '"""Started by start.bat. The thinking is in brain.py."""'),
		file('brain.py'),
		file('tools/apps.py'),
		file('a/x.py'),
		file('b/x.py'),
	];
	assert.deepEqual(uses('start.bat', files), ['main.py']);
	assert.deepEqual(uses('README.txt', files), ['start.bat', 'tools/apps.py'], 'two files are called x.py, so it could be either');
	assert.deepEqual(uses('main.py', files), ['start.bat']);
});

test('the project is described by its readme, or else its CLAUDE.md', () => {
	const text = (about: string) => `# ${about}\n`;
	assert.equal(buildProject('Robot', [file('README.md', text('From readme')), file('CLAUDE.md', text('From claude'))]).about, 'From readme');
	assert.equal(buildProject('Robot', [file('README.txt', 'From txt'), file('CLAUDE.md', text('From claude'))]).about, 'From claude');
	assert.equal(buildProject('Robot', [file('main.py')]).about, '');
});

test('a file that stands for its folder is named after it', () => {
	const { parts } = buildProject('Robot', [file('tools/__init__.py'), file('tools/apps.py'), file('main.py')]);
	assert.deepEqual(parts.map(({ name, folder }) => [name, folder]), [
		['main.py', null], ['tools/__init__.py', 'tools'], ['apps.py', 'tools'],
	]);
});
