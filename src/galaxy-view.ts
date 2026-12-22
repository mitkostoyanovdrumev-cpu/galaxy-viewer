import { shell } from 'electron';
import { debounce, ItemView, Scope, type TFile, type WorkspaceLeaf } from 'obsidian';
import { totalsText, type Galaxy } from './galaxy-model';
import { carryOver, RenameLog, sameGalaxy } from './galaxy/changes';
import { nextGrouping, type Grouping } from './galaxy/grouping';
import { layoutGalaxy } from './galaxy/layout';
import { linkedNotes, linkPairs, type LinkPair } from './galaxy/links';
import { appearanceOrder, timelapseSeconds, tourRoute } from './galaxy/modes';
import { findNote, type GalaxyRequest } from './galaxy/request';
import { Hud } from './hud';
import { NotePanel } from './note-panel';
import { addProject, galaxyPath } from './project/in-galaxy';
import { partInfo } from './project/part-info';
import type { Project } from './project/project';
import { ProjectFolder } from './project/project-folder';
import { notesUsedSince, type ProjectStatus } from './project/status';
import { readGalaxy } from './read-vault';
import { findMatches } from './search';
import { SearchBox } from './search-box';
import type { GalaxySettings } from './settings';
import { SpaceScene } from './space/space-scene';
import { nextView, type ViewName } from './space/views';

/** The type name Obsidian uses for galaxy tabs. */
export const VIEW_TYPE_GALAXY = 'galaxy-viewer';

/** How long the vault has to be quiet before the galaxy follows a change, in ms. */
const SETTLE_MS = 350;

/** How long the galaxy waits for the project folder before it opens without it, in ms. */
const PROJECT_PATIENCE_MS = 1000;

/** How long a link to a note waits for that note, which may have been made just now, in ms. */
const REQUEST_PATIENCE_MS = 3000;

/** The same for a spark to a note the project has just saved, in seconds. */
const SPARK_PATIENCE = 10;

const GROUPING_CAPTIONS: Record<Grouping, string> = {
	folders: 'Grouped by folder',
	tags: 'Grouped by tag',
	none: 'No grouping',
};

const VIEW_CAPTIONS: Record<ViewName, string> = {
	tilted: 'Tilted view',
	'top-down': 'Top-down view',
	side: 'Side view',
};

/**
 * The galaxy tab: the vault as a 3D galaxy you can fly around. Clicking a star
 * shows its note in a glass panel on the right, and the search box at the top
 * finds notes by name.
 */
