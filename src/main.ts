import { debounce, MarkdownView, Notice, Plugin, TFile } from 'obsidian';
import { API_EVENT, linkGraph } from './link-graph';
import { ClaimModal } from './modals';
import { coerceSettings, DEFAULT_SETTINGS, TrailsSettings, TrailsSettingTab } from './settings';
import { Item, Tray } from './tray';
import { TrailsView, VIEW_TYPE } from './view';
import { createNote, insertItems } from './write';

interface SavedData {
	settings?: unknown;
	tray?: unknown;
}

export default class TrailsPlugin extends Plugin {
	settings: TrailsSettings = { ...DEFAULT_SETTINGS };
	readonly tray = new Tray(() => this.save());
	/** Saves soon, so that typing in the settings does not write on every key. */
	readonly save = debounce(() => void this.saveNow(), 500, true);
	private stopListening: (() => void) | null = null;

	async onload() {
		await this.readData();
		this.addSettingTab(new TrailsSettingTab(this.app, this));
		this.registerView(VIEW_TYPE, (leaf) => new TrailsView(leaf, this));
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
				for (const view of this.views()) view.renamed(oldPath, file.path);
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

	newNote(): void {
		const items = [...this.tray.items];
		new ClaimModal(this.app, items.length, async (claim) => {
			const file = await createNote(this.app, this.settings, claim, items);
			await this.app.workspace.getLeaf('tab').openFile(file);
		}).open();
	}

	private registerCommands(): void {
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
			name: 'Insert the tray at the cursor',
			editorCheckCallback: (checking, _editor, view) => {
				if (this.tray.items.length === 0 || !(view instanceof MarkdownView)) return false;
				if (!checking) this.insert(this.tray.items);
				return true;
			},
		});
		this.addCommand({
			id: 'new-note',
			name: 'New note from the tray',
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
		const refresh = () => {
			for (const view of this.views()) view.refresh();
		};
		this.stopListening = linkGraph(this.app)?.onChange(refresh) ?? null;
		refresh();
	}

	/** A tab that has not been shown yet has a placeholder for a view. */
	private views(): TrailsView[] {
		return this.app.workspace
			.getLeavesOfType(VIEW_TYPE)
			.map((leaf) => leaf.view)
			.filter((view): view is TrailsView => view instanceof TrailsView);
	}

	private async readData(): Promise<void> {
		const data = (await this.loadData()) as SavedData | null;
		this.settings = coerceSettings(data?.settings);
		this.tray.load(data?.tray);
	}

	private async saveNow(): Promise<void> {
		await this.saveData({ settings: this.settings, tray: this.tray.items });
	}
}
