/**
 * The glass panel on the right of the galaxy that shows a note: its title,
 * folder and links, its text (drawn by Obsidian's own Markdown renderer) and a
 * button that opens it in a normal tab. It only reads notes, never changes them.
 */
import { Component, MarkdownRenderer, getLinkpath, setIcon, type App, type TFile } from 'obsidian';
import { noteBody, noteMeta } from './note-text';

/** What the panel needs to know about the note it shows. */
export interface PanelNote {
	file: TFile;
	/** The note's top-level folder, or null if it is in the vault's main folder. */
	folder: string | null;
	/** How many notes it is linked to. */
	links: number;
}

export class NotePanel {
	private readonly el: HTMLElement;
	private readonly titleEl: HTMLElement;
	private readonly metaEl: HTMLElement;
	private readonly bodyEl: HTMLElement;
	/** The note on show, and the component that owns its rendered text. */
	private file: TFile | null = null;
	private rendered: Component | null = null;
	/** Counts calls to show(), so a slow earlier one can't overwrite a newer one. */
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
		const open = footer.createEl('button', { cls: 'galaxy-viewer-panel-open', text: 'Open note' });
		open.addEventListener('click', () => this.openInTab());
	}

	/** The note on show, or null when the panel is closed. */
	get openFile(): TFile | null {
		return this.isOpen ? this.file : null;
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
		this.titleEl.setText(note.file.basename);
		this.metaEl.setText(noteMeta(note.folder, note.links));

		this.rendered?.unload();
		this.rendered = new Component();
		this.rendered.load();
		this.bodyEl.empty();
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

	hide(): void {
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
