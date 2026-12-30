import type { Network } from './discover';
import { explore, Neighbour, topics } from './explore';

/** Notes to read for a subject, and why they are listed together. */
export interface Section {
	id: 'linked' | 'topics';
	title: string;
	neighbours: Neighbour[];
	/** A single topic can be as wide as a whole client, so its notes start folded. */
	wide: boolean;
}

/**
 * The notes to read about something: those it is linked with, and those linked with all its
 * topics. Notes that do not exist have nothing to read. `without` is what is being written.
 */
export function sections(
	network: Network,
	subject: string,
	topicProperty: string,
	without: string | null = null,
): Section[] {
	const { graph } = network;
	const around = (keys: string[], seen: ReadonlySet<string>) => {
		const all = explore(graph, keys, true)
			.flatMap((group) => group.neighbours)
			.filter(({ note }) => network.exists(note.key) && !seen.has(note.key));
		// Reports and hubs are worth reading too, but they are about much else.
		const broad = (n: Neighbour) => Number(network.isLeftOut(n.note.key));
		return all.sort((a, b) => broad(a) - broad(b));
	};

	const seen = new Set([subject, ...(without === null ? [] : [without])]);
	const linked = around([subject], seen);
	const found: Section[] = [{ id: 'linked', title: 'Linked', neighbours: linked, wide: false }];
	const about = topicProperty ? topics(graph, subject, topicProperty) : [];
	if (about.length > 0) {
		for (const { note } of linked) seen.add(note.key);
		const [only] = about;
		found.push({
			id: 'topics',
			title:
				about.length === 1
					? `Around ${graph.note(only!)?.label ?? only!}`
					: `Linked with ${about.length === 2 ? 'both' : 'all'} topics`,
			neighbours: around(about, seen),
			wide: about.length === 1,
		});
	}
	return found.filter((section) => section.neighbours.length > 0);
}

export interface Start {
	key: string;
	label: string;
	line: string;
}

/** The notes of a type, those with most to read first. */
export function starts(
	network: Network,
	keys: string[],
	type: string,
	topicProperty: string,
): Start[] {
	const wanted = type.trim().toLowerCase();
	return keys
		.flatMap((key) => {
			const note = network.graph.note(key);
			if (!note || note.unresolved || note.type?.toLowerCase() !== wanted) return [];
			const parts = sections(network, key, topicProperty);
			const count = (wide: boolean) =>
				parts.filter((p) => p.wide === wide).reduce((sum, p) => sum + p.neighbours.length, 0);
			const wide = parts.find((p) => p.wide);
			const near = count(false);
			const hasTopics = topicProperty !== '' && topics(network.graph, key, topicProperty).length > 0;
			const line = [
				near === 1 ? '1 note to read' : `${near} notes to read`,
				...(wide ? [`${wide.neighbours.length} ${wide.title.replace(/^A/, 'a')}`] : []),
				...(hasTopics || topicProperty === '' ? [] : [`no ${topicProperty} yet`]),
			].join(' · ');
			return [{ key, label: note.label, line, near, far: count(true) }];
		})
		.sort((a, b) => b.near - a.near || b.far - a.far || a.label.localeCompare(b.label))
		.map(({ key, label, line }) => ({ key, label, line }));
}
