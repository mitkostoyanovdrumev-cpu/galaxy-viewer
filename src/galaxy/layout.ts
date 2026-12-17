/**
 * Where everything sits in the galaxy: the center note, one orbit per group
 * (a top-level folder or a tag), a star for every other note, and the dust belt. Sizes and
 * spacing are worked out from the vault itself, so the galaxy grows with it.
 * Plain math with no Three.js or Obsidian parts, so it can be tested on its own.
 */
import type { Galaxy } from '../galaxy-model';
import { groupsOf, type Grouping } from './grouping';
import { layoutProject, type ProjectLayout } from './project-layout';
import { seededRandom } from '../space/starfield';

export const LAYOUT = {
	/** The outer edge of the glowing disc around the black hole in the center. */
	holeRadius: 140,
	/** Notes in the vault's main folder sit between the black hole and this distance from the center. */
	coreRadius: 174,
	/** The innermost orbit's distance from the center. */
	firstOrbit: 188,
	/** The usual distance between two orbits. */
	orbitGap: 13,
	/** Space between the belt and the orbits on either side of it. */
	beltMargin: 9.5,
	/** How wide the dust belt is. */
	beltWidth: 15,
	/** The room each star gets along its orbit. In a crowded folder, the stars spread out into a band. */
	starRoom: 5,
	/** How far a star may sit off its orbit line, sideways and up or down. */
	scatter: 1.6,
	heightScatter: 0.9,
	/** The galaxy is shrunk to fit if it would get bigger than this. */
	maxRadius: 290,
	/** Up to this many notes, stars are full size; beyond it, they shrink as the vault fills up. */
	fullSizeNotes: 250,
	/** The smallest they get, as a share of full size. */
	smallestStars: 0.3,
	/** Star size, from the least linked note to the most linked one. */
	minStarSize: 1.6,
	maxStarSize: 4.2,
	/** Without grouping, how much of the disc each star gets to itself. */
	starArea: 250,
	/** How long the innermost orbit takes to go round once, in seconds. */
	innerLapSeconds: 90,
	/** How much slower outer orbits are: 0 would be all the same, 1.5 would be like planets. */
	slowdown: 0.8,
} as const;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** A note's star: where it sits, how it moves and how it looks. */
export interface StarPlacement {
	/** The note, as its position in `galaxy.notes`. */
	note: number;
	/** Its orbit, as its position in `layout.orbits`, or -1 for main-folder notes near the center. */
	orbit: number;
	/** Distance from the center, its angle around it at time 0, and height above the disc. */
	radius: number;
	angle: number;
	height: number;
	/** How fast it goes round, in radians per second. */
	speed: number;
	/** How many links it has, to or from other notes. */
	links: number;
	/** Size (in galaxy units) and brightness (0 to 1): both grow with links. */
	size: number;
	brightness: number;
	/** What it goes round, if that isn't the center of the galaxy: `radius` and the rest then start from there. */
	around?: OrbitingPlace;
}

/** A place on an orbit: all that's needed to work out where something is. */
export type OrbitingPlace = Pick<StarPlacement, 'radius' | 'angle' | 'height' | 'speed'>;

/** A group's orbit. */
export interface OrbitPlacement {
	name: string;
	radius: number;
	/** How far its stars may sit from the orbit line, on either side. */
	spread: number;
	/** How fast its stars go round, in radians per second. */
	speed: number;
	/** How many notes it holds. */
	notes: number;
}

export interface GalaxyLayout {
	/** The center note, as its position in `galaxy.notes`, or null for an empty vault. */
	home: number | null;
	orbits: OrbitPlacement[];
	stars: StarPlacement[];
	/** The dust belt's inner and outer edge. */
	belt: { inner: number; outer: number };
	/** The galaxy's outer edge. */
	radius: number;
	/** How much the galaxy was shrunk to fit: 1 is not at all. */
	scale: number;
	/** The project's own small system, just outside the galaxy, or null if there is none. */
	project: ProjectLayout | null;
	/** How far everything reaches, the project's system included. */
	reach: number;
}

