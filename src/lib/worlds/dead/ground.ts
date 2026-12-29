import { HOT, HOT_DARK, WARM } from '../palettes.ts';
import { GRAIN, type Pix } from '../pixels.ts';
import { clamp, ease, hash, lerp, noise, smooth } from '../stage.ts';
import { wind } from './wind.ts';

const TAU = Math.PI * 2;

/**
 * Loose sand running along the ground in a gust. It has no colour of its own: it only
 * lifts whatever light is already there, so it shows in front of the screens and nowhere else.
 */
export function blow(b: Pix, hz: number, t: number, blown: number) {
	const span = b.w + 80;
	for (let i = 0; i < b.w * 0.55; i++) {
		const k = hash(i, 1) ** 0.75;
		const speed = 0.45 + k * 0.9;
		const x = ((hash(i, 2) * span + blown * speed) % span) - 40;
		const g = wind(t, x);
		if (hash(i, 3) > g * 1.2) continue;
		const y = Math.round(hz + 5 + k * (b.h - hz - 7) + Math.sin(x * 0.045 + i) * 2);
		const len = 2 + g * 9 * speed;
		for (let q = 0; q < len; q++) {
			const c = b.get(Math.round(x) - q, y);
			if (c > 0 && c < 6) b.set(Math.round(x) - q, y, c + (q < len * 0.4 && c < 5 ? 2 : 1));
		}
	}
}

/** A ball of wire and tape that used to be somebody's collection, going where the wind goes. */
export class Weed {
	on = false;
	y = 0;
	private x = 0;
	private z = 0;
	private vx = 0;
	private vz = 0;
	private turn = 0;

	start(y: number) {
		Object.assign(this, { on: true, x: -16, y, z: 0, vx: 60, vz: 30, turn: 0 });
	}
	step(dt: number, t: number, W: number) {
		if (!this.on) return;
		const g = wind(t, this.x);
		this.vx += (26 + g * 120 - this.vx) * ease(1.1, dt);
		this.x += this.vx * dt;
		this.turn += (this.vx * dt) / 8;
		this.vz -= 190 * dt;
		this.z += this.vz * dt;
		if (this.z <= 0) {
			this.z = 0;
			// It catches on something, and jumps.
			this.vz = hash(Math.floor(this.x / 9), 6) > 0.45 ? 18 + g * 46 * hash(Math.floor(this.x), 7) : 9;
		}
		if (this.x > W + 24) this.on = false;
	}
	draw(b: Pix, s: number) {
		if (!this.on) return;
		const r = 8 * s;
		const cy = this.y - this.z - r;
		for (let i = -r; i < r; i++) b.set(this.x + i, this.y, 0);
		const at = (a: number, q: number): [number, number] => [this.x + Math.cos(a) * r * q, cy + Math.sin(a) * r * q];
		for (let k = 0; k < 13; k++) {
			const a = hash(k, 1) * TAU + this.turn;
			const c = a + 1.4 + hash(k, 2) * 1.6;
			b.line(...at(a, 0.75 + hash(k, 3) * 0.35), ...at(c, 0.75 + hash(k, 4) * 0.35), [2, 3, 3, 4, 5][k % 5]);
		}
		// A loose end.
		let [px, py] = at(this.turn, 1);
		for (let q = 0; q < 13; q++) {
			px -= 1;
			py += Math.sin(q * 0.8 - this.turn * 2) * 0.9;
			b.set(px, Math.min(py, this.y), 4);
		}
	}
}

/** Sand pushed up round something on its way out, or on its way back in. */
export interface Heap {
	x: number;
	y: number;
	/** Half its width. */
	w: number;
	/** 0 flat to 1 as high as it gets. */
	k: number;
	seed: number;
}
/** `light` is what the ground is getting at a point, negative where something stands in front. */
export function heap(b: Pix, h: Heap, light: (x: number, y: number) => number) {
	if (h.k < 0.03) return;
	const w = h.w * (0.75 + 0.25 * h.k);
	const x0 = Math.round(h.x);
	const base = Math.round(h.y) + 2;
	for (let i = -Math.ceil(w); i <= w; i++) {
		const u = i / w;
		const top = Math.round(((1 - u * u) * 6 + (noise(i * 0.28 + h.seed * 90, 7) - 0.5) * 5 * (1 - u ** 4)) * h.k);
		for (let j = 0; j < top; j++) {
			// Lit along the crest, and by the time it reaches the ground it is the ground.
			const lit = j === top - 1 ? 1.35 : j === top - 2 ? 1.1 : lerp(0.95, 0.55, j / top);
			const l = light(x0 + i, base - j);
			if (l < 0) continue;
			// Whatever it was catches some light, and throws a little back.
			const v = Math.max(l * lit + (j === top - 1 ? 0.35 : 0), (j === top - 1 ? 1.7 : 0.75) * h.k);
			b.set(x0 + i, base - j, clamp(Math.floor(v + GRAIN[(((base - j) & 63) << 6) | ((x0 + i) & 63)]), 0, 7));
		}
	}
}

/** Something long goes by under the sand. Nobody has seen the rest of it. */
export class Mole {
	on = false;
	x = 0;
	y = 0;
	private dir = 1;

