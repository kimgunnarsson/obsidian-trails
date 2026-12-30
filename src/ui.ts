import { Keymap, Menu, setIcon } from 'obsidian';
import type { Host } from './host';

export interface Action {
	text: string;
	icon: string;
	run: () => void;
}

export interface Row {
	/** The same each time the row is drawn. */
	id: string;
	/** The note it is about, for opening and for the page preview. */
	key?: string;
	title: string;
	missing?: boolean;
	/** One line that says why the note is here. */
	line: string | Promise<string>;
	/** Shown in place of the line when the row is open. */
	details?: (parent: HTMLElement) => void;
	actions: Action[];
}

export const VIEW_TYPE = 'trails';
export const FIRST = 8;

export function iconButton(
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

export function textButton(parent: HTMLElement, text: string, click: () => void, cls = ''): HTMLElement {
	const button = parent.createEl('button', { cls, text });
	button.addEventListener('click', click);
	return button;
}

export const message = (parent: HTMLElement, text: string) =>
	parent.createEl('p', { cls: 'trails-message', text });

/** Says in a sentence what the list below holds. */
export const lead = (parent: HTMLElement, text: string) =>
	parent.createEl('p', { cls: 'trails-lead', text });

export function showMenu(actions: (Action | null)[], event: MouseEvent): void {
	const menu = new Menu();
	for (const action of actions) {
		if (!action) menu.addSeparator();
		else {
			menu.addItem((item) => item.setTitle(action.text).setIcon(action.icon).onClick(action.run));
		}
	}
	menu.showAtMouseEvent(event);
}

/** A name with one line below it. Opens on click, and then has its buttons. */
export function renderRow(host: Host, parent: HTMLElement, row: Row): void {
	const { app, rows } = host;
	const el = parent.createDiv({ cls: 'trails-row' });
	const head = el.createEl('button', { cls: 'trails-row-head' });
	const title = head.createSpan({ cls: 'trails-row-title', text: row.title });
	title.toggleClass('is-missing', row.missing === true);
	const line = head.createSpan({ cls: 'trails-row-line' });
	if (typeof row.line === 'string') line.setText(row.line);
	else rows.reading(row.line.then((text) => line.setText(text)));
	const body = el.createDiv({ cls: 'trails-row-body' });

	const close = () => {
		el.removeClass('is-open');
		head.setAttribute('aria-expanded', 'false');
		body.empty();
	};
	const open = () => {
		rows.opened(row.id, close);
		el.addClass('is-open');
		head.setAttribute('aria-expanded', 'true');
		row.details?.(body);
		const bar = body.createDiv({ cls: 'trails-actions' });
		for (const { text, run } of row.actions) textButton(bar, text, run);
	};
	close();
	if (rows.open === row.id) open();

	head.addEventListener('click', (event) => {
		const mod = Keymap.isModEvent(event);
		if (mod && row.key) host.openNote(row.key, mod);
		else if (el.hasClass('is-open')) {
			rows.closed(row.id);
			close();
		} else open();
	});
	head.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		showMenu(row.actions, event);
	});
	const { key } = row;
	if (key === undefined) return;
	title.addEventListener('mouseover', (event) => {
		if (!app.vault.getFileByPath(key)) return;
		app.workspace.trigger('hover-link', {
			event,
			source: VIEW_TYPE,
			hoverParent: host.plugin,
			targetEl: title,
			linktext: key,
		});
	});
}

/** Rows, the first few at once. */
export function renderRows<T>(
	host: Host,
	parent: HTMLElement,
	id: string,
	items: T[],
	render: (parent: HTMLElement, item: T) => void,
): void {
	const list = parent.createDiv();
	const shown = host.expanded.has(id) ? items.length : FIRST;
	for (const item of items.slice(0, shown)) render(list, item);
	if (items.length <= shown) return;
	const more = textButton(
		parent,
		`Show ${items.length - shown} more`,
		() => {
			host.expanded.add(id);
			more.remove();
			for (const item of items.slice(shown)) render(list, item);
		},
		'trails-more',
	);
}
