/**
 * Keeps the galaxy up to date while the vault changes: whether anything the
 * galaxy shows has changed, and which note is which afterwards. Plain data
 * with no Three.js or Obsidian parts, so it can be tested on its own.
 */
import type { Galaxy } from '../galaxy-model';

/** True if both galaxies have the same notes (with the same tags and dates) and the same links. */
export function sameGalaxy(a: Galaxy, b: Galaxy): boolean {
	if (a.notes.length !== b.notes.length || a.links.length !== b.links.length) return false;
	const before = describe(a);
	return describe(b).every((line, i) => line === before[i]);
}

/** Everything the galaxy shows as lines of text, always in the same order. */
function describe(galaxy: Galaxy): string[] {
	// Some programs save a file by making a new one, so a project file's date says nothing.
	const notes = galaxy.notes.map((note) => JSON.stringify([note.path, note.project ? 0 : note.created, ...note.tags]));
	const links = galaxy.links.map(({ from, to }) =>
		JSON.stringify([galaxy.notes[from]!.path, galaxy.notes[to]!.path]),
	);
	return [...notes.sort(), ...links.sort()];
}

/** Remembers which notes were renamed or moved since the galaxy was last updated. */
export class RenameLog {
	private readonly origins = new Map<string, string>();

	add(from: string, to: string): void {
		const origin = this.oldPath(from);
		this.origins.delete(from);
		this.origins.set(to, origin);
	}

	/** Where the note at `path` was when the galaxy was last updated. */
	oldPath(path: string): string {
		return this.origins.get(path) ?? path;
	}

	clear(): void {
		this.origins.clear();
	}
}

/** For each new note, its position among the old notes, or null if it wasn't there. */
export function carryOver(
	oldPaths: readonly string[],
	newPaths: readonly string[],
	renames: RenameLog,
): (number | null)[] {
	const positions = new Map(oldPaths.map((path, i) => [path, i]));
	return newPaths.map((path) => positions.get(renames.oldPath(path)) ?? null);
}
