import { gapText } from './compose';
import type { Host } from './host';
import { ConfirmModal } from './modals';
import { plain } from './passage';
import { Action, lead, message, renderRow, textButton } from './ui';

/** What was saved, and what can be done with it. */
export function renderCollected(host: Pick<Host, 'app' | 'plugin' | 'rows' | 'openNote'>, parent: HTMLElement): void {
	const { app, plugin } = host;
	const { tray } = plugin;
	const { items } = tray;
	if (items.length === 0) {
		message(parent, 'Nothing yet. Select a note in the list, and then Collect beside a sentence you want to keep.');
		return;
	}
	const bar = parent.createDiv({ cls: 'trails-actions' });
	textButton(bar, 'Write new note', () => plugin.newNote(), 'mod-cta');
	textButton(bar, 'Insert in open note', () => plugin.insert(items));
	lead(parent, 'What you have saved, in the order it will be used');
	items.forEach((item, index) => {
		const act = (text: string, icon: string, run: () => void): Action => ({ text, icon, run });
		renderRow(host as Host, parent, {
			id: item.id,
			key: item.gap ? undefined : item.source,
			title: item.gap ? gapText(item.gap, (note) => note.label) : plain(item.text),
			line: item.gap ? 'A suggestion' : `From ${item.sourceLabel}`,
			actions: [
				...(item.gap ? [] : [act('Open note', 'file-text', () => host.openNote(item.source, false))]),
				act('Insert', 'text-cursor-input', () => plugin.insert([item])),
				...(index > 0 ? [act('Move up', 'arrow-up', () => tray.move(item.id, -1))] : []),
				...(index < items.length - 1
					? [act('Move down', 'arrow-down', () => tray.move(item.id, 1))]
					: []),
				act('Remove', 'x', () => tray.remove(item.id)),
			],
		});
	});
	textButton(
		parent,
		'Remove all',
		() =>
			new ConfirmModal(app, 'Remove everything you collected?', 'Remove', () => tray.clear()).open(),
		'trails-more',
	);
}
