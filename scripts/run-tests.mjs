// Runs the unit tests (every src/**/*.test.ts file): esbuild turns each one
// into plain JavaScript, then Node's built-in test runner runs them.
// Tests must not import 'obsidian': it only exists inside the Obsidian app.
import esbuild from 'esbuild';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const outdir = 'node_modules/.cache/galaxy-viewer-tests';

const tests = readdirSync('src', { recursive: true })
	.map((file) => path.join('src', file).split(path.sep).join('/'))
	.filter((file) => file.endsWith('.test.ts'));

if (tests.length === 0) {
	console.log('No tests found.');
	process.exit(0);
}

await esbuild.build({
	entryPoints: tests,
	outdir,
	outbase: 'src',
	bundle: true,
	platform: 'node',
	format: 'esm',
	outExtension: { '.js': '.mjs' },
	sourcemap: 'inline',
	logLevel: 'warning',
});

// Run each built file directly: a file that uses node:test runs its own tests.
// (`node --test` would skip them, because it ignores anything in node_modules.)
let failed = false;
for (const file of tests) {
	const built = path.join(outdir, path.relative('src', file)).replace(/\.ts$/, '.mjs');
	const result = spawnSync(process.execPath, [built], { stdio: 'inherit' });
	if (result.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
