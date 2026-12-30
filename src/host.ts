import type { App } from 'obsidian';
import type { Network } from './discover';
import type { LinkGraph } from './link-graph';
import type TrailsPlugin from './main';
import type { TrailState } from './trail';

/** What a screen of the panel can use. Made anew each time the panel is drawn. */
export interface Host {
	app: App;
	plugin: TrailsPlugin;
	graph: LinkGraph;
	network: Network;
	/** The notes being looked at: one, or several that are compared. */
	focus: string[];
	place: TrailState;
	/** Lists shown in full. */
	expanded: Set<string>;
	/** Whether notes that do not count as connections are shown. */
	everything: boolean;
	label(key: string): string;
	/** The names of the notes gone through to get here. */
	route(): string[];
	/** Changes how this place is shown. */
	change(place: TrailState): void;
	/** Goes on to a note, or to several to compare. */
	goTo(keys: string[]): void;
	compareWith(key: string): void;
	follow(keys: string[]): void;
	openNote(key: string, newLeaf: boolean | 'tab' | 'split' | 'window'): void;
	showEverything(): void;
	redraw(): void;
	/** The row that is open. One at a time, so that its buttons are easy to find. */
	rows: Rows;
}

/** Keeps track of the open row. */
export class Rows {
	private close: (() => void) | null = null;
	private reads: Promise<unknown>[] = [];

	constructor(public open: string | null = null) {}

	/** Opens a row and closes the one that was open. */
	opened(id: string, close: () => void): void {
		if (this.open !== id) this.close?.();
		this.open = id;
		this.close = close;
	}

	closed(id: string): void {
		if (this.open !== id) return;
		this.open = null;
		this.close = null;
	}

	/** Something is still being read that changes how tall the list is. */
	reading(work: Promise<unknown>): void {
		this.reads.push(work);
	}

	async ready(): Promise<void> {
		await Promise.allSettled(this.reads);
	}
}
