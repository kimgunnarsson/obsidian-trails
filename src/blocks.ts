import { asQuote, isAttributed, isPointer, saysSomething } from './passage';

/** A part of a note as it is read, one paragraph or list item at a time. */
export interface Block {
	markdown: string;
	/** What is quoted when it is added. Null for what cannot stand on its own. */
	quote: string | null;
}

export interface Range {
	start: { offset: number };
	end: { offset: number };
}

/** The parts of Obsidian's index of a note that are used here. */
export interface Outline {
	sections?: { type: string; position: Range }[];
	/** `parent` is negative for an item that is not inside another. */
	listItems?: { parent: number; position: Range }[];
}

const SKIPPED = new Set(['yaml', 'footnoteDefinition', 'thematicBreak', 'comment', 'html']);
const QUOTABLE = new Set(['paragraph', 'blockquote', 'callout']);
/** A line that only pulls in a base or another file. */
const EMBED = /^\s*!\[\[[^\]]*\]\]\s*$/;

/** The first paragraph that says something, to show what a note is like. */
export const opening = (parts: Block[]): string | null =>
	parts.find(({ quote }) => quote !== null && saysSomething(quote))?.quote ?? null;

/** Null for a line that only points elsewhere, which says nothing on its own. */
function quoteOf(markdown: string): string | null {
	const quote = asQuote(markdown);
	return quote === '' || isPointer(quote) ? null : quote;
}

/** Splits a note for reading. Leaves out its title, properties, footnotes and lone embeds. */
export function blocks(text: string, outline: Outline): Block[] {
	const slice = ({ start, end }: Range) => text.slice(start.offset, end.offset);
	const found: (Block & { level: number })[] = [];
	for (const { type, position } of outline.sections ?? []) {
		const markdown = slice(position);
		if (SKIPPED.has(type) || EMBED.test(markdown) || markdown.trim() === '') continue;
		if (type === 'heading') {
			const level = /^#+/.exec(markdown)?.[0].length ?? 1;
			// The title is shown above.
			if (level === 1 && found.length === 0) continue;
			found.push({ markdown, quote: null, level });
		} else if (type === 'list') {
			const items = (outline.listItems ?? []).filter(
				(item) =>
					item.parent < 0 &&
					item.position.start.offset >= position.start.offset &&
					item.position.start.offset < position.end.offset,
			);
			items.forEach((item, i) => {
				const end = items[i + 1]?.position.start.offset ?? position.end.offset;
				const part = text.slice(item.position.start.offset, end).trimEnd();
				found.push({ markdown: part, quote: quoteOf(part), level: 0 });
			});
		} else {
			found.push({
				markdown,
				// A quote that names its source is that note's to give.
				quote: QUOTABLE.has(type) && !isAttributed(markdown, 0) ? quoteOf(markdown) : null,
				level: 0,
			});
		}
	}
	// A heading over nothing, as when only a base stood below it.
	return found
		.filter((block, i) => {
			const next = found[i + 1];
			return block.level === 0 || (next !== undefined && (next.level === 0 || next.level > block.level));
		})
		.map(({ markdown, quote }) => ({ markdown, quote }));
}
