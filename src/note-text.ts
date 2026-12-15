/**
 * The text shown in the note panel. Plain text work with no Obsidian parts,
 * so it can be tested on its own.
 */

/** Blank lines at the very start. */
const LEADING_BLANK_LINES = /^(?:[ \t]*\r?\n)+/;

/**
 * The part of a note worth reading in the panel: without its frontmatter, and
 * without a first heading that just repeats the title (the panel shows the title).
 * @param frontmatterEnd where the frontmatter ends, as Obsidian reports it (if the note has any).
 */
export function noteBody(text: string, title: string, frontmatterEnd?: number): string {
	let body = frontmatterEnd === undefined ? text : text.slice(frontmatterEnd);
	body = body.replace(LEADING_BLANK_LINES, '');
	const heading = body.match(/^#[ \t]+(.+?)[ \t]*(?:\r?\n|$)/);
	if (heading && heading[1]!.trim().toLowerCase() === title.trim().toLowerCase()) {
		body = body.slice(heading[0].length).replace(LEADING_BLANK_LINES, '');
	}
	return body;
}

/** The line under the panel's title, e.g. "Learning · 7 links". */
export function noteMeta(folder: string | null, links: number): string {
	const where = folder ?? 'Main folder';
	const count = links === 0 ? 'no links' : `${links} link${links === 1 ? '' : 's'}`;
	return `${where} · ${count}`;
}
