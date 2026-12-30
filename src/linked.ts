import { setIcon } from 'obsidian';
import { Group, Neighbour, topics } from './explore';
import type { Host } from './host';
import { NO_REASON, reasons, Reason } from './reasons';
import { toggle } from './trail';
import { itemId } from './tray';
import { lead, message, renderRow, renderRows, textButton } from './ui';

const MISSING = 'missing:';
export const typeId = (group: Group) => (group.missing ? MISSING : group.type);
export const typeName = (group: Group) =>
	group.missing ? 'Not written yet' : group.type === '' ? 'No type' : group.type;

/** The notes that one note is linked with. */
export function renderLinked(host: Host, parent: HTMLElement, groups: Group[]): void {
	const [key] = host.focus;
	const property = host.plugin.settings.topicProperty;
	const about = key && property ? topics(host.graph, key, property) : [];
	if (about.length > 0) {
		const names = about.map((topic) => host.label(topic)).join(' + ');
		textButton(
			parent,
			about.length > 1 ? `Compare its topics: ${names}` : `Go to its topic: ${names}`,
			() => host.goTo(about),
			'trails-topics',
		);
	}
	if (groups.length === 0) {
		message(parent, 'This note is not linked with any other yet.');
		return;
	}
	lead(parent, 'What this note is linked with');
	renderGroups(host, parent, groups);
}

/** A heading for each type, that folds as in Obsidian's own backlinks. */
export function renderGroups(host: Host, parent: HTMLElement, groups: Group[]): void {
	for (const group of groups) {
		const id = typeId(group);
		const folded = host.place.hidden.includes(id);
		const el = parent.createDiv({ cls: 'trails-group' });
		const head = el.createEl('button', {
			cls: 'trails-group-toggle',
			attr: { 'aria-expanded': String(!folded) },
		});
		setIcon(head.createSpan({ cls: 'trails-fold' }), folded ? 'chevron-right' : 'chevron-down');
		head.createSpan({ cls: 'trails-group-name', text: typeName(group) });
		head.createSpan({ cls: 'trails-count', text: String(group.neighbours.length) });
		head.addEventListener('click', () =>
			host.change({ ...host.place, hidden: toggle(host.place.hidden, id) }),
		);
		if (folded) continue;
		renderRows(host, el, id, group.neighbours, (list, neighbour) =>
			renderNeighbour(host, list, neighbour),
		);
	}
}

function renderNeighbour(host: Host, parent: HTMLElement, { note, links }: Neighbour): void {
	const { key } = note;
	const found = reasons(host, links, key);
	renderRow(host, parent, {
		id: key,
		key,
		title: note.label,
		missing: note.unresolved,
		line: found.then((all) => all[0]?.text ?? NO_REASON),
		details: (body) => {
			const list = body.createDiv();
			void found.then((all) => {
				if (all.length === 0) message(list, NO_REASON);
				for (const reason of all) renderReason(host, list, reason);
			});
		},
		actions: [
			{ text: 'Go here', icon: 'footprints', run: () => host.goTo([key]) },
			{ text: 'Compare', icon: 'combine', run: () => host.compareWith(key) },
			...(note.unresolved
				? []
				: [{ text: 'Open note', icon: 'file-text', run: () => host.openNote(key, false) }]),
		],
	});
}

/** A sentence or property, with a button that saves it. */
export function renderReason(host: Host, parent: HTMLElement, { text, quote, item }: Reason): void {
	const { tray } = host.plugin;
	const el = parent.createDiv({ cls: 'trails-reason' });
	el.toggleClass('is-quote', quote);
	el.createDiv({ cls: 'trails-reason-text', text });
	const button = el.createEl('button', { cls: 'trails-collect' });
	const mark = () => {
		const collected = tray.has(item.source, item.text);
		button.setText(collected ? 'Collected' : 'Collect');
		button.setAttribute('aria-pressed', String(collected));
	};
	button.addEventListener('click', () => {
		if (tray.has(item.source, item.text)) tray.remove(itemId(item.source, item.text));
		else tray.add(item);
		mark();
	});
	mark();
}