/** The center note: Home.md in the vault's main folder, or else the note with the most links. */
export function pickHome(galaxy: Galaxy): number | null {
	const home = galaxy.notes.findIndex(
		(note) => !note.project && note.orbit === null && note.name.toLowerCase() === 'home',
	);
	if (home !== -1) return home;

	const links = countLinks(galaxy);
	let best: number | null = null;
	galaxy.notes.forEach((note, i) => {
		if (note.project) return;
		if (best === null) {
			best = i;
			return;
		}
		const bestNote = galaxy.notes[best]!;
		if (links[i]! > links[best]! || (links[i] === links[best] && note.path < bestNote.path)) {
			best = i;
		}
	});
	return best;
}

/** Works out where everything in the galaxy goes. */
export function layoutGalaxy(galaxy: Galaxy, grouping: Grouping = 'folders'): GalaxyLayout {
	const home = pickHome(galaxy);
	const links = countLinks(galaxy);
	const groups = groupsOf(galaxy, grouping);

	// The notes of each folder (or tag), leaving out the center note.
	const members = new Map<string, number[]>();
	galaxy.notes.forEach((note, i) => {
		const group = groups[i]!;
		if (i === home || group === null || note.project) return;
		const list = members.get(group) ?? [];
		list.push(i);
		members.set(group, list);
	});

	// Smaller folders go inside, so stars end up spread about evenly.
	const folders = [...members.keys()].sort(
		(a, b) => members.get(a)!.length - members.get(b)!.length || a.localeCompare(b),
	);

	// Orbit distances: the inner half, then the dust belt, then the outer half.
	const innerCount = folders.length <= 1 ? folders.length : Math.ceil(folders.length / 2);
	// Each folder gets a band around its orbit line, wide enough for its stars.
	const starScale = starScaleFor(galaxy.notes.filter((note) => !note.project).length);
	const room = LAYOUT.starRoom * starScale;
	const radii: number[] = [];
	const spreads: number[] = [];
	let belt: { inner: number; outer: number } = {
		inner: LAYOUT.firstOrbit,
		outer: LAYOUT.firstOrbit + LAYOUT.beltWidth,
	};
	folders.forEach((folder, i) => {
		let innerEdge: number;
		if (i === 0) innerEdge = LAYOUT.firstOrbit - LAYOUT.scatter;
		else if (i === innerCount) innerEdge = belt.outer + LAYOUT.beltMargin - LAYOUT.scatter;
		else innerEdge = radii[i - 1]! + spreads[i - 1]! + LAYOUT.orbitGap - 2 * LAYOUT.scatter;
		const area = members.get(folder)!.length * room * room * 1.2;
		const spread = Math.max(LAYOUT.scatter, (Math.sqrt(innerEdge ** 2 + area / Math.PI) - innerEdge) / 2);
		radii.push(innerEdge + spread);
		spreads.push(spread);
		if (i === innerCount - 1) {
			const inner = radii[i]! + spread - LAYOUT.scatter + LAYOUT.beltMargin;
			belt = { inner, outer: inner + LAYOUT.beltWidth };
		}
	});

	// Without grouping, the stars fill a disc instead, with the belt around it.
	const loose = grouping === 'none' ? galaxy.notes.map((_, i) => i).filter((i) => i !== home && !galaxy.notes[i]!.project) : [];
	const discRadius = (share: number) =>
		Math.sqrt(LAYOUT.firstOrbit ** 2 + (share * loose.length * LAYOUT.starArea * starScale ** 2) / Math.PI);
	if (loose.length > 0) {
		const inner = discRadius(1) + LAYOUT.beltMargin;
		belt = { inner, outer: inner + LAYOUT.beltWidth };
	}

	// Shrink everything to fit if the vault has grown very big.
	const last = radii.length - 1;
	const rawEdge = Math.max(
		last < 0 ? 0 : radii[last]! + spreads[last]!,
		belt.outer + LAYOUT.scatter,
	);
	const shrink = Math.min(1, LAYOUT.maxRadius / rawEdge);

	const orbits: OrbitPlacement[] = folders.map((name, i) => ({
		name,
		radius: radii[i]! * shrink,
		spread: spreads[i]! * shrink,
		speed: orbitSpeed(radii[i]!),
		notes: members.get(name)!.length,
	}));

	const mostLinks = galaxy.notes.reduce((most, note, i) => (note.project ? most : Math.max(most, links[i]!)), 1);
	const makeStar = (note: number, orbit: number, radius: number, angle: number, random: () => number): StarPlacement => {
		const share = Math.sqrt(links[note]! / mostLinks);
		return {
			note,
			orbit,
			radius,
			angle,
			height: (random() * 2 - 1) * LAYOUT.heightScatter,
			speed: orbitSpeed(radius / shrink),
			links: links[note]!,
			size: (LAYOUT.minStarSize + (LAYOUT.maxStarSize - LAYOUT.minStarSize) * share) * starScale,
			brightness: 0.5 + 0.5 * share,
		};
	};

	const stars: StarPlacement[] = [];
	orbits.forEach((orbit, o) => {
		// Spread the folder's notes evenly round the orbit, each nudged a little at random.
		const notes = [...members.get(orbit.name)!].sort((a, b) =>
			galaxy.notes[a]!.path.localeCompare(galaxy.notes[b]!.path),
		);
		const phase = seededRandom(hash(orbit.name))() * 2 * Math.PI;
		notes.forEach((note, k) => {
			const random = seededRandom(hash(galaxy.notes[note]!.path));
			const angle = phase + (2 * Math.PI * (k + 0.5 + (random() - 0.5) * 0.6)) / notes.length;
			const radius = orbit.radius + (random() * 2 - 1) * orbit.spread;
			stars.push(makeStar(note, o, radius, angle, random));
		});
	});

	// The most linked notes go nearest the center, each a golden angle further
	// round than the last: that fills a disc evenly, like the seeds of a sunflower.
	loose.sort((a, b) => links[b]! - links[a]! || galaxy.notes[a]!.path.localeCompare(galaxy.notes[b]!.path));
	loose.forEach((note, k) => {
		const random = seededRandom(hash(galaxy.notes[note]!.path));
		const radius = discRadius((k + 0.5) / loose.length) * shrink;
		stars.push(makeStar(note, -1, radius, k * GOLDEN_ANGLE, random));
	});

	// Grouped by folder, the notes in the vault's main folder sit close to the center.
	galaxy.notes.forEach((note, i) => {
		if (grouping === 'none' || i === home || groups[i] !== null || note.project) return;
		const random = seededRandom(hash(note.path));
		const radius = LAYOUT.coreRadius * (0.85 + 0.15 * random()) * shrink;
		stars.push(makeStar(i, -1, radius, random() * 2 * Math.PI, random));
	});

	const project = layoutProject(galaxy, links, rawEdge * shrink);
	if (project) stars.push(...project.stars);

	return {
		home,
		orbits,
		stars,
		belt: { inner: belt.inner * shrink, outer: belt.outer * shrink },
		radius: rawEdge * shrink,
		scale: shrink,
		project: project?.layout ?? null,
		reach: project?.reach ?? rawEdge * shrink,
	};
}

