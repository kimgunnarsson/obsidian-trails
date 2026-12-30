import { listNames, Suggestion } from './discover';
import type { Host } from './host';
import { Gap, gapId, gapItem } from './tray';
import { lead, message, renderRow, renderRows, textButton } from './ui';

/** Notes that share others with this one, but are not linked with it. */
export function renderSuggested(host: Host, parent: HTMLElement, found: Suggestion[]): void {
	const { dismissed } = host.plugin;
	const key = host.focus[0]!;
	if (found.length === 0) {
		message(parent, 'No suggestions. They come up when a note shares at least two others with this one, but is not linked with it.');
	} else {
		lead(parent, 'Not linked with this note, but they have others in common');
		renderRows(host, parent, 'suggested:', found, (list, suggestion) =>
			renderSuggestion(host, list, key, suggestion),
		);
	}
	const gone = dismissed.of(key).filter((other) => host.graph.note(other)).length;
	if (gone === 0) return;
	textButton(
		parent,
		`Bring back ${gone} dismissed`,
		() => {
			dismissed.forget(key);
			host.redraw();
		},
		'trails-more',
	);
}

function renderSuggestion(
	host: Host,
	parent: HTMLElement,
	key: string,
	{ note, through }: Suggestion,
): void {
	const { tray, dismissed } = host.plugin;
	const gap: Gap = {
		between: [
			{ key, label: host.label(key) },
			{ key: note.key, label: note.label },
		],
		through: through.map((n) => ({ key: n.key, label: n.label })),
	};
	const collected = tray.hasGap(gap);
	renderRow(host, parent, {
		id: note.key,
		key: note.key,
		title: note.label,
		line: `Both are linked with ${listNames(through.map((n) => n.label))}`,
		details: (body) => {
			if (through.length > 3) {
				body.createDiv({
					cls: 'trails-reason-text',
					text: `Both are linked with ${listNames(
						through.map((n) => n.label),
						through.length,
					)}`,
				});
			}
		},
		actions: [
			{ text: 'Compare', icon: 'combine', run: () => host.compareWith(note.key) },
			{ text: 'Go here', icon: 'footprints', run: () => host.goTo([note.key]) },
			{
				text: collected ? 'Collected' : 'Collect',
				icon: collected ? 'check' : 'plus',
				run: () => {
					if (collected) tray.remove(gapId(gap));
					else tray.addGap(gap, host.route());
					host.redraw();
				},
			},
			{
				text: 'Write about it',
				icon: 'pencil',
				run: () => host.plugin.newNote([gapItem(gap, host.route())]),
			},
			{
				text: 'Dismiss',
				icon: 'x',
				run: () => {
					dismissed.add(key, note.key);
					host.redraw();
				},
			},
		],
	});
}
