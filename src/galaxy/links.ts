/**
 * The lines between linked notes. Plain data with no Three.js parts, so it can
 * be tested on its own.
 */
import type { GalaxyLink } from '../galaxy-model';

/** Two linked notes, as positions in `galaxy.notes`, smaller one first. */
export type LinkPair = [number, number];

/**
 * One line per pair of linked notes: when two notes link to each other, they
 * still get a single line. Sorted, so the same links always give the same lines.
 */
export function linkPairs(links: readonly GalaxyLink[]): LinkPair[] {
	const seen = new Set<string>();
	const pairs: LinkPair[] = [];
	for (const { from, to } of links) {
		const pair: LinkPair = from < to ? [from, to] : [to, from];
		const key = `${pair[0]}:${pair[1]}`;
		if (seen.has(key)) continue;
		seen.add(key);
		pairs.push(pair);
	}
	return pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** The notes that share a line with `note`. */
export function linkedNotes(pairs: readonly LinkPair[], note: number): Set<number> {
	const linked = new Set<number>();
	for (const [a, b] of pairs) {
		if (a === note) linked.add(b);
		else if (b === note) linked.add(a);
	}
	return linked;
}
