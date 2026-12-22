/**
 * What a link to the galaxy asks for, for example
 * obsidian://galaxy-viewer?note=Learning/Three.js.md. Any program can open such
 * a link, so all it can do is move the camera and show a note that exists.
 * Plain data with no Obsidian parts, so it can be tested on its own.
 */

const VIEWS = ['tour', 'time-lapse', 'all'] as const;

export type GalaxyRequest = { show: 'note'; note: string } | { show: (typeof VIEWS)[number] };

/** Reads the part of a link after the question mark, or gives null if it only opens the galaxy. */
export function readRequest(params: Readonly<Record<string, string>>): GalaxyRequest | null {
	const note = params.note?.trim();
	if (note) return { show: 'note', note };
	const view = VIEWS.find((name) => name === params.show?.trim().toLowerCase());
	return view ? { show: view } : null;
}

/**
 * The note someone means, as its position in `notes`, or null: by its path,
 * with or without ".md", or else by its name. Capitals don't matter.
 */
export function findNote(
	notes: readonly { path: string; name: string; project?: boolean }[],
	wanted: string,
): number | null {
	const search = simplify(wanted.split('\\').join('/'));
	const find = (test: (note: { path: string; name: string }) => boolean) =>
		notes.findIndex((note) => !note.project && test(note));
	let found = find(({ path }) => simplify(path) === search || simplify(path) === `${search}.md`);
	if (found === -1) found = find(({ name }) => simplify(name) === search);
	return found === -1 ? null : found;
}

/** Lower case, with letters like é always written the same way. */
function simplify(text: string): string {
	return text.trim().normalize('NFC').toLowerCase();
}
