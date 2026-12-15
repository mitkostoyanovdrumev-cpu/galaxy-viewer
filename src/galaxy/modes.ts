/**
 * The route of the auto tour and the order of the time-lapse. Plain data with
 * no Three.js or Obsidian parts, so it can be tested on its own.
 */
import type { LinkPair } from './links';

/**
 * The order the tour visits the notes in, as positions in `galaxy.notes`. It
 * starts at the center (or the most linked note) and follows links where it
 * can, to the most linked neighbour first. When it runs out of links to
 * follow, it carries on from the most linked note it hasn't visited.
 */
export function tourRoute(noteCount: number, pairs: readonly LinkPair[], start: number | null): number[] {
	const neighbours: number[][] = Array.from({ length: noteCount }, () => []);
	for (const [a, b] of pairs) {
		neighbours[a]!.push(b);
		neighbours[b]!.push(a);
	}
	const byLinks = (a: number, b: number) => neighbours[b]!.length - neighbours[a]!.length || a - b;
	const mostLinked = neighbours.map((_, note) => note).sort(byLinks);
	for (const list of neighbours) list.sort(byLinks);

	const route: number[] = [];
	const visited = new Set<number>();
	let rest = 0; // how far through mostLinked we've looked
	let next: number | undefined = start ?? mostLinked[0];
	while (next !== undefined) {
		route.push(next);
		visited.add(next);
		next = neighbours[next]!.find((note) => !visited.has(note));
		if (next === undefined) {
			while (rest < mostLinked.length && visited.has(mostLinked[rest]!)) rest++;
			next = mostLinked[rest];
		}
	}
	return route;
}

/** For each note, its place in the order the notes were created: 0 for the oldest. */
export function appearanceOrder(notes: readonly { path: string; created: number }[]): number[] {
	const oldestFirst = notes
		.map((_, i) => i)
		.sort((a, b) => notes[a]!.created - notes[b]!.created || notes[a]!.path.localeCompare(notes[b]!.path));
	const order = new Array<number>(notes.length);
	oldestFirst.forEach((note, place) => (order[note] = place));
	return order;
}

/** How long the time-lapse of this many notes takes, in seconds. */
export function timelapseSeconds(notes: number): number {
	return Math.min(40, Math.max(8, notes * 0.16));
}
