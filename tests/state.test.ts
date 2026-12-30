import { describe, expect, it, vi } from 'vitest';
import * as trail from '../src/trail';
import { Tray } from '../src/tray';

describe('the trail', () => {
	it('walks, widens and goes back', () => {
		let state = trail.walk(trail.emptyTrail(), ['a']);
		expect(trail.walk(state, ['a'])).toBe(state);
		state = trail.widen(trail.walk(state, ['b']), 'c');
		expect(state.steps).toEqual([['a'], ['b'], ['b', 'c']]);
		expect(trail.narrow(state, 'b').steps.at(-1)).toEqual(['c']);
		expect(trail.back(state, 0).steps).toEqual([['a']]);
		expect(trail.renameIn(state, 'b', 'd').steps).toEqual([['a'], ['d'], ['d', 'c']]);
	});
	it('reads saved state, whatever it holds', () => {
		expect(trail.readTrail(null)).toEqual(trail.emptyTrail());
		expect(trail.readTrail({ steps: [['a', 1], 'x', []], all: false, hidden: ['p'] })).toEqual({
			steps: [['a']], all: false, hidden: ['p'],
		});
	});
});

describe('the tray', () => {
	const item = (text: string) => ({ source: 'a.md', sourceLabel: 'A', text, route: ['Q'] });
	it('collects once, reorders and saves', () => {
		const save = vi.fn();
		const tray = new Tray(save);
		tray.add(item('1')); tray.add(item('1')); tray.add(item('2'));
		expect(save).toHaveBeenCalledTimes(2);
		tray.move(tray.items[1]!.id, -1);
		expect(tray.items.map((i) => i.text)).toEqual(['2', '1']);
		tray.renamed('a.md', 'b.md');
		expect(tray.has('b.md', '1')).toBe(true);
		const copy = new Tray(vi.fn());
		copy.load(JSON.parse(JSON.stringify(tray.items)));
		expect(copy.items).toEqual(tray.items);
	});
	it('leaves out broken data, without saving', () => {
		const save = vi.fn();
		const tray = new Tray(save);
		tray.load([null, 3, { source: 'a' }, { source: 'a', text: 't' }]);
		expect(tray.items).toHaveLength(1);
		tray.load('x');
		expect(tray.items).toHaveLength(0);
		expect(save).not.toHaveBeenCalled();
	});
});