/** Where a star is at a given time (in seconds), as [x, y, z] with y pointing up. */
export function starPosition(
	star: OrbitingPlace & { around?: OrbitingPlace },
	seconds: number,
): [number, number, number] {
	const [x, y, z] = star.around ? starPosition(star.around, seconds) : [0, 0, 0];
	const angle = star.angle + star.speed * seconds;
	return [x + star.radius * Math.cos(angle), y + star.height, z + star.radius * Math.sin(angle)];
}

/** How fast something this far from the center goes round, in radians per second. */
export function orbitSpeed(radius: number): number {
	const ratio = LAYOUT.firstOrbit / Math.max(radius, LAYOUT.firstOrbit);
	return ((2 * Math.PI) / LAYOUT.innerLapSeconds) * ratio ** LAYOUT.slowdown;
}

/** How big stars are in a vault with this many notes, compared to full size. */
export function starScaleFor(notes: number): number {
	const crowding = (LAYOUT.fullSizeNotes / Math.max(1, notes)) ** 0.4;
	return Math.min(1, Math.max(LAYOUT.smallestStars, crowding));
}

/** How many links each note has, to or from other notes. */
function countLinks(galaxy: Galaxy): number[] {
	const links = galaxy.notes.map(() => 0);
	for (const link of galaxy.links) {
		links[link.from]!++;
		links[link.to]!++;
	}
	return links;
}

/** Turns text into a number (FNV-1a), so each note gets its own repeatable random numbers. */
function hash(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}
