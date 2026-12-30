import { inText } from './explore';
import type { GraphLink, GraphNote, LinkGraph } from './link-graph';

export interface Rules {
	/** A note with more linked notes than this says little about how two of them relate. */
	hub: number;
	/** Note types that do not connect others, in lower case. */
	ignored: ReadonlySet<string>;
}

export interface Suggestion {
	note: GraphNote;
	/** The notes both are linked with, the strongest first. */
	through: GraphNote[];
}

export interface Ways {
	/** Each way as its links in order, from the first note to the second. */
	ways: Step[][];
	/** Notes that would give a shorter way, but that the rules leave out. */
	left: GraphNote[];
}

export interface Step {
	from: string;
	to: string;
	/** Between the two, in either direction. The one that says most. */
	link: GraphLink;
}

const FEWEST_SHARED = 2;
const MOST_WAYS = 3;
/** Two notes further apart than this have little to do with each other. */
const LONGEST_WAY = 6;

/** The graph as neighbours, looked up once per note. Good for as long as the graph is. */
export class Network {
	private known = new Map<string, Map<string, GraphLink>>();

	constructor(
		readonly graph: LinkGraph,
		private rules: Rules,
	) {}

	/** The linked notes, each with the link that says most: a property before the text. */
	around(key: string): Map<string, GraphLink> {
		let found = this.known.get(key);
		if (!found) {
			found = new Map();
			for (const link of this.graph.links(key)) {
				const other = link.source === key ? link.target : link.source;
				if (other === key) continue;
				const best = found.get(other);
				if (!best || (inText(best) && !inText(link))) found.set(other, link);
			}
			this.known.set(key, found);
		}
		return found;
	}

	/** Whether two notes linked with this one are thereby related. */
	connects(key: string): boolean {
		return this.exists(key) && !this.isLeftOut(key);
	}

	/** A note that is there, but that the rules leave out. */
	isLeftOut(key: string): boolean {
		const type = this.graph.note(key)?.type?.toLowerCase();
		return (
			this.around(key).size > this.rules.hub || (type !== undefined && this.rules.ignored.has(type))
		);
	}

	exists(key: string): boolean {
		const note = this.graph.note(key);
		return note !== null && !note.unresolved && !note.attachment;
	}
}

/**
 * Notes that are not linked with this one, but share at least two linked notes with it. A
 * shared note counts more the fewer links it has, and when the links are properties.
 */
export function suggest(
	network: Network,
	key: string,
	isDismissed: (a: string, b: string) => boolean,
): Suggestion[] {
	const near = network.around(key);
	const found = new Map<string, { via: string; score: number }[]>();
	const weight = (link: GraphLink) => (inText(link) ? 1 : 2);
	for (const [via, first] of near) {
		if (!network.connects(via)) continue;
		const rarity = 1 / Math.log(2 + network.around(via).size);
		for (const [other, second] of network.around(via)) {
			if (other === key || near.has(other) || !network.connects(other)) continue;
			if (isDismissed(key, other)) continue;
			const list = found.get(other) ?? [];
			list.push({ via, score: weight(first) * weight(second) * rarity });
			found.set(other, list);
		}
	}
	return [...found]
		.filter(([, list]) => list.length >= FEWEST_SHARED)
		.map(([other, list]) => ({
			note: network.graph.note(other)!,
			through: list
				.sort((a, b) => b.score - a.score || a.via.localeCompare(b.via))
				.map(({ via }) => network.graph.note(via)!),
			score: list.reduce((sum, { score }) => sum + score, 0),
		}))
		.sort((a, b) => b.score - a.score || a.note.label.localeCompare(b.note.label))
		.map(({ note, through }) => ({ note, through }));
}

