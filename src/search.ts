/**
 * Finds notes by name. Plain text work with no Obsidian parts, so it can be
 * tested on its own.
 */

/**
 * The notes whose name matches the search, as positions in `names`, best match
 * first: the exact name, then names that start with the search, then names with
 * a word that starts with it, then the rest. Every word of the search must be
 * in the name, in any order. An empty search matches nothing.
 */
export function findMatches(names: readonly string[], query: string): number[] {
	const search = simplify(query).trim();
	if (search === '') return [];
	const words = search.split(/\s+/);

	const found: { index: number; name: string; rank: number }[] = [];
	names.forEach((original, index) => {
		const name = simplify(original);
		if (words.every((word) => name.includes(word))) {
			found.push({ index, name, rank: rankOf(name, search) });
		}
	});
	found.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name));
	return found.map((match) => match.index);
}

/** "no matches", "1 match", "5 matches". */
export function matchCountText(count: number): string {
	if (count === 0) return 'no matches';
	return count === 1 ? '1 match' : `${count} matches`;
}

/** How good a match is: lower is better. */
function rankOf(name: string, search: string): number {
	if (name === search) return 0;
	if (name.startsWith(search)) return 1;
	if (name.includes(` ${search}`)) return 2;
	return 3;
}

/** Lower case and without accents, so "cafe" finds "Café". */
function simplify(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();
}
