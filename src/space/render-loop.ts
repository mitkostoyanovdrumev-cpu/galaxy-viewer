/**
 * Calls a function once per screen refresh, but only while it is "active":
 * the galaxy view switches it off when its tab is hidden, so nothing is drawn
 * (and no power is used) when you can't see the galaxy.
 */

/** Books and cancels frames; in the app this is the window's requestAnimationFrame. */
export interface FrameScheduler {
	request(callback: (time: number) => void): number;
	cancel(id: number): void;
}

/** The longest frame the loop reports, in seconds, so a pause never makes things jump. */
const MAX_FRAME_SECONDS = 0.1;

export class RenderLoop {
	private active = false;
	private disposed = false;
	/** The frame that is booked, if any. */
	private booked: number | null = null;
	/** When the last frame ran, in ms, or null if the next frame is the first. */
	private lastTime: number | null = null;

	/**
	 * @param scheduler books the frames.
	 * @param onFrame is called every frame with the seconds since the last frame.
	 */
	constructor(
		private readonly scheduler: FrameScheduler,
		private readonly onFrame: (seconds: number) => void,
	) {}

	/** Switches drawing on (the tab is visible) or off (it is hidden). */
	setActive(active: boolean): void {
		if (this.disposed) return;
		this.active = active;
		if (active) {
			this.book();
		} else {
			this.unbook();
			this.lastTime = null;
		}
	}

	/** Stops for good: called when the tab closes. */
	dispose(): void {
		this.setActive(false);
		this.disposed = true;
	}

	private book(): void {
		if (this.booked === null) this.booked = this.scheduler.request((time) => this.tick(time));
	}

	private unbook(): void {
		if (this.booked !== null) this.scheduler.cancel(this.booked);
		this.booked = null;
	}

	private tick(time: number): void {
		this.booked = null;
		if (!this.active) return;
		const seconds =
			this.lastTime === null ? 0 : Math.min(MAX_FRAME_SECONDS, (time - this.lastTime) / 1000);
		this.lastTime = time;
		this.book();
		this.onFrame(seconds);
	}
}
