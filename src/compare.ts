import { connect, listNames, Step } from './discover';
import { Group, inText } from './explore';
import type { Host } from './host';
import { renderGroups, renderReason } from './linked';
import type { GraphLink } from './link-graph';
import { bareItem, NO_REASON, property, Reason, sentences } from './reasons';
import { lead, message, textButton } from './ui';

/** What several notes have in common, or else how two of them connect. */
export function renderCompare(host: Host, parent: HTMLElement, groups: Group[]): void {
	const { focus, network, place, everything } = host;
	if (!place.all) {
		lead(parent, focus.length === 2 ? 'Linked with either of them' : 'Linked with any of them');
		renderGroups(host, parent, groups);
		return;
	}

	const [first, second] = focus as [string, string];
	const two = focus.length === 2;
	const direct = two && network.around(first).has(second);
	if (direct) {
		lead(parent, 'They are linked with each other');
		const links = host.graph
			.links(first)
			.filter((link) => link.source === second || link.target === second);
		renderDirect(host, parent.createDiv(), links);
	}

	const isOut = (key: string) => network.isLeftOut(key);
	const all = groups.flatMap((group) => group.neighbours);
	const out = all.filter(({ note }) => isOut(note.key)).map(({ note }) => note.label);
	const kept = everything
		? groups
		: groups
				.map((g) => ({ ...g, neighbours: g.neighbours.filter((n) => !isOut(n.note.key)) }))
				.filter((g) => g.neighbours.length > 0);
	const count = kept.reduce((sum, group) => sum + group.neighbours.length, 0);
	const who = two ? 'Both' : 'All of them';
	if (count > 0) {
		lead(parent, `${who} are linked with ${count === 1 ? 'one note' : `these ${count} notes`}`);
		renderGroups(host, parent, kept);
	}

	const related = kept.some((g) => g.neighbours.some((n) => network.connects(n.note.key)));
	let left = everything ? [] : out;
	if (two && !direct && !related) {
		const found = connect(network, first, second, everything);
		left = everything ? [] : [...new Set([...out, ...found.left.map((note) => note.label)])];
		if (found.ways.length > 0) {
			lead(
				parent,
				count > 0
					? 'They also connect like this:'
					: out.length > 0
						? 'They have only very broad notes in common. This is how else they connect:'
						: 'They have no note in common. This is how they connect:',
			);
			for (const way of found.ways) renderWay(host, parent, way);
		} else if (count === 0) {
			message(
				parent,
				left.length > 0
					? 'Only very broad notes connect them.'
					: 'They have nothing in common, and no short way between them.',
			);
		}
	} else if (count === 0 && !direct) {
		message(
			parent,
			left.length > 0
				? 'Only very broad notes are linked with all of them.'
				: 'No note is linked with all of them.',
		);
	}
	if (left.length === 0) return;
	message(
		parent,
		`Left out: ${listNames(left)}, which ${left.length === 1 ? 'lists' : 'list'} many unrelated notes.`,
	);
	textButton(parent, 'Show anyway', () => host.showEverything(), 'trails-more');
}

function renderDirect(host: Host, parent: HTMLElement, links: GraphLink[]): void {
	const load = async () => {
		const found = await Promise.all(links.map((link) => stepReason(host, link)));
		for (const reason of found) renderReason(host, parent, reason);
	};
	host.rows.reading(load());
}

/** What to show and collect for a link between two notes in a row. */
async function stepReason(host: Host, link: GraphLink): Promise<Reason> {
	if (!inText(link)) {
		const { item } = property(host, link, link.source);
		return {
			text: `${host.label(link.source)} lists ${host.label(link.target)} under ${link.rel}`,
			quote: false,
			item,
		};
	}
	const [found] = await sentences(host, link);
	return found ?? { text: NO_REASON, quote: false, item: bareItem(host, link) };
}

function renderWay(host: Host, parent: HTMLElement, way: Step[]): void {
	const el = parent.createDiv({ cls: 'trails-way' });
	const list = el.createEl('ol');
	const stop = (key: string) => {
		const item = list.createEl('li');
		item.createDiv({ cls: 'trails-row-title', text: host.label(key) });
		return item;
	};
	let item = stop(way[0]!.from);
	const steps = way.map(({ to, link }) => {
		const line = item.createDiv({ cls: 'trails-row-line' });
		item = stop(to);
		const reason = stepReason(host, link);
		host.rows.reading(reason.then(({ text }) => line.setText(text)));
		return reason;
	});
	const bar = el.createDiv({ cls: 'trails-actions' });
	textButton(bar, 'Follow', () => host.follow([way[0]!.from, ...way.map(({ to }) => to)]));
	const collect = textButton(bar, 'Collect', () => {
		void Promise.all(steps).then((found) => {
			host.plugin.tray.addAll(found.map((reason) => reason.item));
			collect.setText('Collected');
		});
	});
}
