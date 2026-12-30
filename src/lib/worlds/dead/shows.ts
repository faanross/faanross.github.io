import { Pix } from '../pixels.ts';
import { clamp, hash, lerp, noise, smooth } from '../stage.ts';

/**
 * Everything that is still on. Each show is a few seconds long, goes wrong in its own way,
 * and starts again. They are drawn on a card a little larger than any of the tubes, so keep
 * whatever matters within 15 of the middle across and 11 up and down.
 */
export const CARD = { w: 46, h: 36 };

type Tone = number | ((x: number, y: number) => number);

/** The card, with its origin in the middle. */
export class Tube {
	readonly p = new Pix(CARD.w, CARD.h);
	private wrap = (i: Tone): Tone => (typeof i === 'number' ? i : (x, y) => i(x - CARD.w / 2, y - CARD.h / 2));
	fill(i: Tone) {
		this.p.rect(0, 0, CARD.w, CARD.h, this.wrap(i));
	}
	rect(x: number, y: number, w: number, h: number, i: Tone) {
		this.p.rect(Math.round(x) + CARD.w / 2, Math.round(y) + CARD.h / 2, w, h, this.wrap(i));
	}
	line(x0: number, y0: number, x1: number, y1: number, i: number, w = 1) {
		for (let k = 0; k < w; k++) this.p.line(x0 + CARD.w / 2 + k, y0 + CARD.h / 2, x1 + CARD.w / 2 + k, y1 + CARD.h / 2, i);
	}
	oval(x: number, y: number, rx: number, ry: number, i: Tone) {
		this.p.ellipse(Math.round(x) + CARD.w / 2, Math.round(y) + CARD.h / 2, rx, ry, this.wrap(i));
	}
	poly(pts: number[], i: Tone) {
		this.p.poly(pts.map((v, k) => v + (k & 1 ? CARD.h : CARD.w) / 2), this.wrap(i));
	}
	dot(x: number, y: number, i: number) {
		this.p.set(Math.round(x) + CARD.w / 2, Math.round(y) + CARD.h / 2, i);
	}
	art(rows: string[], x: number, y: number, flip = false) {
		this.p.art(rows, Math.round(x) + CARD.w / 2, Math.round(y) + CARD.h / 2, KEY, flip);
	}
	/** Numbers only. Nobody out here can read any more. */
	num(s: string, x: number, y: number, i: number) {
		for (const c of s) {
			const g = DIGITS[c];
			if (g) for (let k = 0; k < 15; k++) if (g[k] === '1') this.dot(x + (k % 3), y + Math.floor(k / 3), i);
			x += c === '.' ? 3 : 4;
		}
	}
}
const KEY: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7 };
const DIGITS: Record<string, string> = {
	'0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
	'5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111', '-': '000000111000000', '.': '000000000000010'
};

interface Person {
	skin?: number;
	hair?: number;
	coat?: number;
	legs?: number;
	/** Arms, as angles: 0 hangs, 1.57 straight out, 3.1 straight up. Left one first. */
	l?: number;
	r?: number;
	/** How far apart the feet are. */
	step?: number;
	lean?: number;
	/** Only a skeleton. */
	bones?: boolean;
}
/** Somebody, 15 tall, standing on (x, y). */
function body(p: Tube, x: number, y: number, o: Person = {}) {
	const { skin = 6, hair = 0, coat = 4, legs = 1, l = 0.3, r = 0.3, step = 1, lean = 0, bones = false } = o;
	const hx = x + lean;
	p.line(x - 1, y - 5, x - 1 - step, y, legs, bones ? 1 : 2);
	p.line(x + 1, y - 5, x + 1 + step, y, legs, bones ? 1 : 2);
	const arm = (s: number, a: number) => {
		const ex = hx + s * 2 + s * Math.sin(a) * 3.2;
		const ey = y - 10 + Math.cos(a) * 3.2;
		p.line(hx + s * 2, y - 10, ex, ey, coat);
		p.line(ex, ey, ex + s * Math.sin(a) * 2.4, ey + Math.cos(a) * 2.4, bones ? coat : skin);
	};
	arm(-1, l);
	arm(1, r);
	if (bones) {
		p.line(hx, y - 10, x, y - 5, coat);
		for (const k of [0, 2, 4]) p.rect(hx - 2, y - 10 + k, 5, 1, coat);
		p.art(['.777.', '77777', '70707', '77777', '.707.'], hx - 2, y - 16);
		return;
	}
	p.poly([hx - 2, y - 11, hx + 3, y - 11, x + 3, y - 4, x - 2, y - 4], coat);
	p.rect(hx - 2, y - 16, 5, 5, skin);
	p.rect(hx - 2, y - 16, 5, 1, hair);
	p.dot(hx - 1, y - 14, 0);
	p.dot(hx + 1, y - 14, 0);
	p.dot(hx, y - 12, 1);
}

/** Fire, standing on (x, y). */
function flames(p: Tube, x: number, y: number, w: number, h: number, t: number) {
	for (let k = 0; k < w; k++) {
		const u = (k + 0.5) / w;
		const tall = h * Math.sin(u * Math.PI) ** 0.5 * (0.45 + 0.75 * noise(k * 0.7, t * 6));
		for (let j = 0; j < tall; j++) p.dot(x - w / 2 + k + Math.sin(j * 0.6 + t * 9) * 0.6, y - j, j < tall * 0.45 ? 7 : j < tall * 0.8 ? 6 : 5);
	}
}
/** A bang. `k` 0 to 1. */
function burst(p: Tube, x: number, y: number, r: number, k: number) {
	if (k <= 0 || k >= 1) return;
	for (let n = 0; n < 12; n++) {
		const a = (n / 12) * 6.283 + 0.2;
		const q = r * (n & 1 ? 0.6 : 1);
		p.line(x + Math.cos(a) * q * k, y + Math.sin(a) * q * k, x + Math.cos(a) * q * Math.min(1, k * 2), y + Math.sin(a) * q * Math.min(1, k * 2), n % 3 ? 6 : 7);
	}
}
const between = (t: number, a: number, b: number) => t >= a && t < b;
const COW = ['7.7.........', '77777777771.', '07777117771.', '66777117777.', '6677777777..', '..7.7..7.7..', '..1.1..1.1..'];
/** Six eyes and two horns. You have met. */
const VISITOR = ['7..........7', '67........76', '.677....776.', '..33333333..', '.3333333333.', '377337733773', '307330733073', '.3333333333.', '..77.77.77..', '..70.07.70..', '...333333...', '....3003....', '.....33.....'];

export interface Show {
	len: number;
	draw(p: Tube, t: number, feed: Pix): void;
}

/** What you get between the programmes. Nobody turns the knob for these. */
export const FILLERS = ['bars', 'leader', 'heart', 'road'];

