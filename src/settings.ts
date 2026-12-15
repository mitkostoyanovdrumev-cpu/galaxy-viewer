/** The plugin's settings. Plain data, so it can be tested on its own. */

export type Quality = 'low' | 'high';

export interface GalaxySettings {
	/** How bright the galaxy is: 1 is normal. */
	brightness: number;
	/** How fast the galaxy turns: 1 is normal, 0 stands still. */
	rotationSpeed: number;
	/** Low leaves out the glow and some of the dust, for slower computers. */
	quality: Quality;
}

export const DEFAULT_SETTINGS: Readonly<GalaxySettings> = {
	brightness: 1,
	rotationSpeed: 1,
	quality: 'high',
};

/** What the sliders allow. */
export const BRIGHTNESS = { min: 0.4, max: 1.8, step: 0.1 } as const;
export const ROTATION_SPEED = { min: 0, max: 3, step: 0.1 } as const;

/** Turns whatever was saved into settings that make sense. */
export function readSettings(saved: unknown): GalaxySettings {
	const { brightness, rotationSpeed, quality } = (
		typeof saved === 'object' && saved !== null ? saved : {}
	) as Record<string, unknown>;
	return {
		brightness: within(brightness, BRIGHTNESS, DEFAULT_SETTINGS.brightness),
		rotationSpeed: within(rotationSpeed, ROTATION_SPEED, DEFAULT_SETTINGS.rotationSpeed),
		quality: quality === 'low' || quality === 'high' ? quality : DEFAULT_SETTINGS.quality,
	};
}

function within(value: unknown, range: { min: number; max: number }, otherwise: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return otherwise;
	return Math.min(range.max, Math.max(range.min, value));
}
