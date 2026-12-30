import type { App } from 'obsidian';

// The part of Link Graph's API used here, as in its `src/api.ts`.

export interface GraphNote {
	key: string;
	label: string;
	type: string | null;
	unresolved: boolean;
	attachment: boolean;
}

export interface GraphLink {
	source: string;
	target: string;
	rel: string;
	count: number;
}

export interface LinkGraph {
	readonly version: number;
	ready(): boolean;
	note(key: string): GraphNote | null;
	links(key: string): GraphLink[];
	target(linktext: string, from: string): string | null;
	onChange(callback: () => void): () => void;
}

/** Triggered on the workspace when the API arrives or goes away. */
export const API_EVENT = 'link-graph:api';

interface AppWithPlugins extends App {
	plugins?: { plugins?: Record<string, { api?: LinkGraph | null } | undefined> };
}

/** Null when Link Graph is off, or too old or too new to have this API. */
export function linkGraph(app: App): LinkGraph | null {
	const api = (app as AppWithPlugins).plugins?.plugins?.['link-graph']?.api;
	return api?.version === 1 ? api : null;
}
