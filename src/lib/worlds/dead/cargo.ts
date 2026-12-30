import { HOT, HOT_DARK, WARM } from '../palettes.ts';
import { CLEAR, Pix } from '../pixels.ts';
import { hash } from '../stage.ts';
import { hull } from './craft.ts';
import { figure, sled } from './scavenger.ts';

/** Things under the sand. Each draws itself upright around (0, 0); the beam does the rest. */
export type Draw = (p: Pen, t: number) => void;

const SIZE = 64;
const MID = SIZE / 2;

/** Everything is drawn this much larger, then turned and reduced, so it stays clean at any angle. */
const S = 3;

/** Pix, but with the origin in the middle and room for fractions of a pixel. */
export class Pen {
	constructor(private p: Pix) {}
	rect(x: number, y: number, w: number, h: number, i: number) {
		this.p.rect((MID + x) * S, (MID + y) * S, w * S, h * S, i);
	}
	/** A stroke `w` wide with round ends. */
	line(x0: number, y0: number, x1: number, y1: number, i: number, w = 1) {
		const flat = Math.abs(x1 - x0) > Math.abs(y1 - y0);
		const [ox, oy] = flat ? [0.5, w / 2] : [w / 2, 0.5];
		this.stroke([x0 + ox, y0 + oy, x1 + ox, y1 + oy], i, w);
	}
	/** The same through any number of points, tapering from `w` to `w1`. Coordinates are exact. */
	stroke(pts: number[], i: number, w = 1, w1 = w) {
		const n = pts.length / 2 - 1;
		for (let k = 0; k < n; k++) {
			const [ax, ay, bx, by] = pts.slice(k * 2, k * 2 + 4).map((v) => (v + MID) * S);
			const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
			for (let q = 0; q <= steps; q++) {
				const r = ((w + (w1 - w) * ((k + q / steps) / n)) * S) / 2;
				this.p.ellipse(ax + ((bx - ax) * q) / steps, ay + ((by - ay) * q) / steps, r, r, i);
			}
		}
	}
	/** An outline only, `w` thick, measured inward. */
	ring(x: number, y: number, r: number, w: number, i: number) {
		for (let k = 0; k < 40; k++) {
			const a = (k / 40) * Math.PI * 2;
			const b = ((k + 1) / 40) * Math.PI * 2;
			const q = r - w / 2;
			this.stroke([x + Math.cos(a) * q, y + Math.sin(a) * q, x + Math.cos(b) * q, y + Math.sin(b) * q], i, w);
		}
	}
	oval(x: number, y: number, rx: number, ry: number, i: number) {
		this.p.ellipse((MID + x + 0.5) * S, (MID + y + 0.5) * S, rx * S, ry * S, i);
	}
	/** Centre exactly at (x, y). */
	disc(x: number, y: number, rx: number, ry: number, i: number) {
		this.p.ellipse((MID + x) * S, (MID + y) * S, rx * S, ry * S, i);
	}
	/** Everywhere at once: a tone for each point, negative for nothing. */
	fill(fn: (x: number, y: number) => number) {
		this.p.rect(0, 0, this.p.w, this.p.h, (x, y) => fn((x + 0.5) / S - MID, (y + 0.5) / S - MID));
	}
	poly(pts: number[], i: number) {
		this.p.poly(pts.map((v) => (v + MID) * S), i);
	}
	art(rows: string[], x: number, y: number) {
		rows.forEach((row, j) => [...row].forEach((c, i) => KEY[c] !== undefined && this.rect(x + i, y + j, 1, 1, KEY[c])));
	}
}
const KEY: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, h: HOT, d: HOT_DARK, w: WARM };

const skeleton: Draw = (p, t) => {
	const s = Math.sin(t * 3.1);
	const c = Math.cos(t * 2.6);
	// Limbs, loose at every joint.
	const limb = (x: number, y: number, a: number, b: number, l: number, i: number) => {
		const kx = x + Math.sin(a) * l;
		const ky = y + Math.cos(a) * l;
		const fx = kx + Math.sin(b) * l;
		const fy = ky + Math.cos(b) * l;
		p.line(x, y, kx, ky, i, 2);
		p.line(kx, ky, fx, fy, i, 2);
		p.rect(kx - 1, ky - 1, 3, 3, 7);
		p.rect(fx - 1, fy, 4, 2, 7);
	};
	limb(-3, 7, -0.35 + s * 0.4, -0.1 + c * 0.6, 8, 5);
	limb(3, 7, 0.35 + c * 0.4, 0.2 - s * 0.6, 8, 6);
	limb(-6, -7, -1.6 + c * 0.5, -2.4 + s * 0.6, 7, 5);
	limb(6, -7, 1.5 + s * 0.5, 2.5 + c * 0.6, 7, 6);
	p.rect(0, -10, 2, 17, 6);
	for (let k = 0; k < 5; k++) {
		const w = [6, 7, 7, 6, 4][k];
		p.line(-w, -7 + k * 3, 0, -8 + k * 3, 5);
		p.line(1, -8 + k * 3, w, -7 + k * 3, 6);
	}
	p.poly([-5, 5, 6, 5, 4, 10, 1, 8, -3, 10], 5);
	p.art(['..6777..', '.677776.', '67777766', '60077006', '60077006', '.6700760', '..777766', '..60606.', '..67676.'], -4 + s, -20);
};

