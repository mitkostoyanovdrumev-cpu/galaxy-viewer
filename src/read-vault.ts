import type { App } from 'obsidian';
import { buildGalaxy, type Galaxy } from './galaxy-model';

/**
 * Reads the vault through Obsidian's API: every note, and Obsidian's own index
 * of the links between them (we never parse [[links]] ourselves).
 */
export function readGalaxy(app: App): Galaxy {
	return buildGalaxy(app.vault.getMarkdownFiles(), app.metadataCache.resolvedLinks);
}
