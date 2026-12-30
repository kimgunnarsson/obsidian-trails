import { describe, expect, it } from 'vitest';
import { fileName, fillTemplate, insertion, mergeLinks, quotes, withEvidence } from '../src/compose';

const put = (text: string, cursor: number, bodyStart = 0) => {
	const { at, insert } = insertion(text, cursor, bodyStart, 'BLOCK');
	const result = text.slice(0, at) + insert + text.slice(at);
	// Nothing that was there is lost or changed.
	expect(result.replace(insert, '')).toBe(text);
	return result;
};

describe('insertion', () => {
	it('never writes in the properties', () => {
		const text = '---\na: 1\n---\n# Title\n';
		expect(put(text, 0, 13)).toBe('---\na: 1\n---\n# Title\n\nBLOCK\n\n');
		expect(put('---\na: 1\n---', 0, 12)).toBe('---\na: 1\n---\n\nBLOCK\n');
	});
	it('goes after the line the cursor is on', () => {
		expect(put('one two\nthree', 3)).toBe('one two\n\nBLOCK\n\nthree');
		expect(put('one\n\nthree', 1)).toBe('one\n\nBLOCK\n\nthree');
	});
	it('uses an empty line as it is', () => {
		expect(put('one\n\n', 5)).toBe('one\n\nBLOCK\n');
		expect(put('one\n\n\nthree', 5)).toBe('one\n\nBLOCK\n\nthree');
		expect(put('one\n', 4)).toBe('one\n\nBLOCK\n');
		expect(put('', 0)).toBe('BLOCK\n');
	});
});

describe('a new note', () => {
	it('gets a name that works as a file and a link', () => {
		expect(fileName('Who: is it? A/B [test] #1 ^x | y')).toBe('Who is it A B test 1 x y');
		expect(fileName('...')).toBe('');
		expect(fileName('It holds.')).toBe('It holds');
	});
	it('fills in the template', () => {
		const text = 'id: "t:{{date:YYYYMMDDHHmmss}}"\n{{date}} {{time}} {{ title }} {{other}}';
		expect(fillTemplate(text, 'A $& B', (f) => `<${f}>`)).toBe(
			'id: "t:<YYYYMMDDHHmmss>"\n<YYYY-MM-DD> <HH:mm> A $& B {{other}}',
		);
	});
	it('quotes each passage with where it is from', () => {
		const item = { id: '1', source: 'a.md', sourceLabel: 'A', text: 'Said [[x]].', route: [] };
		expect(withEvidence('# T\n\n', 'Evidence', quotes([item, item], () => '[[a|A]]'))).toBe(
			'# T\n\n## Evidence\n\n> Said [[x]].\n>\n> [[a|A]]\n\n> Said [[x]].\n>\n> [[a|A]]\n',
		);
	});
	it('keeps the links a template has', () => {
		expect(mergeLinks(null, ['[[a]]', '[[a]]'])).toEqual(['[[a]]']);
		expect(mergeLinks('[[z]]', ['[[a]]'])).toEqual(['[[z]]', '[[a]]']);
		expect(mergeLinks(['[[a]]'], ['[[a]]', '[[b]]'])).toEqual(['[[a]]', '[[b]]']);
	});
});