export const SHOWS: Record<string, Show> = {
	/** The wheel stops where it always stops. */
	wheel: {
		len: 8,
		draw(p, t) {
			p.fill((x, y) => ((Math.floor((Math.atan2(y - 14, x) / Math.PI) * 14) & 1) === 0 ? 2 : 3));
			p.rect(-23, 12, 46, 8, 1);
			const k = Math.min(1, t / 4.4);
			const a = (1 - (1 - k) ** 3) * 26 + 0.52;
			p.oval(-7, -2, 12.5, 12.5, 0);
			p.oval(-7, -2, 11.5, 11.5, (x, y) => {
				const q = Math.hypot(x + 6.5, y + 1.5);
				if (q < 2.4) return 7;
				const n = ((Math.floor(((Math.atan2(y + 1.5, x + 6.5) - a) / 6.2832) * 8) % 8) + 8) % 8;
				return [0, 6, 4, 5, 2, 6, 3, 5][n];
			});
			// The black one has a face on it.
			const s = a + 0.39;
			p.art(['777', '070', '777', '.7.'], -8 + Math.cos(s) * 7.5, -4 + Math.sin(s) * 7.5);
			p.poly([5, -4, 9, -6, 9, -1], 7);
			// A happy contestant, for now.
			const fall = Math.max(0, t - 5.1);
			if (fall > 0) p.rect(6, 12, 7, 8, 0);
			const y = 12 + fall * fall * 40 - (t < 4.4 ? Math.abs(Math.sin(t * 7)) * 3 : 0);
			if (y < 34) body(p, 9, y, { coat: 7, hair: 1, l: t < 4.6 ? 2.7 : 2.2, r: t < 4.6 ? 2.7 : 2.2 });
			if (fall > 0) p.rect(-23, 13, 29, 6, 1);
			// The host does not look down.
			body(p, 17, 12, { coat: 6, hair: 7, l: t > 5 ? 2.4 : 1.3, r: 0.4, legs: 6 });
			p.rect(14, -5, 6, 2, 7);
			if (t > 5.2) p.num('000', -13, -15, Math.floor(t * 5) & 1 ? 7 : 6);
		}
	},
	/** He is fine. Everything is fine. */
	news: {
		len: 8,
		draw(p, t) {
			p.fill((x, y) => (y & 3 ? 2 : 1));
			// Over his shoulder: tonight's top story.
			p.rect(6, -14, 15, 13, 6);
			p.rect(7, -13, 13, 11, 0);
			for (let k = 0; k < 6; k++) p.rect(7 + k * 2, -5 + ((k * 7) % 4) - 1, 2, 5, 3);
			const sx = 13 + Math.sin(t * 1.2) * 3;
			p.rect(sx - 3, -11, 7, 1, 5);
			p.rect(sx - 1, -12, 3, 1, 7);
			if (t % 1.4 < 0.5) p.line(sx, -10, sx, -5, 7);
			p.rect(7, -2, 13, 1, 6);
			// The man himself.
			const nod = Math.round(Math.sin(t * 2.4) * 0.6);
			p.poly([-16, 12, -13, 2, -3, 0, 4, 2, 7, 12], 1);
			p.poly([-7, 1, -1, 1, -4, 8], 7);
			p.rect(-5, 2, 2, 6, 4);
			p.rect(-9, -10 + nod, 10, 11, 6);
			p.rect(-10, -11 + nod, 12, 4, t > 5.4 ? 6 : 0);
			p.rect(-10, -8 + nod, 1, 4, 0);
			p.rect(1, -8 + nod, 1, 4, 0);
			for (const x of [-7, -2]) {
				p.rect(x, -5 + nod, 2, 2, t % 2.6 < 0.12 ? 5 : 0);
				p.rect(x, -7 + nod, 2, 1, 1);
			}
			p.rect(-5, -4 + nod, 1, 2, 4);
			const talk = hash(Math.floor(t * 9), 2);
			p.rect(-6, -1 + nod, 4, talk > 0.6 ? 2 : 1, 0);
			if (t > 1.6 && t < 5.4) flames(p, -4, -8 + nod, 12, Math.min(9, (t - 1.6) * 4), t);
			// Somebody off to the left has an extinguisher.
			if (t > 4.9 && t < 6) for (let k = 0; k < 60; k++) {
				const q = hash(k, Math.floor(t * 20));
				p.rect(-22 + q * 22, -9 + (hash(k, 3) - 0.5) * 13 * q, 2, 2, 7);
			}
			if (t > 5.4) for (const [x, y, r] of [[-9, -10, 4], [-4, -12, 4], [1, -10, 4], [-10, 1, 4], [3, 2, 3], [-4, 3, 3]]) p.oval(x, y + nod, r, r - 1, 7);
			// Desk, papers, and something running along the bottom.
			p.rect(-23, 8, 46, 12, 3);
			p.rect(-23, 8, 46, 1, 5);
			p.rect(-9, 7, 8, 1, 7);
			p.rect(-23, 11, 46, 4, 6);
			for (let x = -23; x < 23; x++) if (hash(Math.floor((x + t * 13) / 2), 4) > 0.42) p.rect(x, 12, 1, 2, 0);
		}
	},
	/** Some wind later. */
	weather: {
		len: 7.5,
		draw(p, t) {
			p.fill(3);
			p.oval(-3, 1, 19, 13, (x, y) => (noise(x * 0.16 + 5, y * 0.2) + 0.55 - Math.hypot(x / 19, y / 13) * 0.6 > 0.62 ? 5 : 3));
			// Sun, with an attitude.
			p.oval(-13, -7, 4, 4, 7);
			for (let k = 0; k < 8; k++) p.dot(-13 + Math.cos(k * 0.785 + t) * 6, -7 + Math.sin(k * 0.785 + t) * 6, 7);
			if (t > 5.2) p.art(['0000000', '.00.00.'], -16, -9);
			else p.art(['0.0', '...', '000'], -14, -9);
			// Rain, over one place only.
			p.oval(-1, -9, 5, 2.5, 7);
			p.oval(1, -11, 3, 2.5, 7);
			for (let k = 0; k < 6; k++) p.rect(-5 + k * 2, -6 + ((t * 12 + k * 5) % 7), 1, 2, 7);
			const storm = t - 2.6;
			const gx = lerp(-26, 34, clamp(storm / 3.8, 0, 1));
			const caught = gx > 7;
			const by = caught ? 13 - Math.min(26, (gx - 7) * 1.4) : 13;
			const bx = caught ? gx + Math.sin(t * 17) * 4 : 9;
			if (!caught) body(p, 9, 13, { coat: 1, hair: 0, legs: 0, l: 1.9 + Math.sin(t * 3) * 0.35, r: 0.3 });
			if (storm > 0 && gx < 33)
				for (let j = 0; j < 26; j++) {
					const w = 1.5 + (1 - j / 26) * 8;
					const cx = gx + Math.sin(j * 0.35 + t * 7) * 2;
					p.rect(cx - w, -12 + j, w * 2, 1, (x) => (Math.floor(x * 0.6 + j * 0.8 + t * 22) & 1 ? 7 : 2));
				}
			if (caught && by > -20) body(p, bx, by, { coat: 1, hair: 0, legs: 0, l: 2.8, r: 1.5, step: 3, lean: Math.sin(t * 17) });
			p.num(String(Math.round(lerp(21, 99, smooth(2.4, 5, t)))), 11, -14, 7);
		}
	},
	/** It was fresh this morning. */
	kitchen: {
		len: 8,
		draw(p, t) {
			p.fill((x, y) => ((x + 46) % 6 === 0 || (y + 46) % 6 === 0 ? 3 : 4));
			p.rect(11, -13, 9, 1, 1);
			for (const [x, h] of [[12, 6], [15, 4], [18, 7]]) p.rect(x, -12, 1, h, 1), p.rect(x - 1, -12 + h, 3, 2, 1);
			const gone = t > 5.1;
			const pull = smooth(4.4, 5.1, t);
			if (!gone) {
				// The chef, and his great pleasure in all this.
				const x = lerp(-9, 0, pull);
				const y = lerp(0, 4, pull) + Math.round(Math.sin(t * 5) * 0.5);
				p.poly([x - 6, 12, x - 5, y + 1, x + 5, y + 1, x + 6, 12], 7);
				p.rect(x - 4, y - 7, 8, 8, 6);
				p.rect(x - 3, y - 5, 1, 2, 0);
				p.rect(x + 1, y - 5, 1, 2, 0);
				p.art(t > 3 ? ['.000.', '.000.'] : ['0.0.0', '.000.'], x - 3, y - 2);
				if (t < 3.7) {
					p.rect(x - 4, y - 10, 8, 3, 7);
					p.oval(x - 3, y - 12, 3, 2.6, 7);
					p.oval(x + 2, y - 12, 3.4, 3, 7);
				}
				const stir = Math.sin(t * 6) * 2;
				if (t < 3) p.line(x + 5, y + 3, 5 + stir, 0, 6, 2), p.line(5 + stir, 0, 6 + stir, 6, 1);
			}
			// The pot has started on its own.
			p.rect(0, 1, 15, 11, 1);
			p.rect(0, 1, 15, 2, 5);
			p.rect(-2, 4, 2, 2, 1);
			p.rect(15, 4, 2, 2, 1);
			p.rect(2, 4, 1, 6, 3);
			for (let k = 0; k < 4; k++) if (hash(k, Math.floor(t * 5)) > 0.4) p.dot(2 + k * 3, -1 - hash(k, 7) * 3, 7);
			if (between(t, 2.6, 5.4)) {
				const up = smooth(2.6, 3.4, t) * (1 - smooth(4.9, 5.4, t));
				const reach = lerp(0, -14, smooth(3.2, 3.8, t));
				let [x, y] = [8, 2];
				for (let k = 0; k < 24 * up; k++) {
					const q = k / 24;
					x = 8 + reach * q * q + Math.sin(q * 7 + t * 6) * 2;
					y = 1 - k * 0.62 + (reach ? q * q * 5 : 0);
					p.oval(x, y, 2.4 - q * 1.5, 2.2 - q * 1.2, 0);
					p.dot(x, y, 2);
					if (k % 4 === 0) p.dot(x + 1, y, 6);
				}
				if (t > 3.7) p.rect(x - 3, y - 4, 7, 4, 7), p.oval(x, y - 5, 4, 2.6, 7);
			}
			if (gone) {
				// Two shoes, waving.
				const w = Math.sin(t * 13) * 2 * (1 - smooth(6.4, 7.4, t));
				const d = smooth(6.8, 7.8, t) * 12;
				p.line(5, 1, 4 + w, -6 + d, 1, 2);
				p.line(9, 1, 10 - w, -6 + d, 1, 2);
				p.rect(1 + w, -7 + d, 5, 2, 0);
				p.rect(9 - w, -7 + d, 5, 2, 0);
				p.rect(0, 1, 15, 6, (_, y) => (y < 3 ? 5 : 1));
			}
			p.rect(-23, 12, 46, 8, 6);
			p.rect(-23, 13, 46, 1, 3);
			p.art(['.55.', '5555', '.55.'], -19, 9);
		}
	},
	/** High noon. One of them is not even a person. */
	western: {
		len: 9,
		draw(p, t) {
			if (between(t, 1.8, 4.6)) {
				// Eyes. Always the eyes.
				const other = t > 3.2;
				p.fill(other ? 4 : 5);
				const w = Math.sin(t * 23) > 0.93 ? 1 : 0;
				if (other) {
					for (let x = -22; x < 23; x += 5) p.rect(x, -18, 1, 36, 3);
					for (let k = 0; k < 26; k++) p.dot(-20 + hash(k, 1) * 40, -15 + hash(k, 2) * 30, 7);
				} else for (let k = 0; k < 14; k++) p.rect(-20 + hash(k, 1) * 40, 7 + hash(k, 2) * 9, 1, 1, 3);
				p.rect(-23, -18, 46, 8, 0);
				p.rect(-23, -10, 46, 2, 1);
				for (const x of [-9, 9]) {
					p.poly([x - 7, -3 + (x < 0 ? -1 : 2), x + 7, -3 + (x < 0 ? 2 : -1), x + 7, 0, x - 7, 0], other ? 1 : 0);
					p.rect(x - 6, 0, 12, 3 - w, 7);
					p.rect(x - 1 + Math.round(Math.sin(t * 2) * 2), 0, 3, 3 - w, 0);
					p.rect(x - 6, 3 - w, 12, 1, other ? 2 : 3);
				}
				return;
			}
			p.fill((x, y) => (y > 4 ? 5 : Math.hypot(x, y + 4) < 10 ? 7 : y > -4 ? 6 : 5));
			p.poly([-23, 5, -23, -3, -15, -3, -13, 5], 4);
			p.poly([11, 5, 13, -6, 23, -6, 23, 5], 4);
			p.rect(-23, 5, 46, 1, 3);
			// Something always rolls past.
			const wx = -26 + t * 9;
			p.oval(wx, 9 - Math.abs(Math.sin(t * 4)) * 3, 2.6, 2.6, (x, y) => ((x * 3 + y * 5 + Math.floor(t * 8)) & 3 ? 3 : 1));
			const bang = t > 5.4;
			const hat = (x: number, y: number) => (p.rect(x - 4, y, 9, 1, 0), p.rect(x - 2, y - 3, 5, 3, 0));
			body(p, -13, 14, { coat: 0, legs: 0, skin: 1, hair: 0, l: 0.5, r: bang ? 1.57 : 0.7, step: 2 });
			hat(-13, -3);
			// The other fellow.
			p.rect(12, -1, 4, 15, 1);
			p.rect(8, 4, 4, 2, 1);
			p.rect(8, 0, 2, 5, 1);
			p.rect(16, 6, 4, 2, 1);
			p.rect(18, 3, 2, 4, 1);
			hat(13, -2);
			if (bang) {
				// Out come the guns. Out of the guns come the flowers.
				p.rect(-7, 3, 4, 2, 0);
				p.rect(4, 4, 4, 2, 0);
				const k = smooth(5.5, 5.8, t);
				p.line(-3, 3, -3 + 4 * k, 3 - k, 3);
				p.line(4, 4, 4 - 3 * k, 4 - k, 3);
				if (k > 0.9) p.art(['.7.', '767', '.7.'], 0, 0), p.art(['.7.', '737', '.7.'], -1, 4);
				if (t < 5.7) p.fill(7);
			}
		}
	},
	/** An airborne division, in the widest sense. */
	war: {
		len: 8,
		draw(p, t) {
			p.fill((x, y) => (Math.hypot(x + 3, y - 4) < 12 && (y < 1 || (y + Math.floor(Math.sin(t + y) * 0.6)) % 3) ? 5 : y > 2 ? 3 : y > -8 ? 2 : 1));
			if (t < 6) for (let k = 0; k < 3; k++) {
				const x = t * 13 - 12 - k * 13;
				const y = -9 + k * 4 + Math.sin(t * 2 + k) * 1.2;
				const s = Math.floor(t * 18 + k) & 1;
				p.rect(x - (s ? 7 : 4), y - 3, s ? 14 : 8, 1, 0);
				p.rect(x, y - 2, 1, 1, 0);
				p.rect(x - 1, y - 1, 6, 3, 0);
				p.rect(x - 7, y - 1, 6, 1, 0);
				p.rect(x - 8, y - 3, 1, 3, 0);
				p.rect(x, y + 3, 6, 1, 0);
			}
			// Here they come.
			for (let k = 0; k < 4; k++) {
				const a = t - 2 - k * 0.8;
				if (a < 0) continue;
				const x = -13 + ((k * 13) % 29) + Math.sin(a * 2 + k) * 2.5;
				const y = -20 + a * 7;
				if (y > 12) continue;
				p.oval(x, y - 4, 6, 4, (_, j) => (j > y - 4 ? -1 : Math.floor((x + 60) / 2) & 1 ? 6 : 4));
				p.line(x - 5, y - 4, x - 2, y + 1, 4);
				p.line(x + 5, y - 4, x + 3, y + 1, 4);
				p.art(COW, x - 6, y + 1);
			}
			// Trees, and somebody's helmet, watching.
			p.rect(-23, 11, 46, 9, 0);
			for (let k = 0; k < 9; k++) p.oval(-21 + k * 5.4, 11, 3, 1.5 + hash(k, 3) * 2.4, 0);
			for (const [x, y] of [[-18, 2], [18, 0]]) {
				p.line(x, 12, x + 1, y, 0);
				for (let k = 0; k < 5; k++) p.line(x + 1, y, x + 1 + (k - 2) * 3, y + 1 + Math.abs(k - 2) * 1.4 - (k === 2 ? 3 : 0), 0);
			}
			const look = t > 2.8 ? -1 : 0;
			p.rect(-3, 9 + look, 8, 3, 2);
			p.rect(-4, 11 + look, 10, 1, 1);
			p.rect(-1, 12 + look, 1, 1, 7);
			p.rect(2, 12 + look, 1, 1, 7);
		}
	},
	/** Hang time. */
	hoops: {
		len: 8,
		draw(p, t) {
			const up = t < 2 ? 0 : (t - 2) ** 1.7 * 15;
			const high = Math.min(up, 118);
			// The camera does what it can.
			p.fill((x, y) => {
				const h = high - y;
				if (h < 12) return 5;
				if (h < 40) return (x & 7) === 0 ? 2 : hash(x >> 1, Math.floor((y - high) / 2)) > 0.55 ? 4 : 3;
				return h < 62 ? 3 : h < 80 ? 2 : h < 92 ? 1 : hash(x, Math.floor(y - high)) > 0.97 ? 7 : 0;
			});
			const at = (h: number) => high - h;
			p.rect(-23, at(0) + 11, 46, 1, 6);
			// Hoop. He is past it before you know.
			p.rect(12, at(24), 7, 8, 7);
			p.rect(14, at(22), 3, 3, 2);
			p.rect(6, at(16), 7, 1, 6);
			for (let k = 0; k < 3; k++) p.line(7 + k * 2, at(15), 8 + k, at(11), 7);
			p.rect(16, at(16), 2, 30, 1);
			for (const [x, h] of [[-13, 62], [9, 70]]) p.oval(x, at(h), 6, 2.4, 7), p.oval(x + 3, at(h + 2), 4, 2.4, 7);
			// There is another hoop, for those who get this far.
			p.oval(6, at(105), 15, 12, (x, y) => (Math.hypot(x - 1, y - at(107)) < 3 || Math.hypot(x - 13, y - at(111)) < 2 ? 5 : 7));
			const land = smooth(5.4, 5.9, t);
			const run = Math.min(t, 2);
			const x = lerp(lerp(-26, -5, run / 2), 3, land);
			const y = 2;
			body(p, x, t < 2 ? 11 : lerp(4, y, land), { coat: high > 80 ? 6 : 1, legs: high > 80 ? 4 : 1, skin: 5, hair: 0, l: t < 2 ? Math.sin(t * 16) : 1.2, r: t > 1.8 && land < 0.9 ? 2.9 : 0.5, step: t < 2 ? Math.sin(t * 16) * 3 : land > 0.9 ? 1 : 4 });
			if (land < 0.5) p.oval(x + 5, (t < 2 ? 5 - Math.abs(Math.sin(t * 8)) * 5 + 5 : lerp(4, y, land) - 17), 2.6, 2.6, 6);
			if (land > 0.9) {
				p.line(10, y, 10, y - 11, 5);
				p.rect(11, y - 11, 7, 4, Math.floor(t * 4) & 1 ? 6 : 5);
			}
		}
	},
	/** They have been through this before. */
	bowling: {
		len: 7.5,
		draw(p, t) {
			p.fill((x, y) => {
				if (y < -2) return y < -9 ? 2 : (x + 46) % 9 < 1 ? 1 : 3;
				const w = 7 + (y + 2) * 1.1;
				return Math.abs(x) < w ? (Math.floor((x / w) * 4 + 8) & 1 ? 6 : 5) : Math.abs(x) < w + 3 ? 1 : 2;
			});
			const k = clamp(t / 2.3, 0, 1);
			const by = lerp(15, -1, k ** 0.6);
			const br = lerp(7, 2, k ** 0.6);
			const flee = smooth(1.7, 2.6, t);
			const home = smooth(4.2, 5.4, t);
			const pins = [[-6, -6], [-2, -6], [2, -6], [6, -6], [-4, -4], [0, -4], [4, -4], [-2, -2], [2, -2], [0, 0]];
			pins.forEach(([x, y0], n) => {
				const y = y0 + 4;
				const s = n & 1 ? 1 : -1;
				const away = flee * (1 - home);
				const px = x + s * away * (24 + n);
				const run = away > 0.02 && away < 0.98;
				const py = y - (run ? Math.abs(Math.sin(t * 20 + n)) * 2 : 0);
				if (run) {
					const f = Math.sin(t * 26 + n) * 2;
					p.line(px, py + 1, px - f, py + 3, 1);
					p.line(px + 1, py + 1, px + 1 + f, py + 3, 1);
				}
				p.rect(px - 1, py - 7, 2, 3, 7);
				p.rect(px - 1, py - 5, 2, 1, 1);
				p.rect(px - 1, py - 4, 3, 5, 7);
				p.rect(px + 1, py - 4, 1, 5, 6);
				if (t > 1.2) p.dot(px - 1 + (s > 0 ? 1 : 0), py - 6, 0);
			});
			if (k < 1) {
				p.oval(0, by, br, br, 0);
				p.oval(-br * 0.35, by - br * 0.35, br * 0.3, br * 0.3, 4);
				for (let q = 0; q < 3; q++) p.dot(Math.sin(t * 9 + q) * br * 0.4, by + Math.cos(t * 9 + q) * br * 0.4, 6);
			}
			// Nil. It is always nil.
			p.rect(-6, -16, 13, 7, 0);
			p.num(t > 2.6 ? '000' : '---', -5, -15, Math.floor(t * 4) & 1 && t > 2.6 ? 7 : 5);
		}
	},
	/** He is having a wonderful time, wherever this is. */
	travel: {
		len: 9.5,
		draw(p, t) {
			const n = Math.min(3, Math.floor(t / 1.9));
			const blow = Math.max(0, t - 6.2);
			if (n === 0) {
				p.fill((_, y) => (y > 4 ? 5 : 6));
				p.poly([-2, 5, 9, -11, 21, 5], 4);
				p.poly([9, -11, 21, 5, 14, 5], 3);
				p.poly([-20, 5, -12, -5, -4, 5], 4);
			} else if (n === 1) {
				p.fill((_, y) => (y > 6 ? 3 : 4));
				p.poly([3, 7, 9, -15, 10, -15, 16, 7, 12, 7, 9.5, -2, 7, 7], 0);
				p.rect(5, 0, 9, 1, 0);
				p.rect(7, -6, 5, 1, 0);
			} else if (n === 2) {
				p.fill((x, y) => (y > 6 ? 6 : y > 0 ? (((x + Math.floor(t * 5)) >> 1) + y) & 3 ? 3 : 7 : 4));
				p.oval(-13, -9, 4, 4, 7);
				p.line(13, 7, 11, -7, 1, 2);
				for (let k = 0; k < 6; k++) p.line(11, -7, 11 + (k - 2.5) * 4, -7 + Math.abs(k - 2.5) * 2 - 2, 2);
			} else {
				p.fill((x, y) => (y > 6 ? 2 : blow > 0 ? (noise(x * 0.2, y * 0.2 + t * 2) > 0.5 ? 1 : 2) : 3));
				p.poly([-3, 7, 6, -8, 13, -8, 22, 7], 1);
				p.rect(6, -8, 7, 1, 6);
				if (blow > 0) {
					flames(p, 9.5, -8, 9, 9 + Math.sin(t * 9) * 2, t);
					for (let k = 0; k < 16; k++) {
						const q = (t * 0.8 + hash(k, 1)) % 1;
						p.rect(9 + (hash(k, 2) - 0.5) * 46 * q, -10 - Math.sin(q * 3.1) * 9 + q * q * 22, 2, 2, 6);
					}
					for (let j = 0; j < 14; j++) p.rect(9 + Math.sin(j * 0.7) * 2, -7 + j, 3, 1, (j + Math.floor(t * 8)) & 1 ? 7 : 6);
				}
			}
			// Same shirt, same wave. By the end it is mostly ash.
			const ash = blow > 1.2;
			body(p, -8, 14, { coat: ash ? 2 : 7, legs: ash ? 1 : 3, skin: ash ? 3 : 6, hair: 0, r: 2.5 + Math.sin(t * 9) * 0.35, l: 0.5 });
			if (!ash) for (const [x, y] of [[-9, 5], [-7, 7], [-10, 8]]) p.dot(x, y, 3);
			p.rect(-12, -3, 9, 1, ash ? 1 : 7);
			p.rect(-10, -5, 5, 2, ash ? 1 : 7);
			p.rect(-9, 9, 3, 2, 0);
			p.rect(-23, 14, 46, 6, 1);
		}
	},
	/** Feel the burn. One, two. */
	aerobics: {
		len: 7,
		draw(p, t) {
			const beat = t * 1.9;
			const k = Math.abs(Math.sin(beat * Math.PI));
			p.fill((x, y) => (y > 9 ? (((x + 46) >> 3) + (y >> 1) + Math.floor(beat)) & 1 ? 3 : 2 : Math.abs(x + Math.sin(y * 0.4 + t * 3) * 2) % 11 < 3 ? 6 : 5));
			const up = Math.round(k * 4);
			// Every fourth one, the back row gives out.
			const q = t % 7;
			const loose = smooth(3.6, 3.9, q) * (1 - smooth(5, 5.5, q));
			for (const s of [-1, 1]) {
				if (loose < 0.05) body(p, s * 13, 11 - up, { bones: true, coat: 7, legs: 7, l: 0.4 + k * 2.4, r: 0.4 + k * 2.4, step: 1 + k * 3 });
				else
					for (let n = 0; n < 9; n++) p.rect(s * 13 + (hash(n, 1) - 0.5) * 12 * loose, lerp(-2 + n, 9 + hash(n, 3) * 2, loose), n % 2 ? 4 : 2, 1, 7);
				if (loose >= 0.05) p.art(['.777.', '77777', '70707', '77777', '.707.'], s * 13 - 2, lerp(-5, 6, loose));
			}
			body(p, 0, 13 - up, { coat: 1, legs: 3, hair: 0, l: 0.4 + k * 2.4, r: 0.4 + k * 2.4, step: 1 + k * 4 });
			p.rect(-3, -5 - up, 7, 3, 0);
			p.rect(-2, -2 - up, 5, 1, 7);
			p.rect(-1, 5 - up, 3, 1, 7);
		}
	},
	/** But wait. */
	knife: {
		len: 8,
		draw(p, t) {
			p.fill((x, y) => ((Math.floor((Math.atan2(y + 3, x - 6) / Math.PI) * 9 + t * 1.5) & 1) === 0 ? 4 : 5));
			const n = Math.min(3, Math.floor(t / 1.8));
			const a = t - n * 1.8;
			const chop = a > 0.9;
			const gap = chop ? Math.min(5, (a - 0.9) * 16) : 0;
			// Tomato. Shoe. Television. Table.
			const half = (s: number) => {
				const o = s * gap;
				const keep = (fn: (x: number, y: number) => number) => (x: number, y: number) => (s < 0 ? x - o < 0 : x - o >= 0) ? fn(x - o, y) : -1;
				if (n === 0) p.oval(o, 5, 6, 5, keep((x, y) => (Math.abs(x) < 1 && chop ? 7 : y < 2 ? 3 : 6)));
				else if (n === 1) p.rect(o - 9, 0, 19, 10, keep((x, y) => (y > 7 ? 7 : x < -2 || y > 3 ? (x === 0 && chop ? 7 : 1) : -1)));
				else if (n === 2) p.rect(o - 9, -4, 18, 14, keep((x, y) => (x < -8 || x > 7 || y < -3 || y > 8 ? 0 : x > 4 ? 2 : hash(x + Math.floor(t * 15), y) > 0.5 ? 7 : 3)));
			};
			const split = n === 3 && chop;
			for (const s of [-1, 1]) {
				const drop = split ? Math.min(9, (a - 0.9) ** 2 * 60) : 0;
				p.poly(s < 0 ? [-23, 10, 0, 10 + drop, 0, 14 + drop, -23, 14] : [0, 10 + drop, 23, 10, 23, 14, 0, 14 + drop], 2);
			}
			half(-1);
			half(1);
			p.rect(-23, split ? 19 : 14, 46, 6, 1);
			// The blade.
			const y = chop ? lerp(2, -4, smooth(1.2, 1.7, a)) : lerp(-7, -10, smooth(0.3, 0.8, a));
			p.poly([-4, y - 5, 14, y - 5, 14, y, -1, y + 1], 7);
			p.rect(-3, y - 5, 17, 1, 6);
			p.rect(13, y - 5, 8, 3, 0);
			p.rect(18, y - 6, 6, 5, 6);
			if (chop && a < 1.05) burst(p, 0, 3, 14, 0.5);
			// Every time they ask, it is cheaper.
			p.oval(-13, -9, 8, 6, Math.floor(t * 6) & 1 ? 7 : 6);
			p.num(['99', '49', '19', '1'][n], n === 3 ? -14 : -16, -11, 0);
		}
	},
	/** Observe the gazelle. */
	nature: {
		len: 9,
		draw(p, t) {
			p.fill((x, y) => (y > 5 ? 5 : Math.hypot(x - 8, y + 6) < 6 ? 7 : 6));
			p.line(-15, 6, -14, -4, 1, 2);
			p.oval(-13, -6, 9, 2.4, 2);
			p.oval(-10, -8, 6, 1.6, 2);
			const scared = smooth(5.6, 7.6, t);
			// Supper stands up. Supper has been training.
			const stand = smooth(3.4, 4.4, t);
			if (stand < 0.5) {
				p.rect(6, 2, 9, 4, 3);
				p.rect(7, 5, 8, 1, 7);
				for (const x of [6, 8, 12, 14]) p.rect(x, 6, 1, 5, 3);
				const up = t > 2.7;
				p.line(6, 3, up ? 3 : 2, up ? -3 : 7, 3, 2);
				p.rect(up ? 0 : -1, up ? -5 : 7, 5, 3, 3);
				p.line(up ? 4 : 2, up ? -5 : 6, up ? 6 : 5, up ? -10 : 3, 0);
				p.dot(up ? 1 : 0, up ? -4 : 8, 0);
			} else {
				const jab = Math.floor(t * 5) & 1;
				const x = 7 - stand;
				p.poly([x - 1, 0, x + 6, 0, x + 5, 6, x, 6], 3);
				p.rect(x + 1, 0, 2, 5, 7);
				p.line(x + 1, 6, x - 1, 11, 3, 2);
				p.line(x + 4, 6, x + 6, 11, 3, 2);
				p.rect(x + 1, -5, 3, 5, 3);
				p.rect(x - 2, -8, 6, 4, 3);
				p.rect(x - 1, -7, 2, 1, 0);
				p.line(x + 2, -8, x + 1, -13, 0);
				p.line(x + 3, -8, x + 5, -13, 0);
				p.line(x, 1, x - (jab ? 6 : 3), jab ? -1 : 0, 3, 2);
				p.line(x, 2, x - (jab ? 2 : 6), jab ? 3 : 1, 3, 2);
				p.oval(x - (jab ? 7 : 4), jab ? -1 : 0, 2.4, 2.2, 0);
				p.oval(x - (jab ? 3 : 7), jab ? 4 : 1, 2.4, 2.2, 0);
			}
			// The lion had other plans for the evening.
			const crawl = lerp(-24, -12, smooth(0, 3.2, t));
			const lx = lerp(crawl, -40, scared ** 1.6);
			const flip = t > 5.5;
			const by = 7 + (flip ? -Math.abs(Math.sin(t * 14)) * 3 : 0);
			p.rect(lx - 6, by - 1, 12, 4, 4);
			for (const k of [-5, -2, 2, 5]) p.line(lx + k, by + 3, lx + k + (flip ? Math.sin(t * 18 + k) * 3 : 0), by + 5, 4);
			const hx = lx + (flip ? -7 : 7);
			p.oval(hx, by - 2, 5, 5, 1);
			p.oval(hx + (flip ? -1 : 1), by - 2, 3, 3, 6);
			p.dot(hx + (flip ? -2 : 0), by - 3, 0);
			p.dot(hx + (flip ? 0 : 2), by - 3, 0);
			p.rect(hx + (flip ? -2 : 0), by - 1, 3, t > 4.4 ? 2 : 1, 0);
			p.line(lx - (flip ? -6 : 6), by, lx - (flip ? -10 : 10), by - 4, 4);
			for (let x = -23; x < 23; x++) if (hash(x, 5) > 0.35) p.line(x, 17, x + Math.sin(t * 2 + x) * 0.8, 11 - hash(x, 6) * 4, hash(x, 7) > 0.5 ? 4 : 3);
		}
	},
	/** She has something to tell him. */
	soap: {
		len: 8.5,
		draw(p, t) {
			const reveal = t > 4.6;
			const zoom = reveal && t < 6.4 ? Math.floor((t - 4.6) * 3) : 0;
			p.fill((x, y) => (reveal && t < 4.8 ? 7 : Math.hypot(x / 23, y / 18) > 0.92 ? 2 : (x * 5 + y * 3) % 11 === 0 ? 5 : 4));
			if (reveal && t < 4.75) return;
			const near = smooth(0.8, 4, t) * 5;
			const back = reveal ? 4 : 0;
			// Him: all jaw.
			const hx = -17 + near - back;
			p.rect(hx - 1, -9, 10, 14, 6);
			p.rect(hx + 9, -3, 2, 3, 6);
			p.rect(hx + 7, 1, 4, 5, 6);
			p.poly([hx - 4, -13, hx + 8, -13, hx + 10, -9, hx + 1, -8, hx, 2, hx - 4, 2], 0);
			p.rect(hx + 5, reveal ? -6 : -5, 3, reveal ? 4 : 1, reveal ? 7 : 0);
			if (reveal) p.rect(hx + 6, -5, 2, 2, 0);
			p.rect(hx + 4, -8 - (reveal ? 1 : 0), 5, 1, 0);
			p.rect(hx + 8, 3, 3, reveal ? 3 : 1, 1);
			p.poly([hx - 9, 18, hx - 7, 7, hx + 9, 6, hx + 12, 18], 1);
			// Her. Ish.
			const wx = 7 - near + back;
			p.poly([wx - 1, 18, wx + 1, 8, wx + 13, 7, wx + 16, 18], 7);
			if (!reveal) {
				p.poly([wx + 1, -13, wx + 12, -13, wx + 17, -4, wx + 17, 10, wx + 10, 11, wx + 8, -6, wx + 1, -7], 1);
				p.rect(wx + 1, -8, 9, 14, 7);
				p.rect(wx - 1, -3, 2, 3, 7);
				p.rect(wx + 2, -5, 3, 1, 0);
				p.rect(wx + 1, 2, 2, 2, 3);
				if (t > 2) p.rect(wx + 3, -3 + ((t * 5) % 6), 1, 2, 5);
			} else {
				// The hair was not hers either.
				p.art(VISITOR, wx - 1, -9 + Math.round(Math.sin(t * 3) * 0.7));
				const f = (t - 4.7) * 16;
				p.poly([wx + 1, -13 - f, wx + 12, -13 - f, wx + 16, -5 - f, wx + 10, -7 - f, wx + 1, -7 - f], 1);
			}
			if (t % 0.8 < 0.4 && !reveal) p.art(['7.7', '777', '.7.'], -1, -14);
			if (zoom) for (let k = 0; k < 10; k++) p.line(Math.cos(k * 0.63) * 30, Math.sin(k * 0.63) * 24, Math.cos(k * 0.63) * (19 - zoom), Math.sin(k * 0.63) * (15 - zoom), 7);
		}
	},
	/** Two masters. One sword. A pause. */
	kungfu: {
		len: 8,
		draw(p, t) {
			p.fill((x, y) => (Math.hypot(x, y + 1) < 13 ? 7 : y > 9 ? 3 : y & 1 ? 5 : 6));
			p.poly([-23, 10, -17, 3, -10, 10], 4);
			p.poly([9, 10, 16, 1, 23, 10], 4);
			p.rect(-23, 11, 46, 9, 0);
			for (let k = 0; k < 6; k++) p.line(20 - k * 0.6, 12 - k * 5, 19 - k * 0.6, 8 - k * 5, 1), p.line(20 - k * 0.6, 8 - k * 5, 14 - k, 6 - k * 5, 1);
			const leap = clamp((t - 1.2) / 1.5, 0, 1);
			const hit = between(t, 1.9, 2.05);
			const x = lerp(-15, 13, leap);
			const y = 11 - Math.sin(leap * Math.PI) * 15;
			const air = leap > 0 && leap < 1;
			const cut = Math.max(0, t - 5);
			const him = (px: number, py: number, s: number, slice = 0) => {
				const q = { coat: 0, legs: 0, skin: 0, hair: 0 };
				if (!slice) body(p, px, py, { ...q, l: air ? 1.4 : s > 0 ? 0.8 : 1.6, r: air ? 1.7 : s > 0 ? 1.6 : 0.8, step: air ? 5 : 3, lean: air ? s * 2 : 0 });
				p.line(px - s * 2, py - 14, px - s * (air ? 9 : 6), py - 14 + Math.sin(t * 8) * 1.5, 0);
			};
			him(x, y, 1);
			p.line(x + 4, y - 9, x + 12, y - (air ? 12 : 4), air ? 7 : 1);
			if (cut <= 0) him(-x + 1, 11 - Math.sin(leap * Math.PI) * 13, -1);
			else {
				// It takes a moment to arrive.
				const f = cut * 5;
				const px = -x + 1;
				p.rect(px - 2, 7, 2, 4, 0);
				p.rect(px + 2, 7, 2, 4, 0);
				p.rect(px - 2, 4, 6, 4, 0);
				p.rect(px - 2 + Math.min(7, f), Math.min(8, -5 + f * f * 0.35), 5, 9 - Math.min(6, f), 0);
				if (cut < 0.12) p.fill(7);
			}
			if (hit) burst(p, 0, -4, 16, 0.6);
			// A petal. There is always a petal.
			for (let k = 0; k < 4; k++) p.rect(((k * 13 + t * 6) % 46) - 23, ((k * 9 + t * 5) % 30) - 16, 2, 1, 2);
		}
	},
	/** It only wanted the remote. */
	crypt: {
		len: 8.5,
		draw(p, t) {
			const off = t - 6.3;
			if (off > 0) {
				// Click.
				p.fill(0);
				const k = smooth(0, 0.3, off);
				if (off < 0.35) p.rect(-23 * (1 - k * 0.9), -Math.max(1, 14 * (1 - k * 3)), 46 * (1 - k * 0.9), Math.max(1, 28 * (1 - k * 3)), 7);
				else if (off < 1.2) p.rect(-1, 0, 2, 1, off < 0.8 ? 7 : 4);
				return;
			}
			const flash = between(t, 1.7, 1.8) || between(t, 1.95, 2.05) || between(t, 4.4, 4.5);
			p.fill((x, y) => (flash ? 6 : Math.hypot(x - 11, y + 9) < 5.5 ? 7 : Math.hypot(x - 11, y + 9) < 7.5 ? 3 : noise(x * 0.12 + t * 0.4, y * 0.3) > 0.62 ? 2 : 1));
			// Somebody's house, on somebody's hill.
			p.poly([-23, 6, -16, 0, -8, 3, 0, 7], 0);
			p.rect(-18, -9, 5, 10, 0);
			p.poly([-19, -9, -15.5, -15, -12, -9], 0);
			p.rect(-12, -4, 4, 7, 0);
			p.dot(-16, -6, hash(Math.floor(t * 3), 1) > 0.3 ? 6 : 0);
			if (flash) p.line(2, -18, -1, -11, 7), p.line(-1, -11, 3, -9, 7), p.line(3, -9, 0, 0, 7);
			p.rect(-23, 7, 46, 12, 0);
			for (let x = -23; x < 23; x += 3) p.line(x, 7, x + 1, 5, 0);
			// Stones.
			p.poly([5, 9, 5, -1, 8, -4, 13, -4, 16, -1, 16, 9], 3);
			p.rect(6, -1, 1, 10, 5);
			p.rect(10, -2, 1, 6, 1);
			p.rect(8, 0, 5, 1, 1);
			p.poly([-19, 11, -20, 4, -14, 3, -13, 11], 2);
			// Up it comes.
			const up = smooth(2.2, 3, t);
			const hold = t > 4.2;
			const hx = -3 + Math.sin(t * 2.4) * (hold ? 0 : 2);
			const hy = 12 - up * 12;
			if (up > 0) {
				p.line(-3, 13, hx, hy + 4, 5, 4);
				p.line(-3, 13, hx, hy + 4, 7);
				p.rect(hx - 1, hy, 6, 5, 6);
				if (!hold) for (let k = 0; k < 4; k++) p.line(hx - 1 + k * 1.8, hy, hx - 2 + k * 2.2 + Math.sin(t * 7 + k) * 1.2, hy - 5 + Math.abs(k - 1.5), 6);
				else {
					p.rect(hx - 1, hy - 8, 5, 11, 1);
					p.rect(hx - 1, hy - 8, 5, 1, 4);
					for (let k = 0; k < 6; k++) p.dot(hx + (k % 2) * 2, hy - 4 + (k >> 1) * 2, 7);
					p.dot(hx + 1, hy - 7, t > 5.8 ? 7 : 3);
					for (let k = 0; k < 3; k++) p.rect(hx + 2, hy + k * 2, 4, 1, 7);
				}
			}
			p.oval(-1, 13, 7, 2.4, 1);
			for (let k = 0; k < 6; k++) if (up > 0 && up < 1) p.dot(-6 + k * 2, 9 - hash(k, Math.floor(t * 12)) * 6, 4);
		}
	},
	/** Suspect is clean. */
	cops: {
		len: 7,
		draw(p, t) {
			const go = t * 46;
			p.fill((x, y) => (y > 6 ? 1 : y < -12 ? 0 : 0));
			for (let k = 0; k < 9; k++) {
				const x = ((((k * 13 - go * 0.5) % 78) + 78) % 78) - 30;
				const h = 9 + hash(k, 1) * 12;
				p.rect(x, 5 - h, 11, h, 2);
				for (let q = 0; q < 8; q++) if (hash(k, q + 4) > 0.4) p.rect(x + 2 + (q % 3) * 3, 7 - h + Math.floor(q / 3) * 4, 2, 2, 6);
			}
			p.rect(-23, 5, 46, 1, 4);
			for (let k = 0; k < 5; k++) p.rect((((k * 12 - go * 1.4) % 60) + 60) % 60 - 30, 14, 6, 1, 6);
			// A ramp, for no reason.
			const rx = 40 - (t - 3.2) * 46;
			if (rx > -40 && rx < 40) p.poly([rx - 7, 12, rx + 7, 12, rx + 7, 6], 5);
			const jump = clamp((t - 3.75) / 1.5, 0, 1);
			const hop = Math.sin(jump * Math.PI) * 12;
			const chase = clamp((t - 4.35) / 1.5, 0, 1);
			const hop2 = Math.sin(chase * Math.PI) * 9;
			// A bath, two taps, one bather, and a duck.
			const x = 10 + Math.sin(t * 1.3) * 2;
			const y = 9 - hop + (hop ? 0 : Math.sin(t * 21) * 0.6);
			p.rect(x - 8, y - 5, 17, 5, 7);
			p.rect(x - 9, y - 6, 19, 1, 6);
			p.rect(x - 6, y, 13, 1, 5);
			for (const q of [-5, 5]) p.oval(x + q, y + 2, 2, 2, 5);
			p.rect(x - 4, y - 11, 5, 5, 6);
			p.rect(x - 5, y - 13, 7, 2, 7);
			p.rect(x - 1, y - 10, 1, 1, 0);
			p.rect(x + 1, y - 9, 6, 1, 6);
			p.art(['.55', '55.', '555'], x + 4, y - 9);
			for (let k = 0; k < 6; k++) p.oval(x - 9 - ((t * 24 + k * 5) % 22), y - 7 - hash(k, 2) * 5, 1.4, 1.4, 7);
			// In pursuit.
			const px = -13 + Math.sin(t * 1.7) * 2;
			const py = 10 - hop2;
			p.rect(px - 9, py - 4, 18, 4, 7);
			p.rect(px - 9, py - 2, 18, 2, 0);
			p.poly([px - 6, py - 4, px - 3, py - 8, px + 3, py - 8, px + 6, py - 4], 7);
			p.rect(px - 3, py - 7, 6, 3, 2);
			const s = Math.floor(t * 9) & 1;
			p.rect(px - 3, py - 10, 3, 2, s ? 7 : 3);
			p.rect(px, py - 10, 3, 2, s ? 3 : 7);
			for (const q of [-5, 5]) p.oval(px + q, py + 1, 2.4, 2.4, 3);
			for (let k = 0; k < 5; k++) if (s) p.dot(px + (k - 2) * 3, py - 13 - (k & 1), 6);
		}
	},
	/** The solo is in its ninth minute. */
	metal: {
		len: 7,
		draw(p, t) {
			const beat = Math.floor(t * 4);
			const grow = smooth(2.5, 6.4, t);
			p.fill((x, y) => {
				for (let k = 0; k < 4; k++) {
					const a = Math.sin(t * 1.7 + k * 1.9) * 0.7;
					if (Math.abs(x - (k * 12 - 18) - (y + 18) * a) < 1.5 + (y + 18) * 0.09) return (beat + k) & 1 ? 3 : 2;
				}
				return 0;
			});
			for (const x of [-18, 16]) {
				p.rect(x - 4, 0, 10, 13, 1);
				p.oval(x + 1, 4, 3, 3, 3);
				p.oval(x + 1, 10, 3, 3, 3);
			}
			flames(p, -10, 14, 7, 9 + (beat & 1) * 4, t);
			flames(p, 11, 14, 7, 9 + ((beat + 1) & 1) * 4, t + 3);
			const bang = Math.sin(t * 12.5);
			const lean = Math.round(bang * 2);
			// Hair first, then the man.
			for (let k = 0; k < 26; k++) {
				const a = (k / 25 - 0.5) * lerp(4, 5.6, grow) + bang * 0.25;
				const l = lerp(8, 27, grow) * (0.8 + hash(k, 2) * 0.35);
				p.line(lean, -7, lean + Math.sin(a) * l + Math.sin(t * 9 + k) * 1.5, -8 - Math.cos(a) * l * 0.75 + Math.abs(a) * 3, k % 3 ? 6 : 7);
				if (k % 2) p.line(lean + 1, -6, lean + 1 + Math.sin(a) * l * 0.9, -7 - Math.cos(a) * l * 0.7 + Math.abs(a) * 3, 5);
			}
			p.line(-2, 5, -6, 14, 7, 3);
			p.line(2, 5, 5, 14, 7, 3);
			p.poly([-4, -3, 5, -3, 3, 6, -3, 6], 0);
			p.rect(lean - 3, -9, 7, 7, 5);
			p.rect(lean - 2, -7, 2, 1, 0);
			p.rect(lean + 2, -7, 2, 1, 0);
			p.rect(lean - 1, -5, 3, beat & 1 ? 3 : 1, 0);
			// Two necks, naturally.
			p.poly([-8, 2, -1, 1, 0, 7, -8, 8], 7);
			p.line(-2, 3, 13, -5 + bang, 6);
			p.line(-2, 5, 14, 0 + bang, 6);
			p.rect(12, -7 + bang, 3, 3, 7);
			p.rect(13, -1 + bang, 3, 3, 7);
			p.line(-4, -2, -8 + (Math.floor(t * 14) & 1), 4, 5, 2);
			p.line(4, -2, 8 + Math.sin(t * 15) * 3, -1, 5, 2);
			p.rect(-23, 14, 46, 5, 1);
		}
	},
	/** Everyone, to the left. */
	bridge: {
		len: 7.5,
		draw(p, t) {
			const hit = [1.2, 2.9, 4.6].findLast((q) => t > q) ?? -9;
			const a = t - hit;
			const jolt = a < 1.1 ? Math.sin(a * 5.6) * (hit === 2.9 ? -1 : 1) : 0;
			const shake = a < 0.7 ? Math.round(Math.sin(t * 60) * 1.5) : 0;
			p.fill((x, y) => (y > 8 ? 2 : (x + 46) % 12 === 0 ? 1 : 3));
			// On the screen: space, and then somebody's face, much too close.
			p.rect(-14, -14 + shake, 28, 13, 1);
			p.rect(-13, -13 + shake, 26, 11, 0);
			if (t < 4.6) for (let k = 0; k < 16; k++) {
				const q = (t * 0.7 + hash(k, 1)) % 1;
				const b = hash(k, 2) * 6.28;
				p.dot(Math.cos(b) * q * 12, -8 + Math.sin(b) * q * 5 + shake, q > 0.5 ? 7 : 4);
			}
			else {
				p.rect(-13, -13 + shake, 26, 11, 3);
				const blink = t % 1.3 < 0.12;
				for (const [x, y] of [[-9, -11], [-2, -12], [5, -11], [-9, -6], [-1, -6], [5, -6]]) {
					p.rect(x, y + shake, 5, blink ? 1 : 4, blink ? 1 : 7);
					if (!blink) p.rect(x + 1 + Math.round(1 + Math.sin(t * 2)), y + 1 + shake, 2, 2, 0);
				}
			}
			// One of them always goes the other way.
			const crew = (x: number, y: number, coat: number, s: number) => body(p, x + Math.round(jolt * 5 * s), y, { coat, legs: 0, hair: 0, lean: Math.round(jolt * 4 * s), l: 0.4 + Math.abs(jolt) * 2.2, r: 0.4 + Math.abs(jolt) * 2.2, step: 1 + Math.abs(jolt) * 2 });
			crew(-15, 9, 5, 1);
			crew(16, 9, 5, -1);
			p.rect(-7, 5, 15, 12, 1);
			p.rect(-7, 5, 15, 1, 4);
			crew(0, 14, 7, 1);
			p.rect(-7, 11, 3, 6, 1);
			p.rect(5, 11, 3, 6, 1);
			if (a < 0.8) for (let k = 0; k < 14; k++) p.rect(-18 + hash(k, Math.floor(t * 22)) * 9, -2 + hash(k, 9) * 9, 1, 1, 7);
			if (a < 0.12) p.fill((x, y) => ((x + y) & 1 ? 7 : -1));
		}
	},
	/** A happy little accident. */
	painter: {
		len: 9.5,
		draw(p, t) {
			p.fill(1);
			// Canvas on an easel; the picture turns up a stroke at a time.
			p.line(0, -14, -5, 17, 4, 2);
			p.line(12, -14, 17, 17, 4, 2);
			p.rect(-5, -13, 23, 20, 7);
			const k = (a: number, b: number) => smooth(a, b, t);
			const inside = (fn: (x: number, y: number) => number) => (x: number, y: number) => (x >= -4 && x < 17 && y >= -12 && y < 6 ? fn(x, y) : -1);
			const gone = t > 5.4;
			p.rect(-4, -12, 21, 18, inside((x, y) => {
				const u = (x + 4) / 21;
				if (y > 1 && u < k(1.7, 2.4)) return noise(x * 0.3, y) > 0.5 ? 4 : 3;
				const peak = Math.abs(x - 9) * 1.2 - 8;
				if (y > peak && (y + 12) / 14 > 1 - k(1, 1.8)) return y < peak + 3 ? 7 : x > 9 ? 2 : 3;
				return u < k(0.2, 1) ? (y < -6 ? 4 : 5) : 7;
			}));
			if (t > 2.4) p.oval(0, -8, 2.6 * k(2.4, 2.7), 2.6 * k(2.4, 2.7), 7);
			for (let n = 0; n < 3; n++) if (t > 2.9 + n * 0.35) p.poly([-3 + n * 3, 4, -1 + n * 3, -4 - n, 1 + n * 3, 4], 1);
			if (!gone) {
				// The man, the hair, the beard, the calm.
				const x = -13;
				const lean = smooth(4.6, 5.4, t) * 9;
				const arm = t < 4.2 ? [lerp(-2, 13, (t * 0.7) % 1), -3 + Math.sin(t * 7) * 5] : [0, 0];
				p.oval(x + lean, -7, 8, 7, 0);
				p.rect(x - 3 + lean, -6, 7, 7, 6);
				p.rect(x - 3 + lean, -1, 7, 3, 0);
				p.rect(x - 1 + lean, -4, 1, 1, 0);
				p.rect(x + 2 + lean, -4, 1, 1, 0);
				p.rect(x + lean, 0, 3, 1, 6);
				p.poly([x - 6 + lean, 17, x - 5 + lean, 3, x + 5 + lean, 3, x + 7, 17], 5);
				p.line(x + 4 + lean, 5, arm[0] - 3, arm[1] + 3, 5, 2);
				p.line(arm[0] - 3, arm[1] + 3, arm[0], arm[1], 7);
				p.oval(x - 2, 11, 5, 3, 4);
				for (const [q, w] of [[-5, 7], [-2, 1], [1, 6]]) p.dot(x + q, 11, w);
			} else {
				// He has gone in for a closer look.
				const w = t - 5.4;
				const x = -2 + w * 3;
				const y = 4 - w * 0.7;
				if (w < 3.6) {
					p.rect(x, y - 2, 2, 3, 5);
					p.rect(x - 1, y - 5, 4, 3, 0);
					p.dot(x + (Math.floor(t * 5) & 1), y + 1, 1);
				}
				p.line(-20, 13, -13, 14, 4);
				p.rect(-13, 14, 2, 1, 7);
				p.oval(-15, 16, 5, 2, 4);
			}
		}
	},
	/** Everybody gets a chair. */
	chairs: {
		len: 7.5,
		draw(p, t) {
			p.fill((x, y) => (y > 8 ? 4 : (x + 46) % 8 < 2 ? 2 : 3));
			for (let k = 0; k < 9; k++) p.oval(-21 + k * 5.2, -15 + Math.abs(Math.sin(t * 7 + k * 2)) * -1.5, 2, 2, 1);
			const rage = t > 1.6;
			const s = Math.sin(t * 15);
			body(p, -14, 11, { coat: 6, skin: 7, hair: 1, l: rage ? 2.4 + s * 0.5 : 0.5, r: rage ? 2.6 - s * 0.6 : 1.2 + s * 0.2, step: rage ? 2 : 1, lean: rage ? 1 : 0 });
			body(p, 15, 11, { coat: 1, hair: 5, l: rage ? 2.6 + s * 0.6 : 1.2, r: rage ? 2.4 - s * 0.4 : 0.5, step: rage ? 2 : 1, lean: rage ? -1 : 0 });
			for (const [x, d] of [[-14, 1], [15, -1]]) if (rage || Math.floor(t * 6) & 1) p.rect(x + d, -1, 2, 2, 0);
			// The host has a question.
			body(p, 0, 13, { coat: 0, legs: 0, hair: 7, l: 0.4, r: 1.5 });
			p.rect(6, 1, 1, 3, 1);
			p.rect(5, -1, 3, 2, 7);
			const thing = (n: number, a: number) => {
				if (a < 0 || a > 1) return;
				const d = n & 1 ? -1 : 1;
				const x = lerp(-15, 15, a) * d;
				const y = -5 - Math.sin(a * Math.PI) * 8;
				const turn = Math.floor(a * 9) % 4;
				if (n === 3) return p.art(['....0.0', '7.77770', '7777707', '.7777..', '.7..7..'], x - 3, y - 2, d < 0);
				if (n === 5) return p.art(COW, x - 6, y - 3, d < 0);
				const chair = [['7....', '7....', '77777', '7...7', '7...7'], ['77777', '..7..', '..7..', '77777', '7....'], ['7...7', '7...7', '77777', '....7', '....7'], ['....7', '77777', '..7..', '..7..', '77777']][turn];
				p.art(chair, x - 2, y - 2);
			};
			for (let n = 0; n < 6; n++) thing(n, (t - 2 - n * 0.75) / 0.95);
			for (let n = 0; n < 6; n++) burst(p, n & 1 ? -14 : 15, -4, 7, (t - 2.95 - n * 0.75) / 0.3);
		}
	},

	/* ------------------------------------------------ between the programmes -- */

	/** Test bars. */
	bars: {
		len: 4,
		draw(p) {
			p.fill((x, y) => {
				const k = clamp(Math.floor((x + 21) / 6), 0, 6);
				if (y > 10) return [0, 7, 0, 2, 0, 3, 0][k];
				return y > 7 ? [1, 4, 2, 5, 3, 6, 4][k] : [6, 5, 4, 3, 5, 2, 1][k];
			});
		}
	},
	/** Film leader. It never gets to the picture. */
	leader: {
		len: 4.9,
		draw(p, t) {
			p.fill((x, y) => {
				const r = Math.hypot(x + 0.5, y + 0.5);
				if (Math.abs(r - 11.5) < 0.8 || Math.abs(r - 8.5) < 0.7) return 0;
				if (r > 12 && (Math.abs(x + 0.5) < 0.6 || Math.abs(y + 0.5) < 0.6)) return 1;
				return (Math.atan2(x + 0.5, -y - 0.5) / 6.2832 + 1) % 1 < t % 1 ? 4 : 6;
			});
			const n = String(5 - Math.floor(t));
			for (let k = 0; k < 15; k++) if (DIGITS[n]?.[k] === '1') p.rect(-3 + (k % 3) * 2, -5 + Math.floor(k / 3) * 2, 2, 2, 0);
		}
	},
	/** Somebody's heart, or something's. */
	heart: {
		len: 4.2,
		draw(p, t) {
			const head = ((t * 0.55) % 1.15) * 42 - 21;
			p.fill((x, y) => ((x + 42) % 7 === 0 || (y + 42) % 6 === 0 ? 2 : 1));
			let was = 0;
			for (let x = -21; x < Math.min(head, 21); x++) {
				const q = (((x + 21) / 42) * 2.2) % 1;
				const y = q > 0.4 && q < 0.46 ? -9 * ((q - 0.4) / 0.06) : q >= 0.46 && q < 0.54 ? -9 + ((q - 0.46) / 0.08) * 16 : q >= 0.54 && q < 0.6 ? 7 - ((q - 0.54) / 0.06) * 7 : 0;
				if (x > head - 32) p.line(x - 1, was, x, y, x > head - 5 ? 7 : 6);
				was = y;
			}
		}
	},
	/** A road at night, and somebody driving too fast. */
	road: {
		len: 5,
		draw(p, t) {
			p.fill((x, y) => {
				const u = (x + 0.5) / 21;
				const v = (y + 0.5) / 16;
				if (v < -0.1) return hash(x >> 1, y >> 1) > 0.97 ? 5 : v > -0.16 - noise(u * 3, 1) * 0.3 ? 1 : 0;
				const d = 1 / (v + 0.13);
				const q = u - Math.sin(t * 0.9 + d * 0.16) * 0.0024 * d * d;
				if (Math.abs(q) < 0.07 * (v + 0.13) && (d * 0.7 + t * 5) % 1 < 0.5) return 7;
				if (Math.abs(Math.abs(q) - 0.85 * (v + 0.1)) < 0.04) return 5;
				return Math.abs(q) < 0.85 * (v + 0.1) ? 1 : 2;
			});
		}
	},
	/** This very place, from somewhere high up. */
	cctv: {
		len: 6,
		draw(p, t, feed) {
			p.fill((x, y) => {
				// Pushed two stops, or there would be nothing to see.
				const c = feed.get(Math.floor(((x + 21) / 42) * feed.w), Math.floor(((y + 16) / 32) * feed.h));
				return c > 7 ? (c === 8 ? 5 : c === 10 ? 6 : 4) : Math.min(7, c + 1 + +(c > 1));
			});
			if (t % 1 < 0.5) p.rect(12, -12, 3, 3, 7);
		}
	},
	/** Somebody leaning in close to the lens. */
	lens: {
		len: 5,
		draw(p, t) {
			p.fill((_, y) => (y < -12 ? 2 : 3));
			const look = Math.round(Math.sin(t * 1.7) * 1.2);
			[[-12, -7, 4], [0, -9, 5], [12, -7, 4], [-12, 3, 5], [0, 2, 4], [12, 3, 5]].forEach(([x, y, r], k) => {
				const shut = Math.abs(((t * 0.7 + k * 0.04) % 1) - 0.5) < 0.04;
				p.oval(x, y, r, r, shut ? 4 : 7);
				if (shut) p.rect(x - r, y, r * 2, 1, 0);
				else p.oval(x + look, y, r * 0.5, r * 0.5, 0);
			});
			p.rect(-9, 10, 18, 2, (x) => ((x + 46) % 4 ? 0 : 7));
		}
	}
};
