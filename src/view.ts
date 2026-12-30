import { ItemView, Keymap, Menu, setIcon, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { explore, Group, inText, Neighbour, topics } from './explore';
import { GraphLink, LinkGraph, linkGraph } from './link-graph';
import { propertyLink } from './links';
import type TrailsPlugin from './main';
import { mentions } from './mentions';
import { ConfirmModal } from './modals';
import { plain } from './passage';
import * as trail from './trail';
import { Item, itemId } from './tray';

export const VIEW_TYPE = 'trails';
const MISSING = 'missing:';
const FIRST = 8;
/** Steps of the trail in sight. The rest are in a menu. */
const STEPS = 2;

const typeId = (group: Group) => (group.missing ? MISSING : group.type);
const typeName = (group: Group) =>
	group.missing ? 'Not written yet' : group.type === '' ? 'No type' : group.type;

export class TrailsView extends ItemView {
	private place = trail.emptyTrail();
	/** Groups shown in full. Forgotten when the focus moves. */
	private expanded = new Set<string>();
	private exploreEl: HTMLElement | null = null;
	private trayEl!: HTMLElement;
	/** Shows which of the collect buttons are for something in the tray. */
	private marks: (() => void)[] = [];

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: TrailsPlugin,
	) {
		super(leaf);
		this.icon = 'footprints';
	}

	getViewType(): string {
		return VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Trails';
	}

	getState(): Record<string, unknown> {
		return { ...super.getState(), trail: this.place };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const saved = (state as { trail?: unknown } | null)?.trail;
		if (saved !== undefined) this.place = trail.readTrail(saved);
		await super.setState(state, result);
		this.renderExplore();
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('trails');
		this.exploreEl = this.contentEl.createDiv({ cls: 'trails-explore' });
		this.trayEl = this.contentEl.createDiv({ cls: 'trails-tray' });
		this.register(
			this.plugin.tray.subscribe(() => {
				this.renderTray();
				for (const mark of this.marks) mark();
			}),
		);
		this.renderExplore();
		this.renderTray();
	}

	/** Starts a new trail. */
	start(key: string): void {
		this.go({ ...this.place, steps: [[key]] });
	}

	renamed(from: string, to: string): void {
		this.place = trail.renameIn(this.place, from, to);
	}

	/** The graph changed: same place, new content. */
	refresh(): void {
		const scrollTop = this.exploreEl?.scrollTop ?? 0;
		this.renderExplore();
		if (this.exploreEl) this.exploreEl.scrollTop = scrollTop;
	}

	private go(state: trail.TrailState): void {
		if (state === this.place) return;
		const moved = trail.focusOf(state) !== trail.focusOf(this.place);
		this.place = state;
		if (moved) this.expanded.clear();
		this.renderExplore();
		if (moved && this.exploreEl) this.exploreEl.scrollTop = 0;
		this.app.workspace.requestSaveLayout();
	}

	private renderExplore(): void {
		const el = this.exploreEl;
		// State can arrive before the view is open.
		if (!el) return;
		el.empty();
		this.marks = [];
		const graph = linkGraph(this.app);
		if (!graph) {
			this.message(el, 'Trails reads your links from Link Graph. Turn on Link Graph, in a version with an API for other plugins.');
			return;
		}
		if (!graph.ready()) {
			this.message(el, 'Reading your links…');
			return;
		}
		const focus = trail.focusOf(this.place);
		if (focus.length === 0) {
			this.message(el, 'Open a note and start from there.');
			const button = el.createEl('button', { cls: 'mod-cta', text: 'Explore the open note' });
			button.addEventListener('click', () => this.plugin.exploreActive());
			return;
		}

		this.renderToolbar(el, graph);
		this.renderSteps(el, graph);
		this.renderFocus(el, graph, focus);
		const known = focus.filter((key) => graph.note(key));
		if (known.length < focus.length) {
			this.message(el, 'A note in focus is not in the graph. It may be deleted, or excluded in Link Graph.');
			if (known.length === 0) return;
		}
		const groups = explore(graph, known, this.place.all);
		if (groups.length === 0) {
			this.message(el, 
				known.length > 1 && this.place.all
					? 'No note is linked with all of these. Choose any above to see more.'
					: 'Nothing is linked with this note yet.',
			);
			return;
		}
		const list = el.createDiv({ cls: 'trails-groups' });
		for (const group of groups) this.renderGroup(list, graph, group, groups);
	}

	private renderToolbar(parent: HTMLElement, graph: LinkGraph): void {
		const bar = parent.createDiv({ cls: 'trails-toolbar' });
		const { steps } = this.place;
		const previous = steps[steps.length - 2];
		const button = this.iconButton(
			bar,
			'arrow-left',
			previous ? `Back to ${this.stepLabel(graph, previous)}` : 'Back',
			() => this.go(trail.back(this.place, this.place.steps.length - 2)),
		);
		button.toggleAttribute('disabled', !previous);
		this.iconButton(bar, 'locate-fixed', 'Explore the open note', () => this.plugin.exploreActive());
	}

	private message(parent: HTMLElement, text: string): void {
		parent.createEl('p', { cls: 'trails-message', text });
	}

	private label(graph: LinkGraph, key: string): string {
		return graph.note(key)?.label ?? key.replace(/^unresolved:/, '').replace(/\.md$/, '');
	}

	private stepLabel(graph: LinkGraph, step: string[]): string {
		return step.map((key) => this.label(graph, key)).join(' + ');
	}

	private renderSteps(parent: HTMLElement, graph: LinkGraph): void {
		const past = this.place.steps.slice(0, -1);
		if (past.length === 0) return;
		const nav = parent.createEl('nav', {
			cls: 'trails-steps',
			attr: { 'aria-label': 'Your trail' },
		});
		const arrow = () =>
			nav.createSpan({ cls: 'trails-arrow', text: '›', attr: { 'aria-hidden': 'true' } });
		const goTo = (index: number) => this.go(trail.back(this.place, index));
		const hidden = Math.max(0, past.length - STEPS);
		if (hidden > 0) {
			const more = nav.createEl('button', {
				cls: 'trails-step',
				text: '…',
				attr: { 'aria-label': 'Earlier steps', 'aria-haspopup': 'menu' },
			});
			more.addEventListener('click', (event) => {
				const menu = new Menu();
				past.slice(0, hidden).forEach((step, index) =>
					menu.addItem((item) =>
						item.setTitle(this.stepLabel(graph, step)).onClick(() => goTo(index)),
					),
				);
				menu.showAtMouseEvent(event);
			});
			arrow();
		}
		past.slice(hidden).forEach((step, index) => {
			const button = nav.createEl('button', {
				cls: 'trails-step',
				text: this.stepLabel(graph, step),
			});
			button.addEventListener('click', () => goTo(hidden + index));
			arrow();
		});
	}

	private renderFocus(parent: HTMLElement, graph: LinkGraph, focus: string[]): void {
		const el = parent.createDiv({ cls: 'trails-focus' });
		for (const key of focus) {
			const label = this.label(graph, key);
			const row = el.createDiv({ cls: 'trails-focus-note' });
			row.createDiv({ cls: 'trails-focus-name', text: label });
			if (this.app.vault.getFileByPath(key)) {
				this.iconButton(row, 'file-text', 'Open note', (event) =>
					this.openNote(key, Keymap.isModEvent(event)),
				);
			}
			if (focus.length > 1) {
				this.iconButton(row, 'x', `Remove ${label}`, () => this.go(trail.narrow(this.place, key)));
			}
		}
		if (focus.length > 1) {
			const line = el.createEl('label', { cls: 'trails-match' });
			line.appendText('Notes linked with ');
			const select = line.createEl('select', { cls: 'dropdown' });
			select.createEl('option', { value: 'all', text: focus.length === 2 ? 'both' : 'all of these' });
			select.createEl('option', { value: 'any', text: focus.length === 2 ? 'either' : 'any of these' });
			select.value = this.place.all ? 'all' : 'any';
			select.addEventListener('change', () =>
				this.go({ ...this.place, all: select.value === 'all' }),
			);
		}
		const property = this.plugin.settings.topicProperty;
		const about = focus.length === 1 && property ? topics(graph, focus[0]!, property) : [];
		if (about.length > 0) {
			const button = el.createEl('button', { cls: 'trails-topics' });
			setIcon(button.createSpan({ cls: 'trails-topics-icon' }), 'combine');
			button.createSpan({
				text: `Explore ${about.length > 1 ? 'its topics together' : 'its topic'}: ${this.stepLabel(graph, about)}`,
			});
			button.addEventListener('click', () => this.go(trail.walk(this.place, about)));
		}
	}



	/** A heading that folds, as in Obsidian's own backlinks. */
	private renderGroup(
		parent: HTMLElement,
		graph: LinkGraph,
		group: Group,
		groups: Group[],
	): void {
		const id = typeId(group);
		const folded = this.place.hidden.includes(id);
		const { neighbours } = group;
		const el = parent.createDiv({ cls: 'tree-item trails-group' });
		el.toggleClass('is-collapsed', folded);
		const row = el.createDiv({ cls: 'trails-group-head' });
		const head = row.createEl('button', {
			cls: 'trails-group-toggle',
			attr: { 'aria-expanded': String(!folded) },
		});
		setIcon(head.createSpan({ cls: 'trails-fold' }), folded ? 'chevron-right' : 'chevron-down');
		head.createSpan({ cls: 'trails-group-name', text: typeName(group) });
		head.createSpan({ cls: 'trails-count', text: String(neighbours.length) });
		head.addEventListener('click', () =>
			this.go({ ...this.place, hidden: trail.toggle(this.place.hidden, id) }),
		);
		const others = groups.map(typeId).filter((other) => other !== id);
		const alone = !folded && others.every((other) => this.place.hidden.includes(other));
		if (others.length > 0) {
			const only = this.iconButton(
				row,
				alone ? 'unfold-vertical' : 'fold-vertical',
				alone ? 'Show all types' : 'Show only this type',
				() => {
					// Types that are not listed here keep their state.
					const rest = this.place.hidden.filter((h) => h !== id && !others.includes(h));
					this.go({ ...this.place, hidden: alone ? rest : [...rest, ...others] });
				},
			);
			only.addClass('trails-quiet');
		}
		if (folded) return;

		const list = el.createDiv();
		const shown = this.expanded.has(id) ? neighbours.length : FIRST;
		for (const neighbour of neighbours.slice(0, shown)) {
			this.renderNeighbour(graph, list, neighbour);
		}
		if (neighbours.length <= shown) return;
		const more = el.createEl('button', {
			cls: 'trails-more',
			text: `Show ${neighbours.length - shown} more`,
		});
		more.addEventListener('click', () => {
			this.expanded.add(id);
			more.remove();
			for (const neighbour of neighbours.slice(shown)) {
				this.renderNeighbour(graph, list, neighbour);
			}
		});
	}

	private renderNeighbour(graph: LinkGraph, parent: HTMLElement, { note, links }: Neighbour): void {
		const el = parent.createDiv({ cls: 'trails-neighbour' });
		const head = el.createDiv({ cls: 'trails-neighbour-head' });
		const explore = () => this.go(trail.walk(this.place, [note.key]));
		const combine = () => this.go(trail.widen(this.place, note.key));
		const focus = trail.focusOf(this.place);
		const shared = `Show what it shares with ${
			focus.length === 1 ? this.label(graph, focus[0]!) : 'these'
		}`;
		this.noteLink(head, note.key, note.label, explore);
		this.iconButton(head, 'combine', shared, combine).addClass('trails-quiet');
		if (!note.unresolved) {
			this.iconButton(head, 'file-text', 'Open note', (event) =>
				this.openNote(note.key, Keymap.isModEvent(event)),
			).addClass('trails-quiet');
		}
		head.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			const menu = new Menu();
			const add = (title: string, icon: string, action: () => void) =>
				menu.addItem((item) => item.setTitle(title).setIcon(icon).onClick(action));
			add('Explore', 'footprints', explore);
			add(shared, 'combine', combine);
			if (!note.unresolved) {
				menu.addSeparator();
				add('Open note', 'file-text', () => this.openNote(note.key, false));
				add('Open in new tab', 'file-plus', () => this.openNote(note.key, 'tab'));
			}
			menu.showAtMouseEvent(event);
		});

		const properties = links.filter((l) => !inText(l));
		for (const link of properties) this.renderRelation(graph, el, link, note.key);
		void this.renderPassages(graph, el.createDiv(), links.filter(inText), properties.length === 0);
	}

	/** A link made in a property. */
	private renderRelation(
		graph: LinkGraph,
		parent: HTMLElement,
		link: GraphLink,
		under: string,
	): void {
		const single = trail.focusOf(this.place).length === 1;
		// As the property reads in the note above, or where that note is listed.
		const text =
			link.source === under
				? `${link.rel}: ${this.label(graph, link.target)}`
				: `Listed under ${link.rel}${single ? '' : ` in ${this.label(graph, link.source)}`}`;
		const row = parent.createDiv({ cls: 'trails-passage trails-relation' });
		row.createSpan({ text });
		const target = graph.note(link.target);
		const to =
			target?.unresolved === false
				? propertyLink(this.app, link.target, target.label, link.source)
				: `[[${this.label(graph, link.target)}]]`;
		this.collectButton(graph, row, link.source, `${link.rel}: ${to}`).addClass('trails-quiet');
	}

	private async renderPassages(
		graph: LinkGraph,
		parent: HTMLElement,
		links: GraphLink[],
		/** Whether nothing else says how the notes are linked. */
		alone: boolean,
	): Promise<void> {
		const add = (source: string, text: string) => {
			const row = parent.createDiv({ cls: 'trails-passage trails-quote' });
			row.createSpan({ text: plain(text) });
			this.collectButton(graph, row, source, text);
		};
		try {
			const lists = await Promise.all(
				links.map(async (link) =>
					(await mentions(this.app, graph, link)).map((text) => ({ source: link.source, text })),
				),
			);
			// Two notes in focus may be named in the same sentence.
			const found = [
				...new Map(lists.flat().map((p) => [JSON.stringify([p.source, p.text]), p])).values(),
			];
			if (found.length === 0 && links.length > 0 && alone) {
				parent.createDiv({
					cls: 'trails-passage trails-relation',
					text: 'Linked without a sentence',
				});
			}
			for (const { source, text } of found.slice(0, 1)) add(source, text);
			if (found.length < 2) return;
			const more = parent.createEl('button', {
				cls: 'trails-more',
				text: found.length === 2 ? '1 more passage' : `${found.length - 1} more passages`,
			});
			more.addEventListener('click', () => {
				more.remove();
				for (const { source, text } of found.slice(1)) add(source, text);
			});
		} catch (error) {
			console.error('Trails could not read the passages', error);
			parent.createDiv({ cls: 'trails-message', text: 'Could not read the passages.' });
		}
	}

	/** Puts a passage in the tray, or takes it out again. */
	private collectButton(
		graph: LinkGraph,
		parent: HTMLElement,
		source: string,
		text: string,
	): HTMLElement {
		const { tray } = this.plugin;
		const button = this.iconButton(parent, 'plus', 'Collect', () => {
			if (tray.has(source, text)) {
				tray.remove(itemId(source, text));
				return;
			}
			tray.add({
				source,
				sourceLabel: this.label(graph, source),
				text,
				route: this.place.steps.map((step) => this.stepLabel(graph, step)),
			});
		});
		const mark = () => {
			const collected = tray.has(source, text);
			setIcon(button, collected ? 'check' : 'plus');
			button.setAttribute('aria-label', collected ? 'Remove from tray' : 'Collect');
			button.toggleClass('is-collected', collected);
		};
		mark();
		this.marks.push(mark);
		return button;
	}

	private renderTray(): void {
		const el = this.trayEl;
		const { scrollTop } = el;
		el.empty();
		const { items } = this.plugin.tray;
		const head = el.createDiv({ cls: 'trails-tray-head' });
		const title = head.createDiv({ cls: 'trails-tray-title' });
		title.createSpan({ cls: 'trails-group-name', text: 'Tray' });
		if (items.length === 0) {
			el.createEl('p', {
				cls: 'trails-message',
				text: 'Select + beside a passage to keep it here. Then write a new note from what you kept, or insert it in the open one.',
			});
			return;
		}
		title.createSpan({ cls: 'trails-count', text: String(items.length) });
		this.iconButton(title, 'trash-2', 'Empty the tray', () =>
			new ConfirmModal(this.app, 'Empty the tray?', 'Empty', () => this.plugin.tray.clear()).open(),
		);
		const actions = head.createDiv({ cls: 'trails-actions' });
		actions
			.createEl('button', { cls: 'mod-cta', text: 'Write new note' })
			.addEventListener('click', () => this.plugin.newNote());
		actions
			.createEl('button', { text: 'Insert in open note' })
			.addEventListener('click', () => this.plugin.insert(items));
		items.forEach((item, index) => this.renderItem(el, item, index, items.length));
		el.scrollTop = scrollTop;
	}

	private renderItem(parent: HTMLElement, item: Item, index: number, count: number): void {
		const { tray } = this.plugin;
		const el = parent.createDiv({ cls: 'trails-item' });
		el.createDiv({ cls: 'trails-item-text', text: plain(item.text) });
		const foot = el.createDiv({ cls: 'trails-item-foot' });
		this.noteLink(foot, item.source, item.sourceLabel, () => this.openNote(item.source, false));
		this.iconButton(foot, 'more-horizontal', 'More options', (event) => {
			const menu = new Menu();
			const add = (title: string, icon: string, action: () => void) =>
				menu.addItem((entry) => entry.setTitle(title).setIcon(icon).onClick(action));
			if (item.route.length > 0) {
				menu.addItem((entry) =>
					entry.setTitle(`Found via ${item.route.join(' › ')}`).setIsLabel(true),
				);
			}
			add('Insert in open note', 'text-cursor-input', () => this.plugin.insert([item]));
			if (index > 0) add('Move up', 'arrow-up', () => tray.move(item.id, -1));
			if (index < count - 1) add('Move down', 'arrow-down', () => tray.move(item.id, 1));
			menu.showAtMouseEvent(event);
		}).setAttribute('aria-haspopup', 'menu');
		this.iconButton(foot, 'x', 'Remove', () => tray.remove(item.id));
	}

	private openNote(key: string, newLeaf: ReturnType<typeof Keymap.isModEvent>): void {
		const file = this.app.vault.getFileByPath(key);
		if (file) void this.app.workspace.getLeaf(newLeaf).openFile(file);
	}

	/** Cmd/Ctrl-click opens the note, whatever a click does. */
	private noteLink(parent: HTMLElement, key: string, label: string, click: () => void): void {
		const button = parent.createEl('button', { cls: 'trails-link', text: label });
		button.toggleClass('is-missing', key.startsWith('unresolved:'));
		button.addEventListener('click', (event) => {
			const mod = Keymap.isModEvent(event);
			if (mod) this.openNote(key, mod);
			else click();
		});
		button.addEventListener('mouseover', (event) => {
			if (!this.app.vault.getFileByPath(key)) return;
			this.app.workspace.trigger('hover-link', {
				event,
				source: VIEW_TYPE,
				hoverParent: this,
				targetEl: button,
				linktext: key,
			});
		});
	}

	private iconButton(
		parent: HTMLElement,
		icon: string,
		label: string,
		click: (event: MouseEvent) => void,
	): HTMLElement {
		const button = parent.createEl('button', {
			cls: 'clickable-icon trails-icon',
			attr: { 'aria-label': label },
		});
		setIcon(button, icon);
		button.addEventListener('click', click);
		return button;
	}
}
