/**
 * A project folder outside the vault, as the galaxy sees it: which files it is
 * made of, what each one does and which ones use each other. Plain text work
 * with no file access, so it can be tested on its own.
 */

/** A file in the project folder. Paths are inside that folder, with forward slashes. */
export interface ProjectFile {
	path: string;
	text: string;
	/** When it was created, in ms since 1970. */
	created: number;
}

/** A file as a star: what it's called, what it does and which other files it uses. */
export interface ProjectPart {
	path: string;
	name: string;
	/** The top-level folder it's in, or null if it's in the project's main folder. */
	folder: string | null;
	/** What the file says about itself, or '' if it says nothing. */
	about: string;
	/** The paths of the parts it uses. */
	uses: string[];
	created: number;
}

export interface Project {
	name: string;
	about: string;
	parts: ProjectPart[];
}

/**
 * The only kinds of file that are ever opened: code, start files and
 * descriptions. Everything else (keys, logins, logs, saved data) stays closed.
 */
const KINDS = new Set(
	'py js mjs cjs ts tsx jsx gs html css bat cmd ps1 sh cs c h cpp hpp java kt rs go rb php lua md'.split(' '),
);

/** Folders with things other people made, or that a computer made. Jarvis saves his own browser and his missions in the last two. */
const SKIPPED_FOLDERS = new Set(
	'node_modules venv env __pycache__ site-packages dist build out target vendor coverage browser_profile missions'.split(' '),
);

/** Files that hold secrets in spite of their kind, such as secrets.py. */
const PRIVATE_NAME = /^(secrets?|credentials?|passwords?|tokens?|api_?keys?)\./i;

/** True for a folder the project is really made of. */
export function isProjectFolder(name: string): boolean {
	return !name.startsWith('.') && !SKIPPED_FOLDERS.has(name.toLowerCase());
}

/** True for a file that becomes a star, and that may therefore be opened. */
export function isProjectPart(path: string): boolean {
	const folders = path.split('/');
	const name = folders.pop()!;
	if (!folders.every(isProjectFolder) || name.startsWith('.') || PRIVATE_NAME.test(name)) return false;
	if (/^readme(\.txt)?$/i.test(name)) return true;
	return KINDS.has(extensionOf(name)) && !name.includes('.min.');
}

/** Builds the project from its files. Files that aren't parts are left out. */
export function buildProject(name: string, files: readonly ProjectFile[]): Project {
	const own = files.filter((file) => isProjectPart(file.path)).sort((a, b) => a.path.localeCompare(b.path));
	const paths = new Set(own.map((file) => file.path));
	const parts = own.map(({ path, text, created }): ProjectPart => ({
		path,
		name: partName(path),
		folder: path.includes('/') ? path.slice(0, path.indexOf('/')) : null,
		about: describeFile(path, text),
		uses: filesUsedBy(path, text, paths),
		created,
	}));
	const introduction = ['readme.md', 'claude.md', 'readme.txt', 'readme']
		.map((wanted) => parts.find((part) => part.path.toLowerCase() === wanted && part.about !== ''))
		.find((part) => part !== undefined);
	return { name, about: introduction?.about ?? '', parts };
}

/** The file's name. A file that stands for its whole folder is named after it, e.g. "tools/__init__.py". */
function partName(path: string): string {
	const pieces = path.split('/');
	const name = pieces.pop()!;
	const folder = pieces.pop();
	return folder !== undefined && /^(__init__|index|mod)\.\w+$/.test(name) ? `${folder}/${name}` : name;
}

/** The longest a description gets, in characters. */
const LONGEST = 700;

