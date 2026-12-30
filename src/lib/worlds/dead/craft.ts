import { HOT, HOT_DARK, WARM, WARM_DARK } from '../palettes.ts';
import { GRAIN, type Pix } from '../pixels.ts';
import { clamp, hash, lerp, noise, smooth } from '../stage.ts';

/** The thing overhead. Distances below are in its own pixels; `z` scales them. */
export interface Craft {
	/**
	 * Whole pixels, and it never tilts: the hull moves as one piece. A tilt this small can only
	 * be drawn as steps, and the steps run along the hull as it changes.
	 */
	x: number;
	y: number;
	z: number;
	/** Horizontal speed, which the cables lag behind. */
	vx: number;
	t: number;
	/** The belly hatch, 0 shut to 1 open. */
	open: number;
	/** Is it lifting something? Winds the lamps up. */
	busy: number;
	/** Wind, -1 to 1: the cables feel it. */
	wind: number;
	/** Whoever is leaning out of the side. */
	pilot?: { back(b: Pix, c: Craft): void; front(b: Pix, c: Craft): void };
}

const TAU = Math.PI * 2;
export const REACH = 96;
/** How flat a level circle looks from where we stand: the same for everything underneath. */
const FLAT = 17.5 / REACH;
/** The hatch, in the middle of the underside: how far down it hangs, and its radius. */
export const HATCH = { y: 8, r: 24, ry: 24 * FLAT };

/**
 * Cleaner than the desert's stipple: only a narrow band between tones is dithered.
 * Give it coordinates on the object, not the screen, or the surface crawls as it moves.
 */
export const metal = (v: number, x: number, y: number) =>
	clamp(Math.floor(v + 0.5 + (GRAIN[((y & 63) << 6) | (x & 63)] - 0.5) * 0.62), 0, 7);

type Shade = (u: number, v: number, x: number, y: number, up: number, down: number) => number;

/**
 * An ellipse on the hull. The shader gets pixel coordinates that travel with the craft,
 * and its distance to the top and bottom edge.
 */
function disc(b: Pix, c: Craft, ox: number, oy: number | ((u: number) => number), rx: number, ry: number, fn: Shade) {
	const X = c.x + ox * c.z;
	const RX = rx * c.z;
	const RY = ry * c.z;
	for (let i = Math.floor(X - RX); i <= Math.ceil(X + RX); i++) {
		const u = (i + 0.5 - X) / RX;
		if (u * u >= 1) continue;
		const Y = c.y + (typeof oy === 'number' ? oy : oy(u)) * c.z;
		const h = RY * Math.sqrt(1 - u * u);
		const y0 = Math.round(Y - h);
		const y1 = Math.max(y0, Math.round(Y + h) - 1);
		for (let j = y0; j <= y1; j++) b.set(i, j, fn(u, (j + 0.5 - Y) / RY, i - c.x + 512, j - c.y + 512, j - y0, y1 - j));
	}
}

/* ------------------------------------------------------------------- lamps -- */

const LAMPS = 26;
const around = (a: number) => a - Math.floor(a);
/** Distance behind a runner on a loop of length 1. */
const tail = (k: number, head: number, len: number) => Math.max(0, 1 - around(head - k) / len);

/** Slow sequences, one after another. `k` is the lamp's place on the loop, 0 to 1. */
const SHOWS: Array<(k: number, t: number, i: number) => number> = [
	// One light goes round, trailing.
	(k, t) => tail(k, t / 7, 0.34),
	// Two meet, pass and part.
	(k, t) => Math.max(tail(k, t / 9, 0.2), tail(1 - k, t / 9 + 0.25, 0.2)),
	// It breathes.
	(_, t) => 0.18 + 0.82 * (0.5 - 0.5 * Math.cos(t * 0.9)) ** 2,
	// It says something: a new word every couple of seconds.
	(_, t, i) => {
		const w = Math.floor(t / 2.2);
		const f = smooth(0, 0.5, t - w * 2.2);
		return lerp(+(hash(i >> 1, w) > 0.55), +(hash(i >> 1, w + 1) > 0.55), f) * 0.95;
	},
	// It fills from the back to the front, and empties.
	(k, t) => smooth(-0.06, 0.06, 0.5 - 0.62 * Math.cos(t * 0.6) - Math.abs(around(k + 0.25) - 0.5) * 2 * 0.9),
	// Thirds turn, stop, turn.
	(k, t) => smooth(0.35, 0.6, 0.5 + 0.5 * Math.cos((k - (Math.floor(t / 1.8) + smooth(0.2, 1, (t / 1.8) % 1)) / 9) * TAU * 3))
];
const SHOW_FOR = 15;

