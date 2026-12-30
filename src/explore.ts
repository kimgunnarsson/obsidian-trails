import type { GraphLink, GraphNote, LinkGraph } from './link-graph';

export interface Neighbour {
	note: GraphNote;
	/** Its links to and from the notes in focus. */
	links: GraphLink[];
	/** How many of the notes in focus it is linked with. */
	reach: number;
}

export interface Group {
	/** The note type, `''` for none. */
	type: string;
	missing: boolean;
	neighbours: Neighbour[];
}

const compare = (a: string, b: string) => a.localeCompare(b);

/** Links in the text come with a sentence; the rest are properties. */
export const inText = (link: GraphLink) => link.rel === 'body' || link.rel === 'embed';

/**
 * The notes linked with those in focus, by type. With `all`, only notes linked with every
 * one of them: around a well-connected note, that is what makes the list short.
 */
export function explore(graph: LinkGraph, focus: string[], all: boolean): Group[] {
	const found = new Map<string, { links: GraphLink[]; from: Set<string> }>();
	for (const key of focus) {
		for (const link of graph.links(key)) {
			const other = link.source === key ? link.target : link.source;
			if (focus.includes(other)) continue;
			const entry = found.get(other) ?? { links: [], from: new Set<string>() };
			entry.links.push(link);
			entry.from.add(key);
			found.set(other, entry);
		}
	}

	const groups = new Map<string, Group>();
	for (const [key, { links, from }] of found) {
		if (all && from.size < focus.length) continue;
		const note = graph.note(key);
		if (!note) continue;
		const type = note.type ?? '';
		const id = note.unresolved ? 'missing' : `type:${type}`;
		const group = groups.get(id) ?? { type, missing: note.unresolved, neighbours: [] };
		group.neighbours.push({ note, links, reach: from.size });
		groups.set(id, group);
	}

	// A link made in a property was put there on purpose, so it goes first.
	const typed = (n: Neighbour) => n.links.filter((link) => !inText(link)).length;
	const count = (n: Neighbour) => n.links.reduce((sum, link) => sum + link.count, 0);
	for (const { neighbours } of groups.values()) {
		neighbours.sort(
			(a, b) =>
				b.reach - a.reach ||
				typed(b) - typed(a) ||
				count(b) - count(a) ||
				compare(a.note.label, b.note.label),
		);
	}
	// Notes without a type, then those that do not exist, go last.
	const rank = (g: Group) => (g.missing ? 2 : g.type === '' ? 1 : 0);
	return [...groups.values()].sort((a, b) => rank(a) - rank(b) || compare(a.type, b.type));
}

/** The notes a note says it is about, through one of its properties. */
export function topics(graph: LinkGraph, key: string, property: string): string[] {
	const found = graph
		.links(key)
		.filter((link) => link.source === key && link.rel === property && link.target !== key)
		.map((link) => link.target);
	return [...new Set(found)];
}