/** What a file says about itself at its very start. */
export function describeFile(path: string, text: string): string {
	const start = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
	const kind = extensionOf(path);
	let about: string;
	if (kind === 'py') {
		const quoted = start.match(/^(?:[ \t]*(?:#.*)?\n)*[ \t]*[rRuU]?("""|''')([\s\S]*?)\1/);
		about = quoted ? quoted[2]!.replace(/\\\\/g, '\\') : leadingComments(start, /^[ \t]*#(?!!)[ \t]?/);
	} else if (kind === 'bat' || kind === 'cmd') about = describeBatch(start);
	else if (kind === 'md' || kind === 'txt' || kind === '') about = describeDocument(start);
	else if (kind === 'html') about = start.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '';
	else if (kind === 'sh' || kind === 'rb' || kind === 'ps1') about = leadingComments(start, /^[ \t]*#(?!!)[ \t]?/);
	else {
		const block = start.match(/^\s*\/\*+([\s\S]*?)\*\//);
		about = block ? block[1]!.replace(/^[ \t]*\*[ \t]?/gm, '') : leadingComments(start, /^[ \t]*\/\/+[ \t]?/);
	}
	return tidy(about);
}

/** The comment lines at the top of a file, without their markers. */
function leadingComments(text: string, marker: RegExp): string {
	const lines: string[] = [];
	for (const line of text.split('\n')) {
		if (marker.test(line)) lines.push(line.replace(marker, ''));
		else if (lines.length > 0 || (line.trim() !== '' && !line.startsWith('#!'))) break;
	}
	return lines.join('\n');
}

/** A start file rarely explains itself, so: its comments or window title, and what it runs. */
function describeBatch(text: string): string {
	const lines = text.split('\n').filter((line) => !/^\s*@?echo off\s*$/i.test(line));
	const comments = leadingComments(lines.join('\n'), /^[ \t]*@?(?:rem[ \t]+|::+[ \t]?)/i);
	const title = text.match(/^\s*title[ \t]+(.+)$/im)?.[1]!.trim() ?? '';
	const runs = [...text.matchAll(/^\s*(?:start\s+)?(?:py|pythonw?|node)(?:\.exe)?\s+(?:-\d[\d.]*\s+)?([\w./\\][\w./\\-]*\.\w+[^\n&|>]*)/gim)]
		.map((match) => match[1]!.trim());
	const what = comments !== '' ? comments : title === '' ? '' : `${title}.`;
	return [what, runs.length > 0 ? `Runs ${[...new Set(runs)].join(', then ')}.` : ''].join(' ');
}

/** A document's title and its first paragraph. */
function describeDocument(text: string): string {
	const body = text
		.replace(/^---\n[\s\S]*?\n---\n/, '')
		.replace(/^[=-]{3,}[ \t]*$/gm, '')
		.replace(/[`*]/g, '')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
	const blocks = body.split(/\n\s*\n/).map((block) => block.trim()).filter((block) => block !== '');
	return blocks
		.slice(0, 2)
		.map((block) => block.replace(/^#+[ \t]*/, ''))
		.join('\n\n');
}

/** Joins wrapped lines, keeps paragraphs apart and cuts a very long text off after a word. */
function tidy(text: string): string {
	const paragraphs = text.split(/\n[ \t]*\n/).map((paragraph) => paragraph.replace(/\s+/g, ' ').trim());
	const whole = paragraphs.filter((paragraph) => paragraph !== '').join('\n\n');
	if (whole.length <= LONGEST) return whole;
	return `${whole.slice(0, LONGEST).replace(/\s+\S*$/, '')} …`;
}

/** The other parts a file uses: the code it loads, and the files it names. */
export function filesUsedBy(path: string, text: string, paths: ReadonlySet<string>): string[] {
	const used = new Set<string>();
	const kind = extensionOf(path);
	if (kind === 'py') for (const file of pythonImports(path, text, paths)) used.add(file);
	for (const match of text.matchAll(/(?:\bfrom|\bimport|\brequire\(|\bimport\()\s*['"](\.[^'"\n]+)['"]/g)) {
		const file = scriptFile(path, match[1]!, paths);
		if (file) used.add(file);
	}
	// Code often mentions its neighbours in passing, so there a name only counts for another
	// kind of file, such as the start file that runs it.
	const isCode = !['bat', 'cmd', 'ps1', 'sh', 'html', 'md', 'txt', ''].includes(kind);
	for (const file of filesNamedIn(text, paths)) {
		if (!isCode || extensionOf(file) !== kind) used.add(file);
	}
	used.delete(path);
	return [...used].sort((a, b) => a.localeCompare(b));
}

/** The project's own files that a Python file imports. */
function pythonImports(path: string, text: string, paths: ReadonlySet<string>): Set<string> {
	const found = new Set<string>();
	const here = folderOf(path);
	const code = text.replace(/\r\n?/g, '\n');
	for (const match of code.matchAll(/^[ \t]*from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n]*)/gm)) {
		const [, dots, module, list] = match as unknown as [string, string, string, string];
		const names = list.replace(/#[^\n]*/g, '').replace(/[()\\]/g, ' ').split(',')
			.map((name) => name.trim().split(/\s+/)[0]!)
			.filter((name) => name !== '');
		// "from tools import apps" uses tools/apps.py; "from tools import tool" uses tools itself.
		let itself = false;
		for (const name of names) {
			const file = pythonFile([module, name].filter(Boolean).join('.'), here, dots.length, paths);
			if (file) found.add(file);
			else itself = true;
		}
		const whole = itself && module !== '' ? pythonFile(module, here, dots.length, paths) : null;
		if (whole) found.add(whole);
	}
	for (const match of code.matchAll(/^[ \t]*import[ \t]+([\w. \t,]+)/gm)) {
		for (const item of match[1]!.split(',')) {
			const file = pythonFile(item.trim().split(/\s+/)[0]!, here, 0, paths);
			if (file) found.add(file);
		}
	}
	return found;
}

/** The file a Python module is in: next to the file that asks for it, or in a folder above that. */
function pythonFile(module: string, here: string[], dots: number, paths: ReadonlySet<string>): string | null {
	if (module === '') return null;
	const inside = module.split('.');
	// One dot means this folder and each further dot one folder up; without dots, look all the way up.
	const starts = dots > 0 ? [here.slice(0, Math.max(0, here.length - dots + 1))] : here.map((_, i) => here.slice(0, here.length - i));
	if (dots === 0) starts.push([]);
	for (const start of starts) {
		const place = [...start, ...inside].join('/');
		for (const file of [`${place}.py`, `${place}/__init__.py`]) if (paths.has(file)) return file;
	}
	return null;
}

/** The file behind a script's "./name". */
function scriptFile(path: string, target: string, paths: ReadonlySet<string>): string | null {
	const place = folderOf(path);
	for (const step of target.split('/')) {
		if (step === '..') place.pop();
		else if (step !== '.' && step !== '') place.push(step);
	}
	const file = place.join('/');
	const endings = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '/index.ts', '/index.js'];
	return endings.map((ending) => file + ending).find((candidate) => paths.has(candidate)) ?? null;
}

/** The project's files that a text names, by their path, or by a name that only one file has. */
function filesNamedIn(text: string, paths: ReadonlySet<string>): string[] {
	const byName = new Map<string, string | null>();
	for (const path of paths) {
		const name = path.split('/').pop()!;
		byName.set(name, byName.has(name) ? null : path);
	}
	const found: string[] = [];
	for (const [word] of text.matchAll(/[\w./\\-]+\.\w+/g)) {
		const named = word.replace(/\\/g, '/').replace(/^(\.?\/)+/, '');
		const file = paths.has(named) ? named : byName.get(named);
		if (file) found.push(file);
	}
	return found;
}

function folderOf(path: string): string[] {
	return path.split('/').slice(0, -1);
}

/** "tools/Apps.PY" → "py"; "README" → "". */
function extensionOf(path: string): string {
	return path.split('/').pop()!.match(/\.(\w+)$/)?.[1]!.toLowerCase() ?? '';
}
