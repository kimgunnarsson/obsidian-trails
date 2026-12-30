import { App, getFrontMatterInfo, MarkdownView, moment, normalizePath, TFile } from 'obsidian';
import {
	compose,
	DEFAULT_TEMPLATE,
	fileName,
	fillTemplate,
	insertion,
	mergeLinks,
	quotes,
} from './compose';
import { bodyLink, propertyLink } from './links';
import type { TrailsSettings } from './settings';
import type { Item, Named } from './tray';

/** Adds the passages at the cursor. Existing text stays as it is. Throws if it cannot. */
export function insertItems(app: App, view: MarkdownView | null, items: readonly Item[]): void {
	if (!view?.file) throw new Error('Open the note to insert into first.');
	if (view.getMode() !== 'source') throw new Error('Switch the note to editing view first.');
	const { editor, file } = view;
	const text = editor.getValue();
	const { exists, contentStart } = getFrontMatterInfo(text);
	const { at, insert } = insertion(
		text,
		editor.posToOffset(editor.getCursor('to')),
		exists ? contentStart : 0,
		quotes(items, ({ key, label }) => bodyLink(app, key, label, file.path)),
	);
	const position = editor.offsetToPos(at);
	editor.replaceRange(insert, position);
	editor.setCursor(editor.offsetToPos(at + insert.length));
}

/** Adds the passages last in a note that is not open for editing. */
export async function appendItems(app: App, file: TFile, items: readonly Item[]): Promise<void> {
	const block = quotes(items, ({ key, label }) => bodyLink(app, key, label, file.path));
	await app.vault.process(file, (text) => {
		const { at, insert } = insertion(text, text.length, 0, block);
		return text.slice(0, at) + insert + text.slice(at);
	});
}

/** Creates a note for a claim, with the passages as its evidence. Never replaces a note. */
export async function createNote(
	app: App,
	settings: TrailsSettings,
	claim: string,
	items: readonly Item[],
	origin: { note: Named; type: string | null } | null = null,
): Promise<TFile> {
	const name = fileName(claim);
	if (name === '') throw new Error('Write what you think first.');

	const template = await readTemplate(app, settings.template);
	const folder = settings.folder || app.fileManager.getNewFileParent('').path;
	const path = normalizePath(`${folder}/${name}.md`);
	// On most disks Idea.md and idea.md are the same file.
	if (await app.vault.adapter.exists(path)) throw new Error(`“${name}” already exists.`);
	await createFolders(app, normalizePath(folder));

	const note = fillTemplate(template, claim.trim(), (format) => moment().format(format));
	const file = await app.vault.create(
		path,
		compose(note, items, ({ key, label }) => bodyLink(app, key, label, path), origin),
	);

	await addEvidence(app, settings, file, items);
	return file;
}

/** Lists the notes that passages are from in the evidence property. */
export async function addEvidence(
	app: App,
	settings: TrailsSettings,
	file: TFile,
	items: readonly Item[],
): Promise<void> {
	const property = settings.evidenceProperty;
	// A gap is why the note was written, not what it rests on.
	const passages = items.filter((item) => !item.gap);
	if (property !== '' && passages.length > 0) {
		const links = passages.map((i) => propertyLink(app, i.source, i.sourceLabel, file.path));
		await app.fileManager.processFrontMatter(file, (properties: Record<string, unknown>) => {
			properties[property] = mergeLinks(properties[property], links);
		});
	}
}

async function readTemplate(app: App, path: string): Promise<string> {
	if (path === '') return DEFAULT_TEMPLATE;
	const file =
		app.vault.getFileByPath(normalizePath(path)) ??
		app.vault.getFileByPath(normalizePath(`${path}.md`));
	if (!file) throw new Error(`Template not found: ${path}`);
	return app.vault.cachedRead(file);
}

async function createFolders(app: App, folder: string): Promise<void> {
	if (folder === '/' || folder === '') return;
	const parts = folder.split('/');
	for (let i = 1; i <= parts.length; i++) {
		const path = parts.slice(0, i).join('/');
		if (!app.vault.getFolderByPath(path)) await app.vault.createFolder(path);
	}
}
