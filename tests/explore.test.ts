import { describe, expect, it } from 'vitest';
import { explore, topics } from '../src/explore';
import type { GraphLink, LinkGraph } from '../src/link-graph';

const types: Record<string, string> = { q: 'question', a: 'concept', b: 'concept', s: 'source', t: 'source' };
const all: GraphLink[] = (
	[
		['q', 'a', 'about'], ['q', 'b', 'about'], ['a', 's', 'body'], ['b', 's', 'sources'],
		['a', 't', 'body'], ['a', 'unresolved:x', 'body'], ['a', 'a', 'body'], ['n', 'a', 'body'],
	] as const
).map(([source, target, rel]) => ({ source, target, rel, count: 1 }));
const graph = {
	note: (key: string) => ({
		key, label: key, type: types[key] ?? null, unresolved: key.startsWith('unresolved:'), attachment: false,
	}),
	links: (key: string) => all.filter((l) => l.source === key || l.target === key),
} as unknown as LinkGraph;
const show = (focus: string[], every = true) =>
	explore(graph, focus, every).map((g) => [g.missing ? 'missing' : g.type, g.neighbours.map((n) => n.note.key)]);

describe('explore', () => {
	it('groups by type, with untyped and missing notes last', () => {
		expect(show(['a'])).toEqual([
			['question', ['q']], ['source', ['s', 't']], ['', ['n']], ['missing', ['unresolved:x']],
		]);
	});
	it('keeps only what is linked with all of them', () => {
		expect(show(['a', 'b'])).toEqual([['question', ['q']], ['source', ['s']]]);
		expect(show(['a', 'b'], false)[1]).toEqual(['source', ['s', 't']]);
	});
	it('finds the topics', () => {
		expect(topics(graph, 'q', 'about')).toEqual(['a', 'b']);
		expect(topics(graph, 'a', 'about')).toEqual([]);
	});
});
