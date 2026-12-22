/**
 * Reads the project folder from the disk and follows it while it changes. It
 * only ever reads, and only opens files that {@link isProjectPart} allows, and
 * the project's own small status file (see status.ts).
 */
import { watch, type FSWatcher } from 'fs';
import { readdir, readFile, stat } from 'fs/promises';
import { basename, isAbsolute, join } from 'path';
import { buildProject, isProjectFolder, isProjectPart, type Project, type ProjectFile } from './project';
import { readStatus, STATUS_FILE, STATUS_MOST_BYTES, type ProjectStatus } from './status';

/** A folder with more than this isn't read further, so a wrong folder can't slow the galaxy down. */
const MOST = { files: 400, folders: 1500, depth: 8, bytes: 1_000_000 };

/** How long the folder has to be quiet before the galaxy follows a change, in ms. */
const SETTLE_MS = 400;

/** How often to look for changes in the folders inside, in ms. */
const LOOK_MS = 2000;

/** How often to look again for a folder that isn't there, in ms. */
const RETRY_MS = 20_000;

/** The status file is gone for an instant while a new one is swapped in; how long to wait before believing it, in ms. */
const SWAP_MS = 100;

/** A file as it was last read, with what shows whether it has been saved since. */
interface ReadFile extends ProjectFile {
	size: number;
	saved: number;
}

export class ProjectFolder {
	private watcher: FSWatcher | null = null;
	private timer: number | null = null;
	private stopped = false;
	private reading = false;
	private again = false;
	private readingStatus = false;
	private statusAgain = false;
	/** The files as they were last time (null: the folder wasn't there), to see which ones changed. Undefined before the first time. */
	private files: Map<string, ReadFile> | null | undefined = undefined;

	/**
	 * @param onChange is called with the project (or null if the folder isn't there), first when it
	 * has been read and then each time something is different, with the paths of the files that are
	 * new or say something else.
	 * @param onStatus is called with what the project says it's doing, right away when that changes,
	 * or with null if it doesn't say.
	 */
	constructor(
		readonly folder: string,
		private readonly onChange: (project: Project | null, changed: string[]) => void,
		private readonly onStatus: (status: ProjectStatus | null) => void = () => {},
	) {}

	/** Reads the folder and follows it from then on, until stop(). */
	async start(): Promise<void> {
		this.follow();
		await Promise.all([this.read(), this.readStatus()]);
	}

	/** Where a file of the project is on the disk; null is the folder itself. */
	pathOf(part: string | null): string {
		return part === null ? this.folder : join(this.folder, ...part.split('/'));
	}

	stop(): void {
		this.stopped = true;
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.watcher?.close();
		this.watcher = null;
	}

	/**
	 * Asks Windows to tell us when something in the main folder changes. Not in the folders inside:
	 * every message costs Obsidian time, and while Jarvis is on a mission, his own browser there saves
	 * hundreds of files at once. Nor a watcher for each folder: then Windows refuses to rename the main
	 * one. read() comes by every LOOK_MS to see what's new inside.
	 */
	private follow(): void {
		try {
			const watcher = watch(this.folder, (_, name) => {
				// When the folder itself is deleted, Windows keeps repeating its whole path, for ever.
				if (name !== null && isAbsolute(name)) return gone();
				if (name === null || matters(name)) this.readIn(SETTLE_MS);
				if (name === null || name === STATUS_FILE) void this.readStatus();
			});
			const gone = () => {
				watcher.close();
				if (this.watcher === watcher) this.watcher = null;
				this.readIn(SETTLE_MS);
			};
			watcher.on('error', gone);
			this.watcher = watcher;
		} catch {
			this.watcher = null; // it isn't there; read() looks again later
		}
	}

