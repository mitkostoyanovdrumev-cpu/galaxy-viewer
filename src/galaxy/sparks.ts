/**
 * The sparks: tiny dots that travel from star to star along your links. This
 * decides which ones are on their way and where they fly. Plain data with no
 * Three.js parts, so it can be tested on its own.
 */
import type { LinkPair } from './links';

export const SPARKS = {
	/** The most sparks at the same time, however many links there are. */
	most: 16,
	/** How long a flight takes, in seconds: a little longer for a longer way. */
	seconds: 0.9,
	secondsPerUnit: 0.009,
	/** The length of the tail, as a share of the path. */
	tail: 0.4,
	/** How far a path bows up from the disc and away from the center, as a share of its length. */
	rise: 0.11,
	bow: 0.17,
	/** The longest pause before the next spark sets off, in seconds. */
	pause: 0.6,
	/** The most sparks that are sent somewhere on purpose at the same time, and how much quicker they fly. */
	mostSent: 8,
	sentPace: 1.7,
};

type Point = [number, number, number];

/** A spark on its way from one note to another, as positions in `galaxy.notes`. */
export interface Spark {
	from: number;
	to: number;
	/** 0 when it sets off, 1 when it arrives; then its tail follows it in, up to 1 + tail. */
	progress: number;
	/** This flight is this much quicker or slower than usual. */
	pace: number;
	/** True if it was sent on purpose, instead of travelling along a link by chance. */
	sent?: boolean;
	/** How long it still waits before it sets off, in seconds. */
	delay?: number;
}

/** A point along the curved path between two stars: `t` is 0 at the start and 1 at the end. */
export function arcPoint(from: Point, to: Point, t: number): Point {
	const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
	const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
	const outward = Math.hypot(middle[0], middle[2]);
	// Near the center "outward" loses its meaning, so there the path only rises.
	const bow = (length * SPARKS.bow) / Math.max(outward, 10);
	// The path is a curve pulled towards this point, which it reaches halfway to.
	const pull: Point = [
		middle[0] * (1 + 2 * bow),
		middle[1] + 2 * SPARKS.rise * length,
		middle[2] * (1 + 2 * bow),
	];
	const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t ** 2];
	return [0, 1, 2].map((i) => a * from[i]! + b * pull[i]! + c * to[i]!) as Point;
}

/** How many sparks may travel at the same time in a vault with this many linked pairs. */
export function sparkLimit(pairs: number): number {
	return Math.min(SPARKS.most, Math.ceil(Math.sqrt(pairs) * 0.45));
}

/** Keeps sparks travelling along the links. */
export class SparkTraffic {
	readonly sparks: Spark[] = [];
	private wait = 0;
	private lit: number | null = null;
	private allowed: (note: number) => boolean = () => true;
	private candidates: readonly LinkPair[];

	constructor(
		private readonly pairs: readonly LinkPair[],
		private readonly limit: number,
		private readonly random: () => number = Math.random,
	) {
		this.candidates = pairs;
	}

	/** New sparks only travel along this note's links; null allows all links again. */
	only(note: number | null): void {
		if (note === this.lit) return;
		this.lit = note;
		this.candidates = note === null ? this.pairs : this.pairs.filter(([a, b]) => a === note || b === note);
		this.wait = 0;
	}

	/** Sparks only travel between notes that pass this test; others vanish. */
	allow(test: (note: number) => boolean): void {
		this.allowed = test;
	}

	/** Sends a spark from one note to another, whether or not they are linked. */
	send(from: number, to: number, delay = 0): void {
		if (this.count(true) >= SPARKS.mostSent) return;
		this.sparks.push({ from, to, progress: 0, pace: SPARKS.sentPace, sent: true, delay });
	}

	private count(sent: boolean): number {
		return this.sparks.filter((spark) => (spark.sent ?? false) === sent).length;
	}

	/**
	 * Moves the sparks on and lets new ones set off.
	 * @param distance how far apart two notes are, in galaxy units.
	 * @returns the notes that a spark that was sent to them has just reached.
	 */
	update(seconds: number, distance: (from: number, to: number) => number = () => 60): number[] {
		const reached: number[] = [];
		for (let i = this.sparks.length - 1; i >= 0; i--) {
			const spark = this.sparks[i]!;
			if (spark.delay) {
				spark.delay = Math.max(0, spark.delay - seconds);
				if (this.allowed(spark.from) && this.allowed(spark.to)) continue;
			}
			const before = spark.progress;
			const flight = SPARKS.seconds + SPARKS.secondsPerUnit * distance(spark.from, spark.to);
			spark.progress += (seconds * spark.pace) / flight;
			const gone = !this.allowed(spark.from) || !this.allowed(spark.to);
			if (!gone && spark.sent && before < 1 && spark.progress >= 1) reached.push(spark.to);
			if (gone || spark.progress >= 1 + SPARKS.tail) this.sparks.splice(i, 1);
		}
		this.setOff(seconds);
		return reached;
	}

	/** Lets the next spark set off along a link, when it's time. */
	private setOff(seconds: number): void {
		this.wait -= seconds;
		if (this.wait > 0 || this.count(false) >= this.limit || this.candidates.length === 0) return;
		const [a, b] = this.candidates[Math.floor(this.random() * this.candidates.length)]!;
		if (!this.allowed(a) || !this.allowed(b)) return; // try another one next time
		const [from, to] = this.random() < 0.5 ? [a, b] : [b, a];
		this.sparks.push({ from, to, progress: 0, pace: 0.8 + 0.4 * this.random() });
		this.wait = this.random() * SPARKS.pause;
	}
}
