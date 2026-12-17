/** The plugin's settings. Plain data, so it can be tested on its own. */

export type Quality = 'low' | 'high';

export interface GalaxySettings {
	/** How bright the galaxy is: 1 is normal. */
	brightness: number;
	/** How fast the galaxy turns: 1 is normal, 0 stands still. */
	rotationSpeed: number;
	/** Low leaves out the glow and some of the dust, for slower computers. */
	quality: Quality;
	/** A folder outside the vault that gets its own small system, or '' for none. */
	projectFolder: string;
	/** Whether it is shown. */
	showProject: boolean;
}

export const DEFAULT_SETTINGS: Readonly<GalaxySettings> = {
	brightness: 1,
	rotationSpeed: 1,
	quality: 'high',
	projectFolder: '',
	showProject: true,
};

/** What the sliders allow. */
export const BRIGHTNESS = { min: 0.4, max: 1.8, step: 0.1 } as const;
export const ROTATION_SPEED = { min: 0, max: 3, step: 0.1 } as const;

/** Turns whatever was saved into settings that make sense. */
export function readSettings(saved: unknown): GalaxySettings {
	const { brightness, rotationSpeed, quality, projectFolder, showProject } = (
		typeof saved === 'object' && saved !== null ? saved : {}
	) as Record<string, unknown>;
	return {
		brightness: within(brightness, BRIGHTNESS, DEFAULT_SETTINGS.brightness),
		rotationSpeed: within(rotationSpeed, ROTATION_SPEED, DEFAULT_SETTINGS.rotationSpeed),
		quality: quality === 'low' || quality === 'high' ? quality : DEFAULT_SETTINGS.quality,
		projectFolder: (typeof projectFolder === 'string' && cleanFolder(projectFolder)) || DEFAULT_SETTINGS.projectFolder,
		showProject: typeof showProject === 'boolean' ? showProject : DEFAULT_SETTINGS.showProject,
	};
}

/**
 * Tidies up a folder someone typed or pasted: '' for nothing, or null if it
 * can't be used. A whole drive is refused, because reading it would take ages.
 */
export function cleanFolder(text: string): string | null {
	const folder = text.trim().replace(/^"(.*)"$/, '$1').trim();
	if (folder === '') return '';
	const isWhole = /^([a-z]:)?[\\/]*$/i.test(folder);
	const isFull = /^([a-z]:[\\/]|[\\/])/i.test(folder);
	return isWhole || !isFull ? null : folder.replace(/[\\/]+$/, '');
}

function within(value: unknown, range: { min: number; max: number }, otherwise: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return otherwise;
	return Math.min(range.max, Math.max(range.min, value));
}
