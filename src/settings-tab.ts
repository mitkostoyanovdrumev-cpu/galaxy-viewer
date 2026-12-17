import { Notice, PluginSettingTab, Setting, type App } from 'obsidian';
import type GalaxyViewerPlugin from './main';
import { isThere } from './project/project-folder';
import { BRIGHTNESS, cleanFolder, ROTATION_SPEED, type Quality } from './settings';

/** The plugin's page in Obsidian's settings. Changes show in an open galaxy right away. */
// Obsidian 1.13 and later can also search settings that are described as data. We support
// versions from before that, so this is the classic kind (the linter only warns about it).
export class GalaxySettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: GalaxyViewerPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl, plugin } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('Brightness')
			.setDesc('How bright the stars, lines and dust are.')
			.addSlider((slider) =>
				slider
					.setLimits(BRIGHTNESS.min, BRIGHTNESS.max, BRIGHTNESS.step)
					.setValue(plugin.settings.brightness)
					.setDynamicTooltip()
					.onChange((brightness) => plugin.changeSettings({ brightness })),
			);

		new Setting(containerEl)
			.setName('Rotation speed')
			.setDesc('How fast the galaxy turns. All the way to the left, it stands still.')
			.addSlider((slider) =>
				slider
					.setLimits(ROTATION_SPEED.min, ROTATION_SPEED.max, ROTATION_SPEED.step)
					.setValue(plugin.settings.rotationSpeed)
					.setDynamicTooltip()
					.onChange((rotationSpeed) => plugin.changeSettings({ rotationSpeed })),
			);

		new Setting(containerEl)
			.setName('Quality')
			.setDesc('Low leaves out the glow and some of the dust. Choose it if the galaxy stutters.')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({ high: 'High', low: 'Low' })
					.setValue(plugin.settings.quality)
					.onChange((quality) => plugin.changeSettings({ quality: quality as Quality })),
			);

		new Setting(containerEl).setName('Project').setHeading();

		new Setting(containerEl)
			.setName('Project folder')
			.setDesc(
				'A folder outside your vault that gets its own blue system, for example a program you are making. ' +
					'The galaxy only reads its code and descriptions, never keys, logins or logs. Leave it empty for none.',
			)
			.addText((text) => {
				text.setPlaceholder('C:\\my project').setValue(plugin.settings.projectFolder);
				// Only when you're done typing, so half a path is never looked up.
				text.inputEl.addEventListener('change', () => void this.changeFolder(text.getValue()));
			});

		new Setting(containerEl)
			.setName('Show the project')
			.setDesc('Switch this off to see only your notes.')
			.addToggle((toggle) =>
				toggle.setValue(plugin.settings.showProject).onChange((showProject) => plugin.changeSettings({ showProject })),
			);
	}

	private async changeFolder(typed: string): Promise<void> {
		const projectFolder = cleanFolder(typed);
		if (projectFolder === null) {
			new Notice('Please fill in the whole path of the folder, starting with its drive.');
			return;
		}
		if (projectFolder !== '' && !(await isThere(projectFolder))) new Notice(`There is no folder ${projectFolder} yet.`);
		await this.plugin.changeSettings({ projectFolder });
	}
}
