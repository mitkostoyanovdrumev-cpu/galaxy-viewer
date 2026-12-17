/**
 * Reads the project folder from the disk and follows it while it changes. It
 * only ever reads, and only opens files that {@link isProjectPart} allows.
 */
import { watch, type FSWatcher } from 'fs';
import { readdir, readFile, stat } from 'fs/promises';
import { basename, join } from 'path';
import { buildProject, isProjectFolder, isProjectPart, type Project, type ProjectFile } from './project';

/** A folder with more than this isn't read further, so a wrong folder can't slow the galaxy down. */
const MOST = { files: 400, folders: 1500, depth: 8, bytes: 1_000_000 };

/** How long the folder has to be quiet before the galaxy follows a change, in ms. */
const SETTLE_MS = 400;

/** How often to look again for a folder that isn't there, in ms. */
const RETRY_MS = 20_000;

export class ProjectFolder {
	private watcher: FSWatcher | null = null;
	private timer: number | null = null;
	private stopped = false;
	private reading = false;
	private again = false;
	/** What each file said last time (null: the folder wasn't there), to see which ones changed. Undefined before the first time. */
	private texts: Map<string, string> | null | undefined = undefined;

	/**
	 * @param onChange is called with the project (or null if the folder isn't there), first when it
	 * has been read and then each time something is different, with the paths of the files that are
	 * new or say something else.
	 */
	constructor(
		readonly folder: string,
		private readonly onChange: (project: Project | null, changed: string[]) => void,
	) {}

	/** Reads the folder and follows it from then on, until stop(). */
	async start(): Promise<void> {
		this.follow();
		await this.read();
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

	/** Asks Windows to tell us when something in the folder changes. */
	private follow(): void {
		try {
			const watcher = watch(this.folder, { recursive: true }, (_, name) => {
				if (name === null || matters(name)) this.readIn(SETTLE_MS);
			});
			// For example when the folder itself is deleted or renamed.
			watcher.on('error', () => {
				watcher.close();
				if (this.watcher === watcher) this.watcher = null;
				this.readIn(SETTLE_MS);
			});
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
			if (!this.watcher) this.follow();
			void this.read();
		}, ms);
	}

	private async read(): Promise<void> {
		if (this.reading) {
			this.again = true; // changed while reading: read once more afterwards
			return;
		}
		this.reading = true;
		const files = await readProjectFiles(this.folder);
		this.reading = false;
		if (this.stopped) return;

		const before = this.texts;
		this.texts = files && new Map(files.map((file) => [file.path, file.text]));
		const changed = before && files ? files.filter((file) => before.get(file.path) !== file.text) : [];
		// Windows also mentions folders in which nothing has really changed.
		const same = before === undefined ? false : changed.length === 0 && before?.size === this.texts?.size;
		if (!same) this.onChange(files && buildProject(basename(this.folder), files), changed.map((file) => file.path));

		if (this.again) {
			this.again = false;
			this.readIn(SETTLE_MS);
		} else if (!this.watcher) this.readIn(RETRY_MS);
	}
}

/** Whether a change to this file or folder can change the galaxy. Logs and saved data change all the time. */
function matters(name: string): boolean {
	const path = name.split('\\').join('/');
	if (isProjectPart(path)) return true;
	// Deleting or renaming a whole folder only mentions the folder itself.
	const pieces = path.split('/');
	return !pieces[pieces.length - 1]!.includes('.') && pieces.every(isProjectFolder);
}

/** True if there is a folder here. */
export async function isThere(folder: string): Promise<boolean> {
	try {
		return (await stat(folder)).isDirectory();
	} catch {
		return false;
	}
}

/** Every file that becomes a star, or null if the folder isn't there. */
export async function readProjectFiles(folder: string): Promise<ProjectFile[] | null> {
	const files: ProjectFile[] = [];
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
					const { size, birthtimeMs } = await stat(join(folder, ...place));
					const text = size > MOST.bytes ? '' : await readFile(join(folder, ...place), 'utf8');
					files.push({ path, text, created: birthtimeMs });
				} catch {
					// It was deleted or is being written right now; the next change brings us back here.
				}
			}
		}
		return true;
	};
	return (await look([])) ? files : null;
}