export class GalaxyView extends ItemView {
	/** The small "104 notes · 6 orbits · 358 links" text. */
	private totalsEl: HTMLElement | null = null;
	/** The 3D scene, the note panel, the search box and the key bar, while the tab is open. */
	private space: SpaceScene | null = null;
	private panel: NotePanel | null = null;
	private search: SearchBox | null = null;
	private hud: Hud | null = null;
	/** What G has been set to. */
	private grouping: Grouping = 'folders';
	/** The notes the search found, best first. */
	private matches: number[] = [];
	/** The vault on show and its link lines. */
	private galaxy: Galaxy | null = null;
	private pairs: LinkPair[] = [];
	/** Notes that were renamed or moved since then. */
	private readonly renames = new RenameLog();
	/** These follow changes in the vault, once they have stopped coming for a moment. */
	private readonly followVault = debounce(() => this.showVault(), SETTLE_MS, true);
	private readonly followNote = debounce(() => this.refreshPanel(), SETTLE_MS, true);
	/** The center note, as its position in `galaxy.notes`. */
	private home: number | null = null;
	/** The project folder that is being followed, if any, and what's in it. */
	private folder: ProjectFolder | null = null;
	private project: Project | null = null;
	/** Until when the notes the project used have been seen, and the ones that still need a spark (by path, with when to give up). */
	private usesSeen = Date.now() / 1000;
	private readonly sparksDue = new Map<string, number>();
	/** What a link asked for, until it can be shown, and when to give up on it. */
	private request: GalaxyRequest | null = null;
	private requestTimer: number | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private settings: GalaxySettings,
	) {
		super(leaf);
	}

	/** Takes over changed settings right away. */
	applySettings(settings: GalaxySettings): void {
		this.settings = settings;
		this.space?.applySettings(settings);
		this.runSearch(); // lights up its matches again if the galaxy was redrawn
		if (this.space && this.wantedFolder() !== (this.folder?.folder ?? '')) void this.followProject().then(() => this.showVault());
	}

	/** Does what a link asks for, as soon as that's possible. */
	follow(request: GalaxyRequest): void {
		this.forgetRequest();
		this.request = request;
		this.answerRequest();
		if (!this.request) return;
		this.requestTimer = window.setTimeout(() => {
			const { request } = this;
			this.forgetRequest();
			if (request?.show === 'note') this.hud?.flash(`No note called “${request.note}”`);
		}, REQUEST_PATIENCE_MS);
	}

	private forgetRequest(): void {
		if (this.requestTimer !== null) window.clearTimeout(this.requestTimer);
		this.requestTimer = null;
		this.request = null;
	}

	/** Does what a link asked for, unless the vault hasn't been read yet or the note isn't there (yet). */
	private answerRequest(): void {
		const { request, galaxy, space } = this;
		if (!request || !galaxy || !space) return;
		const note = request.show === 'note' ? findNote(galaxy.notes, request.note) : null;
		if (request.show === 'note' && note === null) return;
		this.forgetRequest();
		this.clearTheStage();
		if (note !== null) {
			space.flyTo(note);
			this.showNote(note);
		} else if (request.show === 'tour') this.toggleTour();
		else if (request.show === 'time-lapse') this.toggleTimelapse();
		else space.resetView();
	}

	getViewType(): string {
		return VIEW_TYPE_GALAXY;
	}

	/** The name shown on the tab. */
	getDisplayText(): string {
		return 'Galaxy';
	}

	/** The icon shown on the tab. */
	getIcon(): string {
		return 'orbit';
	}

	/** Called when the tab opens: sets up the 3D scene and the panel, and shows the vault. */
	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('galaxy-viewer-space');
		this.totalsEl = this.contentEl.createDiv({ cls: 'galaxy-viewer-totals' });
		this.space = new SpaceScene(this.contentEl, this.settings, (note) => this.showNote(note));
		this.panel = new NotePanel(this.app, this.contentEl, (file) => this.showFile(file));
		this.search = new SearchBox(this.contentEl, {
			onType: () => this.runSearch(),
			onEnter: () => this.flyToFirstMatch(),
		});
		this.hud = new Hud(this.contentEl);

		// Keys that only work while this tab is active.
		this.scope = new Scope(this.app.scope);
		this.scope.register([], 'Escape', () => (this.goBack() ? false : true));
		// Any modifier, because on some keyboards / needs Shift.
		this.scope.register(null, '/', (event) => {
			if (event.ctrlKey || event.altKey || event.metaKey) return true; // someone else's shortcut
			if (!this.search || this.search.isFocused) return true; // typing a / in the box
			this.stopModes();
			this.search.focus();
			return false;
		});
		this.registerKey('G', () => this.changeGrouping());
		this.registerKey('O', () => this.changeView());
		this.registerKey('A', () => this.toggleTour());
		this.registerKey('T', () => this.toggleTimelapse());

		// Follow the vault as it changes. Obsidian says "resolved" each time it has
		// finished indexing links, also right after the app starts.
		const { metadataCache, vault } = this.app;
		const follow = () => {
			this.followVault();
		};
		this.registerEvent(metadataCache.on('resolved', follow));
		this.registerEvent(metadataCache.on('changed', follow));
		this.registerEvent(vault.on('create', follow));
		this.registerEvent(vault.on('delete', follow));
		this.registerEvent(
			vault.on('rename', (file, oldPath) => {
				this.renames.add(oldPath, file.path);
				follow();
			}),
		);
		this.registerEvent(
			vault.on('modify', (file) => {
				if (file === this.panel?.openFile) this.followNote();
			}),
		);

		await this.followProject();
		this.showVault();
	}

	/** Called when the tab closes: stops drawing and frees everything onOpen made. */
	async onClose(): Promise<void> {
		this.followVault.cancel();
		this.followNote.cancel();
		this.forgetRequest();
		this.folder?.stop();
		this.folder = null;
		this.space?.dispose();
		this.space = null;
		this.panel?.dispose();
		this.panel = null;
		this.search?.dispose();
		this.search = null;
		this.hud?.dispose();
		this.hud = null;
		this.contentEl.empty();
		this.totalsEl = null;
	}

	/** Makes a letter key do something in the galaxy, except while you're typing. */
	private registerKey(key: string, action: () => void): void {
		this.scope?.register([], key, (event) => {
			if ((event.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')) return true;
			if (!event.repeat) action(); // holding the key down counts once
			return false;
		});
	}

	/** The project folder to show, or '' for none. */
	private wantedFolder(): string {
		return this.settings.showProject ? this.settings.projectFolder : '';
	}

	/** Starts following the project folder from the settings, and waits until it has been read (but not for long). */
	private async followProject(): Promise<void> {
		this.folder?.stop();
		this.folder = null;
		this.project = null;
		this.showStatus(null);
		const path = this.wantedFolder();
		if (path === '') return;
		const folder = new ProjectFolder(
			path,
			(project, changed) => this.showProject(project, changed),
			(status) => this.showStatus(status),
		);
		this.folder = folder;
		await Promise.race([folder.start(), new Promise((resolve) => window.setTimeout(resolve, PROJECT_PATIENCE_MS))]);
	}

	/** Something in the project folder is different: shows it, and lights up the files that changed. */
	private showProject(project: Project | null, changed: readonly string[]): void {
		this.project = project;
		this.showVault();
		const paths = new Set(changed.map(galaxyPath));
		const notes = this.galaxy?.notes ?? [];
		this.space?.pulse(new Set(notes.flatMap((note, i) => (paths.has(note.path) ? [i] : []))));
		this.refreshPanel();
	}

	/** The project says what it's doing: its core shows that, and sends a spark to each note it has just used. */
	private showStatus(status: ProjectStatus | null): void {
		this.space?.setStatus(status);
		for (const { path, time } of notesUsedSince(status, this.usesSeen)) {
			this.usesSeen = time;
			this.sparksDue.set(path, Date.now() / 1000 + SPARK_PATIENCE);
		}
		this.sendSparks();
	}

	/** Sends the sparks that are due. A note that was saved just now may not have a star yet: that one waits. */
	private sendSparks(): void {
		const { space, galaxy } = this;
		if (!space || galaxy?.core === undefined) return;
		const now = Date.now() / 1000;
		const ready: number[] = [];
		for (const [path, until] of this.sparksDue) {
			const note = findNote(galaxy.notes, path);
			if (note !== null && now <= until) ready.push(note);
			if (note !== null || now > until) this.sparksDue.delete(path);
		}
		space.sendSparks(ready);
	}

	/** Reads the vault and shows it, with the project, unless nothing has changed since last time. */
	private showVault(): void {
		if (!this.space) return; // the tab was closed while the project was being read
		const vault = readGalaxy(this.app);
		const galaxy = addProject(vault, this.project);
		const before = this.galaxy;
		if (before && sameGalaxy(before, galaxy)) return;
		const paths = (shown: Galaxy) => shown.notes.map((note) => note.path);
		const origins = before ? carryOver(paths(before), paths(galaxy), this.renames) : null;
		this.renames.clear();
		this.galaxy = galaxy;
		this.pairs = linkPairs(galaxy.links);
		this.totalsEl?.setText(totalsText(vault));
		this.arrange(origins, true);
		this.refreshPanel();
		this.sendSparks();
		this.answerRequest();
	}

	/** Shows the open note again after something changed, or closes the panel if the note is gone. */
	private refreshPanel(): void {
		const part = this.panel?.openPart;
		if (part !== undefined && !this.showPart(part)) this.panel?.hide();
		const file = this.panel?.openFile;
		if (!file) return;
		if (this.app.vault.getFileByPath(file.path)) this.showFile(file);
		else this.panel?.hide();
	}

	/**
	 * Lays the vault out with the current grouping and shows it.
	 * @param origins where each note was in the galaxy shown before, to glide from (see SpaceScene).
	 * @param stay true to keep the camera at the star it flew to.
	 */
	private arrange(origins: (number | null)[] | null, stay: boolean): void {
		if (!this.galaxy) return;
		const layout = layoutGalaxy(this.galaxy, this.grouping);
		this.home = layout.home;
		this.space?.setGalaxy(this.galaxy, layout, origins, stay);
		this.runSearch(); // a search that was on carries on in the new galaxy
	}

	/** G: folders → tags → none. */
	private changeGrouping(): void {
		this.grouping = nextGrouping(this.grouping);
		this.arrange(this.galaxy?.notes.map((_, i) => i) ?? null, false);
		this.hud?.flash(GROUPING_CAPTIONS[this.grouping]);
	}

	/** O: tilted → top-down → side. */
	private changeView(): void {
		if (!this.space) return;
		const view = nextView(this.space.currentView);
		this.space.lookFrom(view);
		this.hud?.flash(VIEW_CAPTIONS[view]);
	}

	/** A: starts the auto tour, or stops it and goes back to the whole galaxy. */
	private toggleTour(): void {
		if (!this.space || !this.galaxy) return;
		if (this.space.isTouring) {
			this.space.resetView();
			return;
		}
		this.clearTheStage();
		const route = tourRoute(this.galaxy.notes.length, this.pairs, this.home);
		this.space.startTour(
			route,
			(stop) => this.hud?.show(`Auto tour · ${stop + 1} of ${route.length}`),
			() => this.hud?.clear(),
		);
	}

	/** T: plays the time-lapse, or stops it. */
	private toggleTimelapse(): void {
		if (!this.space || !this.galaxy) return;
		if (this.space.isPlayingTimelapse) {
			this.space.stopTimelapse();
			return;
		}
		this.clearTheStage();
		if (this.space.isFocused) this.space.resetView(); // the time-lapse is about the whole galaxy
		const notes = this.galaxy.notes;
		const dates: number[] = [];
		appearanceOrder(notes).forEach((place, note) => (dates[place] = notes[note]!.created));
		this.space.playTimelapse(
			notes.length,
			timelapseSeconds(notes.length),
			(shown) => {
				const date = new Date(dates[Math.max(0, shown - 1)]!).toLocaleDateString(undefined, {
					day: 'numeric',
					month: 'short',
					year: 'numeric',
				});
				this.hud?.show(`${date} · ${shown} of ${notes.length}`);
			},
			() => this.hud?.clear(),
		);
	}

	/** Stops the tour and the time-lapse. */
	private stopModes(): void {
		this.space?.stopTour();
		this.space?.stopTimelapse();
	}

	/** Makes room for the tour or the time-lapse: nothing else running or in the way. */
	private clearTheStage(): void {
		this.stopModes();
		this.panel?.hide();
		this.search?.clear();
		this.runSearch();
	}

	/** Lights up the notes that match what's in the search box. */
	private runSearch(): void {
		const query = this.search?.query ?? '';
		const searching = query.trim() !== '';
		if (searching) this.stopModes();
		this.matches = findMatches(this.galaxy?.notes.map((note) => note.name) ?? [], query);
		this.search?.showCount(searching ? this.matches.length : null);
		this.space?.setMatches(searching ? this.matches : null);
	}

	/** Enter in the search box: flies to the best match, if there is one. */
	private flyToFirstMatch(): void {
		const first = this.matches[0];
		if (first === undefined) return;
		this.space?.flyTo(first);
		this.search?.blur(); // so the galaxy's keys work again
	}

	/**
	 * Esc: goes back one step. Closes the panel (unless you're typing a search),
	 * or else stops the tour or the time-lapse, or else leaves the search. Returns false if there was nothing to go back from.
	 */
	private goBack(): boolean {
		if (this.panel?.isOpen && !this.search?.isFocused) {
			this.panel.hide();
			return true;
		}
		if (this.space?.isPlayingTimelapse) {
			this.space.stopTimelapse();
			return true;
		}
		if (this.space?.isTouring) {
			this.space.resetView();
			return true;
		}
		if (this.search && (this.search.isFocused || this.search.query !== '' || this.space?.isFocused)) {
			this.search.clear();
			this.runSearch();
			if (this.space?.isFocused) this.space.resetView();
			return true;
		}
		return false;
	}

	/** Shows a note in the panel, by its position in `galaxy.notes`. */
	private showNote(index: number): void {
		const note = this.galaxy?.notes[index];
		if (note?.project) {
			const part = this.project?.parts.find(({ path }) => galaxyPath(path) === note.path);
			this.showPart(part?.path ?? null);
			return;
		}
		const file = note && this.app.vault.getFileByPath(note.path);
		if (!note || !file || !this.panel) return;
		void this.panel.show({
			file,
			folder: note.orbit,
			links: linkedNotes(this.pairs, index).size,
		});
	}

	/** Shows a file of the project in the panel, or the project itself (null). Returns false if it isn't there. */
	private showPart(path: string | null): boolean {
		const { folder, project } = this;
		const info = project && partInfo(project, path);
		if (!info || !folder || !this.panel) return false;
		this.panel.showPart(path, info, {
			onPick: (picked) => this.showPart(picked),
			// Not opened: a click on a start file would start the program.
			onReveal: () => shell.showItemInFolder(folder.pathOf(path)),
		});
		return true;
	}

	/** Shows a note in the panel, by its file (used when a link in the panel is clicked). */
	private showFile(file: TFile): void {
		const index = this.galaxy?.notes.findIndex((note) => note.path === file.path) ?? -1;
		if (index !== -1) this.showNote(index);
	}
}
