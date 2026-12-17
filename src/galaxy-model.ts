/**
 * The vault as the galaxy sees it: which notes there are, which orbit (top-level
 * folder) each one sits on, and which notes link to which. Plain data with no
 * Obsidian imports, so it can be tested on its own.
 */

/** A note file, as Obsidian describes it. */
export interface NoteFile {
	/** Path inside the vault, e.g. "Projects/Plan.md". */
	path: string;
	/** File name without ".md", e.g. "Plan". */
	basename: string;
	/** Its tags as Obsidian gives them, e.g. "#work" or "#work/ideas". */
	tags?: readonly string[];
	/** When it was created, in ms since 1970. */
	created?: number;
}

/**
 * Obsidian's link index (`app.metadataCache.resolvedLinks`): for each file,
 * the files it links to and how many times.
 */
export type LinkIndex = Record<string, Record<string, number>>;

/** A note: a star in the galaxy. The files of the project folder are stars too (see project/in-galaxy.ts). */
export interface GalaxyNote {
	/** Path inside the vault, e.g. "Projects/Plan.md". */
	path: string;
	/** The note's name, e.g. "Plan". */
	name: string;
	/** The top-level folder the note is in, or null if it's in the vault's main folder. */
	orbit: string | null;
	/** Its top-level tags in lower case, without the #, e.g. "work". */
	tags: string[];
	/** When it was created, in ms since 1970. */
	created: number;
	/** True for the project folder and its files, which aren't in the vault. */
	project?: boolean;
}

/** A link from one note to another, as positions in {@link Galaxy.notes}. */
export interface GalaxyLink {
	from: number;
	to: number;
}

/** Everything the galaxy needs to know about the vault. */
export interface Galaxy {
	notes: GalaxyNote[];
	/** The top-level folders that hold at least one note, sorted by name. */
	orbits: string[];
	/** Every link from one note to another, each once. */
	links: GalaxyLink[];
	/** The project itself, as its position in `notes`, if it's in this galaxy. */
	core?: number;
}

/** Builds the galaxy from the vault's notes and Obsidian's link index. */
export function buildGalaxy(files: readonly NoteFile[], linkIndex: LinkIndex): Galaxy {
	const notes: GalaxyNote[] = files.map((file) => ({
		path: file.path,
		name: file.basename,
		orbit: topFolder(file.path),
		tags: topTags(file.tags ?? []),
		created: file.created ?? 0,
	}));

	const orbits = [...new Set(notes.map((note) => note.orbit))]
		.filter((orbit): orbit is string => orbit !== null)
		.sort((a, b) => a.localeCompare(b));

	// Only links from a note to a different note count: links to attachments,
	// to notes that don't exist and from other kinds of files are left out.
	const position = new Map(notes.map((note, i) => [note.path, i]));
	const links: GalaxyLink[] = [];
	for (const [fromPath, targets] of Object.entries(linkIndex)) {
		const from = position.get(fromPath);
		if (from === undefined) continue;
		for (const toPath of Object.keys(targets)) {
			const to = position.get(toPath);
			if (to !== undefined && to !== from) links.push({ from, to });
		}
	}

	return { notes, orbits, links };
}

/** The totals as one line, e.g. "104 notes · 6 orbits · 358 links". */
export function totalsText(galaxy: Galaxy): string {
	return [
		countOf(galaxy.notes.length, 'note'),
		countOf(galaxy.orbits.length, 'orbit'),
		countOf(galaxy.links.length, 'link'),
	].join(' · ');
}

/** "1 note", "2 notes", "0 notes". */
function countOf(count: number, word: string): string {
	return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** "#Work/ideas" and "#work" → "work", once. */
function topTags(tags: readonly string[]): string[] {
	return [...new Set(tags.map((tag) => tag.replace(/^#/, '').split('/')[0]!.toLowerCase()))];
}

/** "Projects/Old/Plan.md" → "Projects"; "Home.md" → null. */
function topFolder(path: string): string | null {
	const slash = path.indexOf('/');
	return slash === -1 ? null : path.slice(0, slash);
}