function lamp(i: number, c: Craft) {
	const k = i / LAMPS;
	const n = Math.floor(c.t / SHOW_FOR);
	const at = c.t - n * SHOW_FOR;
	const pick = (q: number) => SHOWS[((q % SHOWS.length) + SHOWS.length) % SHOWS.length](k, c.t, i);
	const calm = lerp(pick(n), pick(n + 1), smooth(SHOW_FOR - 2.5, SHOW_FOR, at));
	const wound = Math.max(tail(k, c.t * 0.55, 0.3), tail(k, c.t * 0.55 + 0.5, 0.3), 0.25);
	return lerp(calm, wound, c.busy);
}

/* -------------------------------------------------------------------- hull -- */

const lonOf = (u: number, v: number) => Math.asin(clamp(u / Math.sqrt(Math.max(0.02, 1 - v * v)), -1, 1));

/** The side wall is this high, and thins to nothing at the two ends, where the plates meet. */
const wall = (u: number) => -5 * (1 - Math.abs(u) ** 9);

/**
 * The very edge, at the two ends. One pixel per column leaves gaps where the curve gets
 * steep, so there it is drawn as one line: over the top, round the nose and back underneath.
 */
function lip(b: Pix, c: Craft) {
	const { z } = c;
	const R = REACH * z;
	for (const s of [-1, 1]) {
		const spot = (a: number): [number, number] => {
			// 0 on the upper edge, 1 at the very tip, 2 on the lower edge.
			const u = s * Math.sin(lerp(0.93, Math.PI / 2, 1 - Math.abs(a - 1)));
			const up = a < 1 ? -1 : 1;
			const h = 17.5 * z * Math.sqrt(Math.max(0, 1 - u * u));
			const x = c.x + u * R - (s > 0 ? 1 : 0);
			return [x, c.y + Math.round(up < 0 ? wall(u) * z - h : h - 1)];
		};
		const n = 48;
		let p = spot(0);
		for (let i = 1; i <= n; i++) {
			const a = (i / n) * 2;
			const q = spot(a);
			// The light slides off it on the way round.
			b.line(...p, ...q, s < 0 ? (a < 0.9 ? 6 : a < 1.15 ? 5 : 4) : a < 1.05 ? 4 : 3);
			p = q;
		}
		// A lamp in the nose, one side and then the other.
		const [x, y] = spot(1);
		if (Math.sin(c.t * 1.3 + (s > 0 ? Math.PI : 0)) > 0.45) b.rect(x, y - 1, 1, 2, 7);
	}
}

