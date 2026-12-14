import { Plugin, WorkspaceLeaf } from 'obsidian';
import { GalaxyView, VIEW_TYPE_GALAXY } from './galaxy-view';

/**
 * Galaxy Viewer's entry point. Obsidian creates one instance of this class
 * when the plugin is enabled and calls {@link GalaxyViewerPlugin.onload}.
 */
export default class GalaxyViewerPlugin extends Plugin {
	/**
	 * Called when the plugin is enabled. Everything added here with Obsidian's
	 * helpers is removed again automatically when the plugin is disabled.
	 */
	onload() {
		// Teach Obsidian how to build a galaxy tab.
		this.registerView(VIEW_TYPE_GALAXY, (leaf) => new GalaxyView(leaf));

		// The icon in the left ribbon.
		this.addRibbonIcon('orbit', 'Open galaxy', () => {
			void this.openGalaxy();
		});

		// The same action in the command palette (Ctrl+P), where it can also get a hotkey.
		this.addCommand({
			id: 'open-galaxy',
			name: 'Open galaxy',
			callback: () => {
				void this.openGalaxy();
			},
		});
	}

	/**
	 * Shows the galaxy. If a galaxy tab is already open, switches to it;
	 * otherwise opens a new tab.
	 */
	async openGalaxy() {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | undefined =
			workspace.getLeavesOfType(VIEW_TYPE_GALAXY)[0];
		if (!leaf) {
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({ type: VIEW_TYPE_GALAXY, active: true });
		}
		await workspace.revealLeaf(leaf);
	}
}
