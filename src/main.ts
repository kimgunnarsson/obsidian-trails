import { debounce, HoverParent, HoverPopover, MarkdownView, Notice, Plugin, TFile } from 'obsidian';
import { Pairs } from './discover';
import { DESK_TYPE, DeskView } from './desk';
import { API_EVENT, linkGraph } from './link-graph';
import { ClaimModal } from './modals';
import { coerceSettings, DEFAULT_SETTINGS, TrailsSettings, TrailsSettingTab } from './settings';
import { Item, Tray } from './tray';
import { TrailsView, VIEW_TYPE } from './view';
import { createNote, insertItems } from './write';

interface SavedData {
	settings?: unknown;
	tray?: unknown;
	/** Pairs of notes that are not to be suggested. */
	dismissed?: unknown;
}

export default class TrailsPlugin extends Plugin implements HoverParent {
	/** Set by Obsidian while a page preview is shown. */
	hoverPopover: HoverPopover | null = null;
	settings: TrailsSettings = { ...DEFAULT_SETTINGS };
	readonly tray = new Tray(() => this.save());
	readonly dismissed = new Pairs(() => this.save());
	/** Saves soon, so that typing in the settings does not write on every key. */
	readonly save = debounce(() => void this.saveNow(), 500, true);
	private stopListening: (() => void) | null = null;

	async onload() {
		await this.readData();
		this.addSettingTab(new TrailsSettingTab(this.app, this));
		this.registerView(VIEW_TYPE, (leaf) => new TrailsView(leaf, this));
		this.registerView(DESK_TYPE, (leaf) => new DeskView(leaf, this));
		this.registerHoverLinkSource(VIEW_TYPE, { display: 'Trails', defaultMod: true });
		this.registerCommands();

		const { workspace, vault } = this.app;
		// Not in the typings: Link Graph's own event.
		const on = workspace.on.bind(workspace) as unknown as (
			name: string,
			callback: () => void,
		) => ReturnType<typeof workspace.on>;
		this.registerEvent(on(API_EVENT, () => this.connect()));
		this.register(() => this.stopListening?.());
		this.registerEvent(
			vault.on('rename', (file, oldPath) => {
				this.tray.renamed(oldPath, file.path);
				this.dismissed.renamed(oldPath, file.path);
				for (const view of [...this.views(), ...this.desks()]) view.renamed(oldPath, file.path);
			}),
		);
		workspace.onLayoutReady(() => this.connect());
	}

	onunload() {
		this.save.run();
	}

	async onExternalSettingsChange() {
		await this.readData();
	}

	exploreActive(): void {
		const file = this.app.workspace.getActiveFile();
		if (file) void this.explore(file);
		else new Notice('Open a note first.');
	}

	/** Adds to the note last edited. */
	insert(items: readonly Item[]): void {
		const view = this.app.workspace.getMostRecentLeaf()?.view;
		try {
			insertItems(this.app, view instanceof MarkdownView ? view : null, items);
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error));
		}
	}

	newNote(items: readonly Item[] = [...this.tray.items]): void {
		new ClaimModal(this.app, items, async (claim) => {
			const file = await createNote(this.app, this.settings, claim, items);
			// The gap is answered, though the two notes are still not linked themselves.
			for (const { gap } of items) {
				if (gap) this.dismissed.add(gap.between[0].key, gap.between[1].key);
			}
			await this.app.workspace.getLeaf('tab').openFile(file);
		}).open();
	}

	/** Opens the desk, for a note if one is given. */
	async openDesk(key?: string): Promise<void> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(DESK_TYPE)[0];
		if (!leaf) {
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({ type: DESK_TYPE, active: true });
		}
		await workspace.revealLeaf(leaf);
		if (key !== undefined && leaf.view instanceof DeskView) leaf.view.start(key);
	}

	private registerCommands(): void {
		this.addCommand({ id: 'open-desk', name: 'Open the desk', callback: () => void this.openDesk() });
		this.addCommand({
			id: 'desk-note',
			name: 'Think about the open note at the desk',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file && !checking) void this.openDesk(file.path);
				return file !== null;
			},
		});
		this.addRibbonIcon('book-open-text', 'Open the desk', () => void this.openDesk());
		this.addCommand({
			id: 'explore-note',
			name: 'Explore the open note',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file && !checking) void this.explore(file);
				return file !== null;
			},
		});
		this.addCommand({
			id: 'open',
			name: 'Open',
			callback: () => void this.reveal(),
		});
		this.addCommand({
			id: 'insert-tray',
			name: 'Insert what you collected',
			editorCheckCallback: (checking, _editor, view) => {
				if (this.tray.items.length === 0 || !(view instanceof MarkdownView)) return false;
				if (!checking) this.insert(this.tray.items);
				return true;
			},
		});
		this.addCommand({
			id: 'new-note',
			name: 'Write a note from what you collected',
			checkCallback: (checking) => {
				if (this.tray.items.length === 0) return false;
				if (!checking) this.newNote();
				return true;
			},
		});
		this.addRibbonIcon('footprints', 'Explore the open note', () => {
			if (this.app.workspace.getActiveFile()) this.exploreActive();
			else void this.reveal();
		});
		this.registerEvent(
			this.app.workspace.on('file-menu', (menu, file) => {
				if (!(file instanceof TFile) || file.extension !== 'md') return;
				menu.addItem((item) =>
					item
						.setTitle('Explore from this note')
						.setIcon('footprints')
						.onClick(() => void this.explore(file)),
				);
				menu.addItem((item) =>
					item
						.setTitle('Think about this at the desk')
						.setIcon('book-open-text')
						.onClick(() => void this.openDesk(file.path)),
				);
			}),
		);
	}

	private async explore(file: TFile): Promise<void> {
		(await this.reveal())?.start(file.path);
	}

	private async reveal(): Promise<TrailsView | null> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			await leaf?.setViewState({ type: VIEW_TYPE, active: true });
		}
		if (!leaf) return null;
		await workspace.revealLeaf(leaf);
		return leaf.view instanceof TrailsView ? leaf.view : null;
	}

	/** Follows the Link Graph that is running now, if any. */
	private connect(): void {
		this.stopListening?.();
		this.stopListening = linkGraph(this.app)?.onChange(() => this.refreshViews()) ?? null;
		this.refreshViews();
	}

	refreshViews(): void {
		for (const view of [...this.views(), ...this.desks()]) view.refresh();
	}

	/** A tab that has not been shown yet has a placeholder for a view. */
	private views(): TrailsView[] {
		return this.app.workspace
			.getLeavesOfType(VIEW_TYPE)
			.map((leaf) => leaf.view)
			.filter((view): view is TrailsView => view instanceof TrailsView);
	}

	private desks(): DeskView[] {
		return this.app.workspace
			.getLeavesOfType(DESK_TYPE)
			.map((leaf) => leaf.view)
			.filter((view): view is DeskView => view instanceof DeskView);
	}

	private async readData(): Promise<void> {
		const data = (await this.loadData()) as SavedData | null;
		this.settings = coerceSettings(data?.settings);
		this.tray.load(data?.tray);
		this.dismissed.load(data?.dismissed);
	}

	private async saveNow(): Promise<void> {
		await this.saveData({
			settings: this.settings,
			tray: this.tray.items,
			dismissed: this.dismissed.toJSON(),
		});
	}
}
