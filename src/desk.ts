import { Component, getLinkpath, ItemView, Keymap, MarkdownRenderer, moment, Notice, setIcon, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { Block, blocks, opening } from './blocks';
import { listNames, Network, suggest, Suggestion } from './discover';
import { topics } from './explore';
import { Draft, NotePicker } from './draft';
import { GraphNote, linkGraph } from './link-graph';
import type TrailsPlugin from './main';
import { ClaimModal } from './modals';
import { plain } from './passage';
import { Section, sections, starts } from './pool';
import { Reader, Reason, reasons } from './reasons';
import { isClaim, rules } from './settings';
import { toggle } from './trail';
import { gapItem, Item, itemId } from './tray';
import { iconButton, lead, message, showMenu, textButton } from './ui';
import { createNote } from './write';

export const DESK_TYPE = 'trails-desk';
const NOTES_AT_ONCE = 12;
const IMAGE = /^(?:png|jpe?g|gif|webp|avif|svg)$/i;
const BLOCKS_AT_ONCE = 40;
const OPEN_WIDE = 'open:wide';

interface Place {
	/** What you are finding out about. Null to choose. */
	subject: string | null;
	/** The note being read. Null for what all of them say. */
	chosen: string | null;
	draft: { path: string; own: boolean } | null;
	folded: string[];
}

/** What is needed to draw, looked up once each time. */
interface Desk extends Reader {
	network: Network;
	subject: string;
	parts: Section[];
	suggestions: Suggestion[];
	/** What each note says, read once. */
	words: Map<string, Promise<Reason[]>>;
}

interface Card {
	title: string;
	preview: Promise<string>;
	/** The faint line below. */
	facts: (string | null)[];
	image?: string | null;
}

/** Choose on the left, read in the middle, and write in a note to the right. */
export class DeskView extends ItemView {
	private place: Place = { subject: null, chosen: null, draft: null, folded: ['suggested'] };
	private past: string[] = [];
	private draft: Draft | null = null;
	private filter = '';
	/** What was drawn last, to leave the desk alone when a change does not concern it. */
	private drawn = '';
	private rendered = new Component();
	private barEl: HTMLElement | null = null;
	private listEl: HTMLElement | null = null;
	private readEl: HTMLElement | null = null;
	private marks: (() => void)[] = [];

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: TrailsPlugin,
	) {
		super(leaf);
		this.icon = 'book-open-text';
		this.navigation = false;
	}

	getViewType(): string {
		return DESK_TYPE;
	}

	getDisplayText(): string {
		return 'Desk';
	}

	getState(): Record<string, unknown> {
		return { ...super.getState(), desk: this.place };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const saved = (state as { desk?: Partial<Record<keyof Place, unknown>> } | null)?.desk;
		if (saved) {
			const text = (value: unknown) => (typeof value === 'string' ? value : null);
			const draft = saved.draft as { path?: unknown; own?: unknown } | null | undefined;
			const path = text(draft?.path);
			this.place = {
				subject: text(saved.subject),
				chosen: text(saved.chosen),
				draft: path === null ? null : { path, own: draft?.own === true },
				folded: Array.isArray(saved.folded)
					? (saved.folded as unknown[]).filter((f): f is string => typeof f === 'string')
					: ['suggested'],
			};
			await this.useDraft();
		}
		await super.setState(state, result);
		void this.draw();
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('trails', 'trails-desk');
		this.barEl = this.contentEl.createDiv({ cls: 'trails-desk-bar' });
		const columns = this.contentEl.createDiv({ cls: 'trails-columns' });
		this.listEl = columns.createDiv({ cls: 'trails-desk-list' });
		this.readEl = columns.createDiv({ cls: 'trails-desk-read' });
		this.addChild(this.rendered);
		void this.draw();
	}

	/** Something new to think about, so what was written before is left alone. */
	start(key: string): void {
		this.past = [];
		if (key !== this.place.subject) {
			this.place = { ...this.place, draft: null };
			this.draft = null;
		}
		this.setSubject(key);
	}

	renamed(from: string, to: string): void {
		const { place } = this;
		const name = (key: string | null) => (key === from ? to : key);
		this.past = this.past.map((key) => name(key)!);
		const { draft } = place;
		this.place = {
			...place,
			subject: name(place.subject),
			chosen: name(place.chosen),
			draft: draft && { ...draft, path: name(draft.path)! },
		};
		if (draft?.path === from) void this.useDraft();
	}

	/** The graph changed. Draws again only if that shows here. */
	refresh(): void {
		if (this.signature() === this.drawn) return;
		const [list, read] = [this.listEl?.scrollTop ?? 0, this.readEl?.scrollTop ?? 0];
		const loaded = this.draw();
		void loaded.then(() => {
			if (this.listEl) this.listEl.scrollTop = list;
			if (this.readEl) this.readEl.scrollTop = read;
		});
	}

	private save(): void {
		this.app.workspace.requestSaveLayout();
	}

	private setSubject(key: string | null): void {
		this.place = { ...this.place, subject: key, chosen: null };
		this.drawFromTop();
	}

	private choose(key: string | null): void {
		this.place = { ...this.place, chosen: key };
		const list = this.listEl?.scrollTop ?? 0;
		this.drawFromTop();
		if (this.listEl) this.listEl.scrollTop = list;
	}

	private drawFromTop(): void {
		void this.draw();
		if (this.listEl) this.listEl.scrollTop = 0;
		if (this.readEl) this.readEl.scrollTop = 0;
		this.save();
	}

	private desk(): Desk | null {
		const graph = linkGraph(this.app);
		const { subject } = this.place;
		if (!graph?.ready() || subject === null || !graph.note(subject)) return null;
		const { settings, dismissed } = this.plugin;
		const network = new Network(graph, rules(settings));
		const label = (key: string) => graph.note(key)?.label ?? key.replace(/\.md$/, '');
		const about = settings.topicProperty ? topics(graph, subject, settings.topicProperty) : [];
		return {
			app: this.app,
			graph,
			network,
			subject,
			label,
			focus: [subject, ...about],
			route: () => [...this.past, subject].map(label),
			words: new Map(),
			parts: sections(network, subject, settings.topicProperty, this.place.draft?.path ?? null),
			suggestions: suggest(network, subject, dismissed.has).filter(
				({ note }) => note.key !== this.place.draft?.path,
			),
		};
	}

	private signature(): string {
		const graph = linkGraph(this.app);
		const desk = this.desk();
		const { chosen } = this.place;
		const file = chosen === null ? null : this.app.vault.getFileByPath(chosen);
		return JSON.stringify([
			graph?.ready() ?? null,
			this.place,
			desk?.parts.map((p) => p.neighbours.map((n) => [n.note, n.links.length])),
			desk?.suggestions.map((s) => s.note.key),
			file?.stat.mtime,
			desk ? null : this.startList().map((s) => [s.key, s.line]),
		]);
	}

	private startList() {
		const graph = linkGraph(this.app);
		if (!graph?.ready()) return [];
		const { settings } = this.plugin;
		return starts(
			new Network(graph, rules(settings)),
			this.app.vault.getMarkdownFiles().map((file) => file.path),
			settings.startType,
			settings.topicProperty,
		);
	}

	/** Resolves when everything has been read. */
	private async draw(): Promise<void> {
		const { barEl, listEl, readEl: column } = this;
		if (!barEl || !listEl || !column) return;
		barEl.empty();
		listEl.empty();
		column.empty();
		// A page of its own, so that one still being read cannot end up in the next.
		const readEl = column.createDiv();
		this.marks = [];
		this.removeChild(this.rendered);
		this.rendered = this.addChild(new Component());
		this.drawn = this.signature();
		const graph = linkGraph(this.app);
		this.contentEl.toggleClass('is-starting', this.place.subject === null);
		if (!graph) {
			message(readEl, 'Trails reads your links from Link Graph. Turn on Link Graph, in version 0.0.5 or later.');
			return;
		}
		if (!graph.ready()) {
			message(readEl, 'Reading your links…');
			return;
		}
		if (this.place.subject === null) {
			this.renderStart(readEl);
			return;
		}
		const desk = this.desk();
		if (!desk) {
			message(readEl, 'This note is not in the graph. It may be deleted, or excluded in Link Graph.');
			textButton(readEl, 'Choose another', () => this.setSubject(null));
			return;
		}
		this.renderBar(barEl, desk);
		this.renderList(listEl, desk);
		const { chosen } = this.place;
		if (chosen !== null && graph.note(chosen)) await this.renderNote(readEl, desk, chosen);
		else await this.renderAll(readEl, desk);
	}

	// Choosing what to work on

	private renderStart(parent: HTMLElement): void {
		const type = this.plugin.settings.startType;
		const all = this.startList();
		const el = parent.createDiv({ cls: 'trails-start' });
		el.createDiv({ cls: 'trails-desk-title', text: 'What do you want to think about?' });
		const bar = el.createDiv({ cls: 'trails-actions' });
		textButton(bar, 'Choose a note', () =>
			new NotePicker(this.app, 'Think about…', (file) => this.start(file.path)).open(),
		);
		if (all.length === 0) {
			message(el, `No notes of the type “${type}”. You can start from any note, or set another type in the settings.`);
			return;
		}
		lead(el, `Or start from a ${type}. Those with most to read are first.`);
		const input = el.createEl('input', {
			type: 'search',
			cls: 'trails-filter',
			value: this.filter,
			attr: { placeholder: 'Filter…', 'aria-label': 'Filter the list' },
		});
		const list = el.createDiv();
		const show = () => {
			list.empty();
			const words = this.filter.toLowerCase().split(/\s+/).filter(Boolean);
			const found = all.filter(({ label }) => words.every((w) => label.toLowerCase().includes(w)));
			for (const { key, label, line } of found) {
				const preview = this.read(key).then((parts) => plain(opening(parts) ?? ''));
				this.renderCard(list, { title: label, preview, facts: [line, this.date(key)] }).addEventListener(
					'click',
					() => this.start(key),
				);
			}
			if (found.length === 0) message(list, 'Nothing matches.');
		};
		input.addEventListener('input', () => {
			this.filter = input.value;
			show();
		});
		show();
	}

	// The bar: what this is about, and where it is written

	private renderBar(parent: HTMLElement, desk: Desk): void {
		const previous = this.past[this.past.length - 1];
		iconButton(parent, 'arrow-left', previous ? `Back to ${desk.label(previous)}` : 'Choose another', () => {
			this.past = this.past.slice(0, -1);
			this.setSubject(previous ?? null);
		});
		parent.createDiv({ cls: 'trails-desk-title', text: desk.label(desk.subject) });
		const file = this.draft?.file;
		const writing = parent.createEl('button', {
			cls: 'trails-writing',
			attr: { 'aria-haspopup': 'menu' },
		});
		setIcon(writing.createSpan(), 'pencil');
		writing.createSpan({ text: file ? `Writing in ${file.basename}` : 'Choose where to write' });
		writing.addEventListener('click', (event) =>
			showMenu(
				[
					...(file
						? [{ text: 'Show the note', icon: 'panel-right', run: () => void this.draft?.open() }, null]
						: []),
					{ text: 'Write a new note', icon: 'file-plus', run: () => this.newDraft(desk, []) },
					{
						text: 'Write in this note',
						icon: 'pencil',
						run: () => void this.setDraft(desk.subject, false),
					},
					{
						text: 'Write in another note',
						icon: 'file-search',
						run: () =>
							new NotePicker(this.app, 'Write in…', (chosen) => void this.setDraft(chosen.path, false)).open(),
					},
				],
				event,
			),
		);
	}

	private async useDraft(): Promise<void> {
		const { draft } = this.place;
		this.draft = draft && new Draft(this.app, this.plugin, this.leaf, draft.path, draft.own);
		await this.draft?.read();
	}

	private async setDraft(path: string, own: boolean): Promise<void> {
		this.place = { ...this.place, draft: { path, own } };
		await this.useDraft();
		await this.draft?.open();
		const scroll = this.readEl?.scrollTop ?? 0;
		await this.draw();
		if (this.readEl) this.readEl.scrollTop = scroll;
		this.save();
	}

	private newDraft(desk: Desk, items: Item[]): void {
		const type = desk.graph.note(desk.subject)?.type ?? null;
		const note = { key: desk.subject, label: desk.label(desk.subject) };
		const { startType } = this.plugin.settings;
		const isQuestion = type !== null && type.toLowerCase() === startType.toLowerCase();
		new ClaimModal(
			this.app,
			items,
			async (claim) => {
				const file = await createNote(this.app, this.plugin.settings, claim, items, { note, type });
				await this.setDraft(file.path, true);
			},
			isQuestion ? note.label : null,
		).open();
	}

	// Left: what there is to read

	private renderList(parent: HTMLElement, desk: Desk): void {
		const { chosen, folded } = this.place;
		const card = (list: HTMLElement, note: GraphNote, reason: string | null = null) => {
			const { key, label, type } = note;
			const el = this.renderCard(list, {
				title: label,
				preview: this.words(desk, note).then((said) => said[0]?.text ?? ''),
				facts: [reason ?? type, reason === null ? this.date(key) : null],
				image: this.image(key),
			});
			el.setAttribute('aria-pressed', String(key === chosen));
			el.addEventListener('click', () => this.choose(key));
		};
		const section = (
			id: string,
			title: string,
			count: number,
			fill: (list: HTMLElement) => void,
			wide = false,
		) => {
			// A wide section is folded until it is opened, so that is what is remembered.
			const mark = wide ? OPEN_WIDE : id;
			const closed = folded.includes(mark) !== wide;
			const el = parent.createDiv({ cls: 'trails-group' });
			const head = el.createEl('button', {
				cls: 'trails-group-toggle',
				attr: { 'aria-expanded': String(!closed) },
			});
			setIcon(head.createSpan({ cls: 'trails-fold' }), closed ? 'chevron-right' : 'chevron-down');
			head.createSpan({ cls: 'trails-group-name', text: title });
			head.createSpan({ cls: 'trails-count', text: String(count) });
			head.addEventListener('click', () => {
				this.place = {
					...this.place,
					folded: toggle(folded, mark),
				};
				// Its notes are among what they all say.
				if (wide) {
					this.choose(chosen);
					return;
				}
				const list = this.listEl?.scrollTop ?? 0;
				parent.empty();
				this.renderList(parent, desk);
				parent.scrollTop = list;
				this.drawn = this.signature();
				this.save();
			});
			if (!closed) fill(el.createDiv());
		};

		textButton(parent, 'What they all say', () => this.choose(null), 'trails-all').setAttribute(
			'aria-pressed',
			String(chosen === null),
		);
		for (const { id, title, neighbours, wide } of desk.parts) {
			const list = (el: HTMLElement) => {
				for (const { note } of neighbours) card(el, note);
			};
			section(id, title, neighbours.length, list, wide);
		}
		if (desk.suggestions.length === 0) return;
		section('suggested', 'Suggested, not linked', desk.suggestions.length, (el) => {
			for (const { note, through } of desk.suggestions) {
				card(el, note, `Shares ${listNames(through.map((n) => n.label))}`);
			}
		});
	}

	/** A title, two lines that say something, and a faint line of facts. */
	private renderCard(parent: HTMLElement, { title, preview, facts, image }: Card): HTMLElement {
		const el = parent.createEl('button', { cls: 'trails-card' });
		const text = el.createDiv({ cls: 'trails-card-text' });
		text.createDiv({ cls: 'trails-card-title', text: title });
		const line = text.createDiv({ cls: 'trails-card-preview' });
		void preview.then((said) => line.setText(said));
		this.renderFacts(text, facts);
		if (image) {
			el.createEl('img', { cls: 'trails-card-image', attr: { src: image, alt: '', loading: 'lazy' } });
		}
		return el;
	}

	/** When a note is from, if it says so. File dates change with sync. */
	private date(key: string): string | null {
		const file = this.app.vault.getFileByPath(key);
		const properties = file && this.app.metadataCache.getFileCache(file)?.frontmatter;
		const value: unknown = properties?.['date'] ?? properties?.['created'];
		const day = typeof value === 'string' ? moment(value.slice(0, 10), 'YYYY-MM-DD', true) : null;
		return day?.isValid() ? day.format('D MMM YYYY') : null;
	}

	/** The first picture in a note, if it is a file in the vault. */
	private image(key: string): string | null {
		const file = this.app.vault.getFileByPath(key);
		const embeds = (file && this.app.metadataCache.getFileCache(file)?.embeds) ?? [];
		for (const { link } of embeds) {
			const target = this.app.metadataCache.getFirstLinkpathDest(getLinkpath(link), key);
			if (target && IMAGE.test(target.extension)) return this.app.vault.getResourcePath(target);
		}
		return null;
	}

	// Middle: what they say

	/** The sentences of every note, one note after another. */
	private async renderAll(parent: HTMLElement, desk: Desk): Promise<void> {
		const all = desk.parts
			.filter((part) => !part.wide || this.place.folded.includes(OPEN_WIDE))
			.flatMap((part) => part.neighbours);
		if (all.length === 0) {
			message(parent, 'Nothing is linked with this yet. Look under Suggested, or link it to what it is about.');
			return;
		}
		const { settings } = this.plugin;
		const claims = all.filter((n) => isClaim(settings, n.note.type));
		const others = all.filter((n) => !claims.includes(n));
		if (claims.length > 0) {
			lead(parent, 'What you think already');
			const el = parent.createDiv();
			for (const { note } of claims) await this.renderClaim(el, desk, note);
		}
		if (others.length === 0) return;
		lead(parent, 'What your notes say');
		const list = parent.createDiv();
		const show = async (from: number): Promise<void> => {
			const part = others.slice(from, from + NOTES_AT_ONCE);
			const found = await Promise.all(
				part.map(async (n) => ({
					note: n.note,
					said: await this.words(desk, n.note),
				})),
			);
			let silent = 0;
			for (const { note, said } of found) {
				if (said.length === 0) {
					silent++;
					continue;
				}
				const { el, quotes } = this.renderSaid(list, note, note.label);
				for (const { text, item } of said) {
					const row = quotes.createDiv({ cls: 'trails-said-row' });
					row.createDiv({ cls: 'trails-said-text', text });
					this.addButton(row, desk, { ...item, id: itemId(item.source, item.text) });
				}
				this.renderFacts(el, [note.type, this.date(note.key)]);
			}
			if (silent > 0) {
				message(
					list,
					`${silent === 1 ? '1 note has' : `${silent} notes have`} no text to quote.`,
				);
			}
			const rest = others.length - from - part.length;
			if (rest <= 0) return;
			const more = textButton(
				list,
				`Read ${Math.min(rest, NOTES_AT_ONCE)} more notes`,
				() => {
					more.remove();
					void show(from + NOTES_AT_ONCE);
				},
				'trails-more',
			);
		};
		await show(0);
	}

	/** A note whose title is what you think, with its reasoning below. */
	private async renderClaim(parent: HTMLElement, desk: Desk, note: GraphNote): Promise<void> {
		const { el, head, quotes } = this.renderSaid(parent, note, this.claim(note));
		this.addClaimButton(head, desk, note);
		const [why] = await this.words(desk, note);
		if (why) quotes.createDiv({ cls: 'trails-said-text is-muted', text: why.text });
		this.renderFacts(el, [note.type, this.date(note.key)]);
	}

	/** A note in the middle, in the form of the cards on the left. All of it leads to the note. */
	private renderSaid(parent: HTMLElement, note: GraphNote, title: string) {
		const el = parent.createDiv({ cls: 'trails-said' });
		const head = el.createDiv({ cls: 'trails-claim-head' });
		// The title is the button for the keyboard; a click counts anywhere.
		head.createEl('button', { cls: 'trails-link trails-card-title', text: title });
		el.addEventListener('click', (event) => {
			if ((event.target as HTMLElement).closest('.trails-add')) return;
			// Selecting text to copy is not a click.
			if (el.win.getSelection()?.isCollapsed === false) return;
			this.choose(note.key);
		});
		return { el, head, quotes: el.createDiv() };
	}

	private renderFacts(parent: HTMLElement, facts: (string | null)[]): void {
		const known = facts.filter((fact): fact is string => fact !== null && fact !== '');
		if (known.length > 0) parent.createDiv({ cls: 'trails-card-facts', text: known.join(' · ') });
	}

	/** The title as it was written. A file name cannot hold every character. */
	private claim(note: GraphNote): string {
		const file = this.app.vault.getFileByPath(note.key);
		const first = file && this.app.metadataCache.getFileCache(file)?.headings?.[0];
		return first?.level === 1 ? plain(first.heading) : note.label;
	}

	private addClaimButton(parent: HTMLElement, desk: Desk, note: GraphNote): void {
		const text = this.claim(note);
		const { key, label } = note;
		this.addButton(parent, desk, {
			id: itemId(key, text),
			source: key,
			sourceLabel: label,
			text,
			route: desk.route(),
		});
	}

	private words(desk: Desk, note: GraphNote): Promise<Reason[]> {
		let found = desk.words.get(note.key);
		if (!found) {
			// A claim is its title; what is wanted from the note is the reasoning.
			found = isClaim(this.plugin.settings, note.type)
				? this.begins(desk, note.key)
				: this.ownWords(desk, note.key);
			desk.words.set(note.key, found);
		}
		return found;
	}

	/** What a note says about the subject and its topics, or else how it begins. */
	private async ownWords(desk: Desk, key: string): Promise<Reason[]> {
		const links = desk.graph
			.links(key)
			.filter((link) => link.source === key && link.target !== key && desk.focus.includes(link.target));
		const said = (await reasons(desk, links, key)).filter((reason) => reason.quote);
		return said.length > 0 ? said : this.begins(desk, key);
	}

	private async begins(desk: Desk, key: string): Promise<Reason[]> {
		const text = opening(await this.read(key));
		if (!text) return [];
		const item = { source: key, sourceLabel: desk.label(key), text, route: desk.route() };
		return [{ text: plain(text), quote: true, item }];
	}

	private async read(key: string): Promise<Block[]> {
		const file = this.app.vault.getFileByPath(key);
		const outline = file && this.app.metadataCache.getFileCache(file);
		return file && outline ? blocks(await this.app.vault.cachedRead(file), outline) : [];
	}

	private renderReason(parent: HTMLElement, desk: Desk, { text, item }: Reason): void {
		const el = parent.createDiv({ cls: 'trails-reason is-quote' });
		el.createDiv({ cls: 'trails-reason-text', text });
		this.addButton(el, desk, { ...item, id: itemId(item.source, item.text) });
	}

	/** One note in full, to read and to quote from. */
	private async renderNote(parent: HTMLElement, desk: Desk, key: string): Promise<void> {
		const label = desk.label(key);
		const head = parent.createDiv({ cls: 'trails-read-head' });
		const note = desk.graph.note(key)!;
		const isOwn = isClaim(this.plugin.settings, note.type);
		const title = head.createDiv({ cls: 'trails-claim-head' });
		title.createDiv({ cls: 'trails-name', text: isOwn ? this.claim(note) : label });
		if (isOwn) this.addClaimButton(title, desk, note);
		const bar = head.createDiv({ cls: 'trails-actions' });
		textButton(bar, 'Think about this instead', () => {
			this.past = [...this.past, desk.subject];
			this.setSubject(key);
		});
		textButton(bar, 'Open note', () => {
			const file = this.app.vault.getFileByPath(key);
			if (file) void this.app.workspace.getLeaf('tab').openFile(file);
		});

		const suggestion = desk.suggestions.find(({ note }) => note.key === key);
		if (suggestion) {
			const gap = gapItem(
				{
					between: [
						{ key: desk.subject, label: desk.label(desk.subject) },
						{ key, label },
					],
					through: suggestion.through.map((n) => ({ key: n.key, label: n.label })),
				},
				desk.route(),
			);
			const el = parent.createDiv({ cls: 'trails-reason' });
			el.createDiv({
				cls: 'trails-reason-text',
				text: `Not linked, but both are linked with ${listNames(suggestion.through.map((n) => n.label))}.`,
			});
			textButton(el, 'Write about it', () => this.newDraft(desk, [gap]), 'trails-collect');
			textButton(
				el,
				'Dismiss',
				() => {
					this.plugin.dismissed.add(desk.subject, key);
					this.choose(null);
				},
				'trails-collect',
			);
		}

		const links = desk.parts.flatMap((p) => p.neighbours).find((n) => n.note.key === key)?.links ?? [];
		const why = await reasons(desk, links, key);
		// What this note says itself is found below, in its place.
		const others = why.filter((reason) => reason.quote && reason.item.source !== key);
		if (others.length > 0) {
			lead(parent, 'Mentioned in');
			for (const reason of others) {
				this.renderReason(parent, desk, { ...reason, text: `${reason.item.sourceLabel}: ${reason.text}` });
			}
		}

		const parts = await this.read(key);
		if (parts.length === 0) {
			message(parent, 'This note has no text of its own.');
			return;
		}
		lead(parent, 'The note');
		const body = parent.createDiv({ cls: 'trails-note' });
		body.addEventListener('click', (event) => this.followLink(event, desk, key));
		const show = async (from: number): Promise<void> => {
			for (const part of parts.slice(from, from + BLOCKS_AT_ONCE)) {
				await this.renderBlock(body, desk, key, part);
			}
			const rest = parts.length - from - BLOCKS_AT_ONCE;
			if (rest <= 0) return;
			const more = textButton(
				body,
				'Read on',
				() => {
					more.remove();
					void show(from + BLOCKS_AT_ONCE);
				},
				'trails-more',
			);
		};
		await show(0);
	}

	private async renderBlock(
		parent: HTMLElement,
		desk: Desk,
		key: string,
		{ markdown, quote }: Block,
	): Promise<void> {
		const el = parent.createDiv({ cls: 'trails-block' });
		const text = el.createDiv({ cls: 'markdown-rendered' });
		await MarkdownRenderer.render(this.app, markdown, text, key, this.rendered);
		if (quote === null) return;
		this.addButton(el, desk, {
			id: itemId(key, quote),
			source: key,
			sourceLabel: desk.label(key),
			text: quote,
			route: desk.route(),
		});
	}

	/** A link to a note goes there within the desk. Cmd/Ctrl-click opens it. */
	private followLink(event: MouseEvent, desk: Desk, from: string): void {
		const link = (event.target as HTMLElement).closest('a.internal-link');
		if (!link) return;
		event.preventDefault();
		const text = link.getAttribute('data-href') ?? link.textContent;
		const target = desk.graph.target(text, from);
		const mod = Keymap.isModEvent(event);
		if (!mod && target !== null && this.app.vault.getFileByPath(target)) this.choose(target);
		else if (mod) void this.app.workspace.openLinkText(text, from, mod);
	}

	// Right: what is written

	private addButton(parent: HTMLElement, desk: Desk, item: Item): void {
		const button = parent.createEl('button', { cls: 'trails-collect trails-add' });
		const mark = () => {
			const added = this.draft?.has(item) === true;
			button.setText(added ? 'Added' : 'Add');
			button.toggleAttribute('disabled', added);
		};
		button.addEventListener('click', () => void this.add(desk, item));
		mark();
		this.marks.push(mark);
	}

	private async add(desk: Desk, item: Item): Promise<void> {
		if (!this.draft?.file) {
			this.newDraft(desk, [item]);
			return;
		}
		try {
			await this.draft.add(item);
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error));
		}
		for (const mark of this.marks) mark();
	}
}
