/** A note, as it was called when it was collected. */
export interface Named {
	key: string;
	label: string;
}

/** Two notes that are not linked, though both are linked with others. */
export interface Gap {
	between: [Named, Named];
	through: Named[];
}

/** Something collected: a passage, a link made in a property, or a gap. */
export interface Item {
	id: string;
	/** The note the passage is written in, or whose property holds the link. */
	source: string;
	sourceLabel: string;
	/** Markdown, on one line. */
	text: string;
	/** The names of the notes gone through to get here. */
	route: string[];
	/** Set for a gap. It has no source and no text, as nobody wrote it. */
	gap?: Gap;
}

function readNamed(value: unknown): Named | null {
	const { key, label } = (value ?? {}) as Partial<Named>;
	return isText(key) && key !== '' ? { key, label: isText(label) ? label : key } : null;
}

function readGap(value: unknown): Gap | null {
	const { between, through } = (value ?? {}) as { between?: unknown; through?: unknown };
	const list = (v: unknown) =>
		(Array.isArray(v) ? (v as unknown[]) : []).map(readNamed).filter((n): n is Named => n !== null);
	const [a, b] = list(between);
	return a && b ? { between: [a, b], through: list(through) } : null;
}

export const gapItem = (gap: Gap, route: string[]): Item => ({
	id: gapId(gap),
	source: '',
	sourceLabel: '',
	text: '',
	route,
	gap,
});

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
			const { source, sourceLabel, text, route, gap: savedGap } = (value ?? {}) as Partial<Item>;
			const way = Array.isArray(route) ? route.filter(isText) : [];
			const gap = readGap(savedGap);
			if (gap) {
				const item = gapItem(gap, way);
				if (seen.has(item.id)) return [];
				seen.add(item.id);
				return [item];
			}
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
					route: way,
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

	/** Adds several at once, leaving out what is there. */
	addAll(items: Omit<Item, 'id'>[]): void {
		const fresh = new Map(
			items
				.filter((item) => !this.has(item.source, item.text))
				.map((item) => [itemId(item.source, item.text), item]),
		);
		if (fresh.size === 0) return;
		this.change([...this.list, ...[...fresh].map(([id, item]) => ({ ...item, id }))]);
	}

	hasGap(gap: Gap): boolean {
		return this.list.some((item) => item.id === gapId(gap));
	}

	addGap(gap: Gap, route: string[]): void {
		if (!this.hasGap(gap)) this.change([...this.list, gapItem(gap, route)]);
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
		const named = (n: Named): Named => (n.key === from ? { ...n, key: to } : n);
		const inGap = ({ between, through }: Gap) =>
			[...between, ...through].some((n) => n.key === from);
		if (!this.list.some((item) => (item.gap ? inGap(item.gap) : item.source === from))) return;
		this.change(
			this.list.map((item) => {
				if (item.gap) {
					const [a, b] = item.gap.between;
					const gap: Gap = { between: [named(a), named(b)], through: item.gap.through.map(named) };
					return gapItem(gap, item.route);
				}
				return item.source === from ? { ...item, source: to, id: itemId(to, item.text) } : item;
			}),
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

export const gapId = ({ between }: Gap) => `gap:${JSON.stringify(between.map((n) => n.key).sort())}`;
