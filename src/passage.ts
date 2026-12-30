// Text handling only, with no dependency on Obsidian, so that it can be tested.

const LONGEST = 500;
/** A line that starts a block of its own, so that the text before it is not part of it. */
const STARTS_BLOCK = /^\s*(?:[-*+]\s|\d+[.)]\s|#{1,6}\s|\||```|~~~|\[\^[^\]]+\]:)/;
/** A line that is a whole block, so that the text after it is not part of it. */
const WHOLE_BLOCK = /^\s*(?:#{1,6}\s|\||```|~~~)/;
const QUOTE = /^\s*(?:>\s?)+/;
const ABBREVIATION =
	/(?:^|[\s(])(?:e\.g|i\.e|cf|vs|dr|mr|mrs|ms|prof|no|nr|ca|t\.ex|bl\.a|d\.v\.s|dvs|s\.k|[a-z])\.$/i;

/** The sentence around a link, or a table row, or a part of a sentence that is too long. */
export function passageAt(text: string, start: number, end: number): string {
	const block = blockAt(text, start, end);
	const sentence = block.table ? block : sentenceAt(block);
	return tidy(shorten(sentence), block.table);
}

/**
 * Whether this is in a quote that ends by naming its source, as those written here do. The
 * words belong to that source, where they can be found too.
 */
export function isAttributed(text: string, at: number): boolean {
	const lines = text.split('\n');
	let index = text.slice(0, at).split('\n').length - 1;
	if (!QUOTE.test(lines[index] ?? '')) return false;
	while (QUOTE.test(lines[index + 1] ?? '')) index++;
	const isLink = /^\s*>\s*(?:\[\[[^\]]+\]\]|\[[^\]]*\]\([^)]*\))\s*$/.test(lines[index]!);
	return isLink && /^\s*>\s*$/.test(lines[index - 1] ?? '');
}

/** A line that only points to other notes, such as `Related question: [[…]]`. */
export const isPointer = (passage: string): boolean =>
	/^(?:related|see|sources?|from|via)\b[^:[]{0,40}:?\s*(?:(?:\[\[[^\]]*\]\]|\[[^\]]*\]\([^)]*\)|and|och|[,;·])\s*)+\.?$/i.test(
		passage.trim(),
	);

/** Whether a passage is more than one bare link. Two names in a row of a table are. */
export const saysSomething = (passage: string): boolean => {
	const link = /\[\[[^\]]*\]\]|\[[^\]]*\]\([^)]*\)/g;
	return (passage.match(link)?.length ?? 0) > 1 || /[\p{L}\d]/u.test(passage.replace(link, ''));
};

interface Span {
	text: string;
	start: number;
	end: number;
}

function blockAt(text: string, start: number, end: number): Span & { table: boolean } {
	const lineStart = (at: number) => text.lastIndexOf('\n', at - 1) + 1;
	const lineEnd = (at: number) => {
		const found = text.indexOf('\n', at);
		return found < 0 ? text.length : found;
	};
	const bare = (line: string) => line.replace(QUOTE, '');

	let from = lineStart(start);
	let to = lineEnd(end);
	const own = bare(text.slice(from, to));
	const table = /^\s*\|/.test(own);

	if (!WHOLE_BLOCK.test(own)) {
		while (from > 0 && !STARTS_BLOCK.test(bare(text.slice(from, lineEnd(from))))) {
			const previous = lineStart(from - 1);
			const line = bare(text.slice(previous, from - 1));
			if (line.trim() === '' || line.trim() === '---' || WHOLE_BLOCK.test(line)) break;
			from = previous;
		}
		while (to < text.length) {
			const next = lineEnd(to + 1);
			const line = bare(text.slice(to + 1, next));
			if (line.trim() === '' || STARTS_BLOCK.test(line)) break;
			to = next;
		}
	}
	return { text: text.slice(from, to), start: start - from, end: end - from, table };
}

function sentenceAt({ text, start, end }: Span): Span {
	// A full stop inside a link does not end the sentence.
	const masked = text.replace(/\[\[[^\]]*\]\]|\]\([^)]*\)|`[^`]*`/g, (m) => '_'.repeat(m.length));
	let from = 0;
	let to = text.length;
	// A sentence may end in a footnote: "…silos.[^1] The next".
	for (const match of masked.matchAll(/[.!?]["'”’)\]*]*(?:\[\^[^\]]+\])*\s+(?=["'“‘(*[_]*[\p{Lu}\d_])/gu)) {
		const stop = match.index + 1;
		if (masked[match.index] === '.' && ABBREVIATION.test(masked.slice(0, stop))) continue;
		const next = match.index + match[0].length;
		if (next <= start) from = next;
		else if (stop >= end) {
			to = next;
			break;
		}
	}
	return { text: text.slice(from, to), start: start - from, end: end - from };
}

/** Keeps the part around the link, and says where something was left out. */
function shorten({ text, start, end }: Span): string {
	if (text.length <= LONGEST) return text;
	const room = Math.max(0, Math.floor((LONGEST - (end - start)) / 2));
	let from = Math.max(0, start - room);
	let to = Math.min(text.length, end + room);
	// Do not cut through a word or another link.
	if (from > 0) {
		const space = text.slice(from, start).search(/\s/);
		from = space < 0 ? start : from + space + 1;
		const open = text.lastIndexOf('[[', from);
		const close = open < 0 ? -1 : text.indexOf(']]', open);
		if (open >= 0 && close >= from && open < start) from = Math.min(close + 2, start);
	}
	if (to < text.length) {
		const space = text.lastIndexOf(' ', to);
		to = space < end ? end : space;
		const open = text.lastIndexOf('[[', to - 1);
		if (open >= end && text.indexOf(']]', open) >= to - 1) to = open;
	}
	return `${from > 0 ? '… ' : ''}${text.slice(from, to).trim()}${to < text.length ? ' …' : ''}`;
}

/** A whole paragraph or list item as one line. */
export const asQuote = (text: string): string => tidy(text, false);

/** One line of Markdown that can stand in another note. */
function tidy(text: string, table: boolean): string {
	let line = text
		.split('\n')
		.map((l) => l.replace(QUOTE, ''))
		.join(' ')
		.replace(/^\s*\[\^[^\]]+\]:\s*/, '')
		.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '')
		.replace(/^\s*#{1,6}\s+/, '')
		.replace(/^\s*\[![^\]]+\][+-]?\s*/, '')
		// The notes these point at stay behind.
		.replace(/\[\^[^\]]+\]/g, '')
		.replace(/\s\^[\w-]+\s*$/, '')
		// An embed would pull the whole file into the quote.
		.replace(/!\[\[/g, '[[');
	if (table) {
		line = line
			.replace(/\\\|/g, '\uE000')
			.replace(/\[\[[^\]]*\]\]/g, (link) => link.replace(/\|/g, '\uE000'))
			.split('|')
			.map((cell) => cell.trim())
			.filter((cell) => cell !== '')
			.join(' · ')
			.replace(/\uE000/g, '|');
	}
	return line.replace(/\s+/g, ' ').trim();
}

/** Markdown as it reads, for showing on one line. */
export function plain(markdown: string): string {
	return markdown
		.replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_, link: string, name?: string) => name || link)
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/(\*\*|__|==|~~|`)(.+?)\1/g, '$2')
		.replace(/(^|[\s(])[*_]([^*_]+)[*_](?=$|[\s).,;:!?])/g, '$1$2');
}