/** The dome: a smooth cap over one row of windows, all cut to the same pattern. */
function cupola(b: Pix, c: Craft) {
	const { z } = c;
	disc(b, c, 0, -27, 27, 21, (u, v, x, y, up) => {
		if (up === 0) return u < 0.2 ? 6 : u < 0.6 ? 5 : 4;
		if (up === 1 && u < -0.05) return 5;
		const n = Math.sqrt(Math.max(0, 1 - u * u - v * v));
		return metal(0.9 + Math.max(0, -u * 0.62 - v * 0.6 + n * 0.3) * 3.2, x, y);
	});
	// The band they sit in, following the curve of the dome.
	const R = 24.5 * z;
	const tall = Math.max(2, Math.round(4 * z));
	const top = Math.round(-39.5 * z);
	const sag = (dx: number) => Math.round((1 - Math.sqrt(Math.max(0, 1 - (dx / R) ** 2))) * 2.4 * z);
	for (let dx = -Math.floor(R); dx <= R; dx++) {
		const y = c.y + top + sag(dx);
		b.rect(c.x + dx, y - 1, 1, tall + 2, 0);
		b.set(c.x + dx, y - 2, dx < -R * 0.2 ? 5 : dx < R * 0.5 ? 4 : 3);
		b.set(c.x + dx, y + tall + 1, dx < 0 ? 4 : 3);
	}
	for (let k = -3; k <= 3; k++) {
		const a = k * 0.43;
		const w = Math.max(1, Math.round(6.4 * z * Math.cos(a)));
		const x0 = Math.round(Math.sin(a) * R * 0.97 - w / 2);
		for (let q = 0; q < w; q++) {
			const y = c.y + top + sag(x0 + (w >> 1));
			b.rect(c.x + x0 + q, y, 1, tall, (_, j) => (j === y ? HOT : j === y + tall - 1 ? HOT_DARK : WARM_DARK));
		}
	}
}

/** Everything above and behind the beam. */
export function hull(b: Pix, c: Craft) {
	const { z, t } = c;
	const at = (ox: number, oy: number): [number, number] => [c.x + Math.round(ox * z), c.y + Math.round(oy * z)];

	// Aerials on the shoulders.
	for (const [ox, oy, len, lean] of [[-46, -22, 25, -3], [-39, -24, 12, -1], [37, -24, 18, 3]]) {
		const [x0, y0] = at(ox, oy);
		b.line(x0 + 1, y0, x0 + lean * z + 1, y0 - len * z, 1);
		b.line(x0, y0, x0 + lean * z, y0 - len * z, 3);
		b.rect(x0 - 1, y0 - 3, 3, 3, 3);
		b.rect(x0 + lean * z - 1, y0 - len * z - 1, 2, 2, Math.sin(t * 1.1 + ox) > 0.55 ? HOT : 2);
	}

	c.pilot?.back(b, c);

	cupola(b, c);
	// Shoulders: plated, lit hard from the upper left.
	disc(b, c, 0, 0, 78, 31, (u, v, x, y, up) => {
		// Only the top of this ellipse is hull. Below it is sky, and stays see-through.
		if (v > 0.2) return -1;
		if (up === 0) return u < -0.25 ? 6 : u < 0.2 ? 5 : u < 0.6 ? 4 : 3;
		const lon = lonOf(u, v);
		const n = Math.sqrt(Math.max(0, 1 - u * u - v * v));
		const lat = v < -0.72 ? 0 : v < -0.5 ? 1 : 2;
		const per = [0.5, 0.36, 0.27][lat];
		const sec = lon / per + 20.5 + lat * 0.4;
		const f = sec - Math.floor(sec);
		const id = Math.floor(sec) + lat * 50;
		if (f < 0.07 || Math.abs(v + 0.72) < 0.022 || Math.abs(v + 0.5) < 0.022) return 0;
		let q = 0.75 + Math.max(0, -u * 0.72 - v * 0.55 + n * 0.22) * 3.7 + (hash(id, 3) - 0.5) * 0.9;
		// Plate edges catch the light; some plates are scorched or gone.
		if (f < 0.14) q += 0.8;
		if (hash(id, 7) > 0.86) return (y + (x >> 2)) & 1 ? 0 : 1;
		if (hash(id, 9) > 0.8 && f > 0.35 && f < 0.75 && (y & 1)) q -= 1.1;
		return metal(q - noise(x * 0.12 + 40, y * 0.2) * 0.7 + 0.2, x, y);
	});
	// Rim: the side wall, then the flat underside.
	disc(b, c, 0, wall, REACH, 17.5, (u, v, x, y, up) => {
		if (v > 0.3) return -1;
		if (up === 0) return u < 0 ? 6 : u < 0.55 ? 5 : 4;
		if (up === 1) return u < -0.35 ? 5 : u < 0.4 ? 4 : 3;
		return Math.abs(Math.sin(Math.asin(u) * 23)) < 0.16 ? 0 : metal(2.6 - u * 1.1, x, y);
	});
	c.pilot?.front(b, c);
	const lit = Array.from({ length: LAMPS }, (_, i) => lamp(i, c));
	disc(b, c, 0, 0, REACH, 17.5, (u, v, x, y, up, down) => {
		const r = Math.sqrt(u * u + v * v);
		const a = Math.atan2(v, u) / TAU + 1;
		if (down === 0) return u < -0.2 ? 4 : 3;
		if (r > 0.95 || up === 0) return 1;
		const spill = c.open * Math.max(0, 1.1 - r) * 1.7;
		if (r > 0.78) {
			// The lamp track, catching light from whichever lamp is near.
			const k = a * LAMPS;
			const i = Math.round(k);
			const near = 1 - Math.abs(k - i) * 1.5;
			return metal(0.35 + Math.max(0, near) * lit[i % LAMPS] * 2.1 + spill * 0.3, x, y);
		}
		if (r > 0.755) return 0;
		const sec = a * 20 + 0.5;
		const f = sec - Math.floor(sec);
		if (f < 0.09) return 0;
		return metal(1.05 + (hash(Math.floor(sec) % 20, 21) - 0.5) * 0.5 - u * 0.3 - v * 0.2 + spill, x, y);
	});
	for (let i = 0; i < LAMPS; i++) {
		const a = (i / LAMPS) * TAU;
		const s = Math.sin(a);
		const l = lit[i];
		const [px, py] = at(Math.cos(a) * REACH * 0.87, s * 17.5 * 0.86);
		const w = Math.max(1, Math.round(lerp(2, 5, Math.abs(s)) * z));
		const h = s > 0.25 ? Math.max(1, Math.round(2 * z)) : 1;
		b.rect(px - w / 2, py - h / 2, w, h, l > 0.85 ? 7 : l > 0.6 ? WARM : l > 0.35 ? 5 : l > 0.15 ? 4 : 2);
	}

	lip(b, c);

	belly(b, c);
	mouth(b, c);
	petals(b, c, false);
}

