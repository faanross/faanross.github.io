import { CLEAR, Pix } from '../pixels.ts';
import { clamp, hash, lerp, noise, smooth } from '../stage.ts';
import { metal } from './craft.ts';
import { compose, write, type Place } from './type.ts';

/** What the words are written on: a billboard somebody has shot at, held up by two masts. */
export interface Sign {
	/** The face, in scene pixels. */
	x: number;
	y: number;
	w: number;
	h: number;
	/** A flat bit of its top edge, for something to land on. */
	perch: { x: number; y: number };
	/** Paint whatever does not move, once the horizon is known. */
	build(b: Pix, hz: number): void;
	draw(b: Pix, s: SignState, link: Place): void;
	/** How much of its light reaches this patch of sand. */
	spill(x: number, y: number): number;
}
export interface SignState {
	t: number;
	dt: number;
	now: number;
	/** 0 dead, 1 lit. */
	power: number;
	/** 0 clean, 1 jammed. */
	snow: number;
	hover: string | null;
	/** Push on the loose sheet, from the wind or from something flying past. */
	push: number;
}
export interface Spot {
	W: number;
	H: number;
	wide: boolean;
}

/** The one colour the words are written in, and the same words unlit. */
const INK = 6;
const DIM = 3;

/** Upright lattice from y0 down to y1. */
function truss(b: Pix, x: number, y0: number, y1: number, w: number, tone: number) {
	for (let y = Math.round(y0); y < y1; y++) {
		const k = ((y - y0) % (w * 1.4)) / (w * 1.4);
		b.set(x + k * w, y, tone - 1);
		b.set(x + w - k * w, y, tone - 1);
		b.set(x, y, tone + 1);
		b.set(x + 1, y, tone - 1);
		b.set(x + w, y, tone);
	}
}

/** Sand thrown up against whatever stands at this line. */
const heap = (x: number, y: number, seed: number) => y + Math.round(noise(x * 0.09 + seed, 3) * 5 - 2);

const layer = (W: number, H: number) => new Pix(W, H).clear();
/** Keep only the box that has something in it. */
function crop(p: Pix) {
	let [x0, y0, x1, y1] = [p.w, p.h, 0, 0];
	for (let y = 0; y < p.h; y++)
		for (let x = 0; x < p.w; x++)
			if (p.d[y * p.w + x] !== CLEAR) {
				x0 = Math.min(x0, x);
				x1 = Math.max(x1, x);
				y0 = Math.min(y0, y);
				y1 = Math.max(y1, y);
			}
	const q = new Pix(Math.max(1, x1 - x0 + 1), Math.max(1, y1 - y0 + 1));
	for (let y = 0; y < q.h; y++) q.d.set(p.d.subarray((y + y0) * p.w + x0, (y + y0) * p.w + x0 + q.w), y * q.w);
	return { p: q, x: x0, y: y0 };
}

