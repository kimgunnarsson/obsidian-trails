export type Tab = 'main' | 'suggested' | 'collected';

/** The way walked so far. Each step is the notes in focus there; the last is where you are. */
export interface TrailState {
	steps: string[][];
	/** Only show notes linked with every note in focus. */
	all: boolean;
	/** Note types that are folded away; `''` for none, `missing:` for notes not written. */
	hidden: string[];
	/** `main` is what a note is linked with, or what compared notes have in common. */
	tab: Tab;
}

const LONGEST = 50;

export const emptyTrail = (): TrailState => ({ steps: [], all: true, hidden: [], tab: 'main' });

export const focusOf = (state: TrailState): string[] => state.steps[state.steps.length - 1] ?? [];

const strings = (value: unknown): string[] =>
	Array.isArray(value) ? (value as unknown[]).filter((v): v is string => typeof v === 'string') : [];

export function readTrail(data: unknown): TrailState {
	const { steps, all, hidden, tab } = (data ?? {}) as Partial<Record<keyof TrailState, unknown>>;
	return {
		steps: (Array.isArray(steps) ? (steps as unknown[]) : [])
			.map(strings)
			.filter((step) => step.length > 0),
		all: all !== false,
		hidden: strings(hidden),
		tab: tab === 'suggested' || tab === 'collected' ? tab : 'main',
	};
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));

/** Goes on to other notes. */
export function walk(state: TrailState, to: string[]): TrailState {
	const step = [...new Set(to)];
	if (step.length === 0 || same(step, focusOf(state))) return state;
	return { ...state, steps: [...state.steps, step].slice(-LONGEST) };
}

/** Goes on along a way, so that each note on it can be gone back to. */
export const follow = (state: TrailState, keys: string[]): TrailState =>
	keys.reduce((at, key) => walk(at, [key]), state);

/** Goes back to a step, forgetting those after it. */
export const back = (state: TrailState, index: number): TrailState => ({
	...state,
	steps: state.steps.slice(0, index + 1),
});

/** Adds a note to those in focus, as a step of its own so that it can be undone. */
export const widen = (state: TrailState, key: string): TrailState =>
	walk(state, [...focusOf(state), key]);

export const narrow = (state: TrailState, key: string): TrailState =>
	walk(
		state,
		focusOf(state).filter((k) => k !== key),
	);

export const toggle = (list: string[], value: string): string[] =>
	list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

export const renameIn = (state: TrailState, from: string, to: string): TrailState => ({
	...state,
	steps: state.steps.map((step) => step.map((key) => (key === from ? to : key))),
});