/**
 * The turret in the middle of the underside, in two shallow steps and a collar. We are below
 * it, so of every step we see the wall on the near side, which is the upper one, and then
 * its flat face.
 */
function belly(b: Pix, c: Craft) {
	const { z, t } = c;
	const step = (r: number, from: number, to: number, wall: (a: number) => number, face: Shade) => {
		const R = r * z;
		for (let i = Math.floor(-R); i < R; i++) {
			const u = (i + 0.5) / R;
			if (u * u >= 1) continue;
			const h = R * FLAT * Math.sqrt(1 - u * u);
			const y0 = Math.round(from * z - h);
			const y1 = Math.round(to * z - h);
			const y2 = Math.round(to * z + h);
			const a = Math.asin(u);
			b.set(c.x + i, c.y + y0 - 1, 0);
			for (let j = y0; j < y1; j++) b.set(c.x + i, c.y + j, wall(a));
			for (let j = y1; j <= y2; j++) b.set(c.x + i, c.y + j, face(u, (j - to * z) / (R * FLAT), i + 512, j + 512, j - y1, y2 - j));
			b.set(c.x + i, c.y + y2 + 1, 0);
		}
	};
	const glow = c.open * 1.7;
	/** The edge between wall and face is what catches the light. */
	const edge = (u: number) => (u < -0.35 ? 5 : u < 0.3 ? 4 : 3);
	step(61, 0, 3, (a) => (Math.abs(Math.sin(a * 15)) < 0.2 ? 0 : a < 0 ? 3 : 2), (u, v, x, y, up) => {
		if (up === 0) return edge(u);
		return metal(1.2 - u * 0.45 - v * 0.25 + glow * Math.max(0, 1.2 - Math.hypot(u, v)), x, y);
	});
	// Small lights set into it, taking turns.
	for (let k = 0; k < 14; k++) {
		const a = ((k + 0.5) / 14) * TAU;
		const px = Math.round(Math.cos(a) * 51 * z);
		const py = Math.round((3 + Math.sin(a) * 51 * FLAT) * z);
		b.rect(c.x + px - 1, c.y + py, Math.max(1, Math.round(2 * z)), 1, (k + Math.floor(t * 0.8)) % 7 === 0 ? HOT : 3);
	}
	step(41, 3, 5.5, (a) => (a < -0.2 ? 3 : 2), (u, v, x, y, up) => {
		if (up === 0) return edge(u);
		return metal(1.5 - u * 0.6 - v * 0.3 + glow * Math.max(0, 1.3 - Math.hypot(u, v)), x, y);
	});
	step(HATCH.r + 3.5, 5.5, HATCH.y, (a) => (a < 0.2 ? 3 : 2), (u, _v, _x, _y, up, down) => (up === 0 ? (u < 0.1 ? 6 : 5) : down === 0 ? 4 : 2));
}