export function billboard(p: Spot): Sign {
	// On a phone, or one lying on its side, every row counts.
	const roomy = p.wide && p.H >= 260;
	const [padX, padY] = roomy ? [18, 15] : [10, 9];
	const x = Math.round(p.W * (p.wide ? 0.065 : 0.05));
	const c = compose(p.wide ? Math.min(306, Math.max(p.W * 0.44, Math.min(186, p.W * 0.54))) : Math.min(196, p.W - 18 - padX * 2), !roomy);
	const w = c.w + padX * 2;
	const h = c.h + padY * 2;
	const y = roomy ? Math.round(clamp(p.H * 0.115, 8, Math.max(8, p.H * 0.57 - h))) : p.wide ? 6 : Math.round(clamp(p.H * 0.055, 6, 26));
	const tx = x + padX;
	const ty = y + padY;
	const lean = p.wide ? 0.022 : 0.014;
	const dy = (i: number) => Math.round((i - x - w / 2) * lean);
	const lamps = (p.wide ? [0.17, 0.5, 0.83] : [0.22, 0.68]).map((k) => Math.round(x + w * k));
	/** The last of three has a bad contact. */
	const bad = lamps.length > 2 ? lamps[2] : null;
	// The corner that blew off: from this column on, above this row.
	const gone = (i: number, j: number) => {
		const u = i - (x + w * (p.wide ? 0.74 : 0.79));
		return u > 0 && j < y + h * (p.wide ? 0.32 : 0.17) - noise(i * 0.21, 4) * 9 - Math.max(0, 14 - u) * 1.1;
	};
	const y1 = y + h;
	let lit = crop(layer(1, 1));
	let off = lit;
	let gy = 0;
	/** The sheet that hangs by its last bolt: angle and speed. */
	const loose = { a: 0.5, v: 0 };

	return {
		x,
		y,
		w,
		h,
		perch: { x: Math.round(x + w * 0.33), y: y + dy(x + w * 0.33) },
		build(b, hz) {
			gy = hz + 9;
			const paint = (on: boolean) => {
				const q = layer(b.w, b.h);
				for (const k of [0.18, 0.76]) {
					const lx = Math.round(x + w * k);
					q.line(lx + 26, gy, lx + 8, y1, 1);
					truss(q, lx, y + 4, heap(lx, gy, 2), p.wide ? 13 : 9, 2);
				}
				// Battens the sheets were nailed to.
				for (const k of [0.12, 0.5, 0.86]) q.rect(x + 4, y + h * k, w - 8, 2, 2);
				const sheet = p.wide ? 46 : 37;
				for (let i = x; i < x + w; i++) {
					const o = dy(i);
					const col = Math.floor((i - x) / sheet);
					const f = (i - x) % sheet;
					for (let j = y; j < y1; j++) {
						if (gone(i, j)) continue;
						let v = 0.7 + (hash(col, 5) - 0.5) * 0.5 + noise(i * 0.05 + 9, j * 0.12) * 0.7;
						// Streaks of rust under the bolts.
						v -= Math.max(0, noise(i * 0.5, 60) - 0.55) * 1.8;
						if (on)
							for (const [n, lx] of lamps.entries()) {
								if (n === 2) continue;
								const up = (y1 - j) / h;
								v += Math.exp(-(((i - lx) / (w * (0.1 + up * 0.14))) ** 2)) * Math.exp(-up * 1.5) * 1.55;
							}
						// An older notice, mostly torn away.
						if (noise(i * 0.045 + 30, j * 0.08) > 0.74) v += 0.5;
						// Quieter behind the words, so they come first.
						const calm = smooth(0, 9, Math.min(i - tx + 7, tx + c.w + 7 - i)) * smooth(0, 7, Math.min(j - ty + 6, ty + c.h + 6 - j));
						v = lerp(v, 0.55 + v * 0.42, calm);
						let t = metal(v, i, j);
						if (f === 0) t = 0;
						else if (f === 1) t += on ? 1 : 0;
						if ((f === 4 || f === sheet - 4) && (j - y === 4 || y1 - j === 5)) t = 4;
						if (j === y) t = on ? 4 : 3;
						else if (j === y1 - 1) t = 0;
						if (i === x) t = 3;
						else if (i === x + w - 1) t = 1;
						q.set(i, j + o, Math.min(t, j === y ? 5 : 3));
					}
				}
				// Torn edge where the corner went.
				for (let i = x; i < x + w; i++) for (let j = y; j < y1 - 1; j++) if (gone(i, j) && !gone(i, j + 1)) q.set(i, j + 1 + dy(i), 4);
				// Somebody was bored, and armed.
				for (const [u, v] of [[0.9, 0.62], [0.94, 0.7], [0.87, 0.78], [0.62, 0.1]]) {
					const [hx, hy] = [Math.round(x + w * u), Math.round(y + h * v)];
					if (gone(hx, hy)) continue;
					q.rect(hx, hy + dy(hx), 2, 2, 0);
					q.set(hx - 1, hy + dy(hx) - 1, 4);
				}
				// Catwalk, rail and lamps.
				for (let i = x - 3; i < x + w + 3; i++) {
					const o = dy(i) + y1 + 5;
					q.set(i, o, on ? 4 : 3);
					q.set(i, o + 1, i % 3 ? 1 : 0);
					if ((i - x) % 23 === 0) q.rect(i, o + 2, 1, 4, 1);
				}
				for (const [n, lx] of lamps.entries()) {
					const o = y1 + 5 + dy(lx);
					q.line(lx + 7, o, lx + 3, o - 4, 3);
					q.poly([lx - 5, o - 5, lx + 5, o - 5, lx + 3, o - 1, lx - 3, o - 1], 2);
					q.rect(lx - 5, o - 6, 11, 1, on && n !== 2 ? 7 : 1);
				}
				return crop(q);
			};
			lit = paint(true);
			off = paint(false);
		},
		draw(b, s, link) {
			const on = s.power > 0.5 && (s.snow < 0.1 || hash(Math.floor(s.now * 22), 91) > s.snow * 0.45);
			const q = on ? lit : off;
			b.blit(q.p, q.x, q.y);
			const buzz = bad !== null && on && noise(s.t * 1.7, 8) > 0.66 && hash(Math.floor(s.t * 21), 3) > 0.45;
			if (buzz) b.rect(bad - 5, y1 - 1 + dy(bad), 11, 1, 7);
			// One sheet hangs from its last bolt, and takes the wind.
			if (p.wide) {
				for (let n = 0; n < 4; n++) {
					loose.v += (-13 * Math.sin(loose.a - 0.5 + s.push * 0.75) - 1.1 * loose.v + (noise(s.t * 3.3, 12) - 0.5) * 9 * Math.abs(s.push)) * (s.dt / 4);
					loose.a += loose.v * (s.dt / 4);
				}
				const [hx, hy] = [x + w * 0.9, y + 3 + dy(x + w * 0.9)];
				const [cs, sn] = [Math.cos(loose.a), Math.sin(loose.a)];
				const at = (u: number, v: number) => [hx + u * cs - v * sn, hy + u * sn + v * cs];
				const pts = [...at(-3, -2), ...at(22, -2), ...at(22, 24), ...at(14, 27), ...at(-3, 22)];
				// It catches the light as it turns.
				b.poly(pts, (i, j) => metal(1.35 + (i - hx) * 0.02 + loose.v * 0.35, i - Math.round(hx) + 512, j - Math.round(hy) + 512));
				b.line(pts[0], pts[1], pts[2], pts[3], 4);
				b.line(pts[0], pts[1], pts[8], pts[9], 3);
				b.set(hx, hy, 5);
			}
			write(b, c, tx, ty, on ? INK : DIM, s.hover, link, dy);
			// Moths, at the lamps that work.
			if (on)
				for (let k = 0; k < (p.wide ? 5 : 3); k++) {
					const l = lamps[k & 1];
					const q = s.t * (0.9 + hash(k, 70) * 0.7) + k * 7;
					const away = 5 + 15 * noise(q * 0.6, k + 40) + Math.abs(s.push) * 8;
					const mx = l + Math.cos(q * 2.3 + Math.sin(q * 1.7) * 2) * away;
					const my = y1 - 5 + dy(l) - Math.abs(Math.sin(q * 1.9 + k)) * away * 0.7;
					if (Math.sin(s.t * 31 + k * 2) > -0.3) b.set(mx, my, away < 11 ? 7 : 5);
				}
		},
		spill: (i, j) => Math.exp(-(((i - x - w * 0.36) / (w * 0.4)) ** 2) - (Math.max(0, j - gy) / 30) ** 2) * 0.5
	};
}