	start(W: number, y: number) {
		this.dir = Math.random() > 0.5 ? 1 : -1;
		Object.assign(this, { on: true, x: this.dir > 0 ? -40 : W + 40, y });
	}
	step(dt: number, W: number) {
		if (!this.on) return;
		// It stops to listen.
		this.x += this.dir * dt * 62 * smooth(0.22, 0.4, noise(this.x * 0.012, 8) + 0.12);
		if (this.x < -60 || this.x > W + 60) this.on = false;
	}
	/** Light added at a point of the ground: the near side of the ridge catches it. */
	swell(x: number, y: number) {
		const u = (x - this.x) * this.dir;
		const v = (y - this.y - Math.sin(x * 0.03) * 3) / 6;
		if (u > 30 || u < -120 || v * v > 5) return 0;
		const body = u > 0 ? 1 - u / 30 : 1 + u / 120;
		return body * body * (Math.exp(-((v + 0.5) ** 2) * 2.2) * 3.1 - Math.exp(-((v - 0.9) ** 2) * 2.2) * 1.6);
	}
	/** Sand thrown off its back. */
	spray(b: Pix, t: number) {
		if (!this.on) return;
		for (let i = 0; i < 16; i++) {
			const q = (t * 1.6 + hash(i, 90)) % 1;
			const x = this.x + this.dir * (18 - hash(i, 91) * 40 - q * 14);
			b.set(x, this.y - 3 - Math.sin(q * Math.PI) * (4 + hash(i, 92) * 8), i % 3 ? 4 : 5);
		}
	}
	/** How far it lifts something standing on the sand here. */
	bump(x: number, y: number) {
		return this.on && Math.abs(y - this.y) < 30 ? Math.exp(-(((x - this.x) / 26) ** 2)) * 6 : 0;
	}
}

/** Old ordnance. Seconds since it went off. */
export function boom(b: Pix, x: number, y: number, a: number, s: number) {
	if (a > 2.6) return;
	const r = 78 * s * (1 - Math.exp(-a * 6));
	for (let j = Math.floor(y - r * 1.15); j <= y; j++)
		for (let i = Math.floor(x - r); i <= x + r; i++) {
			const q = Math.hypot((i - x) / r, (j - y) / (r * 1.1));
			if (q > 1) continue;
			const g = GRAIN[((j & 63) << 6) | (i & 63)];
			const heat = 1.35 - a * 3 - q * 0.8 + (noise(i * 0.09, j * 0.09 + a * 5) - 0.5) * 0.9;
			if (heat > g * 0.5) b.set(i, j, heat > 0.75 ? 7 : heat > 0.45 ? WARM : heat > 0.2 ? HOT : HOT_DARK);
			// Then smoke, rising.
			else if (g < 0.55 * (1 - q) * smooth(2.6, 0.5, a)) b.set(i, j - a * 9, a < 0.9 ? 3 : 2);
		}
}

/**
 * Now and then something under there takes hold of the other end: a long limb, up the
 * beam and round whatever it finds. `reach` 0 to 1 is how much of the way it has come.
 */
export function arm(b: Pix, x: number, y: number, tx: number, ty: number, reach: number, t: number, s: number) {
	if (reach <= 0.01) return;
	const taut = smooth(0.8, 1, reach);
	const L = Math.hypot(tx - x, ty - y) * reach;
	/** Centre line. It climbs in slow waves, and shakes when it pulls. */
	const spot = (k: number): [number, number] => {
		const q = k * reach;
		const wave = Math.sin(q * 9 - t * 3.4) * lerp(15, 6, taut) + Math.sin(q * 17 + t * 5) * 2.5;
		return [lerp(x, tx, q) + wave * Math.sin(Math.min(1, k * 1.15) * Math.PI) * s + Math.sin(t * 47 + q * 9) * 0.8 * taut, y - L * k];
	};
	// The end of it curls round and holds on.
	const curl: Array<[number, number]> = [];
	const [hx, hy] = spot(1);
	for (let q = 0; q <= 34; q++) {
		const k = q / 34;
		const a = -Math.PI / 2 + k * lerp(2.6, 5.6, taut);
		const r = lerp(11, 5, k) * s;
		const [px, py] = curl.at(-1) ?? [hx, hy];
		curl.push([px + (Math.cos(a) * r * 5.6) / 34, py + (Math.sin(a) * r * 5.6) / 34]);
	}
	const n = Math.ceil(L);
	const line: Array<[number, number, number]> = [];
	for (let q = 0; q <= n; q++) line.push([...spot(q / n), lerp(9, 3.6, (q / n) ** 0.7) * s]);
	curl.forEach(([px, py], q) => line.push([px, py, lerp(3.6, 0.9, q / 34) * s]));
	for (const [px, py, w] of line) b.ellipse(px, py, w + 1.2, w + 1.2, 0);
	line.forEach(([px, py, w], q) => {
		b.ellipse(px, py, w, w, 2);
		b.ellipse(px - w * 0.22, py, w * 0.72, w * 0.8, 3);
		if (q % 6 < 4) b.rect(px - w * 0.72, py, Math.max(1, w * 0.4), 1, 4);
	});
	// Suckers down the shaded side.
	line.forEach(([px, py, w], q) => {
		if (q % 7 || w < 1.6) return;
		b.ellipse(px + w * 0.55, py, Math.max(1, w * 0.3), Math.max(1, w * 0.26), 5);
		b.set(px + w * 0.55, py, 0);
	});
	// It has to come out of somewhere.
	for (let i = -18; i <= 18; i++) {
		const h = Math.round((1 - (i / 18) ** 2) * 6 * clamp(reach * 4, 0, 1) + hash(i, 12) * 2);
		for (let j = 0; j < h; j++) b.set(x + i * s, y + 3 - j, j === h - 1 ? 5 : 3);
	}
}
