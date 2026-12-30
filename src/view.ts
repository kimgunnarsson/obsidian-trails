import { ItemView, Menu, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { renderCollected } from './collected';
import { renderCompare } from './compare';
import { Network, suggest } from './discover';
import { explore, Group } from './explore';
import { Host, Rows } from './host';
import { LinkGraph, linkGraph } from './link-graph';
import { renderLinked, typeId, typeName } from './linked';
import type TrailsPlugin from './main';
import { rules } from './settings';
import { renderSuggested } from './suggested';
import * as trail from './trail';
import { iconButton, message, textButton, VIEW_TYPE } from './ui';

export { VIEW_TYPE };

/** How a step was left, to come back to it as it was. */
interface Memory {
	tab: trail.Tab;
	open: string | null;
}

export class TrailsView extends ItemView {
	private place = trail.emptyTrail();
	private expanded = new Set<string>();
	private everything = false;
	private rows = new Rows();
	private left = new Map<number, Memory>();
	private headEl: HTMLElement | null = null;
	private bodyEl: HTMLElement | null = null;
	private countEl: HTMLElement | null = null;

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
		this.draw();
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('trails');
		this.headEl = this.contentEl.createDiv({ cls: 'trails-head' });
		this.bodyEl = this.contentEl.createDiv({ cls: 'trails-body' });
		this.register(
			this.plugin.tray.subscribe(() => {
				// Elsewhere only the count changes, so that an open row stays as it is.
				if (this.place.tab === 'collected') this.refresh();
				else this.showCount();
			}),
		);
		this.draw();
	}

	/** Starts a new trail. */
	start(key: string): void {
		this.left.clear();
		this.move({ ...this.place, steps: [[key]], tab: 'main' });
	}

	renamed(from: string, to: string): void {
		this.place = trail.renameIn(this.place, from, to);
		if (this.rows.open === from) this.rows.open = to;
	}

	/** Same place, new content. */
	refresh(): void {
		const scrollTop = this.bodyEl?.scrollTop ?? 0;
		this.rows = new Rows(this.rows.open);
		this.draw();
		const { bodyEl, rows } = this;
		if (!bodyEl) return;
		bodyEl.scrollTop = scrollTop;
		void rows.ready().then(() => {
			if (this.rows === rows) bodyEl.scrollTop = scrollTop;
		});
	}

	/** Goes to another place, forward. */
	private move(place: trail.TrailState): void {
		if (place === this.place) return;
		const at = this.place.steps.length - 1;
		if (at >= 0) this.left.set(at, { tab: this.place.tab, open: this.rows.open });
		this.arrive({ ...place, tab: 'main' }, null);
	}

	private goBack(index: number): void {
		const memory = this.left.get(index);
		this.arrive({ ...trail.back(this.place, index), tab: memory?.tab ?? 'main' }, memory?.open ?? null);
	}

	private arrive(place: trail.TrailState, open: string | null): void {
		this.place = place;
		this.expanded.clear();
		this.everything = false;
		this.rows = new Rows(open);
		this.draw();
		if (this.bodyEl) this.bodyEl.scrollTop = 0;
		this.app.workspace.requestSaveLayout();
		const { rows } = this;
		if (open === null) return;
		void rows.ready().then(() => {
			if (this.rows !== rows) return;
			this.bodyEl?.querySelector('.trails-row.is-open')?.scrollIntoView({ block: 'center' });
		});
	}

	private change(place: trail.TrailState): void {
		if (place.tab !== this.place.tab) {
			this.rows = new Rows();
			if (this.bodyEl) this.bodyEl.scrollTop = 0;
		}
		this.place = place;
		this.refresh();
		this.app.workspace.requestSaveLayout();
	}

	private draw(): void {
		const { headEl, bodyEl } = this;
		// State can arrive before the view is open.
		if (!headEl || !bodyEl) return;
		headEl.empty();
		bodyEl.empty();
		this.countEl = null;
		const graph = linkGraph(this.app);
		if (!graph) {
			message(bodyEl, 'Trails reads your links from Link Graph. Turn on Link Graph, in version 0.0.5 or later.');
			return;
		}
		if (!graph.ready()) {
			message(bodyEl, 'Reading your links…');
			return;
		}
		const focus = trail.focusOf(this.place);
		if (focus.length === 0) {
			message(bodyEl, 'Start from a note, and go from there to the notes it is linked with.');
			textButton(bodyEl, 'Start from the open note', () => this.plugin.exploreActive(), 'mod-cta');
			return;
		}

		const known = focus.filter((key) => graph.note(key));
		const host = this.host(graph, known);
		const groups = explore(graph, known, this.place.all);
		const suggestions =
			known.length === 1 ? suggest(host.network, known[0]!, this.plugin.dismissed.has) : [];
		this.renderTitle(host, headEl, focus, groups);
		const single = focus.length === 1;
		const tab = !single && this.place.tab === 'suggested' ? 'main' : this.place.tab;
		const linked = groups.reduce((sum, group) => sum + group.neighbours.length, 0);
		this.renderTabs(headEl, tab, single, linked, suggestions.length);

		if (tab === 'collected') renderCollected(host, bodyEl);
		else if (known.length < focus.length) {
			message(bodyEl, 'This note is not in the graph. It may be deleted, or excluded in Link Graph.');
		} else if (tab === 'suggested') renderSuggested(host, bodyEl, suggestions);
		else if (single) renderLinked(host, bodyEl, groups);
		else renderCompare(host, bodyEl, groups);
	}

	private host(graph: LinkGraph, focus: string[]): Host {
		const label = (key: string) =>
			graph.note(key)?.label ?? key.replace(/^unresolved:/, '').replace(/\.md$/, '');
		return {
			app: this.app,
			plugin: this.plugin,
			graph,
			network: new Network(graph, rules(this.plugin.settings)),
			focus,
			place: this.place,
			expanded: this.expanded,
			everything: this.everything,
			rows: this.rows,
			label,
			route: () => this.place.steps.map((step) => step.map(label).join(' + ')),
			change: (place) => this.change(place),
			goTo: (keys) => this.move(trail.walk(this.place, keys)),
			compareWith: (key) => this.move(trail.widen(this.place, key)),
			follow: (keys) => this.move(trail.follow(this.place, keys)),
			openNote: (key, newLeaf) => {
				const file = this.app.vault.getFileByPath(key);
				if (file) void this.app.workspace.getLeaf(newLeaf).openFile(file);
			},
			showEverything: () => {
				this.everything = true;
				this.refresh();
			},
			redraw: () => this.refresh(),
		};
	}

	private renderTitle(host: Host, parent: HTMLElement, focus: string[], groups: Group[]): void {
		const bar = parent.createDiv({ cls: 'trails-title' });
		const { steps } = this.place;
		const name = (step: string[]) => step.map((key) => host.label(key)).join(' and ');
		const previous = steps[steps.length - 2];
		if (previous) {
			iconButton(bar, 'arrow-left', `Back to ${name(previous)}`, () => this.goBack(steps.length - 2));
		}
		const names = bar.createDiv({ cls: 'trails-names' });
		if (focus.length > 1) names.createDiv({ cls: 'trails-kicker', text: 'Comparing' });
		for (const key of focus) names.createDiv({ cls: 'trails-name', text: host.label(key) });
		const [only] = focus;
		if (focus.length === 1 && only && this.app.vault.getFileByPath(only)) {
			iconButton(bar, 'file-text', 'Open note', () => host.openNote(only, false));
		}
		iconButton(bar, 'more-vertical', 'More options', (event) =>
			this.moreMenu(host, focus, groups, name).showAtMouseEvent(event),
		).setAttribute('aria-haspopup', 'menu');
	}

	private moreMenu(
		host: Host,
		focus: string[],
		groups: Group[],
		name: (step: string[]) => string,
	): Menu {
		const menu = new Menu();
		const add = (title: string, icon: string, run: () => void, checked = false) =>
			menu.addItem((item) => item.setTitle(title).setIcon(icon).setChecked(checked).onClick(run));
		const title = (text: string) =>
			menu.addItem((item) => item.setTitle(text).setIsLabel(true));
		add('Start from the open note', 'footprints', () => this.plugin.exploreActive());
		const { place } = this;
		if (focus.length > 1) {
			menu.addSeparator();
			title('Show notes linked with');
			const two = focus.length === 2;
			add(two ? 'Both' : 'All of them', 'combine', () => this.change({ ...place, all: true }), place.all);
			add(two ? 'Either' : 'Any of them', 'list', () => this.change({ ...place, all: false }), !place.all);
			menu.addSeparator();
			for (const key of focus) {
				add(`Stop comparing ${host.label(key)}`, 'x', () => this.move(trail.narrow(place, key)));
			}
		}
		if (groups.length > 1) {
			const ids = groups.map(typeId);
			// Types that are not listed here keep their state.
			const rest = place.hidden.filter((id) => !ids.includes(id));
			const show = (hidden: string[]) => () => this.change({ ...place, tab: 'main', hidden });
			menu.addSeparator();
			title('Unfold only');
			for (const group of groups) {
				const text = typeName(group);
				const others = ids.filter((id) => id !== typeId(group));
				add(text.charAt(0).toUpperCase() + text.slice(1), 'filter', show([...rest, ...others]));
			}
			add('All types', 'list', show(rest));
		}
		const past = place.steps.slice(0, -1);
		if (past.length > 1) {
			menu.addSeparator();
			title('Go back to');
			past.forEach((step, index) => add(name(step), 'history', () => this.goBack(index)));
		}
		return menu;
	}

	private renderTabs(
		parent: HTMLElement,
		current: trail.Tab,
		single: boolean,
		linked: number,
		suggested: number,
	): void {
		const bar = parent.createDiv({
			cls: 'trails-tabs',
			attr: { role: 'group', 'aria-label': 'What to show' },
		});
		const tab = (id: trail.Tab, text: string, count: number | null) => {
			const button = bar.createEl('button', {
				cls: 'trails-tab',
				attr: { 'aria-pressed': String(id === current) },
			});
			button.createSpan({ text });
			const number = button.createSpan({ cls: 'trails-count', text: count === null ? '' : String(count) });
			button.addEventListener('click', () => {
				if (id !== current) this.change({ ...this.place, tab: id });
			});
			return number;
		};
		if (single) {
			tab('main', 'Linked', linked);
			tab('suggested', 'Suggested', suggested);
		} else tab('main', 'In common', null);
		this.countEl = tab('collected', 'Collected', this.plugin.tray.items.length);
	}

	private showCount(): void {
		this.countEl?.setText(String(this.plugin.tray.items.length));
	}
}
