import { ItemView } from 'obsidian';
import { statsText, totalsText, type Galaxy } from './galaxy-model';
import { layoutGalaxy } from './galaxy/layout';
import { readGalaxy } from './read-vault';
import { SpaceScene, type CenterLabel } from './space/space-scene';

/** The type name Obsidian uses for galaxy tabs. */
export const VIEW_TYPE_GALAXY = 'galaxy-viewer';

/**
 * The galaxy tab: the vault as a 3D galaxy you can fly around, with its
 * totals in the top-left corner.
 */
export class GalaxyView extends ItemView {
	/** The small "104 notes · 6 orbits · 358 links" text. */
	private totalsEl: HTMLElement | null = null;
	/** The 3D scene, while the tab is open. */
	private space: SpaceScene | null = null;
	/** The totals of the galaxy on show, to tell when the vault has changed. */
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

	/** Called when the tab opens: sets up the 3D scene and shows the vault in it. */
	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('galaxy-viewer-space');
		this.totalsEl = this.contentEl.createDiv({ cls: 'galaxy-viewer-totals' });
		this.space = new SpaceScene(this.contentEl);
		this.showVault();

		// Obsidian may still be indexing links when the tab opens (for example
		// right after the app starts), so look again each time it finishes.
		this.registerEvent(this.app.metadataCache.on('resolved', () => this.showVault()));
	}

	/** Called when the tab closes: stops drawing and frees everything onOpen made. */
	async onClose(): Promise<void> {
		this.space?.dispose();
		this.space = null;
		this.contentEl.empty();
		this.totalsEl = null;
	}

	/** Reads the vault and shows it, unless nothing has changed since last time. */
	private showVault(): void {
		const galaxy = readGalaxy(this.app);
		const totals = totalsText(galaxy);
		if (totals === this.shownTotals) return;
		this.shownTotals = totals;
		this.totalsEl?.setText(totals);
		const layout = layoutGalaxy(galaxy);
		this.space?.setGalaxy(layout, galaxy.notes.length, centerLabel(galaxy, layout.home));
	}
}

/** The center note's name and the stats line under it, or null for an empty vault. */
function centerLabel(galaxy: Galaxy, home: number | null): CenterLabel | null {
	return home === null ? null : { name: galaxy.notes[home]!.name, stats: statsText(galaxy) };
}
