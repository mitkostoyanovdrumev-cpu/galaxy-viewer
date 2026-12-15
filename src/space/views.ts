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
	if (view === 'tilted') return { ...START_VIEW };
	if (view === 'side') return { ...START_VIEW, polar: 1.48 }; // just above the disc, so it's never a bare line
	// From above, the whole galaxy has to fit in the picture's shorter side, with room for
	// the search box above it and the key bar below.
	const halfPicture = Math.tan((FIELD_OF_VIEW * Math.PI) / 360) * Math.min(1, aspect);
	const radius = Math.min(LIMITS.maxRadius, (galaxyRadius * 1.3) / halfPicture);
	return { radius, polar: LIMITS.minPolar, azimuth: 0 };
}
