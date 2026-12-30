import { App, normalizePath, PluginSettingTab, Setting } from 'obsidian';
import type { Rules } from './discover';
import type TrailsPlugin from './main';

export interface TrailsSettings {
	/** The property that says what a note is about. */
	topicProperty: string;
	/** The type of note the desk lists to start from. */
	startType: string;
	/** Types whose title is a claim of your own, separated by commas. */
	claimTypes: string;
	/** The property of a new note that lists the notes it rests on. Empty for none. */
	evidenceProperty: string;
	/** Types whose notes do not connect others, separated by commas. */
	ignoredTypes: string;
	/** Notes with more linked notes than this do not connect others. */
	hubLimit: number;
	/** Empty for Obsidian's own place for new notes. */
	folder: string;
	/** Empty for a note with only a title. */
	template: string;
}

type TextSetting = Exclude<keyof TrailsSettings, 'hubLimit'>;

export const DEFAULT_SETTINGS: TrailsSettings = {
	topicProperty: 'about',
	startType: 'question',
	claimTypes: 'thought',
	evidenceProperty: 'sources',
	ignoredTypes: 'report',
	hubLimit: 40,
	folder: '',
	template: '',
};

const isLimit = (value: unknown): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value > 0;

const typeSet = (list: string): ReadonlySet<string> =>
	new Set(
		list
			.split(',')
			.map((type) => type.trim().toLowerCase())
			.filter((type) => type !== ''),
	);

export const rules = (settings: TrailsSettings): Rules => ({
	hub: settings.hubLimit,
	ignored: typeSet(settings.ignoredTypes),
});

export const isClaim = (settings: TrailsSettings, type: string | null): boolean =>
	type !== null && typeSet(settings.claimTypes).has(type.toLowerCase());

export function coerceSettings(data: unknown): TrailsSettings {
	const given = (data ?? {}) as Partial<Record<keyof TrailsSettings, unknown>>;
	const text = (key: TextSetting) => {
		const value = given[key];
		return typeof value === 'string' ? value.trim() : DEFAULT_SETTINGS[key];
	};
	return {
		topicProperty: text('topicProperty'),
		startType: text('startType'),
		claimTypes: text('claimTypes'),
		evidenceProperty: text('evidenceProperty'),
		ignoredTypes: text('ignoredTypes'),
		hubLimit: isLimit(given.hubLimit) ? given.hubLimit : DEFAULT_SETTINGS.hubLimit,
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
			'startType',
			'Notes to start from',
			'The desk lists the notes of this type, those with most to read first.',
			'question',
		);
		this.text(
			'claimTypes',
			'Notes with a claim as title',
			'Types of notes where you say what you think, separated by commas. The desk shows them first, by their title.',
			'thought',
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
		new Setting(this.containerEl).setName('Suggestions').setHeading();
		this.text(
			'ignoredTypes',
			'Types that do not connect notes',
			'Separated by commas. Notes that list many others, such as reports, make everything in them look related.',
			'report, index',
		);
		new Setting(this.containerEl)
			.setName('Most links of a connecting note')
			.setDesc('A note linked with more notes than this says little about how two of them relate.')
			.addText((input) => {
				input.inputEl.type = 'number';
				input.inputEl.min = '1';
				input.setValue(String(this.plugin.settings.hubLimit)).onChange((value) => {
					const limit = Number(value);
					if (!isLimit(limit)) return;
					this.plugin.settings.hubLimit = limit;
					this.plugin.save();
				});
			});
	}

	hide(): void {
		super.hide();
		this.plugin.refreshViews();
	}

	private text(key: TextSetting, name: string, description: string, example: string) {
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
