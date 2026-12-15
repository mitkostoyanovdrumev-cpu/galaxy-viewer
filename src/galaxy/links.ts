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

/** Up to this many lines, each one is drawn at full strength. */
const PLENTY_OF_LINES = 400;

/**
 * How much fainter to draw each line when there are this many, from 1 (not at
 * all) down towards 0: thousands of crossing lines would add up to a white blur.
 */
export function linkFaintness(lines: number): number {
	return Math.min(1, (PLENTY_OF_LINES / Math.max(1, lines)) ** 0.75);
}
