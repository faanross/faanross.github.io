import { ease, smooth } from '../stage.ts';
import { FILLERS, SHOWS, type Show } from './shows.ts';

/** Seconds of snow between one station and the next. */
const SNOW = 0.32;

interface Slot {
	/** Empty: the usual picture. */
	show: string;
	at: number;
	/** When it goes back by itself, and when it last did. */
	until: number;
	off: number;
	/** Somebody turned the knob, rather than the set wandering off by itself. */
	asked: boolean;
	/** Is somebody pointing at the screen, and when did that last change? */
	eyed: boolean;
	flip: number;
	/** Clicks of the knob so far, and where it has got to. */
	turns: number;
	dial: number;
}

/** Every name once, in a new order, before any comes round again. */
function shuffled(names: string[]) {
	let left: string[] = [];
	return (taken: string[]) => {
		if (!left.length) left = [...names].sort(() => Math.random() - 0.5);
		const i = left.findIndex((n) => !taken.includes(n));
		return left.splice(Math.max(0, i), 1)[0];
	};
}

/** What each set is tuned to. Turn a knob and it finds a show; leave it and it drifts back. */
export class Channels {
	readonly slots: Slot[];
	private pick = shuffled(Object.keys(SHOWS).filter((n) => !FILLERS.includes(n)));
	private drift = shuffled(Object.keys(SHOWS));
	private next = 17;

	constructor(n: number) {
		this.slots = Array.from({ length: n }, () => ({ show: '', at: -99, until: -99, off: -99, asked: false, eyed: false, flip: -99, turns: 0, dial: 0 }));
	}

	private tune(i: number, now: number, asked: boolean) {
		const show = (asked ? this.pick : this.drift)(this.slots.map((s) => s.show));
		const s = this.slots[i];
		// Twice round, so nobody misses the end. Some end the evening themselves.
		const rounds = asked && show !== 'crypt' ? 2 : 1;
		Object.assign(s, { show, at: now, until: now + SNOW + SHOWS[show].len * rounds, asked, turns: s.turns + 1 });
	}
	private leave(i: number, now: number) {
		Object.assign(this.slots[i], { show: '', off: now, turns: this.slots[i].turns + 1 });
	}

	/** Somebody has a hand on the knob: something else, or back to what it was. */
	turn(i: number, now: number) {
		if (this.slots[i].show) this.leave(i, now);
		else this.tune(i, now, true);
	}

	/**
	 * `works` says whether a set has a signal at all, `wanted` whether somebody is pointing
	 * at its screen. Then it shows where it goes: a show they asked for waits until they move
	 * on, and one they did not is over.
	 */
	step(now: number, dt: number, works: (i: number) => boolean, wanted: (i: number) => boolean, wander: boolean) {
		this.slots.forEach((s, i) => {
			s.dial += (s.turns - s.dial) * ease(13, dt);
			if (s.eyed !== wanted(i)) Object.assign(s, { eyed: !s.eyed, flip: now });
			if (!s.show) return;
			if (s.asked && s.eyed) {
				s.at += dt;
				s.until += dt;
			}
			if (!works(i)) Object.assign(s, { show: '', off: -99 });
			else if (now > s.until || (s.eyed && !s.asked)) this.leave(i, now);
		});
		if (!wander || now < this.next) return;
		// One set wanders off for a moment, never two at once.
		this.next = now + 15 + Math.random() * 14;
		const i = Math.floor(Math.random() * this.slots.length);
		if (works(i) && !wanted(i) && this.slots.every((s) => !s.show)) this.tune(i, now, false);
	}

	/** What is on the glass: a show and how far into it, only snow, or null for the usual picture. */
	look(i: number, now: number): { show: Show; t: number } | 'snow' | null {
		const s = this.slots[i];
		if (!s.show) return now - s.off < SNOW * 0.8 ? 'snow' : null;
		if (now - s.flip < 0.1) return 'snow';
		if (s.eyed) return null;
		const a = now - s.at - SNOW;
		const show = SHOWS[s.show];
		return a < 0 ? 'snow' : { show, t: a % show.len };
	}
	/** The usual picture rolls a little on its way back in, 1 to 0. */
	settle(i: number, now: number) {
		return (1 - smooth(SNOW * 0.8, SNOW * 0.8 + 0.6, now - this.slots[i].off)) ** 2;
	}
	/** Is anybody tuned to the camera up there? */
	get watched() {
		return this.slots.some((s) => s.show === 'cctv');
	}
}