	private readIn(ms: number): void {
		if (this.stopped) return;
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			this.timer = null;
			if (!this.watcher) {
				this.follow();
				void this.readStatus();
			}
			void this.read();
		}, ms);
	}

	private async readStatus(): Promise<void> {
		this.statusAgain = true;
		if (this.readingStatus) return; // the loop below goes round once more
		this.readingStatus = true;
		while (this.statusAgain && !this.stopped) {
			this.statusAgain = false;
			let text = await readSmallFile(join(this.folder, STATUS_FILE));
			if (text === null) {
				await new Promise((resolve) => window.setTimeout(resolve, SWAP_MS));
				text = await readSmallFile(join(this.folder, STATUS_FILE));
			}
			if (this.stopped) break;
			const status = text === null ? null : readStatus(text);
			// Half a file, or something else: what it said before still counts.
			if (text === null || status) this.onStatus(status);
		}
		this.readingStatus = false;
	}

	private async read(): Promise<void> {
		if (this.reading) {
			this.again = true; // changed while reading: read once more afterwards
			return;
		}
		this.reading = true;
		const before = this.files;
		const files = await readProjectFiles(this.folder, before);
		this.reading = false;
		if (this.stopped) return;
		if (!files) {
			// If it was only renamed, Windows would go on about that folder, even when there's a new one here.
			this.watcher?.close();
			this.watcher = null;
		}

		this.files = files && new Map(files.map((file) => [file.path, file]));
		const changed = before && files ? files.filter((file) => before.get(file.path)?.text !== file.text) : [];
		// Most of the time nothing has really changed.
		const same = before === undefined ? false : changed.length === 0 && before?.size === this.files?.size;
		if (!same) this.onChange(files && buildProject(basename(this.folder), files), changed.map((file) => file.path));

		if (this.again) {
			this.again = false;
			this.readIn(SETTLE_MS);
		} else if (this.timer === null) this.readIn(this.watcher ? LOOK_MS : RETRY_MS);
	}
}

/** The text of a file, '' if it's too big to be a status, or null if it isn't there. */
async function readSmallFile(path: string): Promise<string | null> {
	try {
		return (await stat(path)).size > STATUS_MOST_BYTES ? '' : await readFile(path, 'utf8');
	} catch {
		return null;
	}
}

/** Whether a change to this file or folder in the main folder can change the galaxy. Logs and saved data change all the time. */
function matters(name: string): boolean {
	return isProjectPart(name) || (!name.includes('.') && isProjectFolder(name));
}

/** True if there is a folder here. */
export async function isThere(folder: string): Promise<boolean> {
	try {
		return (await stat(folder)).isDirectory();
	} catch {
		return false;
	}
}

/**
 * Every file that becomes a star, or null if the folder isn't there. With the files as they were
 * before, it only opens the ones that were saved since.
 */
export async function readProjectFiles(folder: string, before?: ReadonlyMap<string, ReadFile> | null): Promise<ReadFile[] | null> {
	const files: ReadFile[] = [];
	let folders = 0;
	const look = async (inside: string[]): Promise<boolean> => {
		if (++folders > MOST.folders) return true;
		let entries;
		try {
			entries = await readdir(join(folder, ...inside), { withFileTypes: true });
		} catch {
			return false;
		}
		// Shortcuts to other places are neither a file nor a folder here, so they are never followed.
		for (const entry of entries) {
			const place = [...inside, entry.name];
			const path = place.join('/');
			if (entry.isDirectory()) {
				if (place.length < MOST.depth && isProjectFolder(entry.name)) await look(place);
			} else if (entry.isFile() && isProjectPart(path) && files.length < MOST.files) {
				try {
					const { size, birthtimeMs, mtimeMs } = await stat(join(folder, ...place));
					const known = before?.get(path);
					if (known && known.size === size && known.saved === mtimeMs) files.push(known);
					else {
						const text = size > MOST.bytes ? '' : await readFile(join(folder, ...place), 'utf8');
						files.push({ path, text, created: birthtimeMs, size, saved: mtimeMs });
					}
				} catch {
					// It was deleted or is being written right now; the next look finds out.
				}
			}
		}
		return true;
	};
	return (await look([])) ? files : null;
}
