/**
 * Where the camera is, and how it moves when you drag, scroll or reset.
 * Plain math with no Three.js or Obsidian parts, so it can be tested on its own.
 *
 * The camera always looks at one point (the center of the galaxy, or a star it
 * flew to) from a sphere around it, described by three numbers (see {@link CameraView}). Input never
 * moves the camera directly: it sets where the camera should go, and every
 * frame the camera covers part of the remaining way. That is what makes every
 * move smooth and eased.
 */

/** A point in the galaxy: x, y (up) and z. */
export type Point = [number, number, number];

/** A camera position on a sphere around the point it looks at. */
export interface CameraView {
	/** Distance from the point it looks at. */
	radius: number;
	/** Angle down from straight above, in radians: 0 is top-down, π/2 is side-on. */
	polar: number;
	/** Angle around the vertical axis, in radians. */
	azimuth: number;
}

/** The view the galaxy opens with, and that double-click goes back to: tilted towards you. */
export const START_VIEW: Readonly<CameraView> = { radius: 340, polar: 1.35, azimuth: 0 };

/** How steeply the camera looks down at a star it flew to, so the black hole behind it isn't in the way. */
const STAR_POLAR = 1.24;

export const LIMITS = {
	/** Closest and furthest the camera can get to the point it looks at. */
	minRadius: 15,
	/** The black hole in the center is bright and needs more room. */
	minRadiusAtCenter: 212,
	maxRadius: 780,
	/** Stops just short of straight above and straight below, so the camera never flips. */
	minPolar: 0.05,
	maxPolar: Math.PI - 0.05,
	/** How far one pixel of dragging turns the camera, in radians. */
	rotatePerPixel: 0.005,
	/** How strongly the wheel zooms. */
	zoomPerWheelUnit: 0.0015,
	/** How quickly the camera catches up with where it should be (higher is snappier). */
	smoothing: 12,
	/** How long the glide back to the start view takes, in seconds. */
	resetSeconds: 1.4,
	/** How long flying to a star takes, in seconds. */
	flySeconds: 2,
} as const;

/** A smooth flight from one view to another, while it runs. */
interface Glide {
	from: CameraView;
	to: CameraView;
	fromTarget: Point;
	toTarget: Point;
	/** How much further away the camera gets on the way. */
	rise: number;
	seconds: number;
	/** 0 at the start, 1 at the end. */
	progress: number;
}

/** Moves the camera smoothly in response to drags, wheel turns, resets and flights. */
export class CameraRig {
	/** Where the camera is now. */
	readonly view: CameraView = { ...START_VIEW };
	/** The point the camera looks at and turns around. */
	target: Point = [0, 0, 0];

	/** Turning still to do, from drags. */
	private pendingAzimuth = 0;
	private pendingPolar = 0;
	/** The distance the camera is zooming towards. */
	private goalRadius = START_VIEW.radius;
	private glide: Glide | null = null;

	/** A drag of dx, dy pixels: turns the camera around the point it looks at. */
	drag(dx: number, dy: number): void {
		this.stopGlide();
		this.pendingAzimuth -= dx * LIMITS.rotatePerPixel;
		this.pendingPolar -= dy * LIMITS.rotatePerPixel;
	}

	/** A wheel turn (the wheel event's deltaY): negative zooms in, positive zooms out. */
	zoom(deltaY: number): void {
		this.stopGlide();
		const atCenter = Math.hypot(...this.target) < 1;
		this.goalRadius = clamp(
			this.goalRadius * Math.exp(deltaY * LIMITS.zoomPerWheelUnit),
			atCenter ? LIMITS.minRadiusAtCenter : LIMITS.minRadius,
			LIMITS.maxRadius,
		);
	}

	/** Glides back to the start view, taking the short way round. */
	reset(): void {
		this.lookFrom(START_VIEW);
	}

	/** Goes to another view of the center at once, without gliding. */
	jumpTo(view: CameraView): void {
		this.startGlide(view, [0, 0, 0], 0);
		this.glide = null;
		Object.assign(this.view, view);
		this.target = [0, 0, 0];
	}

	/** Glides to another view of the center, taking the short way round. */
	lookFrom(view: CameraView): void {
		this.startGlide(view, [0, 0, 0], LIMITS.resetSeconds);
	}

	/**
	 * Flies to a point and ends up looking at it from `radius` away, from the
	 * outside, so the rest of the galaxy is behind it. On a long flight the camera
	 * rises on the way, so you can see where you are going.
	 */
	flyTo(point: Point, radius: number, seconds: number = LIMITS.flySeconds): void {
		const [x, , z] = point;
		const inTheMiddle = Math.hypot(x, z) < 1e-6; // no outside there: keep looking from the same side
		const azimuth = inTheMiddle ? this.view.azimuth : Math.atan2(x, z);
		const polar = inTheMiddle ? START_VIEW.polar : STAR_POLAR;
		this.startGlide({ radius, polar, azimuth }, point, seconds);
	}

