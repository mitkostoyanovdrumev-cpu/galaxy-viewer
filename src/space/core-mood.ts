/**
 * How the project's core shows what the project is doing: dim and still while
 * it's asleep, bright while it listens, with quick arcs while it works and a
 * lively ring while it talks. Only numbers, so it can be tested on its own;
 * project-system.ts draws them.
 */
import type { Activity } from '../project/status';

interface Look {
	/** How bright the core is: 1 is normal. */
	light: number;
	/** How far the ring ripples: all the time, and extra at the peaks of its speech. */
	ripple: number;
	speech: number;
	/** How fast the arcs turn, in radians per second, and how bright they are. */
	turn: number;
	arcs: number;
}

const LOOKS: Record<Activity, Look> = {
	asleep: { light: 0.5, ripple: 0.04, speech: 0, turn: 0.1, arcs: 0.45 },
	listening: { light: 1.1, ripple: 0.3, speech: 0, turn: 0.35, arcs: 0.6 },
	working: { light: 1.05, ripple: 0.3, speech: 0, turn: 2.6, arcs: 1.1 },
	speaking: { light: 1.05, ripple: 0.45, speech: 1.9, turn: 0.45, arcs: 0.6 },
};

/** For a project that never says what it's doing. The ring then ripples by itself. */
const UNKNOWN: Look = { light: 1, ripple: 0, speech: 0, turn: 0.35, arcs: 0.6 };

/** How quickly it changes from one look to the next, and how quickly the flash as it wakes up dies away, per second. */
const CHANGE = 4;
const FLASH_FADE = 1.3;

/** How much brighter the core gets at the peaks of its speech. */
const SPEECH_LIGHT = 0.3;

export class CoreMood {
	/** 1 if the project says what it's doing, 0 if it doesn't, or on the way between them. */
	known = 0;
	/** How bright the core is, and how far its ring ripples, at this moment. */
	light = 1;
	ripple = 0;
	/** How far the arcs have turned, in radians, and how bright they are. */
	turned = 0;
	arcs = UNKNOWN.arcs;
	/** 1 at the moment it wakes up, dying away. */
	flash = 0;

	private readonly look: Look = { ...UNKNOWN };
	private activity: Activity | null | undefined = undefined;
	private clock = 0;

	update(seconds: number, activity: Activity | null): void {
		const isFirst = this.activity === undefined;
		this.flash *= Math.exp(-seconds * FLASH_FADE);
		if (this.activity === 'asleep' && activity !== 'asleep' && activity !== null) this.flash = 1;
		this.activity = activity;

		const share = isFirst ? 1 : 1 - Math.exp(-seconds * CHANGE);
		const wanted = activity === null ? UNKNOWN : LOOKS[activity];
		for (const key of ['light', 'ripple', 'speech', 'turn', 'arcs'] as const) {
			this.look[key] += (wanted[key] - this.look[key]) * share;
		}
		this.known += ((activity === null ? 0 : 1) - this.known) * share;

		this.clock += seconds;
		const voice = this.look.speech * syllables(this.clock);
		this.ripple = this.look.ripple + voice;
		this.light = this.look.light + (SPEECH_LIGHT * voice) / LOOKS.speaking.speech;
		this.turned += seconds * this.look.turn;
		this.arcs = this.look.arcs;
	}
}

/** Goes up and down like someone talking, from 0 to 1: syllables, in phrases with short pauses. */
function syllables(t: number): number {
	const syllable = 0.5 + 0.5 * Math.sin(t * 15 + 2.2 * Math.sin(t * 2.7));
	const phrase = 0.5 + 0.5 * Math.sin(t * 2.1 + 1.7 * Math.sin(t * 0.83));
	return (0.25 + 0.75 * syllable) * Math.min(1, 0.12 + 1.5 * phrase);
}
