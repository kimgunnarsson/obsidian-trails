import type { App } from 'obsidian';

const safe = (label: string) => label.replace(/[[\]|]/g, ' ').replace(/\s+/g, ' ').trim();

/** A link for the text of a note, in the form chosen in Obsidian's settings. */
export function bodyLink(app: App, path: string, label: string, from: string): string {
	const file = app.vault.getFileByPath(path);
	if (!file) return `[[${path.replace(/\.md$/, '')}|${safe(label)}]]`;
	const alias = safe(label);
	return app.fileManager.generateMarkdownLink(
		file,
		from,
		'',
		alias === file.basename ? undefined : alias,
	);
}

/** A link for a property, where only wikilinks work. */
export function propertyLink(app: App, path: string, label: string, from: string): string {
	const file = app.vault.getFileByPath(path);
	const target = file
		? app.metadataCache.fileToLinktext(file, from)
		: path.replace(/\.md$/, '').replace(/^unresolved:/, '');
	const alias = safe(label);
	return alias === '' || alias === target ? `[[${target}]]` : `[[${target}|${alias}]]`;
}
