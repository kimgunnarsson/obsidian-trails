import { App, FuzzySuggestModal, getFrontMatterInfo, MarkdownView, TFile, WorkspaceLeaf } from 'obsidian';
import type TrailsPlugin from './main';
import type { Item } from './tray';
import { addEvidence, appendItems, insertItems } from './write';

/** The note being written beside the desk. */
export class Draft {
	private text = '';

	constructor(
		private app: App,
		private plugin: TrailsPlugin,
		private desk: WorkspaceLeaf,
		readonly path: string,
		/** Made at the desk, so its list of evidence can be kept up to date. */
		readonly own: boolean,
	) {}

	get file(): TFile | null {
		return this.app.vault.getFileByPath(this.path);
	}

	/** Reads the note, to know what is in it already. */
	async read(): Promise<void> {
		const { file } = this;
		this.text = this.view()?.getViewData() ?? (file ? await this.app.vault.cachedRead(file) : '');
	}

	has(item: Omit<Item, 'id'>): boolean {
		return this.text.includes(item.text);
	}

	/** Shows the note to the right of the desk, or where it is open already. */
	async open(): Promise<void> {
		const { file } = this;
		if (!file) return;
		const { workspace } = this.app;
		const open = this.view();
		if (open) {
			await workspace.revealLeaf(open.leaf);
			return;
		}
		// A note beside the desk that was opened from here is replaced in its own pane.
		const leaf = workspace.createLeafBySplit(this.desk, 'vertical');
		await leaf.openFile(file, { active: false });
	}

	/** At the cursor if it has been placed, and otherwise last. Existing text stays as it is. */
	async add(item: Item): Promise<void> {
		const { file } = this;
		if (!file) throw new Error('The note you were writing in is gone. Choose another.');
		const view = this.view();
		if (view && view.getMode() === 'source') {
			const { editor } = view;
			const { exists, contentStart } = getFrontMatterInfo(editor.getValue());
			if (editor.posToOffset(editor.getCursor()) <= (exists ? contentStart : 0)) {
				editor.setCursor(editor.offsetToPos(editor.getValue().length));
			}
			insertItems(this.app, view, [item]);
			await view.save();
		} else await appendItems(this.app, file, [item]);
		if (this.own) await addEvidence(this.app, this.plugin.settings, file, [item]);
		await this.read();
	}

	private view(): MarkdownView | null {
		for (const { view } of this.app.workspace.getLeavesOfType('markdown')) {
			if (view instanceof MarkdownView && view.file?.path === this.path) return view;
		}
		return null;
	}
}

export class NotePicker extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		placeholder: string,
		private chosen: (file: TFile) => void,
	) {
		super(app);
		this.setPlaceholder(placeholder);
	}

	getItems(): TFile[] {
		return this.app.vault.getMarkdownFiles();
	}

	getItemText(file: TFile): string {
		return file.path.replace(/\.md$/, '');
	}

	onChooseItem(file: TFile): void {
		this.chosen(file);
	}
}
