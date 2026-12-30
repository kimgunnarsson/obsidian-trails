import { describe, expect, it, vi } from 'vitest';
import { connect, listNames, Network, Pairs, suggest } from '../src/discover';
import type { LinkGraph } from '../src/link-graph';

/** `a-b` is a link in the text, `a=b` one in a property. A note's type comes before a colon. */
function graphOf(text: string, types: Record<string, string> = {}): LinkGraph {
	const links = text.split(/\s+/).filter(Boolean).map((part) => {
		const [source, target] = part.split(/[-=]/) as [string, string];
		return { source, target, rel: part.includes('=') ? 'related' : 'body', count: 1 };
	});
	const keys = new Set(links.flatMap((l) => [l.source, l.target]));
	return {
		note: (key: string) =>
			keys.has(key)
				? { key, label: key, type: types[key] ?? null, unresolved: key.startsWith('?'), attachment: false }
				: null,
		links: (key: string) => links.filter((l) => l.source === key || l.target === key).map((l) => ({ ...l })),
	} as unknown as LinkGraph;
}
const net = (text: string, types = {}, hub = 5) =>
	new Network(graphOf(text, types), { hub, ignored: new Set(['report']) });
const never = () => false;
const names = (n: Network, key: string, dismissed = never as (a: string, b: string) => boolean) =>
	suggest(n, key, dismissed).map((s) => `${s.note.key}:${s.through.map((t) => t.key).join('')}`);
const chains = (w: ReturnType<typeof connect>) => w.ways.map((way) => way[0]!.from + way.map((s) => s.to).join(''));

describe('suggest', () => {
	it('wants two shared notes and no link', () => {
		expect(names(net('a-x b-x a-y y-b a-z z-c'), 'a')).toEqual(['b:xy']);
		expect(names(net('a-x b-x a-y b-y b-a'), 'a')).toEqual([]);
	});
	it('counts links in either direction, and properties more', () => {
		expect(names(net('a-x x-b y-a b-y a=p p=c a=q c=q'), 'a')).toEqual(['c:pq', 'b:xy']);
	});
	it('does not go through missing notes, ignored types or hubs', () => {
		expect(names(net('a-x b-x a-? ?-b'), 'a')).toEqual([]);
		expect(names(net('a-x b-x a-r r-b', { r: 'Report' }), 'a')).toEqual([]);
		expect(names(net('a-x b-x a-h h-b h-1 h-2 h-3 h-4'), 'a')).toEqual([]);
		expect(names(net('a-x b-x a-h h-b h-1 h-2 h-3 h-4', {}, 6), 'a')).toEqual(['b:xh']);
	});
	it('does not suggest what is dismissed, or itself ignored', () => {
		const text = 'a-x b-x a-y y-b';
		expect(names(net(text), 'a', (a, b) => a + b === 'ab')).toEqual([]);
		expect(names(net(text, { b: 'report' }), 'a')).toEqual([]);
	});
});

describe('connect', () => {
	it('gives separate ways, the shortest first', () => {
		expect(chains(connect(net('a-x x-y y-b a-p p-q q-r r-b x-q'), 'a', 'b'))).toEqual(['axyb', 'apqrb']);
	});
	it('gives a direct link alone, the property if there is one', () => {
		const { ways } = connect(net('a-b a=b a-x x-b'), 'a', 'b');
		expect(ways).toHaveLength(1);
		expect(ways[0]![0]!.link.rel).toBe('related');
	});
	it('says what it left out, only if that is shorter', () => {
		const text = 'a-h h-b h-1 h-2 h-3 h-4 a-x x-y y-b';
		const found = connect(net(text), 'a', 'b');
		expect(chains(found)).toEqual(['axyb']);
		expect(found.left.map((n) => n.key)).toEqual(['h']);
		const all = connect(net(text), 'a', 'b', true);
		expect([chains(all), all.left]).toEqual([['ahb', 'axyb'], []]);
		expect(connect(net('a-x x-b a-1 1-h h-b h-2 h-3 h-4 h-5'), 'a', 'b').left).toEqual([]);
	});
	it('never goes through a missing note', () => {
		expect(connect(net('a-? ?-b'), 'a', 'b', true)).toEqual({ ways: [], left: [] });
	});
	it('starts and ends at hubs all the same', () => {
		expect(chains(connect(net('a-1 a-2 a-3 a-4 a-5 a-x x-b'), 'a', 'b'))).toEqual(['axb']);
	});
});

describe('Pairs', () => {
	it('does not mind the order, and follows renames', () => {
		const save = vi.fn();
		const pairs = new Pairs(save);
		pairs.add('b', 'a');
		expect(pairs.has('a', 'b')).toBe(true);
		pairs.renamed('a', 'z');
		expect([pairs.has('b', 'z'), pairs.has('a', 'b'), pairs.of('b')]).toEqual([true, false, ['z']]);
		const copy = new Pairs();
		copy.load(JSON.parse(JSON.stringify([...pairs.toJSON(), ['x'], 3])));
		expect(copy.toJSON()).toEqual([['b', 'z']]);
		pairs.forget('b');
		expect(pairs.toJSON()).toEqual([]);
	});
});

it('lists names', () => {
	expect([[], ['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'b', 'c', 'd']].map((n) => listNames(n))).toEqual([
		'', 'a', 'a and b', 'a, b and c', 'a, b and 2 more',
	]);
});
