/**
 * What the project is doing right now. A project that runs, like Jarvis, can
 * say so in a small file in its own folder; DESIGN.md describes it. Plain data
 * with no Obsidian parts, so it can be tested on its own.
 */

/** The file's name, directly in the project folder. */
export const STATUS_FILE = 'galaxy.json';

/** It's tiny; anything bigger than this, in bytes, is something else and isn't opened. */
export const STATUS_MOST_BYTES = 10_000;

/** The project renews its status all the time while it's awake. If it's older than this, in seconds, it has stopped. */
const FRESH_SECONDS = 30;

/** The most notes that are looked at. */
const MOST_NOTES = 5;

const ACTIVITIES = ['asleep', 'listening', 'working', 'speaking'] as const;
export type Activity = (typeof ACTIVITIES)[number];

/** A note the project read or saved. */
export interface NoteUse {
	/** Path inside the vault, e.g. "Projects/Plan.md". */
	path: string;
	/** In seconds since 1970, like all times here. */
	time: number;
}

export interface ProjectStatus {
	activity: Activity;
	/** When it was written. */
	time: number;
	/** The last few notes it used, oldest first. */
	notes: NoteUse[];
}

/** Reads the file's text. Gives null if it isn't a proper status, for example because it's only half written. */
export function readStatus(text: string): ProjectStatus | null {
	let saved: unknown;
	try {
		saved = JSON.parse(text);
	} catch {
		return null;
	}
	const { state, time, notes } = fields(saved);
	const activity = ACTIVITIES.find((name) => name === state);
	if (!activity || !isTime(time)) return null;
	const used = (Array.isArray(notes) ? notes : []).flatMap((note: unknown): NoteUse[] => {
		const use = fields(note);
		return typeof use.path === 'string' && use.path !== '' && isTime(use.time) ? [{ path: use.path, time: use.time }] : [];
	});
	used.sort((a, b) => a.time - b.time);
	return { activity, time, notes: used.slice(-MOST_NOTES) };
}

/** What the project is doing at this moment, or null if it never says. */
export function activityNow(status: ProjectStatus | null, now: number): Activity | null {
	if (!status) return null;
	return Math.abs(now - status.time) <= FRESH_SECONDS ? status.activity : 'asleep';
}

/** The notes it used after this moment. */
export function notesUsedSince(status: ProjectStatus | null, since: number): NoteUse[] {
	return status?.notes.filter((note) => note.time > since) ?? [];
}

function fields(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function isTime(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}
