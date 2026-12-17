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
 * @param reach how far everything reaches, if something goes round outside the galaxy.
 */
export function cameraFor(view: ViewName, galaxyRadius: number, aspect: number, reach = galaxyRadius): CameraView {
	const halfHeight = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
	// How far away a galaxy a little wider than this one just fits the picture's height, and its width.
	const fitsHeight = (galaxyRadius * 1.3) / halfHeight;
	const fitsWidth = fitsHeight / aspect;

	if (view === 'top-down') {
		// The picture is shifted up a little, so there is less room above the middle than below it.
		const outside = reach > galaxyRadius ? (reach * 1.03) / halfHeight / Math.min(0.88, aspect) : 0;
		const radius = Math.min(LIMITS.maxRadius, Math.max(fitsHeight, fitsWidth, outside));
		return { radius, polar: LIMITS.minPolar, azimuth: 0 };
	}
	// Seen at an angle, the disc is much less high than wide, so it can be closer.
	// What goes round outside must fit too when it's all the way to the left or the right.
	const outside = reach > galaxyRadius ? reach * Math.hypot(1, 1 / (halfHeight * aspect * 0.99)) : 0;
	const radius = Math.min(LIMITS.maxRadius, Math.max(START_VIEW.radius, fitsWidth, galaxyRadius * 1.74, outside));
	// The side view is just above the disc, so the galaxy is never a bare line.
	return { ...START_VIEW, radius, polar: view === 'side' ? 1.48 : START_VIEW.polar };
}
