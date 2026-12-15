import { getAllTags, type App } from 'obsidian';
import { buildGalaxy, type Galaxy } from './galaxy-model';

/**
 * Reads the vault through Obsidian's API: every note with its tags and
 * creation time, and Obsidian's own index of the links between them (we never
 * parse [[links]] or #tags ourselves).
 */
export function readGalaxy(app: App): Galaxy {
	const files = app.vault.getMarkdownFiles().map((file) => {
		const cache = app.metadataCache.getFileCache(file);
		return {
			path: file.path,
			basename: file.basename,
			tags: (cache && getAllTags(cache)) ?? [],
			created: file.stat.ctime,
		};
	});
	return buildGalaxy(files, app.metadataCache.resolvedLinks);
}
