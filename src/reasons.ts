import { inText } from './explore';
import type { Host } from './host';
import type { GraphLink } from './link-graph';
import { propertyLink } from './links';
import { mentions } from './mentions';
import { plain } from './passage';
import type { Item } from './tray';

/** What is needed to read why notes are linked. */
export type Reader = Pick<Host, 'app' | 'graph' | 'focus' | 'label' | 'route'>;

/** Why two notes are linked: a sentence, or the property the link is made in. */
export interface Reason {
	/** As shown in the panel. */
	text: string;
	quote: boolean;
	/** As collected, from the note it is written in. */
	item: Omit<Item, 'id'>;
}

/** The reasons for some links, sentences first. `note` is the note they are shown under. */
export async function reasons(host: Reader, links: GraphLink[], note: string): Promise<Reason[]> {
	const found = await Promise.all(links.filter(inText).map((link) => sentences(host, link)));
	// Two compared notes may be named in the same sentence.
	const unique = new Map(found.flat().map((r) => [JSON.stringify([r.item.source, r.item.text]), r]));
	return [...unique.values(), ...links.filter((l) => !inText(l)).map((l) => property(host, l, note))];
}

export const NO_REASON = 'Linked without a sentence';

export async function sentences(host: Reader, link: GraphLink): Promise<Reason[]> {
	try {
		const texts = await mentions(host.app, host.graph, link);
		return texts.map((text) => ({ text: plain(text), quote: true, item: itemOf(host, link, text) }));
	} catch (error) {
		console.error('Trails could not read a note', error);
		return [];
	}
}

export function property(host: Reader, link: GraphLink, note: string): Reason {
	const other = link.source === note ? link.target : link.source;
	const name = host.focus.length > 1 ? host.label(other) : '';
	const text =
		link.source === note
			? `Lists ${name || 'this note'} under ${link.rel}`
			: `Listed under ${link.rel}${name && ` in ${name}`}`;
	return { text, quote: false, item: itemOf(host, link, `${link.rel}: ${targetLink(host, link)}`) };
}

/** Something to collect for a link in the text that has no sentence. */
export const bareItem = (host: Reader, link: GraphLink) =>
	itemOf(host, link, `Links to ${targetLink(host, link)}`);

const itemOf = (host: Reader, link: GraphLink, text: string): Omit<Item, 'id'> => ({
	source: link.source,
	sourceLabel: host.label(link.source),
	text,
	route: host.route(),
});

function targetLink(host: Reader, link: GraphLink): string {
	const target = host.graph.note(link.target);
	return target?.unresolved === false
		? propertyLink(host.app, link.target, target.label, link.source)
		: `[[${host.label(link.target)}]]`;
}
