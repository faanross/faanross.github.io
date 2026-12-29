import type { Pix } from '../pixels.ts';
import { hash, noise, smooth } from '../stage.ts';

/**
 * What the sets pick up when nobody is transmitting. A programme gives a tone for a point
 * on the tube: `u` and `v` run -1 to 1 across the glass, `t` is seconds since it came on.
 */
type Programme = (u: number, v: number, t: number, feed: Pix) => number;

const PROGRAMMES: Programme[] = [
	// Test bars.
	(u, v) => {
		const k = Math.floor((u + 1) * 3.5);
		if (v > 0.62) return [0, 7, 0, 2, 0, 3, 0][k] ?? 0;
		return v > 0.44 ? [1, 4, 2, 5, 3, 6, 4][k] : [6, 5, 4, 3, 5, 2, 1][k];
	},
	// Somebody's heart, or something's.
	(u, v, t) => {
		const x = (u + 1) / 2;
		const head = (t * 0.55) % 1.15;
		const q = (x * 2.2) % 1;
		const y = q > 0.4 && q < 0.46 ? -0.55 * ((q - 0.4) / 0.06) : q >= 0.46 && q < 0.54 ? -0.55 + ((q - 0.46) / 0.08) * 1.05 : q >= 0.54 && q < 0.6 ? 0.5 - ((q - 0.54) / 0.06) * 0.5 : Math.sin(q * 9) * 0.03;
		if (x < head && x > head - 0.75 && Math.abs(v - y) < 0.11) return x > head - 0.12 ? 7 : 6;
		return (Math.abs((u * 3) % 1) < 0.1 || Math.abs((v * 3) % 1) < 0.12 ? 2 : 1);
	},
	// Film leader. It never gets to the picture.
	(u, v, t) => {
		const r = Math.hypot(u * 1.15, v);
		if (Math.abs(r - 0.72) < 0.06 || Math.abs(r - 0.5) < 0.05) return 0;
		const a = (Math.atan2(u, -v) / (Math.PI * 2) + 1) % 1;
		if (Math.abs(u) < 0.03 || Math.abs(v) < 0.04) return 1;
		return a < t % 1 ? 4 : 6;
	},
	// The news. Nobody has told them.
	(u, v, t) => {
		const nod = Math.sin(t * 2.2) * 0.04;
		if (v > 0.66) return hash(Math.floor(u * 9 + t * 5), 4) > 0.45 && Math.abs(v - 0.82) < 0.08 ? 0 : 6;
		if (((u - nod) / 0.27) ** 2 + ((v + 0.22 - nod) / 0.4) ** 2 < 1) {
			if (Math.abs(v - 0 - nod) < 0.05 + 0.06 * hash(Math.floor(t * 8), 2) && Math.abs(u - nod) < 0.1) return 5;
			return v < -0.38 ? 0 : 1;
		}
		if (v > 0.14 && Math.abs(u) < 0.32 + (v - 0.14) * 0.9) return Math.abs(u) < 0.05 ? 6 : 0;
		return u > 0.45 && v < -0.2 && u < 0.85 && v > -0.75 ? 6 : 3;
	},
	// A road at night, and somebody driving too fast.
	(u, v, t) => {
		if (v < -0.1) return hash(Math.floor(u * 20), Math.floor(v * 16)) > 0.96 ? 5 : v > -0.16 - noise(u * 3, 1) * 0.3 ? 1 : 0;
		const d = 1 / (v + 0.13);
		const x = u - Math.sin(t * 0.9 + d * 0.16) * 0.012 * d * d * 0.2;
		if (Math.abs(x) < 0.07 * (v + 0.13) && (d * 0.7 + t * 5) % 1 < 0.5) return 7;
		if (Math.abs(Math.abs(x) - 0.85 * (v + 0.1)) < 0.04) return 5;
		return Math.abs(x) < 0.85 * (v + 0.1) ? 1 : 2;
	},
	// This very place, from somewhere high up.
	(u, v, t, feed) => {
		if (u > 0.55 && u < 0.72 && v > -0.78 && v < -0.58) return t % 1 < 0.5 ? 7 : 1;
		// Pushed two stops, or there would be nothing to see.
		const c = feed.get(Math.floor(((u + 1) / 2) * feed.w), Math.floor(((v + 1) / 2) * feed.h));
		return c > 7 ? c : Math.min(7, c + 1 + +(c > 1));
	},
	// Somebody leaning in close to the lens. You have met.
	(u, v, t) => {
		const look = Math.round(Math.sin(t * 1.7) * 1.2) * 0.09;
		for (let k = 0; k < 6; k++) {
			const [x, y, r] = [[-0.55, -0.42, 0.2], [0, -0.55, 0.24], [0.55, -0.42, 0.2], [-0.56, 0.12, 0.25], [0, 0.06, 0.19], [0.55, 0.12, 0.25]][k];
			const q = Math.hypot(u - x, (v - y) * 0.85) / r;
			if (q > 1) continue;
			const shut = smooth(0, 0.08, 0.1 - Math.abs(((t * 0.7 + k * 0.04) % 1) - 0.5));
			if (shut > 0.5) return Math.abs(v - y) < 0.05 ? 0 : 4;
			return Math.hypot(u - x - look, v - y) < r * 0.5 ? 0 : 7;
		}
		if (Math.abs(v - 0.62) < 0.06 && Math.abs(u) < 0.42) return Math.floor((u + 1) * 7) % 3 ? 0 : 7;
		return v < -0.75 ? 2 : 3;
	}
];
export const CCTV = 5;
export const LENGTH = 3.6;

/** One set wanders off to another station for a moment, never two at once. */
export class Channels {
	private next = 17;
	private left: number[] = [];
	private at = -99;
	set = -1;
	show = 0;

	/** `free` says whether a set has nothing better to do. */
	step(t: number, free: (i: number) => boolean) {
		if (this.set >= 0 && (t > this.at + LENGTH || !free(this.set))) this.set = -1;
		if (this.set >= 0 || t < this.next) return;
		this.next = t + 13 + Math.random() * 13;
		const i = Math.floor(Math.random() * 6);
		if (!free(i)) return;
		if (!this.left.length) this.left = PROGRAMMES.map((_, k) => k).sort(() => Math.random() - 0.5);
		this.show = this.left.pop()!;
		this.set = i;
		this.at = t;
	}
	/** Tone at a point on the tube, or null while there is only snow. */
	tone(u: number, v: number, t: number, feed: Pix) {
		const a = t - this.at;
		return a < 0.3 || a > LENGTH - 0.25 ? null : PROGRAMMES[this.show](u, v, a, feed);
	}
}
