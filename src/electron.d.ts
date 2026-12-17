/** The one part of Electron (which Obsidian runs in) that the plugin uses. */
declare module 'electron' {
	export const shell: {
		/** Opens the file's folder in File Explorer, with the file selected. */
		showItemInFolder(path: string): void;
	};
}
