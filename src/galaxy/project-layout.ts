/**
 * Where the project's small system sits: a core just outside the galaxy's last
 * orbit, with the project's files on rings around it. Plain math, so it can be
 * tested on its own.
 */
import type { Galaxy } from '../galaxy-model';
import { seededRandom } from '../space/starfield';
import type { OrbitingPlace, StarPlacement } from './layout';

export const PROJECT = {
	/** The size of the glowing core. */
	coreRadius: 6.5,
	/** The first ring's distance from the core's middle, and the distance between two rings. */
	firstRing: 17,
	ringGap: 10.5,
	/** The room each star gets along its ring: a crowded ring gets wider. */
	starRoom: 5.4,
	/** Space around the outer ring, and between the system and the galaxy. */
	margin: 3,
	gap: 7,
	/** The system is shrunk to fit if it would get bigger than this. */
	maxRadius: 46,
	/** A folder with fewer files than this shares the outer ring, and there are no more rings than this. */
	smallFolder: 3,
	mostRings: 4,
	/** How long it takes to go round the galaxy once, and how long the first ring takes, in seconds. */
	lapSeconds: 320,
	ringSeconds: 48,
	/** Where it is at the start: in front of the galaxy, a bit to the right. */
	startAngle: 0.85,
	minStarSize: 1.5,
	maxStarSize: 2.9,
} as const;

export interface ProjectLayout {
	/** The project itself, as its position in `galaxy.notes`. */
	core: number;
	/** Where the middle of the system goes round the galaxy. */
	center: OrbitingPlace;
	/** The size of the core, the rings, and the whole system. */
	coreRadius: number;
	rings: number[];
	radius: number;
}

/**
 * Places the project's system, or returns null if there is no project.
 * @param links how many links each note has.
 * @param edge the galaxy's outer edge.
 */
export function layoutProject(
	galaxy: Galaxy,
	links: readonly number[],
	edge: number,
): { layout: ProjectLayout; stars: StarPlacement[]; reach: number } | null {
	const core = galaxy.core;
	if (core === undefined) return null;

	const members = ringMembers(galaxy, core);
	const rings: number[] = [];
	for (const ring of members) {
		const roomy = (ring.length * PROJECT.starRoom) / (2 * Math.PI);
		const next = rings.length === 0 ? PROJECT.firstRing : rings[rings.length - 1]! + PROJECT.ringGap;
		rings.push(Math.max(next, roomy));
	}
	const full = (rings[rings.length - 1] ?? PROJECT.coreRadius) + PROJECT.margin;
	const scale = Math.min(1, PROJECT.maxRadius / full);
	const radius = full * scale;

	const center: OrbitingPlace = {
		radius: edge + PROJECT.gap + radius,
		angle: PROJECT.startAngle,
		height: 0,
		speed: (2 * Math.PI) / PROJECT.lapSeconds,
	};

	const most = Math.max(1, ...members.flat().map((note) => links[note]!));
	const stars = members.flatMap((ring, r) => {
		const random = seededRandom(ring.length * 7 + r + 1);
		const phase = random() * 2 * Math.PI;
		return ring.map((note, k): StarPlacement => {
			const share = Math.sqrt(links[note]! / most);
			return {
				note,
				orbit: -1,
				radius: rings[r]! * scale,
				angle: phase + (2 * Math.PI * k) / ring.length,
				height: 0,
				speed: ((2 * Math.PI) / PROJECT.ringSeconds) * (rings[0]! / rings[r]!) ** 0.8,
				links: links[note]!,
				size: (PROJECT.minStarSize + (PROJECT.maxStarSize - PROJECT.minStarSize) * share) * scale,
				brightness: 0.6 + 0.4 * share,
				around: center,
			};
		});
	});

	return {
		layout: { core, center, coreRadius: PROJECT.coreRadius * scale, rings: rings.map((ring) => ring * scale), radius },
		stars,
		reach: center.radius + radius,
	};
}

/** Which files go on which ring: the main folder's inside, then each folder, and small folders together outside. */
function ringMembers(galaxy: Galaxy, core: number): number[][] {
	const folders = new Map<string | null, number[]>();
	galaxy.notes.forEach((note, i) => {
		if (!note.project || i === core) return;
		const list = folders.get(note.orbit) ?? [];
		list.push(i);
		folders.set(note.orbit, list);
	});
	for (const list of folders.values()) {
		list.sort((a, b) => galaxy.notes[a]!.path.localeCompare(galaxy.notes[b]!.path));
	}
	const main = folders.get(null);
	folders.delete(null);
	const byName = [...folders.entries()].sort(([a], [b]) => a!.localeCompare(b!));
	// The biggest folders get a ring of their own, as long as there is room.
	const own = byName
		.filter(([, list]) => list.length >= PROJECT.smallFolder)
		.sort((a, b) => b[1].length - a[1].length)
		.slice(0, PROJECT.mostRings - (main ? 1 : 0))
		.map(([name]) => name);
	const rings = byName.filter(([name]) => own.includes(name)).map(([, list]) => list);
	const rest = byName.filter(([name]) => !own.includes(name)).flatMap(([, list]) => list);
	if (rest.length > 0) {
		if (rings.length > 0) rings[rings.length - 1] = [...rings[rings.length - 1]!, ...rest];
		else rings.push(rest);
	}
	return main ? [main, ...rings] : rings;
}