const cow: Draw = (p, t) => {
	const k = (o: number) => Math.sin(t * 4 + o) * 4;
	// Paddling at nothing.
	for (const [x, o, i] of [[-11, 0, 4], [9, 2, 4], [-7, 3, 6], [13, 5, 6]]) {
		p.line(x, 5, x + k(o) * 0.5, 11, i, 3);
		p.line(x + k(o) * 0.5, 11, x + k(o), 16, i, 2);
		p.rect(x + k(o), 16, 3, 2, 1);
	}
	p.line(17, -5, 21, -1 + k(1) * 0.4, 5);
	p.line(21, -1 + k(1) * 0.4, 21 + k(1) * 0.4, 6, 5);
	p.rect(20 + k(1) * 0.4, 6, 3, 3, 1);
	p.poly([-15, -7, 14, -8, 18, -4, 17, 5, 12, 7, -11, 7, -16, 3], 7);
	p.rect(-14, 5, 29, 2, 5);
	p.poly([-9, -8, -1, -8, 1, -2, -5, 2, -10, -2], 1);
	p.poly([6, -2, 13, -4, 16, 1, 12, 6, 7, 4], 1);
	p.rect(6, 7, 5, 3, WARM);
	p.poly([-24, -8, -14, -10, -12, -1, -19, 3, -25, 1], 7);
	p.poly([-19, -9, -14, -10, -13, -4, -18, -4], 1);
	p.rect(-27, -3, 5, 5, 5);
	p.rect(-26, -2, 1, 1, 0);
	p.rect(-21, -6, 2, 2, 0);
	p.line(-21, -9, -23, -13, 6);
	p.line(-15, -10, -14, -14, 6);
	p.line(-13, -8, -9, -9, 4, 2);
};

const gnome: Draw = (p, t) => {
	const s = Math.sin(t * 5);
	// Boots and legs, kicking.
	for (const [x, k] of [[-3.8, s], [3.8, -s]]) {
		p.stroke([x, 9, x, 13 + k], 3, 4);
		p.stroke([x + 0.5, 15.5 + k, x - 2.5, 16 + k], 1, 4);
		p.stroke([x - 3, 14.4 + k, x + 1, 13.6 + k], 3, 1);
	}
	// Arms up: put him down.
	for (const d of [-1, 1]) {
		p.stroke([d * 6, 0, d * 11, -2, d * 12.5, -7 + d * s * 2], 2, 4.4, 3.6);
		p.stroke([d * 6 - 0.6, -0.7, d * 11 - 0.6, -2.7], 3, 1.4);
		p.disc(d * 12.8, -9.4 + d * s * 2, 2.3, 2.3, 5);
	}
	p.poly([-7, -3, 7, -3, 8.5, 10, 6, 12, -6, 12, -8.5, 10], 2);
	p.poly([-7, -3, -3.5, -3, -5, 12, -6, 12, -8.5, 10], 3);
	p.stroke([-8, 8.6, 8, 8.6], 0, 2);
	p.rect(-1.6, 7.2, 3.4, 2.8, WARM);
	// Face: mostly nose and eyebrows.
	p.disc(0, -7.5, 6.6, 4.6, 5);
	p.rect(-4.2, -8, 2, 2, 0);
	p.rect(2.3, -8, 2, 2, 0);
	p.poly([-6.6, -5.6, -3, -4.4, 0, -5.2, 3, -4.4, 6.6, -5.6, 6, 1, 2.6, 6, 0, 8.4, -2.6, 6, -6, 1], 7);
	p.poly([3, -4.4, 6.6, -5.6, 6, 1, 2.6, 6, 0, 8.4], 6);
	p.stroke([-2.4, -1.2, -1.6, 3], 5, 0.8);
	p.stroke([1.8, -1.2, 1.2, 4], 4, 0.8);
	p.stroke([-3, -4.2, 0, -3.2, 3, -4.2], 7, 1.8);
	p.disc(0, -6, 1.9, 1.6, WARM);
	// The hat has been slept in.
	const f = s * 1.2;
	p.poly([-7.6, -9.4, -5, -16, -1.5, -21, 3 + f, -25.4, 5.5 + f, -24, 3.4, -20, 5.5, -15, 7.6, -9.4], HOT);
	p.poly([2.4, -19, 5.5, -15, 7.6, -9.4, 3.4, -9.4], HOT_DARK);
	p.stroke([-7, -9.6, 7, -9.6], HOT_DARK, 2);
	p.stroke([-4.4, -13, -1, -19.4], 7, 0.9);
};

const cultist: Draw = (p, t) => {
	const s = Math.sin(t * 3.4);
	const f = Math.sin(t * 5);
	p.poly([-6, -10, 6, -10, 11, 14 + f, 6, 18, 2, 14, -3, 19 + f, -7, 14, -12, 17], 3);
	p.poly([-6, -10, -2, -10, -6, 13, -12, 17], 5);
	p.line(1, -3, 3, 13, 1);
	p.line(-3, 0, -4, 14, 2);
	p.poly([-5, -9, -9, -8, -19, -15 + s * 2, -20, -8 + s * 2, -8, 0], 4);
	p.poly([5, -9, 9, -8, 18, -17 - s * 2, 21, -10 - s * 2, 8, 0], 2);
	p.line(-20, -13 + s * 2, -24, -16 + s * 2, 6, 2);
	p.line(20, -15 - s * 2, 23, -19 - s * 2, 6, 2);
	p.poly([0, -25, 6, -20, 8, -11, 4, -7, -5, -7, -8, -12, -6, -20], 4);
	p.poly([0, -25, -6, -20, -8, -12, -5, -7, -4, -14], 6);
	p.oval(0.5, -14, 4.6, 5.6, 0);
	p.rect(-2, -15, 2, 1, HOT);
	p.rect(2, -15, 2, 1, HOT);
	p.rect(-1, -5, 3, 4, WARM);
};

