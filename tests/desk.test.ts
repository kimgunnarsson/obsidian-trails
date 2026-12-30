import { describe, expect, it } from 'vitest';
import { blocks, opening } from '../src/blocks';
import { compose } from '../src/compose';
import { Network } from '../src/discover';
import type { LinkGraph } from '../src/link-graph';
import { sections, starts } from '../src/pool';

const types: Record<string, string> = { q: 'question', q1: 'Question', q0: 'question', r: 'report' };
const all = 'q=a q=b q-c a-s b-s a-r r-b a-? ?-b q1=a q0-c a-d d-b'.split(' ').map((part) => {
	const [source, target] = part.split(/[-=]/) as [string, string];
	return { source, target, rel: part.includes('=') ? 'about' : 'body', count: 1 };
});
const graph = {
	note: (key: string) => ({ key, label: key.toUpperCase(), type: types[key] ?? null, unresolved: key === '?', attachment: false }),
	links: (key: string) => all.filter((l) => l.source === key || l.target === key),
} as unknown as LinkGraph;
const network = new Network(graph, { hub: 40, ignored: new Set(['report']) });
const show = (subject: string, without: string | null = null) =>
	sections(network, subject, 'about', without).map((s) => `${s.title}: ${s.neighbours.map((n) => n.note.key).join('')}${s.wide ? ' wide' : ''}`);

describe('what to read', () => {
	it('is what is linked, then what all topics share, broad notes last', () => {
		expect(show('q')).toEqual(['Linked: abc', 'Linked with both topics: dsr']);
	});
	it('leaves out the note being written', () => {
		expect(show('q', 'd')[1]).toBe('Linked with both topics: sr');
	});
	it('marks a single topic as wide', () => {
		expect(show('q1')).toEqual(['Linked: a', 'Around A: qdsr wide']);
	});
	it('lists where to start, most to read first', () => {
		expect(starts(network, ['q0', 'a', 'q1', 'q'], 'question', 'about').map((s) => `${s.key} ${s.line}`)).toEqual([
			'q 6 notes to read', 'q1 1 note to read · 4 around A', 'q0 1 note to read · no about yet',
		]);
	});
});

describe('a note in blocks', () => {
	const text = '---\na: 1\n---\n# T\n\nOne [[x]].[^1]\n\n- a\n  - b\n- c\n\n## Notes\n\n![[Notes.base]]\n\n## Kept\n\n```\ncode\n```\n\n[^1]: y\n';
	const at = (part: string, from = 0) => {
		const start = text.indexOf(part, from);
		return { start: { offset: start }, end: { offset: start + part.length } };
	};
	const outline = {
		sections: [
			['yaml', '---\na: 1\n---'], ['heading', '# T'], ['paragraph', 'One [[x]].[^1]'], ['list', '- a\n  - b\n- c'],
			['heading', '## Notes'], ['paragraph', '![[Notes.base]]'], ['heading', '## Kept'], ['code', '```\ncode\n```'], ['footnoteDefinition', '[^1]: y'],
		].map(([type, part]) => ({ type: type!, position: at(part!) })),
		listItems: [
			{ parent: -7, position: at('- a') }, { parent: 7, position: at('- b') }, { parent: -7, position: at('- c') },
		],
	};
	it('keeps what is read and says what can be quoted', () => {
		expect(blocks(text, outline)).toEqual([
			{ markdown: 'One [[x]].[^1]', quote: 'One [[x]].' },
			{ markdown: '- a\n  - b', quote: 'a - b' },
			{ markdown: '- c', quote: 'c' },
			{ markdown: '## Kept', quote: null },
			{ markdown: '```\ncode\n```', quote: null },
		]);
	});
	it('does not offer a quote that belongs to another note', () => {
		const quote = '> Said.\n>\n> [[a|A]]';
		const position = { start: { offset: 0 }, end: { offset: quote.length } };
		expect(blocks(quote, { sections: [{ type: 'blockquote', position }] })).toEqual([{ markdown: quote, quote: null }]);
	});
	it('does not offer a line that only points elsewhere', () => {
		const line = 'Related question: [[q]]';
		const position = { start: { offset: 0 }, end: { offset: line.length } };
		expect(blocks(line, { sections: [{ type: 'paragraph', position }] })).toEqual([{ markdown: line, quote: null }]);
	});
	it('is empty for a note that is not indexed', () => expect(blocks('x', {})).toEqual([]));
});

it('shows how a note begins, past what says nothing', () => {
	const part = (quote: string | null) => ({ markdown: '', quote });
	expect(opening([part(null), part('[[a]]'), part('Because.')])).toBe('Because.');
	expect(opening([part('[[a]]')])).toBeNull();
});

it('says which question a note answers', () => {
	const note = compose('# T\n', [], (n) => `[[${n.label}]]`, { note: { key: 'q', label: 'Q?' }, type: 'question' });
	expect(note).toBe('# T\n\nRelated question: [[Q?]]\n');
});
