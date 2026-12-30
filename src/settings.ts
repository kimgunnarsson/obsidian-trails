import { App, normalizePath, PluginSettingTab, Setting } from 'obsidian';
import type TrailsPlugin from './main';

export interface TrailsSettings {
	/** The property that says what a note is about. */
	topicProperty: string;
	/** The property of a new note that lists the notes it rests on. Empty for none. */
	evidenceProperty: string;
	/** Empty for Obsidian's own place for new notes. */
	folder: string;
	/** Empty for a note with only a title. */
	template: string;
}

export const DEFAULT_SETTINGS: TrailsSettings = {
	topicProperty: 'about',
	evidenceProperty: 'sources',
	folder: '',
	template: '',
};

export function coerceSettings(data: unknown): TrailsSettings {
	const given = (data ?? {}) as Partial<Record<keyof TrailsSettings, unknown>>;
	const text = (key: keyof TrailsSettings) => {
		const value = given[key];
		return typeof value === 'string' ? value.trim() : DEFAULT_SETTINGS[key];
	};
	return {
		topicProperty: text('topicProperty'),
		evidenceProperty: text('evidenceProperty'),
		folder: text('folder'),
		template: text('template'),
	};
}

export class TrailsSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: TrailsPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		this.containerEl.empty();
		this.text(
			'topicProperty',
			'Topic property',
			'The property that says what a note is about. Its topics can be explored together.',
			'about',
		);
		this.text(
			'folder',
			'Folder for new notes',
			'Leave empty to use the place chosen in Obsidian’s settings.',
			'thoughts',
		);
		this.text(
			'template',
			'Template for new notes',
			'Path to a note. {{title}}, {{date}} and {{time}} are filled in, also with a format, as in {{date:YYYY-MM-DD}}.',
			'templates/Thought.md',
		);
		this.text(
			'evidenceProperty',
			'Evidence property',
			'New notes list the notes they rest on here. Leave empty to add only the quotes.',
			'sources',
		);
	}

	private text(key: keyof TrailsSettings, name: string, description: string, example: string) {
		const isPath = key === 'folder' || key === 'template';
		new Setting(this.containerEl)
			.setName(name)
			.setDesc(description)
			.addText((input) =>
				input
					.setPlaceholder(example)
					.setValue(this.plugin.settings[key])
					.onChange((value) => {
						const trimmed = value.trim();
						this.plugin.settings[key] =
							isPath && trimmed !== '' ? normalizePath(trimmed) : trimmed;
						this.plugin.save();
					}),
			);
	}
}
