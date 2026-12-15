import { ItemView, Scope, type TFile } from 'obsidian';
import { statsText, totalsText, type Galaxy } from './galaxy-model';
import { layoutGalaxy } from './galaxy/layout';
import { linkedNotes, linkPairs, type LinkPair } from './galaxy/links';
import { NotePanel } from './note-panel';
import { readGalaxy } from './read-vault';
import { findMatches } from './search';
import { SearchBox } from './search-box';
import { SpaceScene, type CenterLabel } from './space/space-scene';

/** The type name Obsidian uses for galaxy tabs. */
export const VIEW_TYPE_GALAXY = 'galaxy-viewer';

/**
 * The galaxy tab: the vault as a 3D galaxy you can fly around. Clicking a star
 * shows its note in a glass panel on the right, and the search box at the top
 * finds notes by name.
 */
export class GalaxyView extends ItemView {
	/** The small "104 notes · 6 orbits · 358 links" text. */
	private totalsEl: HTMLElement | null = null;
	/** The 3D scene, the note panel and the search box, while the tab is open. */
	private space: SpaceScene | null = null;
	private panel: NotePanel | null = null;
	private search: SearchBox | null = null;
	/** The notes the search found, best first. */
	private matches: number[] = [];
	/** The vault on show, its link lines, and its totals (to tell when the vault has changed). */
	private galaxy: Galaxy | null = null;
	private pairs: LinkPair[] = [];
	private shownTotals = '';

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
		this.space = new SpaceScene(this.contentEl, (note) => this.showNote(note));
		this.panel = new NotePanel(this.app, this.contentEl, (file) => this.showFile(file));
		this.search = new SearchBox(this.contentEl, {
			onType: () => this.runSearch(),
			onEnter: () => this.flyToFirstMatch(),
		});
		this.showVault();

		// Keys that only work while this tab is active.
		this.scope = new Scope(this.app.scope);
		this.scope.register([], 'Escape', () => (this.goBack() ? false : true));
		// Any modifier, because on some keyboards / needs Shift.
		this.scope.register(null, '/', (event) => {
			if (event.ctrlKey || event.altKey || event.metaKey) return true; // someone else's shortcut
			if (!this.search || this.search.isFocused) return true; // typing a / in the box
			this.search.focus();
			return false;
		});

		// Obsidian may still be indexing links when the tab opens (for example
		// right after the app starts), so look again each time it finishes.
		this.registerEvent(this.app.metadataCache.on('resolved', () => this.showVault()));
	}

	/** Called when the tab closes: stops drawing and frees everything onOpen made. */
	async onClose(): Promise<void> {
		this.space?.dispose();
		this.space = null;
		this.panel?.dispose();
		this.panel = null;
		this.search?.dispose();
		this.search = null;
		this.contentEl.empty();
		this.totalsEl = null;
	}

	/** Reads the vault and shows it, unless nothing has changed since last time. */
	private showVault(): void {
		const galaxy = readGalaxy(this.app);
		const totals = totalsText(galaxy);
		if (totals === this.shownTotals) return;
		this.shownTotals = totals;
		this.galaxy = galaxy;
		this.pairs = linkPairs(galaxy.links);
		this.totalsEl?.setText(totals);
		const layout = layoutGalaxy(galaxy);
		this.space?.setGalaxy(galaxy, layout, centerLabel(galaxy, layout.home));
		this.runSearch(); // a search that was on carries on in the new galaxy
	}

	/** Lights up the notes that match what's in the search box. */
	private runSearch(): void {
		const query = this.search?.query ?? '';
		const searching = query.trim() !== '';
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
	 * or else leaves the search. Returns false if there was nothing to go back from.
	 */
	private goBack(): boolean {
		if (this.panel?.isOpen && !this.search?.isFocused) {
			this.panel.hide();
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
		const file = note && this.app.vault.getFileByPath(note.path);
		if (!note || !file || !this.panel) return;
		void this.panel.show({
			file,
			folder: note.orbit,
			links: linkedNotes(this.pairs, index).size,
		});
	}

	/** Shows a note in the panel, by its file (used when a link in the panel is clicked). */
	private showFile(file: TFile): void {
		const index = this.galaxy?.notes.findIndex((note) => note.path === file.path) ?? -1;
		if (index !== -1) this.showNote(index);
	}
}

/** The center note's name and the stats line under it, or null for an empty vault. */
function centerLabel(galaxy: Galaxy, home: number | null): CenterLabel | null {
	return home === null ? null : { name: galaxy.notes[home]!.name, stats: statsText(galaxy) };
}