const robot: Draw = (p, t) => {
	const s = Math.sin(t * 4.2);
	const blink = Math.floor(t * 5) % 3;
	p.line(0, -19, 2, -25, 4);
	p.rect(1, -27, 3, 3, blink ? HOT : HOT_DARK);
	p.rect(-8, -19, 16, 11, 4);
	p.rect(-8, -19, 16, 1, 6);
	p.rect(-8, -19, 2, 11, 5);
	p.rect(-6, -16, 12, 5, 0);
	p.rect(-4 + Math.round(s * 2) + 2, -15, 4, 3, HOT);
	p.rect(-3, -8, 6, 2, 1);
	p.rect(-10, -6, 20, 15, 3);
	p.rect(-10, -6, 20, 1, 5);
	p.rect(-10, -6, 2, 15, 4);
	p.rect(-5, -3, 7, 6, 0);
	for (let k = 0; k < 3; k++) p.rect(-4 + k * 2, -2 + ((blink + k) % 3), 1, 3, k & 1 ? WARM : HOT);
	p.rect(4, -3, 4, 1, 1);
	p.rect(4, -1, 4, 1, 1);
	for (const d of [-1, 1]) {
		const y = d * s * 4;
		p.line(d * 10, -3, d * 16, 2 + y * 0.5, 4, 2);
		p.line(d * 16, 2 + y * 0.5, d * 18, -5 + y, 4, 2);
		p.line(d * 18, -5 + y, d * 21, -8 + y, 6);
		p.line(d * 18, -5 + y, d * 16, -9 + y, 6);
	}
	p.rect(-12, 10, 24, 7, 1);
	p.rect(-12, 10, 24, 1, 4);
	p.rect(-12, 16, 24, 1, 3);
	for (let k = 0; k < 4; k++) p.oval(-8 + k * 5.5, 13.5, 2, 2, 5);
};

