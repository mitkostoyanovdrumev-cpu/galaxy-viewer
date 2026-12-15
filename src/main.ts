import { Plugin, WorkspaceLeaf } from 'obsidian';
import { GalaxyView, VIEW_TYPE_GALAXY } from './galaxy-view';
import { DEFAULT_SETTINGS, readSettings, type GalaxySettings } from './settings';
import { GalaxySettingTab } from './settings-tab';

/**
 * Galaxy Viewer's entry point. Obsidian creates one instance of this class
 * when the plugin is enabled and calls {@link GalaxyViewerPlugin.onload}.
 */
export default class GalaxyViewerPlugin extends Plugin {
	settings: GalaxySettings = { ...DEFAULT_SETTINGS };

	/**
	 * Called when the plugin is enabled. Everything added here with Obsidian's
	 * helpers is removed again automatically when the plugin is disabled.
	 */
	async onload() {
		this.settings = readSettings(await this.loadData());
		this.addSettingTab(new GalaxySettingTab(this.app, this));

		// Teach Obsidian how to build a galaxy tab.
		this.registerView(VIEW_TYPE_GALAXY, (leaf) => new GalaxyView(leaf, this.settings));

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

	/** Saves changed settings (in this plugin's own data.json) and shows them in an open galaxy. */
	async changeSettings(changes: Partial<GalaxySettings>): Promise<void> {
		this.settings = { ...this.settings, ...changes };
		for (const { view } of this.app.workspace.getLeavesOfType(VIEW_TYPE_GALAXY)) {
			if (view instanceof GalaxyView) view.applySettings(this.settings);
		}
		await this.saveData(this.settings);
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
