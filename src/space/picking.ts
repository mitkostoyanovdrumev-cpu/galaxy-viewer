/**
 * Finds the star under the mouse. Plain math, so it can be tested on its own.
 */

/** A star's place on screen, in CSS pixels. */
export interface ScreenPoint {
	/** Which note it is. */
	id: number;
	x: number;
	y: number;
	/** How close the mouse must get, in pixels. */
	radius: number;
	/** False if it is behind the camera. */
	visible: boolean;
}

/** A hovered point stays hovered until the mouse is this many times its radius away. */
const KEEP_HOVER = 2;

/**
 * The point the mouse at (x, y) is over (the closest, if several), or null.
 * `current` is the point hovered until now: it stays hovered while the mouse
 * is still near it, so small wobbles don't make it flicker on and off.
 */
export function pickPoint(
	points: readonly ScreenPoint[],
	x: number,
	y: number,
	current: number | null = null,
): number | null {
	let best: number | null = null;
	let bestDistance = Infinity;
	let keep = false;
	for (const point of points) {
		if (!point.visible) continue;
		const distance = Math.hypot(point.x - x, point.y - y);
		if (distance <= point.radius && distance < bestDistance) {
			best = point.id;
			bestDistance = distance;
		}
		if (point.id === current && distance <= point.radius * KEEP_HOVER) keep = true;
	}
	if (best !== null) return best;
	return keep ? current : null;
}

/** Where and when (in ms) the mouse button went down or up. */
export interface PointerMoment {
	x: number;
	y: number;
	time: number;
}

/** A press and release this close together, in pixels and ms, counts as a click (not a drag). */
const CLICK = { maxMove: 5, maxMs: 600 };

/** True if a press and release make a click rather than a drag. */
export function wasClick(down: PointerMoment, up: PointerMoment): boolean {
	return Math.hypot(up.x - down.x, up.y - down.y) <= CLICK.maxMove && up.time - down.time <= CLICK.maxMs;
}
