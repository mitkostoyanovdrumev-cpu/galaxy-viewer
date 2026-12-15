/**
 * The slim search box at the top of the galaxy. It only handles the typing;
 * the galaxy tab decides what a search does.
 */
import { matchCountText } from './search';

export interface SearchBoxEvents {
	/** The text changed. */
	onType(query: string): void;
	/** Enter was pressed. */
	onEnter(): void;
}

export class SearchBox {
	private readonly el: HTMLElement;
	private readonly input: HTMLInputElement;
	private readonly countEl: HTMLElement;

	constructor(container: HTMLElement, events: SearchBoxEvents) {
		this.el = container.createDiv({ cls: 'galaxy-viewer-search' });
		this.input = this.el.createEl('input', {
			cls: 'galaxy-viewer-search-input',
			type: 'text',
			placeholder: 'Search notes  /',
			attr: { 'aria-label': 'Search notes', spellcheck: 'false' },
		});
		this.countEl = this.el.createDiv({ cls: 'galaxy-viewer-search-count' });

		this.input.addEventListener('input', () => events.onType(this.input.value));
		this.input.addEventListener('keydown', (event) => {
			// While composing (e.g. Japanese), Enter picks a word instead.
			if (event.key !== 'Enter' || event.isComposing) return;
			event.preventDefault();
			events.onEnter();
		});
	}

	get query(): string {
		return this.input.value;
	}

	/** True while you're typing in the box. */
	get isFocused(): boolean {
		return this.input.doc.activeElement === this.input;
	}

	/** Puts the cursor in the box, with the old search selected so typing replaces it. */
	focus(): void {
		this.input.focus();
		this.input.select();
	}

	/** Takes the cursor out of the box, keeping the search. */
	blur(): void {
		this.input.blur();
	}

	/** Shows how many notes match, or nothing (null) when there is no search. */
	showCount(count: number | null): void {
		this.countEl.setText(count === null ? '' : matchCountText(count));
	}

	/** Empties the box and takes the cursor out of it. */
	clear(): void {
		this.input.value = '';
		this.showCount(null);
		this.blur();
	}

	dispose(): void {
		this.el.remove();
	}
}