	/** True while flying to a star or gliding to a view. */
	get isFlying(): boolean {
		return this.glide !== null;
	}

	/** Turns the camera a little further round, for the slow drift during the tour. */
	turn(angle: number): void {
		if (!this.glide) this.view.azimuth += angle;
	}

	/** Moves the camera on by one frame that lasted `seconds`. */
	update(seconds: number): void {
		const glide = this.glide;
		if (glide) {
			glide.progress = Math.min(1, glide.progress + seconds / glide.seconds);
			const t = easeInOutCubic(glide.progress);
			this.view.radius =
				lerp(glide.from.radius, glide.to.radius, t) + glide.rise * Math.sin(Math.PI * t);
			this.view.polar = lerp(glide.from.polar, glide.to.polar, t);
			this.view.azimuth = lerp(glide.from.azimuth, glide.to.azimuth, t);
			this.target = [
				lerp(glide.fromTarget[0], glide.toTarget[0], t),
				lerp(glide.fromTarget[1], glide.toTarget[1], t),
				lerp(glide.fromTarget[2], glide.toTarget[2], t),
			];
			if (glide.progress >= 1) {
				this.glide = null;
				this.goalRadius = this.view.radius;
			}
			return;
		}

		// Cover part of the remaining way. Using exp() makes the feel the same
		// whatever the frame rate.
		const share = 1 - Math.exp(-seconds * LIMITS.smoothing);

		const turn = this.pendingAzimuth * share;
		this.view.azimuth += turn;
		this.pendingAzimuth -= turn;

		const tilt = this.pendingPolar * share;
		this.pendingPolar -= tilt;
		const polar = this.view.polar + tilt;
		this.view.polar = clamp(polar, LIMITS.minPolar, LIMITS.maxPolar);
		if (this.view.polar !== polar) this.pendingPolar = 0; // hit the top or bottom

		this.view.radius += (this.goalRadius - this.view.radius) * share;

		// Settle tiny leftovers, so the camera really comes to rest.
		if (Math.abs(this.pendingAzimuth) < 1e-6) this.pendingAzimuth = 0;
		if (Math.abs(this.pendingPolar) < 1e-6) this.pendingPolar = 0;
		if (Math.abs(this.goalRadius - this.view.radius) < 1e-4) this.view.radius = this.goalRadius;
	}

	/** True while the camera is still on its way somewhere. */
	isMoving(): boolean {
		return (
			this.glide !== null ||
			this.pendingAzimuth !== 0 ||
			this.pendingPolar !== 0 ||
			this.view.radius !== this.goalRadius
		);
	}

	/** The camera's position as [x, y, z], with y pointing up. */
	position(): Point {
		const { radius, polar, azimuth } = this.view;
		return [
			this.target[0] + radius * Math.sin(polar) * Math.sin(azimuth),
			this.target[1] + radius * Math.cos(polar),
			this.target[2] + radius * Math.sin(polar) * Math.cos(azimuth),
		];
	}

	/** Starts a smooth flight to another view, taking the short way round. */
	private startGlide(view: CameraView, target: Point, seconds: number): void {
		const [x, y, z] = this.target;
		const distance = Math.hypot(target[0] - x, target[1] - y, target[2] - z);
		// Only between close-up views: going back to a wide view rises by itself.
		const closeUp = Math.max(view.radius, this.view.radius) < START_VIEW.radius / 2;
		this.glide = {
			from: { ...this.view },
			to: { ...view, azimuth: this.view.azimuth + shortestTurn(this.view.azimuth, view.azimuth) },
			fromTarget: this.target,
			toTarget: target,
			rise: closeUp ? distance * 0.35 : 0,
			seconds,
			progress: 0,
		};
		this.pendingAzimuth = 0;
		this.pendingPolar = 0;
		this.goalRadius = view.radius;
	}

	/** A drag or zoom during a flight takes over from it, where the camera is now. */
	private stopGlide(): void {
		if (!this.glide) return;
		this.glide = null;
		this.goalRadius = this.view.radius;
	}
}

/** The smallest turn from angle `from` to angle `to`, between -π and π. */
function shortestTurn(from: number, to: number): number {
	const turn = (to - from) % (2 * Math.PI);
	if (turn > Math.PI) return turn - 2 * Math.PI;
	if (turn < -Math.PI) return turn + 2 * Math.PI;
	return turn;
}

/** Starts slowly, speeds up, then slows down again at the end. */
function easeInOutCubic(t: number): number {
	return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}
