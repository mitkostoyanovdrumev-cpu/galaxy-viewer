/**
 * The glass panel on the right of the galaxy that shows a note: its title,
 * folder and links, its text (drawn by Obsidian's own Markdown renderer) and a
 * button that opens it in a normal tab. For a file of the project it shows what
 * the file does and what it's connected to, with a button that shows it in its
 * folder. It only reads, and never changes anything.
 */
import { Component, MarkdownRenderer, getLinkpath, setIcon, type App, type TFile } from 'obsidian';
import { noteBody, noteMeta } from './note-text';
import type { PartInfo } from './project/part-info';

/** What the panel needs to know about the note it shows. */
export interface PanelNote {
	file: TFile;
	/** The note's top-level folder, or null if it is in the vault's main folder. */
	folder: string | null;
	/** How many notes it is linked to. */
	links: number;
}

/** What to do for a file of the project. */
export interface PartActions {
	/** Called with a file's path when it is clicked in one of the lists. */
	onPick: (path: string) => void;
	/** Shows the file in its folder. */
	onReveal: () => void;
}

export class NotePanel {
	private readonly el: HTMLElement;
	private readonly titleEl: HTMLElement;
	private readonly metaEl: HTMLElement;
	private readonly bodyEl: HTMLElement;
	private readonly openEl: HTMLElement;
	/** What the button does. */
	private onOpen: () => void = () => {};
	/** The file of the project on show, or null for the project itself; undefined while it shows a note. */
	private part: string | null | undefined = undefined;
	/** The note on show, and the component that owns its rendered text. */
	private file: TFile | null = null;
	private rendered: Component | null = null;
	/** Counts each time something else is shown or the panel closes, so a note that loads slowly can't pop up after that. */
	private showCount = 0;

	/**
	 * @param onLink is called when a link to another note is clicked in the panel.
	 */
	constructor(
		private readonly app: App,
		container: HTMLElement,
		private readonly onLink: (file: TFile) => void,
	) {
		this.el = container.createDiv({ cls: 'galaxy-viewer-panel' });

		const header = this.el.createDiv({ cls: 'galaxy-viewer-panel-header' });
		this.titleEl = header.createDiv({ cls: 'galaxy-viewer-panel-title' });
		const close = header.createEl('button', {
			cls: 'galaxy-viewer-panel-close',
			attr: { 'aria-label': 'Close' },
		});
		setIcon(close, 'x');
		close.addEventListener('click', () => this.hide());

		this.metaEl = this.el.createDiv({ cls: 'galaxy-viewer-panel-meta' });
		this.bodyEl = this.el.createDiv({ cls: 'galaxy-viewer-panel-body markdown-rendered' });
		this.bodyEl.addEventListener('click', (event) => this.followLink(event));

		const footer = this.el.createDiv({ cls: 'galaxy-viewer-panel-footer' });
		this.openEl = footer.createEl('button', { cls: 'galaxy-viewer-panel-open', text: 'Open note' });
		this.openEl.addEventListener('click', () => this.onOpen());
	}

	/** The note on show, or null when the panel is closed. */
	get openFile(): TFile | null {
		return this.isOpen ? this.file : null;
	}

	/** The file of the project on show (null: the project itself), or undefined if it shows none. */
	get openPart(): string | null | undefined {
		return this.isOpen ? this.part : undefined;
	}

	get isOpen(): boolean {
		return this.el.hasClass('is-open');
	}

	/** Shows a note in the panel, opening the panel if needed. */
	async show(note: PanelNote): Promise<void> {
		const showing = ++this.showCount;
		const text = await this.app.vault.cachedRead(note.file);
		if (showing !== this.showCount) return; // another note was asked for meanwhile

		// Showing the same note again, because it changed, keeps your place in it.
		const scrollTop = this.openFile === note.file ? this.bodyEl.scrollTop : 0;
		this.file = note.file;
		this.part = undefined;
		this.setHeader(note.file.basename, noteMeta(note.folder, note.links), 'Open note', () => this.openInTab());
		this.rendered = new Component();
		this.rendered.load();
		const frontmatterEnd = this.app.metadataCache.getFileCache(note.file)?.frontmatterPosition?.end.offset;
		const body = noteBody(text, note.file.basename, frontmatterEnd);
		if (body.trim() === '') {
			this.bodyEl.createDiv({ cls: 'galaxy-viewer-panel-empty', text: 'This note is empty.' });
		} else {
			await MarkdownRenderer.render(this.app, body, this.bodyEl, note.file.path, this.rendered);
		}
		this.bodyEl.scrollTop = scrollTop;
		this.el.addClass('is-open');
	}

	/** Shows the project (path: null) or one of its files in the panel, opening the panel if needed. */
	showPart(path: string | null, info: PartInfo, { onPick, onReveal }: PartActions): void {
		this.showCount++; // a note that is still being read shouldn't replace this
		const scrollTop = this.openPart === path ? this.bodyEl.scrollTop : 0;
		this.file = null;
		this.part = path;
		this.setHeader(info.title, info.meta, 'Show in folder', onReveal);
		for (const text of info.about) this.bodyEl.createEl('p', { text });
		for (const { label, parts } of info.lists) {
			this.bodyEl.createDiv({ cls: 'galaxy-viewer-parts-label', text: label });
			const list = this.bodyEl.createDiv({ cls: 'galaxy-viewer-parts' });
			for (const part of parts) {
				const button = list.createEl('button', { cls: 'galaxy-viewer-part', text: part.name });
				button.addEventListener('click', () => onPick(part.path));
			}
		}
		this.bodyEl.scrollTop = scrollTop;
		this.el.addClass('is-open');
	}

	/** Puts a new title and button in place, and makes room for a new text. */
	private setHeader(title: string, meta: string, button: string, onOpen: () => void): void {
		this.titleEl.setText(title);
		this.metaEl.setText(meta);
		this.openEl.setText(button);
		this.onOpen = onOpen;
		this.rendered?.unload();
		this.rendered = null;
		this.bodyEl.empty();
	}

	hide(): void {
		this.showCount++;
		this.el.removeClass('is-open');
	}

	dispose(): void {
		this.rendered?.unload();
		this.el.remove();
	}

	/** Opens the note on show as a normal Obsidian tab. */
	private openInTab(): void {
		if (this.file) void this.app.workspace.getLeaf('tab').openFile(this.file);
	}

	/** A click on a [[link]] in the note shows the linked note in the panel. */
	private followLink(event: MouseEvent): void {
		const link = (event.target as HTMLElement).closest('a.internal-link');
		if (!link || !this.file) return;
		event.preventDefault();
		const target = link.getAttribute('data-href') ?? link.getAttribute('href') ?? '';
		const file = this.app.metadataCache.getFirstLinkpathDest(getLinkpath(target), this.file.path);
		if (file) this.onLink(file);
	}
}
