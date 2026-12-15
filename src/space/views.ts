/**
 * The three views that O switches between. Plain math, so it can be tested on
 * its own.
 */
import { LIMITS, START_VIEW, type CameraView } from './camera-rig';

export type ViewName = 'tilted' | 'top-down' | 'side';

/** The camera's field of view, from the top to the bottom of the picture, in degrees. */
export const FIELD_OF_VIEW = 50;

const NEXT: Record<ViewName, ViewName> = { tilted: 'top-down', 'top-down': 'side', side: 'tilted' };

export function nextView(view: ViewName): ViewName {
	return NEXT[view];
}

/**
 * Where the camera goes for a view.
 * @param galaxyRadius the galaxy's outer edge.
 * @param aspect the picture's width divided by its height.
 */
export function cameraFor(view: ViewName, galaxyRadius: number, aspect: number): CameraView {
	// How far away a galaxy a little wider than this one just fits the picture's height, and its width.
	const fitsHeight = (galaxyRadius * 1.3) / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
	const fitsWidth = fitsHeight / aspect;

	if (view === 'top-down') {
		const radius = Math.min(LIMITS.maxRadius, Math.max(fitsHeight, fitsWidth));
		return { radius, polar: LIMITS.minPolar, azimuth: 0 };
	}
	// Seen at an angle, the disc is much less high than wide, so it can be closer.
	const radius = Math.min(LIMITS.maxRadius, Math.max(START_VIEW.radius, fitsWidth, galaxyRadius * 1.82));
	// The side view is just above the disc, so the galaxy is never a bare line.
	return { ...START_VIEW, radius, polar: view === 'side' ? 1.48 : START_VIEW.polar };
}
