/** Something collected: a passage, or a link made in a property. */
export interface Item {
	id: string;
	/** The note the passage is written in, or whose property holds the link. */
	source: string;
	sourceLabel: string;
	/** Markdown, on one line. */
	text: string;
	/** The names of the notes gone through to get here. */
	route: string[];
}

const isText = (value: unknown): value is string => typeof value === 'string';

/** What was collected so far, in order. */
export class Tray {
	private list: Item[] = [];
	private listeners = new Set<() => void>();

	/** `save` is called after each change the user made. */
	constructor(private save: () => void) {}

	get items(): readonly Item[] {
		return this.list;
	}

	/** Reads saved data, leaving out what is not an item. */
	load(data: unknown): void {
		const seen = new Set<string>();
		this.list = (Array.isArray(data) ? (data as unknown[]) : []).flatMap((value) => {
			const { source, sourceLabel, text, route } = (value ?? {}) as Partial<Item>;
			if (!isText(source) || !isText(text) || source === '' || text === '') return [];
			const id = itemId(source, text);
			if (seen.has(id)) return [];
			seen.add(id);
			return [
				{
					id,
					source,
					sourceLabel: isText(sourceLabel) ? sourceLabel : source,
					text,
					route: Array.isArray(route) ? route.filter(isText) : [],
				},
			];
		});
		this.emit();
	}

	has(source: string, text: string): boolean {
		const id = itemId(source, text);
		return this.list.some((item) => item.id === id);
	}

	add(item: Omit<Item, 'id'>): void {
		if (this.has(item.source, item.text)) return;
		this.change([...this.list, { ...item, id: itemId(item.source, item.text) }]);
	}

	remove(id: string): void {
		this.change(this.list.filter((item) => item.id !== id));
	}

	/** Moves an item up (-1) or down (1). */
	move(id: string, by: -1 | 1): void {
		const from = this.list.findIndex((item) => item.id === id);
		const to = from + by;
		if (from < 0 || to < 0 || to >= this.list.length) return;
		const list = [...this.list];
		[list[from], list[to]] = [list[to]!, list[from]!];
		this.change(list);
	}

	clear(): void {
		this.change([]);
	}

	renamed(from: string, to: string): void {
		if (!this.list.some((item) => item.source === from)) return;
		this.change(
			this.list.map((item) =>
				item.source === from ? { ...item, source: to, id: itemId(to, item.text) } : item,
			),
		);
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	}

	private change(list: Item[]): void {
		this.list = list;
		this.save();
		this.emit();
	}

	private emit(): void {
		for (const listener of this.listeners) listener();
	}
}

export const itemId = (source: string, text: string) => JSON.stringify([source, text]);
