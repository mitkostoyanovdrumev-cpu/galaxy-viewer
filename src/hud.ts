/**
 * The text at the bottom of the galaxy: a tagline, the key bar, and above them
 * a caption that says what a key just did.
 */

const TAGLINE = 'Your notes, in orbit.';

/** The key bar: each key and what it does. */
const KEYS: readonly (readonly [key: string, action: string])[] = [
	['Drag', 'Orbit'],
	['Wheel', 'Zoom'],
	['Click', 'Read'],
	['/', 'Search'],
	['G', 'Grouping'],
	['O', 'View'],
	['A', 'Tour'],
	['T', 'Time-lapse'],
	['Esc', 'Back'],
];

/** How long a short caption stays, in ms. */
const CAPTION_MS = 2200;

export class Hud {
	private readonly el: HTMLElement;
	private readonly captionEl: HTMLElement;
	private hideTimer: number | null = null;

	constructor(container: HTMLElement) {
		this.el = container.createDiv({ cls: 'galaxy-viewer-hud' });
		this.captionEl = this.el.createDiv({ cls: 'galaxy-viewer-caption' });
		this.el.createDiv({ cls: 'galaxy-viewer-tagline', text: TAGLINE });
		const bar = this.el.createDiv({ cls: 'galaxy-viewer-keys' });
		for (const [key, action] of KEYS) {
			const item = bar.createDiv({ cls: 'galaxy-viewer-key' });
			item.createSpan({ cls: 'galaxy-viewer-key-name', text: key });
			item.createSpan({ text: ` · ${action}` });
		}
	}

	/** Shows a caption that fades after a moment, e.g. "Grouped by tag". */
	flash(text: string): void {
		this.show(text);
		this.hideTimer = window.setTimeout(() => this.clear(), CAPTION_MS);
	}

	/** Shows a caption until the next one, or until clear(). */
	show(text: string): void {
		this.stopTimer();
		this.captionEl.setText(text);
		this.captionEl.addClass('is-shown');
	}

	clear(): void {
		this.stopTimer();
		this.captionEl.removeClass('is-shown'); // the text stays, so it can fade out
	}

	dispose(): void {
		this.stopTimer();
		this.el.remove();
	}

	private stopTimer(): void {
		if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
		this.hideTimer = null;
	}
}
