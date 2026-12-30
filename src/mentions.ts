import type { App, ReferenceCache } from 'obsidian';
import type { GraphLink, LinkGraph } from './link-graph';
import { isAttributed, isPointer, passageAt, saysSomething } from './passage';

/**
 * The sentences in which a link in the text is made, in the order they are written. Leaves out
 * bare links, lines that only point elsewhere, and quotes that belong to another note.
 */
export async function mentions(app: App, graph: LinkGraph, link: GraphLink): Promise<string[]> {
	const file = app.vault.getFileByPath(link.source);
	const cache = file && app.metadataCache.getFileCache(file);
	if (!file || !cache) return [];
	const references: ReferenceCache[] = (link.rel === 'embed' ? cache.embeds : cache.links) ?? [];
	const wanted = references.filter((ref) => graph.target(ref.link, file.path) === link.target);
	if (wanted.length === 0) return [];

	const text = await app.vault.cachedRead(file);
	const found = wanted.flatMap(({ original, position }) => {
		// The note may have changed since it was indexed.
		const start = text.startsWith(original, position.start.offset)
			? position.start.offset
			: text.indexOf(original);
		return start < 0 || isAttributed(text, start) ? [] : [passageAt(text, start, start + original.length)];
	});
	return [...new Set(found)].filter((passage) => saysSomething(passage) && !isPointer(passage));
}