/** The way in, lit from inside. Shut, the blades cover it. */
function mouth(b: Pix, c: Craft) {
	const o = smooth(0, 0.12, c.open);
	disc(b, c, 0, HATCH.y, HATCH.r, HATCH.ry, (u, v, _x, _y, up) => (o < 0.5 ? 0 : up === 0 ? HOT_DARK : Math.hypot(u, v) > 0.86 ? HOT : 7));
}

/**
 * Eight blades hinged round the edge. Shut, they lie flat and meet in the middle; then they
 * swing down, past straight, and hang round the beam. The far ones are the lower ones: we see
 * their lit insides, and they go behind the beam.
 */
export function petals(b: Pix, c: Craft, near: boolean) {
	const shut = c.open < 0.015;
	if (shut && near) return;
	const N = 8;
	const k0 = smooth(0, 1, c.open);
	const th = k0 * 1.88;
	const { r: R, y: hy } = HATCH;
	const order = Array.from({ length: N }, (_, k) => ((k + 0.5) / N) * TAU).sort((p, q) => Math.sin(q) - Math.sin(p));
	const leak = 0.5 + 0.5 * Math.sin(c.t * 0.8);
	for (const a of order) {
		if (!shut && Math.sin(a) < 0 !== near) continue;
		const p = (along: number, da: number): [number, number] => {
			const rad = R - R * Math.cos(th) * along;
			const drop = R * Math.sin(th) * along * 0.98;
			return [c.x + Math.round(Math.cos(a + da) * rad * c.z), c.y + Math.round((hy + Math.sin(a + da) * rad * FLAT + drop) * c.z)];
		};
		// Hinged out there a wedge would spread. These keep their width, and end in a blunt point.
		const out = 1 / Math.max(1, 1 - Math.cos(th));
		const side = (s: number) => [p(0, 0.385 * s), p(0.6, lerp(0.385, 0.36 * lerp(1, out, 0.6), k0) * s), p(1, lerp(0.385, 0.2 * out, k0) * s)];
		const [l, q] = Math.cos(a + 0.2) < Math.cos(a - 0.2) ? [side(1), side(-1)] : [side(-1), side(1)];
		// Either the lit inside or the dark back, depending on whether we are looking up past it.
		const inside = !shut && -Math.sin(a) * Math.sin(th) < -Math.cos(th) * FLAT;
		const [mx, my] = p(0, 0);
		const [ex, ey] = p(1, 0);
		const long = Math.max(1, Math.hypot(ex - mx, ey - my));
		// Turned metal takes the light in clean bands, not in grain.
		const grey = 1.9 - Math.cos(a) * 0.9;
		b.poly([...l, ...[...q].reverse()].flat(), (x, y) => {
			const k = clamp(((x - mx) * (ex - mx) + (y - my) * (ey - my)) / (long * long), 0, 1);
			return inside ? (k < 0.3 ? 5 : k < 0.68 ? 4 : 3) : clamp(Math.round(grey - (shut ? 0.4 : k * 0.5)), 1, shut ? 2 : 3);
		});
		const run = (e: Array<[number, number]>, i: number) => {
			for (let n = 0; n < e.length - 1; n++) b.line(...e[n], ...e[n + 1], i);
		};
		if (shut) run(l, 1);
		else {
			run(l, inside ? 6 : 4);
			run(q, inside ? 2 : 0);
			b.line(...l[2], ...q[2], 6);
		}
	}
	if (shut) {
		// The point where they meet has a lamp in it.
		const y = c.y + Math.round(hy * c.z);
		const w = Math.max(1, Math.round(2.4 * c.z));
		b.rect(c.x - w, y - 1, w * 2, 3, 0);
		b.rect(c.x - w + 1, y, w * 2 - 2, 1, leak > 0.5 ? 6 : 4);
	}
}