const astronaut: Draw = (p, t) => {
	const s = Math.sin(t * 1.7);
	const c = Math.cos(t * 2.1);
	/** A padded sleeve or leg: dark seam round it, so it stands off the body. */
	const limb = (pts: number[], w: number) => {
		p.stroke(pts, 2, w + 1.8);
		p.stroke(pts, 6, w);
		p.stroke(pts.map((v, i) => v - (i & 1 ? 0.7 : 0.6)), 7, w - 1.6);
	};
	/** A ring across a limb between two points. */
	const cuff = (x0: number, y0: number, x1: number, y1: number, k: number, w: number, i: number) => {
		const l = Math.hypot(x1 - x0, y1 - y0);
		const [x, y] = [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
		const [nx, ny] = [((y1 - y0) / l) * w, (-(x1 - x0) / l) * w];
		p.stroke([x - nx, y - ny, x + nx, y + ny], i, 1.1);
	};
	// The line that was meant to bring him home.
	p.stroke([5, 3, 13, 5 + s, 17 + s * 2, 12, 13 + s * 3, 18, 18 + s * 4, 25], HOT_DARK, 0.9);
	// Pack.
	p.poly([-8.5, -9, 9.5, -10, 10.5, 4, 8, 6.5, -8, 6.5], 3);
	p.rect(6.5, -9, 3, 14, 2);
	p.rect(-7, -11, 14, 2, 4);
	// Far leg and arm, then the near ones over the body.
	const kr = [7.5 + s, 12];
	const fr = [8.5 - s * 2, 19.5];
	limb([3, 6, ...kr, ...fr], 5);
	p.stroke([fr[0] - 0.5, fr[1] + 2.4, fr[0] + 2.6, fr[1] + 2.6], 3, 3.6);
	const er = [12.5, -1.5 + c * 1.5];
	const hr = [18, -7 + c * 3];
	limb([6, -6, ...er, ...hr], 4.4);
	cuff(er[0], er[1], hr[0], hr[1], 0.72, 2.4, HOT);
	p.disc(hr[0] + 0.8, hr[1] - 0.8, 2.3, 2.3, 4);
	// Trunk.
	p.stroke([-0.5, -4.5, -0.5, 3.5], 2, 14.6);
	p.stroke([-0.5, -4.5, -0.5, 3.5], 6, 13);
	p.stroke([-1.6, -4.5, -1.6, 3], 7, 10.4);
	p.stroke([-6, 7, 5, 7], 3, 1.3);
	const kl = [-6.5 + c, 13.5];
	const fl = [-5.5 + c * 2.5, 20.5];
	limb([-3.5, 7, ...kl, ...fl], 5.2);
	cuff(-3.5, 7, kl[0], kl[1], 0.7, 2.6, 4);
	p.stroke([fl[0] + 0.6, fl[1] + 2.2, fl[0] - 3, fl[1] + 2.6], 3, 3.8);
	const el = [-12.5, -9 + s * 1.5];
	const hl = [-14.5 + c, -17 + s * 3];
	limb([-6.5, -6, ...el, ...hl], 4.6);
	cuff(el[0], el[1], hl[0], hl[1], 0.7, 2.5, HOT);
	// A glove, fingers loose.
	p.disc(hl[0], hl[1] - 1, 2.4, 2.4, 4);
	for (const k of [-1, 0, 1]) p.stroke([hl[0] + k * 1.4, hl[1] - 2.4, hl[0] + k * 2, hl[1] - 4.8 + Math.abs(k)], 4, 1.2);
	// Controls on the chest, and a hose nobody reconnected.
	p.rect(-5, -3, 8, 5.4, 3);
	p.rect(-5, -3, 8, 1, 5);
	p.rect(-4, -1, 1.3, 1.3, t % 1.4 < 0.7 ? HOT : 1);
	p.rect(-1.6, -1, 1.3, 1.3, WARM);
	p.rect(1, -1.2, 1.2, 2.6, 0);
	p.stroke([-2, 2.4, -3.5, 5, 0, 5.6, 4.5, 3.4], 3, 1);
	// Helmet: collar, shell, and a gold visor with the night in it.
	p.stroke([-5, -8.6, 4.4, -8.6], 3, 2.2);
	p.disc(-0.3, -14.8, 8, 7.8, 2);
	p.disc(-0.3, -14.8, 7.3, 7.1, 6);
	p.disc(-0.8, -15.3, 6.6, 6.4, 7);
	p.disc(-1.2, -14.2, 5.9, 5, 3);
	p.disc(-1.2, -14.2, 5.1, 4.2, 0);
	p.disc(-1.2, -13.1, 4.4, 2.8, 1);
	p.stroke([-5, -15.4, -3.4, -17, -1.4, -17.4], WARM, 1.1);
	p.stroke([1.6, -17.4, 0.2, -14.4, 2, -13, 0.8, -10.8], 4, 0.8);
	p.rect(6.4, -16.6, 1.8, 3.4, 3);
};

const cart: Draw = (p, t) => {
	const a = Math.floor(t * 9) & 1;
	p.line(-15, -14, -10, -13, 6, 2);
	p.line(-10, -13, -6, 8, 5);
	p.line(-6, 8, 13, 8, 5, 2);
	for (let k = 0; k <= 4; k++) p.line(-9 + k * 0.9, -9 + k * 4, 16 - k * 1.4, -7 + k * 3.4, k ? 4 : 7);
	for (let k = 0; k <= 6; k++) p.line(-9 + k * 4.1, -9 + k * 0.3, -5 + k * 2.6, 7, k === 6 ? 6 : 4);
	for (const x of [-4, 11]) {
		p.oval(x, 13, 2.6, 2.6, 5);
		p.rect(x - 1 + a, 12, 1, 2, 0);
	}
	// Somebody's groceries.
	p.rect(-3, -14, 6, 8, HOT_DARK);
	p.rect(-3, -14, 6, 1, HOT);
	p.oval(8, -9, 4, 4, WARM);
};

const anvil: Draw = (p) => {
	p.poly([-27, -9.4, -20, -11.4, -14, -12, 17, -12, 17, -6.4, 10, -3.6, 7.4, -1, -8, -1, -12, -4, -19, -5.6, -25, -7.6], 3);
	p.poly([-8, -2, 7.4, -2, 5.4, 2, 5.8, 5.4, 9.4, 9, -10, 9, -6.4, 5.4, -6, 2], 2);
	p.poly([-8, -2, -4, -2, -3, 2, -3.4, 5.4, -5, 9, -10, 9, -6.4, 5.4, -6, 2], 3);
	p.poly([-15, 9, 14, 9, 16.6, 14, -17.6, 14], 3);
	p.poly([-17, 12.4, 16, 12.4, 16.6, 14, -17.6, 14], 2);
	p.stroke([-26, -9.8, -15, -11.4, 16.4, -11.4], 6, 1.2);
	p.stroke([-13, -9.6, 16.4, -9.6], 4, 0.9);
	p.stroke([-14.4, 9.5, 13.6, 9.5], 5, 1);
	p.stroke([-22, -7.6, -12, -5, -8, -2], 2, 1);
	p.rect(11, -12, 2.6, 1.8, 0);
	p.rect(7, -12, 1.2, 1.2, 0);
	// Years of somebody missing.
	for (const [x, y] of [[-8, -7.6], [-2, -6.4], [4, -7.8], [9, -6.6]]) p.rect(x, y, 1.6, 0.8, 2);
};

const piano: Draw = (p, t) => {
	// Somebody is still playing it.
	p.rect(-21, -17, 42, 33, 1);
	p.rect(-22, -19, 44, 3, 3);
	p.rect(-22, -19, 44, 1, 5);
	p.rect(-20, -15, 40, 12, 2);
	p.rect(-18, -13, 11, 8, 1);
	p.rect(8, -13, 11, 8, 1);
	p.poly([-5, -14, 5, -14, 6, -5, -6, -5], 7);
	for (let k = 0; k < 3; k++) p.rect(-4, -12 + k * 2, 8, 1, 3);
	p.rect(-23, 1, 46, 3, 3);
	p.rect(-23, 3, 46, 1, 0);
	const on = (k: number) => hash(Math.floor(t * 5.5), k) > 0.78;
	for (let k = 0; k < 14; k++) p.rect(-21 + k * 3, on(k) ? -1 : -2, 2, on(k) ? 2 : 3, on(k) ? 5 : 7);
	for (let k = 0; k < 13; k++) if (k % 7 !== 2 && k % 7 !== 6) p.rect(-19 + k * 3, -2, 1, 2, 0);
	p.rect(-22, 4, 3, 12, 3);
	p.rect(19, 4, 3, 12, 2);
	p.rect(-17, 6, 34, 9, 0);
	p.rect(-16, 7, 32, 7, 1);
	p.rect(-3, 14, 2, 2, WARM);
	p.rect(1, 14, 2, 2, WARM);
};

const phonebox: Draw = (p, t) => {
	const on = hash(Math.floor(t * 9), 4) > 0.16;
	p.rect(-11, -24, 22, 47, HOT);
	p.rect(8.5, -24, 2.5, 47, HOT_DARK);
	// A roof that sheds the rain, and the word everybody can read lit up under it.
	p.poly([-12, -24, -12, -27.5, -8, -30, 8, -30, 12, -27.5, 12, -24], HOT);
	p.stroke([-7.6, -29.2, 7.6, -29.2], 7, 0.9);
	p.rect(-8.5, -27.4, 17, 2.8, on ? 7 : 2);
	for (let k = 0; k < 5; k++) p.rect(-6.8 + k * 3, -26.5, 1.6, 1.1, 0);
	p.rect(-9, -22, 17, 41, 0);
	p.rect(-8.4, -21.4, 15.8, 39.8, on ? 3 : 1);
	p.poly([-3, -21.4, 3, -21.4, 7.4, 6, -8.4, 6], on ? 5 : 1);
	p.poly([-2, -21.4, 2, -21.4, 4.6, -7, -5.6, -7], on ? 6 : 1);
	// The set on the back wall, and nobody holding the other end.
	p.rect(-4.5, -13, 8, 11, 1);
	p.rect(-3.4, -11.8, 5.8, 3, 3);
	for (let k = 0; k < 9; k++) p.rect(-3.2 + (k % 3) * 2, -7.4 + Math.floor(k / 3) * 1.7, 1, 0.9, 5);
	const a = Math.sin(t * 2.6) * 0.3;
	const [hx, hy] = [3 + Math.sin(a) * 14, -4 + Math.cos(a) * 14];
	p.stroke([3, -4, 3 + Math.sin(a * 0.6) * 8, 3, hx, hy], 0, 0.9);
	p.stroke([hx, hy + 0.6, hx + Math.sin(a) * 4, hy + 4.6], 0, 2.2);
	// Bars.
	for (const y of [-12, -3, 6]) p.rect(-9, y, 17, 0.9, HOT_DARK);
	p.rect(-5, -22, 0.9, 41, HOT_DARK);
	p.rect(3.6, -22, 0.9, 41, HOT_DARK);
	p.rect(-10.6, -23, 0.9, 45, 7);
	p.rect(6, 0, 1.4, 3, 6);
	p.rect(-12.4, 21, 24.8, 4, 2);
	p.rect(-12.4, 21, 24.8, 1, 4);
};

const motorbike: Draw = (p, t) => {
	const [bx, fx, wy] = [-16.5, 17.5, 9];
	for (const x of [bx, fx]) {
		p.disc(x, wy, 9.6, 9.6, 0);
		p.ring(x, wy, 9.6, 2.7, 2);
		p.ring(x, wy, 7, 0.9, 5);
		// Still turning.
		for (let k = 0; k < 5; k++) {
			const a = t * 5 + (k * Math.PI * 2) / 5;
			p.stroke([x, wy, x + Math.cos(a) * 6.4, wy + Math.sin(a) * 6.4], 3, 0.8);
		}
		p.disc(x, wy, 2, 2, 5);
	}
	// Frame, swing arm and chain guard.
	p.stroke([8.5, -7, -2, 8, bx, wy], 3, 1.8);
	p.stroke([-8, -4, -3, 8], 3, 1.6);
	p.stroke([bx, wy - 1, -9, -5], 4, 1.4);
	// Two cylinders in a V, finned, over a round case.
	p.disc(0.5, 8, 5.6, 4.8, 3);
	p.disc(1.5, 8, 3, 3, 5);
	p.disc(1.5, 8, 1.6, 1.6, 2);
	for (const [a, x] of [[-0.42, -2.5], [0.42, 3.5]]) {
		const [u, v] = [Math.sin(a), -Math.cos(a)];
		p.stroke([x, 4, x + u * 8, 4 + v * 8], 2, 5);
		for (let k = 0; k < 4; k++) {
			const [cx, cy] = [x + u * (1 + k * 2), 4 + v * (1 + k * 2)];
			p.stroke([cx + v * 3, cy - u * 3, cx - v * 3, cy + u * 3], k & 1 ? 5 : 4, 0.9);
		}
	}
	// Pipes, swept back and up a little at the end.
	p.stroke([4.5, 2, 6, 8, 2, 13, -10, 13.5, -26, 11], 4, 1.8, 2.8);
	p.stroke([-4, 1, -7, 9.5, -13, 10.5, -26, 7.5], 6, 1.6, 2.6);
	// Mudguards.
	for (const [x, a0, a1, r] of [[bx, -2.9, -0.95, 11.2], [fx, -2.2, -0.75, 11]]) {
		const pts: number[] = [];
		for (let k = 0; k <= 8; k++) pts.push(x + Math.cos(a0 + ((a1 - a0) * k) / 8) * r, wy + Math.sin(a0 + ((a1 - a0) * k) / 8) * r);
		p.stroke(pts, 4, 1.4);
	}
	// Seat, kicked up behind, and a tank like a drop of water.
	p.stroke([-21, -6.5, -14, -4.5, -6, -5.5, -1, -7.5], 1, 3.4, 2.6);
	p.stroke([-21, -7.8, -14, -6, -6, -7], 3, 0.9);
	p.poly([-3, -4.5, -2.5, -8, 1, -10.8, 6, -11.6, 10, -9.8, 11, -7, 9, -4.8, 3, -3.6], HOT);
	p.stroke([-1.5, -4.9, 4, -4.4, 9.5, -5.8], HOT_DARK, 1.3);
	p.stroke([-0.5, -9, 3, -10.4, 7, -10.3], 7, 1);
	// Fork, bars, lamp.
	p.stroke([fx, wy, 11, -9.5], 6, 1.8);
	p.stroke([11, -9.5, 9.5, -14, 5, -15.5], 5, 1.2);
	p.stroke([6, -15.3, 2.5, -15], 1, 2);
	p.disc(14.5, -9.5, 3.2, 3.2, 3);
	p.disc(16, -9.5, 2.2, 3, 7);
	p.disc(-23, -6.8, 1.2, 1.2, HOT);
};

const door: Draw = (p, t) => {
	// Just a door. It opens on somewhere else.
	p.rect(-13, -25, 26, 50, 3);
	p.rect(-13, -25, 26, 1, 5);
	p.rect(-13, -25, 1, 50, 5);
	p.rect(-10, -22, 20, 47, 0);
	const open = 0.5 - 0.5 * Math.cos(t * 0.9);
	for (let k = 0; k < 26; k++) {
		const y = (hash(k, 2) * 46 + t * (2 + hash(k, 3) * 5)) % 46;
		p.rect(-10 + hash(k, 1) * 19, -22 + y, 1, 1, k % 4 ? 5 : 7);
	}
	const w = Math.max(2, 20 * Math.abs(Math.cos(open * 1.45)));
	const skew = open * 5;
	p.poly([-10, -22, -10 + w, -22 - skew, -10 + w, 25 + skew, -10, 25], 4);
	p.line(-10 + w, -22 - skew, -10 + w, 25 + skew, 6);
	for (const y of [-18, 3]) p.poly([-10 + w * 0.2, y, -10 + w * 0.8, y - skew * 0.6, -10 + w * 0.8, y + 16, -10 + w * 0.2, y + 16], 2);
	p.rect(-10 + w * 0.84, 0, 2, 2, WARM);
	p.rect(-14, 24, 28, 2, 2);
};

const clock: Draw = (p, t) => {
	p.poly([-9, -25, 0, -30, 9, -25], 4);
	p.rect(-10, -25, 20, 16, 3);
	p.rect(-10, -25, 20, 1, 5);
	p.oval(0, -17, 6.5, 6.5, 7);
	// It has been going backwards for some time.
	for (const [q, l] of [[-t * 5, 5], [-t * 0.7, 3]]) p.line(0, -17, Math.sin(q) * l, -17 - Math.cos(q) * l, 0);
	p.rect(-7, -9, 14, 26, 2);
	p.rect(-7, -9, 1, 26, 4);
	p.rect(-4, -6, 8, 20, 0);
	const a = Math.sin(t * 3.2) * 0.22;
	p.line(0, -6, Math.sin(a) * 16, -6 + Math.cos(a) * 14, 5);
	p.oval(Math.sin(a) * 16, 9, 2.6, 2.6, WARM);
	p.rect(-10, 17, 20, 9, 3);
	p.rect(-10, 17, 20, 1, 5);
	p.rect(-11, 25, 22, 2, 2);
};

const idol: Draw = (p) => {
	// A stone face, and it is not pleased.
	p.poly([-10, -27, 9, -27, 13, -18, 12, 8, 7, 17, 9, 28, -10, 28, -8, 17, -13, 8, -12, -18], 3);
	p.poly([-10, -27, -3, -27, -4, 17, -8, 17, -13, 8, -12, -18], 4);
	p.poly([9, -27, 13, -18, 12, 8, 7, 17, 5, 10, 7, -14], 2);
	p.line(-10, -27, 9, -27, 6);
	p.line(-12, -18, -10, -27, 6);
	p.poly([-13, -15, 13, -15, 12, -11, 3, -10, -3, -10, -12, -11], 5);
	p.poly([-11, -10, -4, -10, -5, -5, -10, -6], 0);
	p.poly([11, -10, 4, -10, 5, -5, 10, -6], 0);
	p.poly([-2, -11, 2, -11, 5, 3, -5, 3], 5);
	p.poly([2, -10, 5, 3, 1, 3], 2);
	p.rect(-5, 3, 10, 1, 0);
	p.rect(-7, 8, 14, 2, 0);
	p.rect(-7, 7, 14, 1, 5);
	p.rect(-6, 10, 12, 1, 4);
	p.rect(-16, -10, 3, 14, 3);
	p.rect(13, -10, 3, 14, 1);
	p.line(6, -26, 9, -17, 1);
};

const car: Draw = (p, t) => {
	const haz = t % 0.9 < 0.45;
	// Wheels hang when there is no road under them.
	for (const x of [-17, 17.5]) {
		p.stroke([x, 3, x, 9], 2, 2);
		p.disc(x, 9, 6, 6, 1);
		p.ring(x, 9, 6, 1.1, 2);
		p.disc(x, 9, 3.3, 3.3, 5);
		for (let k = 0; k < 4; k++) p.disc(x + Math.cos(t * 1.6 + k * 1.571) * 2, 9 + Math.sin(t * 1.6 + k * 1.571) * 2, 0.7, 0.7, 0);
	}
	// Cabin.
	p.poly([-16.5, -4.5, -10.5, -12.6, -8, -14, 8, -14, 10.5, -13, 18, -4.5], 3);
	p.stroke([-9, -13.4, 8.4, -13.4], 5, 1.1);
	p.poly([-13.4, -5, -9.2, -11.2, -8, -12, -1.2, -12, -1.2, -5], 1);
	p.poly([0.8, -5, 0.8, -12, 7.6, -12, 9, -11.4, 14.6, -5], 1);
	p.poly([-10.6, -5, -6.6, -12, -4.6, -12, -8.6, -5], 2);
	p.poly([5, -5, 8, -11, 9.6, -10.6, 7, -5], 2);
	// Body, with arches cut for the wheels.
	p.poly([-28.5, -3, -27, -5, 18, -5, 27, -3.4, 29, -1, 29, 4.6, 27.6, 6, -28, 6, -29, 4], 4);
	p.poly([-29, 2.4, 29, 2.4, 29, 4.6, 27.6, 6, -28, 6, -29, 4], 3);
	for (const x of [-17, 17.5]) p.disc(x, 7, 7.4, 7.4, 0);
	for (const x of [-17, 17.5]) p.poly([x - 6.4, 6, x - 5, 3, x + 5, 3, x + 6.4, 6, x + 5, 8, x - 5, 8], 1);
	for (const x of [-17, 17.5]) {
		p.disc(x, 9, 6, 6, 1);
		p.ring(x, 9, 6, 1.1, 2);
		p.disc(x, 9, 3.3, 3.3, 5);
		for (let k = 0; k < 4; k++) p.disc(x + Math.cos(t * 1.6 + k * 1.571) * 2, 9 + Math.sin(t * 1.6 + k * 1.571) * 2, 0.7, 0.7, 0);
	}
	p.stroke([-26, -4.6, 18, -4.6, 26, -3.2], 6, 1);
	p.stroke([-27.6, 0.6, 28, 0.6], 6, 0.8);
	p.rect(-0.8, -4, 0.9, 9.4, 2);
	p.rect(-5, -2, 3, 0.9, 1);
	p.rect(9, -2, 3, 0.9, 1);
	// Bumpers and lamps.
	p.stroke([-29.4, 3.6, -26, 3.6], 6, 1.6);
	p.stroke([26, 3.6, 29.4, 3.6], 6, 1.6);
	p.disc(27.6, -1.2, 1.5, 1.8, 7);
	p.rect(-29, -2.6, 1.8, 3, HOT);
	if (haz) {
		p.rect(-27, -2.6, 2, 2, WARM);
		p.rect(23.6, -2.4, 2, 2, WARM);
	}
};

const crocodile: Draw = (p, t) => {
	const bite = Math.max(0, Math.sin(t * 5.2)) ** 2 * 7;
	const lash = Math.sin(t * 3.4) * 7;
	// Tail in three lengths, each a little behind the last.
	const [ax, ay, bx, by] = [-20, 1 + lash * 0.35, -29, -1 + Math.sin(t * 3.4 - 0.9) * 9];
	p.poly([-9, -5, ax, ay - 3, bx, by, ax, ay + 3, -9, 5], 3);
	p.poly([-11, -5, 7, -6, 10, -2, 9, 4, -10, 5], 3);
	p.poly([-10, 2, 9, 1, 8, 5, -9, 5], 5);
	for (let k = 0; k < 7; k++) p.poly([-11 + k * 3, -5, -9.5 + k * 3, -9, -8 + k * 3, -5], 4);
	for (const [k, o] of [[-0.3, 0], [0.35, 1]] as const) p.poly([ax + (o ? -4 : 3), ay - 2 + o, ax + k * 3, ay - 7, ax + (o ? -8 : 0), ay - 1], 4);
	const kick = (o: number) => Math.sin(t * 7 + o) * 3;
	for (const [x, o, i] of [[-7, 0, 2], [5, 2, 2], [-4, 3, 4], [8, 5, 4]]) {
		p.line(x, 4, x - 2 + kick(o), 9, i, 3);
		p.rect(x - 3 + kick(o), 10, 5, 2, i);
	}
	// Jaws.
	p.poly([8, 0, 27, 2 + bite * 0.6, 27, 4 + bite * 0.6, 9, 5], 5);
	p.poly([7, -6, 13, -8, 28, -3 - bite, 28, 0 - bite, 9, 1], 4);
	p.line(13, -8, 28, -3 - bite, 6);
	for (let k = 0; k < 5; k++) {
		const q = k / 5;
		p.rect(12 + k * 3.4, 1 - q * bite, 1, 2, 7);
		p.rect(13 + k * 3.2, 1 + q * bite * 0.6, 1, 2, 7);
	}
	p.oval(12, -8, 2.4, 2.4, 5);
	p.rect(12, -9, 1, 2, 0);
};

const bomb: Draw = (p, t) => {
	const tick = t % 0.7 < 0.2;
	// Box fins on a tapered tail.
	p.poly([-3, -26, 3, -26, 8, -10, -8, -10], 3);
	p.poly([-3, -26, -0.6, -26, -3, -10, -8, -10], 4);
	p.stroke([-9.6, -21, -4, -16.6], 4, 1.6);
	p.stroke([9.6, -21, 4, -16.6], 2, 1.6);
	p.rect(-10.6, -28.4, 21.2, 7, 3);
	p.rect(-10.6, -28.4, 5, 7, 4);
	p.rect(5.6, -28.4, 5, 7, 2);
	p.rect(-0.7, -28.4, 1.4, 7, 5);
	p.stroke([-10, -28, 10, -28], 6, 1);
	// Casing.
	p.poly([-6.6, -13, 6.6, -13, 10.6, -6, 12, 2, 11, 11, 7, 20, 2.4, 26, 0, 27, -2.4, 26, -7, 20, -11, 11, -12, 2, -10.6, -6], 3);
	p.poly([-6.6, -13, -2.6, -13, -5, -4, -5.6, 4, -4.4, 14, -1.6, 24.6, -2.4, 26, -7, 20, -11, 11, -12, 2, -10.6, -6], 4);
	p.poly([6.6, -13, 10.6, -6, 12, 2, 11, 11, 7, 20, 2.4, 26, 6, 14, 7.6, 2, 6.6, -6], 2);
	p.stroke([-8, -10, -10.4, -2, -10.4, 5, -9, 11.6], 6, 1.1);
	p.poly([-12, 3, 12, 3, 11.7, 6, -11.7, 6], WARM);
	p.poly([-11.5, 8, 11.5, 8, 11.3, 9.2, -11.3, 9.2], WARM);
	p.stroke([-6.6, 19.4, 6.6, 19.4], 1, 0.9);
	// It has been waiting for this.
	p.disc(0, -5, 3.6, 3.6, 0);
	p.disc(0, -5, 2.3, 2.3, tick ? 7 : HOT_DARK);
};

interface Kind {
	draw: Draw;
	/** Half its height. */
	h: number;
	spin: number;
	/** 0 light, 1 as much as the craft can take. */
	mass: number;
}
const kinds: Record<string, Kind> = {
	skeleton: { draw: skeleton, h: 24, spin: 0.55, mass: 0.05 },
	cow: { draw: cow, h: 16, spin: 0.35, mass: 0.5 },
	gnome: { draw: gnome, h: 20, spin: 0.8, mass: 0.1 },
	cultist: { draw: cultist, h: 22, spin: 0.25, mass: 0.15 },
	robot: { draw: robot, h: 20, spin: 0.5, mass: 0.45 },
	astronaut: { draw: astronaut, h: 24, spin: 0.4, mass: 0.25 },
	cart: { draw: cart, h: 16, spin: 0.7, mass: 0.1 },
	anvil: { draw: anvil, h: 14, spin: 0.12, mass: 1 },
	piano: { draw: piano, h: 18, spin: 0.22, mass: 0.85 },
	phonebox: { draw: phonebox, h: 27, spin: 0.3, mass: 0.6 },
	motorbike: { draw: motorbike, h: 18, spin: 0.45, mass: 0.4 },
	door: { draw: door, h: 26, spin: 0.18, mass: 0.2 },
	clock: { draw: clock, h: 28, spin: 0.4, mass: 0.35 },
	idol: { draw: idol, h: 28, spin: 0.14, mass: 1 },
	car: { draw: car, h: 14, spin: 0.24, mass: 0.9 },
	crocodile: { draw: crocodile, h: 11, spin: 0.5, mass: 0.35 },
	bomb: { draw: bomb, h: 28, spin: 0.2, mass: 0.7 },
	// Not in the usual run of things: it finds one of its own.
	kin: { draw: () => {}, h: 14, spin: 0.3, mass: 0.6 }
};
/** What a click can turn up. `kin` only comes once in a while, on top of these. */
export const CARGO = Object.keys(kinds).filter((k) => k !== 'kin');
export const mass = (kind: string) => kinds[kind]?.mass ?? 0.1;

export interface Item {
	kind: string;
	x: number;
	/** Where on the sand it came from. */
	y: number;
	/** Height above that, negative while still buried. */
	z: number;
	v: number;
	age: number;
	seed: number;
	/** Its age when it stopped turning, if it has. */
	held?: number;
	/** Leaning over as it goes down. */
	tip?: number;
}
export const half = (kind: string) => kinds[kind]?.h ?? 18;

/** The drawing, a smaller one for things that only exist at full size, and the result. */
const big = new Pix(SIZE * S, SIZE * S);
const solo = new Pix(SIZE, SIZE);
const OUT = 84;
const pad = new Pix(OUT, OUT);
const lit = new Pix(OUT, OUT);
const votes = new Float32Array(12);

/** Draw one item turned by its tumble, sized by `scale`, clipped at the sand and at the hatch. */
export function item(b: Pix, q: Item, scale: number, x = q.x, ceil = -1e9, floor = q.y) {
	big.clear();
	const t = q.age + q.seed * 9;
	if (q.kind === 'man' || q.kind === 'sled' || q.kind === 'kin') {
		solo.clear();
		if (q.kind === 'sled') sled(solo, MID, MID + 8, 1);
		else if (q.kind === 'kin') hull(solo, { x: MID, y: MID, z: 0.31, vx: 0, t: q.age * 2, open: 0, busy: 1, wind: 0 });
		else figure(solo, MID, MID + 17, 1, { walked: q.age * 14, t: q.age * 3, flow: Math.sin(q.age * 1.7) * 3, face: 1 + Math.sin(q.age * 1.3) * 0.7 });
		for (let y = 0; y < big.h; y++) for (let i = 0; i < big.w; i++) big.d[y * big.w + i] = solo.d[Math.floor(y / S) * SIZE + Math.floor(i / S)];
	} else kinds[q.kind].draw(new Pen(big), t);
	const spin = kinds[q.kind]?.spin ?? (q.kind === 'man' ? 0.3 : 0.45);
	// It comes out of the sand upright and starts to turn once it is clear.
	const free = Math.max(0, (q.held ?? q.age) - 0.7);
	place(b, x, q.y - q.z, spin * (q.seed > 0.5 ? 1 : -1) * (free * free) / (free + 1.2) + (q.tip ?? 0), scale, ceil, floor);
}

/** Any other drawing, made once... */
export function cast(draw: Draw) {
	const p = new Pix(SIZE * S, SIZE * S).clear();
	draw(new Pen(p), 0);
	return p;
}
/** ...and then treated the same way: turned, reduced, lit from above and outlined. */
export function solid(b: Pix, what: Pix, x: number, y: number, turn: number, scale: number, floor = 1e9) {
	big.copy(what);
	place(b, x, y, turn, scale, -1e9, floor);
}

function place(b: Pix, x: number, y: number, turn: number, scale: number, ceil: number, floor: number) {
	reduce(turn, scale);
	light();
	const X = Math.round(x) - OUT / 2;
	const Y = Math.round(y) - OUT / 2;
	for (let j = 0; j < OUT; j++) {
		if (Y + j > floor) break;
		if (Y + j < ceil) continue;
		for (let i = 0; i < OUT; i++) if (lit.d[j * OUT + i] !== CLEAR) b.set(X + i, Y + j, lit.d[j * OUT + i]);
	}
}

/** Nine looks at the drawing for every pixel; whatever is seen most often goes in. */
function reduce(turn: number, scale: number) {
	pad.clear();
	const c = (Math.cos(turn) / scale) * S;
	const s = (Math.sin(turn) / scale) * S;
	const r = Math.min(OUT / 2 - 1, Math.ceil(MID * 1.25 * scale));
	const mid = MID * S;
	for (let j = -r; j < r; j++)
		for (let i = -r; i < r; i++) {
			votes.fill(0);
			let n = 0;
			for (let k = 0; k < 9; k++) {
				const x = i + ((k % 3) + 0.5) / 3;
				const y = j + (Math.floor(k / 3) + 0.5) / 3;
				const u = Math.floor(x * c + y * s + mid);
				const v = Math.floor(y * c - x * s + mid);
				if (u < 0 || v < 0 || u >= big.w || v >= big.h) continue;
				const t = big.d[v * big.w + u];
				if (t === CLEAR) continue;
				n++;
				// Lines and lights are small, and matter more than what is round them.
				votes[t] += t === 0 || t > 5 ? 1.4 : 1;
			}
			if (n < 5) continue;
			let best = 0;
			for (let t = 1; t < 12; t++) if (votes[t] > votes[best]) best = t;
			pad.d[(j + OUT / 2) * OUT + i + OUT / 2] = best;
		}
}

/** The light is in the hatch, so whatever faces up catches it, however it has turned. */
function light() {
	lit.copy(pad);
	const at = (x: number, y: number) => (x < 0 || y < 0 || x >= OUT || y >= OUT ? CLEAR : pad.d[y * OUT + x]);
	for (let y = 0; y < OUT; y++)
		for (let x = 0; x < OUT; x++) {
			const t = pad.d[y * OUT + x];
			const over = at(x, y - 1);
			const under = at(x, y + 1);
			// Black edge all round, so it holds against the beam.
			if (t === CLEAR) {
				if (over !== CLEAR || under !== CLEAR || at(x - 1, y) !== CLEAR || at(x + 1, y) !== CLEAR) lit.d[y * OUT + x] = 0;
			} else if (t > 0 && t < 7) {
				if (over === CLEAR && under !== CLEAR) lit.d[y * OUT + x] = t + 1;
				else if (under === CLEAR && over !== CLEAR) lit.d[y * OUT + x] = Math.max(1, t - 1);
			}
		}
}

/** Draws every kind before any repeats, never the same one twice running. */
export function bag() {
	let left: string[] = [];
	let last = '';
	let n = Math.floor(Math.random() * 1e6) * 23 + Math.floor(Math.random() * 12);
	return () => {
		if (n % 23 === 22) return n++, (last = 'kin');
		if (!left.length) left = [...CARGO];
		let k = Math.floor(hash(n++, 7) * left.length);
		if (left[k] === last) k = (k + 1) % left.length;
		last = left.splice(k, 1)[0];
		return last;
	};
}
