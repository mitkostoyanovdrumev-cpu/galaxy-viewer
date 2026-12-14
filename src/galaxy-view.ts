import { ItemView } from 'obsidian';

/** The type name Obsidian uses for galaxy tabs. */
export const VIEW_TYPE_GALAXY = 'galaxy-viewer';

/**
 * The galaxy tab. For now it is an empty black space; the 3D scene that
 * draws the galaxy in it comes in a later milestone.
 */
export class GalaxyView extends ItemView {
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

	/** Called when the tab opens: sets up the black drawing area. */
	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('galaxy-viewer-space');
	}

	/** Called when the tab closes: removes what onOpen made. */
	async onClose(): Promise<void> {
		this.contentEl.empty();
	}
}
