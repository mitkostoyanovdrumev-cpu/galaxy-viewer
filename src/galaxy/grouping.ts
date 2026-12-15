/**
 * The ways notes can be grouped into orbits: by top-level folder, by tag, or
 * not at all. Plain data with no Three.js or Obsidian parts, so it can be
 * tested on its own.
 */
import { countOf, type Galaxy } from '../galaxy-model';

export type Grouping = 'folders' | 'tags' | 'none';

/** The orbit for notes without any tag, when grouping by tag. */
const UNTAGGED = 'untagged';

const NEXT: Record<Grouping, Grouping> = { folders: 'tags', tags: 'none', none: 'folders' };

export function nextGrouping(grouping: Grouping): Grouping {
	return NEXT[grouping];
}

/** Each note's group (the orbit it belongs on), or null for notes without one. */
export function groupsOf(galaxy: Galaxy, grouping: Grouping): (string | null)[] {
	if (grouping === 'none') return galaxy.notes.map(() => null);
	if (grouping === 'folders') return galaxy.notes.map((note) => note.orbit);

	// A star can only be in one place, so each note goes by its first tag. A tag
	// that every tagged note has says nothing, so any other tag goes before it.
	const uses = new Map<string, number>();
	let tagged = 0;
	for (const { tags } of galaxy.notes) {
		if (tags.length > 0) tagged++;
		for (const tag of tags) uses.set(tag, (uses.get(tag) ?? 0) + 1);
	}
	return galaxy.notes.map(
		({ tags }) => tags.find((tag) => uses.get(tag)! < tagged) ?? tags[0] ?? UNTAGGED,
	);
}

/** The stats line under the center: "104 notes · 6 orbits", "104 notes · 3 tags" or "104 notes". */
export function groupingStats(galaxy: Galaxy, grouping: Grouping): string {
	const notes = countOf(galaxy.notes.length, 'note');
	if (grouping === 'none') return notes;
	if (grouping === 'folders') return `${notes} · ${countOf(galaxy.orbits.length, 'orbit')}`;
	const tags = new Set(groupsOf(galaxy, 'tags'));
	if (galaxy.notes.some((note) => note.tags.length === 0)) tags.delete(UNTAGGED);
	return `${notes} · ${countOf(tags.size, 'tag')}`;
}
