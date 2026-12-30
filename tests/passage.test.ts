import { describe, expect, it } from 'vitest';
import { isAttributed, isPointer, passageAt, plain, saysSomething } from '../src/passage';

const at = (text: string, link = '[[X]]') => {
	const start = text.indexOf(link);
	return passageAt(text, start, start + link.length);
};

describe('passageAt', () => {
	it('takes the sentence, not the paragraph', () => {
		expect(at('First one. Then [[X]] came along. Last one.')).toBe('Then [[X]] came along.');
		expect(at('[[X]] starts. Then more.')).toBe('[[X]] starts.');
		expect(at('Before that. It ends with [[X]].')).toBe('It ends with [[X]].');
	});
	it('is not fooled by stops in links and abbreviations', () => {
		expect(at('See [[a|Dr. No. Two]] and e.g. Alpha or [[X]] here. Next.')).toBe(
			'See [[a|Dr. No. Two]] and e.g. Alpha or [[X]] here.',
		);
		expect(at('We use Node 1.5 with [[X]] today.')).toBe('We use Node 1.5 with [[X]] today.');
	});
	it('starts a sentence with a letter such as Å', () => {
		expect(at('Det var då. Året efter kom [[X]]. Sedan inget.')).toBe('Året efter kom [[X]].');
	});
	it('joins wrapped lines and stays in the paragraph', () => {
		expect(at('# Title\nA line\nwith [[X]] in\nit.\n\nOther.')).toBe('A line with [[X]] in it.');
	});
	it('stays in the list item', () => {
		expect(at('- one\n- [ ] two [[X]]\n  goes on\n- three')).toBe('two [[X]] goes on');
		expect(at('1. one\n2. two [[X]]\n3. three')).toBe('two [[X]]');
	});
	it('does not reach into properties or headings', () => {
		expect(at('---\na: 1\n---\n[[X]] is it.')).toBe('[[X]] is it.');
		expect(at('## About [[X]]\nText.')).toBe('About [[X]]');
	});
	it('reads a table row, also with escaped pipes', () => {
		const text = '| a | b |\n|---|---|\n| [[X\\|Ex]] | 2020. Then |\n| c | d |';
		expect(at(text, '[[X\\|Ex]]')).toBe('[[X|Ex]] · 2020. Then');
	});
	it('keeps a link whole in a table, though its pipe is not escaped', () => {
		expect(at('| Chair | [[X|Ex]] |', '[[X|Ex]]')).toBe('Chair · [[X|Ex]]');
	});
	it('reads quotes and callouts', () => {
		expect(at('> [!note] Said\n> by [[X]] once.')).toBe('Said by [[X]] once.');
	});
	it('drops footnote marks, block ids and embeds', () => {
		expect(at('Old.[^2] It joins [[X]].[^1] New.')).toBe('It joins [[X]].');
		expect(at('It joins [[X]] ^t10-55')).toBe('It joins [[X]]');
		expect(at('See ![[X]] there.')).toBe('See [[X]] there.');
		expect(at('[^1]: [[X]], 10:55')).toBe('[[X]], 10:55');
	});
	it('shortens what has no stops, without cutting links', () => {
		const text = `${'[[some note|a name]] word '.repeat(60)}[[X]]${' word [[some note|a name]]'.repeat(60)}`;
		const found = at(text);
		expect(found.length).toBeLessThan(540);
		expect(found).toMatch(/^… .*\[\[X\]\].* …$/);
		expect(found.match(/\[\[/g)?.length).toBe(found.match(/\]\]/g)?.length);
		expect(found.replace(/\[\[[^\][]*\]\]/g, '')).not.toMatch(/[[\]|]/);
	});
});

describe('plain', () => {
	it('shows Markdown as it reads', () => {
		expect(plain('**Bold** [[a|Name]], [[b]], [c](https://x.y) and `code` in _it_.')).toBe(
			'Bold Name, b, c and code in it.',
		);
		expect(plain('snake_case_name stays')).toBe('snake_case_name stays');
	});
});

describe('what is left out', () => {
	it('knows a quote that names its source', () => {
		const text = 'Mine [[X]].\n\n> Said [[Y]].\n>\n> [[a|A]]\n\n> Plain [[Z]] quote.\n> More.';
		const is = (link: string) => isAttributed(text, text.indexOf(link));
		expect([is('[[X]]'), is('[[Y]]'), is('[[a|A]]'), is('[[Z]]')]).toEqual([false, true, true, false]);
	});
	it('knows a line that only points elsewhere', () => {
		const pointers = ['Related question: [[Q|A?]]', 'See also [[a]] and [[b]].', 'Sources: [[a]], [x](https://y.z)'];
		expect(pointers.every(isPointer)).toBe(true);
		const said = ['Chair: [[X]]', 'See [[a]] for why it failed.', 'From [[a]] we learn much.', 'Related work is thin.'];
		expect(said.some(isPointer)).toBe(false);
	});
	it('wants more than names', () => {
		expect(saysSomething('[[a|A]]')).toBe(false);
		expect(saysSomething('[[a|A]] · [[b]]')).toBe(true);
		expect(saysSomething('by [[a]]')).toBe(true);
	});
});