/** A shortest chain of notes, both ends included. */
function shortest(
	network: Network,
	from: string,
	to: string,
	passable: (key: string) => boolean,
): string[] | null {
	const cameFrom = new Map<string, string | null>([[from, null]]);
	let edge = [from];
	for (let steps = 0; steps < LONGEST_WAY && edge.length > 0; steps++) {
		const next: string[] = [];
		for (const key of edge) {
			for (const other of [...network.around(key).keys()].sort()) {
				if (cameFrom.has(other)) continue;
				if (other !== to && !passable(other)) continue;
				cameFrom.set(other, key);
				if (other === to) {
					const chain: string[] = [];
					for (let at: string | null = to; at !== null; at = cameFrom.get(at) ?? null) {
						chain.unshift(at);
					}
					return chain;
				}
				next.push(other);
			}
		}
		edge = next;
	}
	return null;
}

/**
 * Up to three ways between two notes, the shortest first, with no note in more than one of
 * them. A direct link is the only way given. `everything` lets hubs and ignored types in.
 */
export function connect(network: Network, from: string, to: string, everything = false): Ways {
	const direct = network.around(from).get(to);
	if (direct) return { ways: [[{ from, to, link: direct }]], left: [] };

	const chains = (passable: (key: string) => boolean) => {
		const used = new Set<string>();
		const found: string[][] = [];
		while (found.length < MOST_WAYS) {
			const chain = shortest(network, from, to, (key) => !used.has(key) && passable(key));
			if (!chain) break;
			found.push(chain);
			for (const key of chain.slice(1, -1)) used.add(key);
		}
		return found;
	};
	const kept = chains((key) => (everything ? network.exists(key) : network.connects(key)));
	const best = kept[0]?.length ?? Infinity;
	const left = everything
		? []
		: chains((key) => network.exists(key))
				.filter((chain) => chain.length < best)
				.flatMap((chain) => chain.slice(1, -1).filter((key) => network.isLeftOut(key)));
	return {
		ways: kept.map((chain) =>
			chain.slice(1).map((key, i) => {
				const before = chain[i]!;
				return { from: before, to: key, link: network.around(before).get(key)! };
			}),
		),
		left: [...new Set(left)].map((key) => network.graph.note(key)!),
	};
}

/** Pairs of notes, in either order. */
export class Pairs {
	private keys = new Set<string>();

	constructor(private save: () => void = () => {}) {}

	load(data: unknown): void {
		this.keys = new Set(
			(Array.isArray(data) ? (data as unknown[]) : []).flatMap((pair) =>
				Array.isArray(pair) && pair.length === 2 && pair.every((k) => typeof k === 'string')
					? [pairKey(pair[0] as string, pair[1] as string)]
					: [],
			),
		);
	}

	toJSON(): string[][] {
		return [...this.keys].map((key) => JSON.parse(key) as string[]);
	}

	has = (a: string, b: string): boolean => this.keys.has(pairKey(a, b));

	add(a: string, b: string): void {
		this.keys.add(pairKey(a, b));
		this.save();
	}

	/** The notes paired with this one. */
	of(key: string): string[] {
		return this.toJSON().flatMap(([a, b]) => (a === key ? [b!] : b === key ? [a!] : []));
	}

	forget(key: string): void {
		for (const other of this.of(key)) this.keys.delete(pairKey(key, other));
		this.save();
	}

	renamed(from: string, to: string): void {
		const others = this.of(from);
		if (others.length === 0) return;
		for (const other of others) {
			this.keys.delete(pairKey(from, other));
			this.keys.add(pairKey(to, other));
		}
		this.save();
	}
}

const pairKey = (a: string, b: string) => JSON.stringify(a < b ? [a, b] : [b, a]);

/** `A`, `A and B`, `A, B and C`, or `A, B and 3 more`. */
export function listNames(names: string[], most = 3): string {
	const shown = names.length > most ? names.slice(0, most - 1) : names;
	const rest = names.length - shown.length;
	const all = rest > 0 ? [...shown, `${rest} more`] : shown;
	return all.length < 2 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]!}`;
}