/** Cable and hook, trailing. They hang in front of everything. */
export function cables(b: Pix, c: Craft) {
	const { z, t } = c;
	for (const [i, ox, len] of [[0, -74, 22], [1, -58, 34], [2, -44, 17], [3, 43, 27], [4, 57, 38], [5, 73, 19]]) {
		const s = Math.sign(ox);
		let px = c.x + ox * z;
		let py = c.y + Math.round((15.5 * Math.sqrt(1 - (ox / 100) ** 2) + 1) * z);
		b.rect(px - 1, py - 1, 3, 2, 3);
		const n = len * z;
		let dx = 0;
		for (let q = 0; q < n; q++) {
			const k = q / n;
			dx = Math.sin(t * 0.8 + i * 1.7 + k * 2.6) * 0.3 * k - clamp(c.vx * 0.006, -0.8, 0.8) * k + c.wind * 0.4 * k + s * c.open * 0.45 * k;
			px += dx;
			py++;
			b.set(px, py, q % 4 === 3 ? 5 : 3);
		}
		// Grapple.
		b.rect(px - 1, py, 3, 2, 4);
		b.line(px - 1, py + 2, px - 3, py + 4, 5);
		b.line(px - 3, py + 4, px - 2, py + 6, 6);
		b.line(px + 1, py + 2, px + 3, py + 4, 5);
		b.line(px + 3, py + 4, px + 2, py + 6, 6);
	}
}

/* -------------------------------------------------------------------- beam -- */

/** A cone of rising grain from the hatch to a pool on the ground at (lx, ly). */
export function beam(b: Pix, c: Craft, lx: number, ly: number, half: number, power: number, now: number, search = false) {
	if (power < 0.03) return;
	const y0 = Math.round(c.y + HATCH.y * c.z);
	const r0 = HATCH.r * 0.8 * c.z * (search ? 0.35 : 1);
	for (let j = y0; j < ly; j++) {
		const k = (j - y0) / (ly - y0);
		const m = lerp(c.x, lx, k);
		const h = lerp(r0, half, k);
		// Hoops of light climbing the shaft.
		const hoop = search ? 0 : around((j + now * 46) / 30) < 0.1 ? 0.3 : 0;
		for (let i = Math.ceil(m - h); i <= m + h; i++) {
			const u = Math.abs(i - m) / h;
			const g = GRAIN[(((j + Math.floor(now * (search ? 0 : 70))) & 63) << 6) | (i & 63)];
			const v = ((search ? 0.3 : 0.56) - k * 0.2 + hoop) * power * (u > 0.93 ? 1.7 : 1 - u * 0.35);
			if (g < v * 0.5) b.set(i, j, g < v * 0.11 ? 7 : HOT);
			else if (g < v) b.set(i, j, HOT_DARK);
		}
	}
}
