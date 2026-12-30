import { listNames } from './discover';
import type { Gap, Item, Named } from './tray';

/** Says what is missing. Not a quote, since it is no one's words. */
export function gapText({ between: [a, b], through }: Gap, show: (note: Named) => string): string {
	const shared = through.length > 0 ? ` Both are linked with ${listNames(through.map(show), 4)}.` : '';
	return `${show(a)} and ${show(b)} are not linked.${shared}`;
}

/** Each passage as a quote, with a link to the note it is from, and each gap as a line. */
export function quotes(items: readonly Item[], linkTo: (note: Named) => string): string {
	return items
		.map((item) =>
			item.gap
				? gapText(item.gap, linkTo)
				: `> ${item.text}\n>\n> ${linkTo({ key: item.source, label: item.sourceLabel })}`,
		)
		.join('\n\n');
}

/**
 * Where to put a block and what to write there, so that it stands on its own: never in the
 * properties, and never in the middle of a line.
 */
export function insertion(
	text: string,
	cursor: number,
	bodyStart: number,
	block: string,
): { at: number; insert: string } {
	let at = Math.max(cursor, bodyStart);
	const end = text.indexOf('\n', at);
	const start = text.lastIndexOf('\n', at - 1) + 1;
	const line = text.slice(Math.max(start, bodyStart), end < 0 ? text.length : end);
	if (line.trim() !== '') at = end < 0 ? text.length : end;

	const before = text.slice(0, at);
	const after = text.slice(at);
	const gapBefore =
		before === '' || /\n[ \t]*\n[ \t]*$/.test(before) ? '' : /\n[ \t]*$/.test(before) ? '\n' : '\n\n';
	const gapAfter = after.trim() === '' ? '\n' : /^\n[ \t]*\n/.test(after) ? '' : after.startsWith('\n') ? '\n' : '\n\n';
	return { at, insert: gapBefore + block + gapAfter };
}

/** A file name for a claim, without the characters that a file or a link cannot hold. */
export function fileName(claim: string): string {
	return claim
		.replace(/[/\\:*?"<>|#^[\]]/g, ' ')
		// eslint-disable-next-line no-control-regex -- control characters are what this removes
		.replace(/[\u0000-\u001f]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^\.+|\.+$/g, '')
		.trim();
}

export const DEFAULT_TEMPLATE = '# {{title}}\n';

/** Fills in a template as Obsidian's core Templates does. */
export function fillTemplate(
	template: string,
	title: string,
	now: (format: string) => string,
): string {
	return template.replace(
		/\{\{\s*(title|date|time)\s*(?::([^}]*))?\}\}/gi,
		(_, name: string, format?: string) => {
			if (name.toLowerCase() === 'title') return title;
			return now(format?.trim() || (name.toLowerCase() === 'date' ? 'YYYY-MM-DD' : 'HH:mm'));
		},
	);
}

/** The note's text with the gaps it answers, and then the evidence under a heading. */
export function compose(
	note: string,
	items: readonly Item[],
	linkTo: (note: Named) => string,
	/** The note it was written from. */
	origin: { note: Named; type: string | null } | null = null,
): string {
	const gaps = items.filter((item) => item.gap);
	const passages = items.filter((item) => !item.gap);
	const parts = [note.trimEnd()];
	if (origin) {
		const kind = origin.type ? ` ${origin.type}` : '';
		parts.push(`Related${kind}: ${linkTo(origin.note)}`);
	}
	if (gaps.length > 0) parts.push(quotes(gaps, linkTo));
	if (passages.length > 0) parts.push(`## Evidence\n\n${quotes(passages, linkTo)}`);
	return parts.length > 1 ? `${parts.join('\n\n')}\n` : note;
}

/** Adds links to a list property, keeping what is there. */
export function mergeLinks(existing: unknown, links: string[]): string[] {
	const kept = (Array.isArray(existing) ? (existing as unknown[]) : [existing]).filter(
		(value): value is string => typeof value === 'string' && value.trim() !== '',
	);
	return [...new Set([...kept, ...links])];
}
