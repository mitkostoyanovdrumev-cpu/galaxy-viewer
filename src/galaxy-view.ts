import { ItemView } from 'obsidian';
import { totalsText } from './galaxy-model';
import { readGalaxy } from './read-vault';

/** The type name Obsidian uses for galaxy tabs. */
export const VIEW_TYPE_GALAXY = 'galaxy-viewer';

/**
 * The galaxy tab. For now it is black space with the vault's totals in the
 * top-left corner; the 3D scene comes in a later milestone.
 */
export class GalaxyView extends ItemView {
	/** The small "104 notes · 6 orbits · 358 links" text. */
	private totalsEl: HTMLElement | null = null;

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

	/** Called when the tab opens: sets up the black drawing area and the totals. */
	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('galaxy-viewer-space');
		this.totalsEl = this.contentEl.createDiv({ cls: 'galaxy-viewer-totals' });
		this.showTotals();

		// Obsidian may still be indexing links when the tab opens (for example
		// right after the app starts), so count again each time it finishes.
		this.registerEvent(this.app.metadataCache.on('resolved', () => this.showTotals()));
	}

	/** Called when the tab closes: removes what onOpen made. */
	async onClose(): Promise<void> {
		this.contentEl.empty();
		this.totalsEl = null;
	}

	/** Counts the vault's notes, orbits and links and shows the result. */
	private showTotals(): void {
		this.totalsEl?.setText(totalsText(readGalaxy(this.app)));
	}
}
