import { HOT, HOT_DARK, WARM } from '../palettes.ts';
import { GRAIN, type Pix } from '../pixels.ts';
import { clamp, hash, lerp, smooth } from '../stage.ts';

/** What the sky events need to know about the scene. */
export interface Sky {
	W: number;
	hz: number;
	/** Top of the far ridge at each column: distant things pass behind it. */
	ridge: Int16Array;
	/** Where the sky is open: right of the sign, or below it on a phone. */
	x0: number;
	y0: number;
	s: number;
	/** Somewhere up high to land, if there is room above it. */
	perch: { x: number; y: number } | null;
	/** Where the pterodactyl is right now, if it is about. */
	beast: [number, number] | null;
}
/** `k` runs 0 to 1 over the event, `a` is seconds; `r` is fixed per event. */
type Event = { id: string; last: number; when?: (w: Sky) => boolean; draw: (b: Pix, w: Sky, k: number, a: number, r: (n: number) => number) => void };

const put = (b: Pix, w: Sky, x: number, y: number, i: number) => {
	x = Math.round(x);
	y = Math.round(y);
	if (x >= 0 && x < w.W && y < w.ridge[x]) b.set(x, y, i);
};
/** Fractions of the open sky. */
const X = (w: Sky, k: number) => lerp(w.x0, w.W, k);
const Y = (w: Sky, k: number) => lerp(w.y0, w.hz, k);
const stipple = (x: number, y: number, v: number) => GRAIN[((Math.round(y) & 63) << 6) | (Math.round(x) & 63)] < v;

/** When it touches down on its perch, and when it has seen enough. */
const LANDS = 7.5;
const LEAVES = 18.5;

const EVENTS: Event[] = [
	{
		id: 'meteor',
		last: 1.5,
		draw(b, w, k, _a, r) {
			const d = r(1) > 0.5 ? 1 : -1;
			const x0 = X(w, 0.5 - d * (0.1 + r(2) * 0.35));
			const y0 = Y(w, 0.05 + r(3) * 0.2);
			const go = 1 - (1 - clamp(k * 1.6, 0, 1)) ** 2;
			const len = (w.W - w.x0) * (0.36 + r(4) * 0.2);
			const n = 70;
			const dim = 1 - smooth(0.45, 1, k);
			for (let q = 0; q < n; q++) {
				const e = go - q / n / 1.9;
				if (e < 0) break;
				const x = x0 + d * e * len;
				const y = y0 + e * len * 0.34;
				if (q < 3 ? k < 0.62 : stipple(x, y, (1 - q / n) * dim)) put(b, w, x, y, q < 3 ? 7 : q < 14 ? 6 : q < 34 ? 4 : 3);
			}
		}
	},
	{
		id: 'satellite',
		last: 26,
		draw(b, w, k, a, r) {
			const d = r(1) > 0.5 ? 1 : -1;
			const x = d > 0 ? lerp(-12, w.W + 12, k) : lerp(w.W + 12, -12, k);
			const y = Y(w, 0.1 + r(2) * 0.2) - Math.sin(k * Math.PI) * 9;
			// Dim, but its panels catch the sun now and then.
			const flare = Math.max(0, Math.sin(a * 0.9 + r(3) * 6)) ** 24;
			for (const o of [-4, -3, 3, 4]) put(b, w, x + o, y, flare > 0.4 ? 6 : 2);
			for (const o of [-1, 0, 1]) put(b, w, x + o, y, flare > 0.6 ? 7 : 4);
			put(b, w, x, y - 1, 3);
			if (a % 2.4 < 0.22) put(b, w, x, y + 1, HOT);
		}
	},
	{
		id: 'pterodactyl',
		last: 21,
		draw(b, w, k, a, r) {
			const d = r(1) > 0.5 ? 1 : -1;
			const s = w.s * (1 + r(4) * 0.35);
			const x = Math.round(d > 0 ? lerp(-40, w.W + 40, k) : lerp(w.W + 40, -40, k));
			// Three slow beats, then a long glide on set wings.
			const T = 6.4;
			const c = (a + r(5) * T) % T;
			const beat = c < 3.9 ? smooth(0, 0.3, c) * (1 - smooth(3.5, 3.9, c)) : 0;
			const flap = Math.sin((c / 1.3) * Math.PI * 2);
			const lift = lerp(0.24, flap, beat);
			const y = Math.round(Y(w, 0.42 + r(2) * 0.26) + Math.sin(a * 0.45) * 5 - lift * 2.2 * s);
			pterodactyl(b, w, x, y, d, s, lift, lerp(0.24, Math.sin((c / 1.3) * Math.PI * 2 - 0.5), beat));
		}
	},
	{
		// It comes down on the billboard, has a look round, and goes.
		id: 'roost',
		last: 27,
		when: (w) => !!w.perch,
		draw(b, w, _k, a) {
			const { x: px, y: py } = w.perch!;
			const s = w.s;
			const feet = 11 * s;
			if (a < LANDS) {
				const k = a / LANDS;
				const x = lerp(w.W + 40, px, 1 - (1 - k) ** 1.7);
				// In on a long glide, then up and back against the air.
				const flare = smooth(0.8, 0.97, k);
				const f = Math.sin(a * 11);
				const y = lerp(py - 26, py - feet, smooth(0.45, 0.9, k)) + Math.sin(k * Math.PI) * 5 - flare * (1 - smooth(0.95, 1, k)) * 6;
				const lift = lerp(0.2 + Math.sin(a * 1.6) * 0.07, 0.35 + f * 0.6, flare);
				pterodactyl(b, w, Math.round(x), Math.round(y), -1, s, lift, lift - flare * 0.2);
			} else if (a < LEAVES) {
				const q = a - LANDS;
				const look = [0, 1, 1, -1, 0, 1][Math.floor(q / 1.9) % 6];
				roosting(b, w, px, py, -1, s, look, smooth(0, 0.7, q), smooth(LEAVES - 0.45, LEAVES - 0.1, a));
			} else {
				const q = a - LEAVES;
				const f = Math.sin(q * 7.4 + 1);
				const y = py - feet + Math.sin(Math.min(1, q / 1.1) * Math.PI) * 5 - q * q * 0.85 - f * 1.5;
				pterodactyl(b, w, Math.round(px - q * 18 - q * q * 5), Math.round(y), -1, s, lerp(f, 0.24, smooth(4, 5, q)), lerp(Math.sin(q * 7.4 + 0.5), 0.24, smooth(4, 5, q)));
			}
		}
	},
	{
		id: 'convoy',
		last: 24,
		draw(b, w, k, a, r) {
			const d = r(1) > 0.5 ? 1 : -1;
			const y = Y(w, 0.5 + r(2) * 0.18);
			for (let i = 0; i < 3; i++) {
				const x = Math.round((d > 0 ? lerp(-50, w.W + 60, k) : lerp(w.W + 50, -60, k)) - d * i * 17);
				const yy = Math.round(y + [0, 5, -3][i] + Math.sin(a * 0.6 + i * 2) * 1.2);
				for (let q = -5; q <= 5; q++) {
					put(b, w, x + q, yy, Math.abs(q) > 3 ? 2 : 3);
					if (Math.abs(q) < 3) put(b, w, x + q, yy - 1, 2);
				}
				put(b, w, x + d * 5, yy, 6);
				if ((a + i * 0.35) % 1.6 < 0.3) put(b, w, x, yy + 1, HOT);
				for (let q = 0; q < 9; q++) if (stipple(x - q * 3 + a * 20, yy, 0.5 - q * 0.05)) put(b, w, x - d * (6 + q), yy, q < 4 ? HOT_DARK : 2);
			}
		}
	},
	{
		id: 'far-lightning',
		last: 5,
		draw(b, w, _k, a, r) {
			// Something large is still going on behind the horizon.
			const cx = X(w, 0.1 + r(1) * 0.8);
			let v = 0;
			for (let i = 0; i < 4; i++) {
				const q = a - (0.2 + i * 0.9 + r(10 + i) * 0.6);
				if (q > 0) v += Math.exp(-q * 5) * (0.5 + r(20 + i) * 0.5) * (1 - Math.exp(-q * 60));
			}
			if (v < 0.02) return;
			const rx = w.W * 0.16;
			const ry = w.hz * 0.2;
			for (let x = Math.max(0, Math.floor(cx - rx * 2)); x < Math.min(w.W, cx + rx * 2); x++)
				for (let y = Math.max(0, Math.floor(w.hz - ry * 1.6)); y < w.ridge[x]; y++) {
					const e = Math.exp(-(((x - cx) / rx) ** 2) - ((w.hz - y) / ry) ** 2 * 1.8) * v;
					const g = GRAIN[((y & 63) << 6) | (x & 63)];
					// Even tones, not sparks: it lights the haze from behind.
					const v3 = e * 3.6 + g;
					if (v3 >= 1.25) b.set(x, y, Math.min(4, 1 + Math.floor(v3 - 0.25)));
				}
		}
	},
	{
		id: 'another-one',
		last: 17,
		draw(b, w, k, a, r) {
			// The same kind of craft, a long way off, doing the same thing to somebody else.
			const d = r(1) > 0.5 ? 1 : -1;
			const x1 = X(w, 0.2 + r(2) * 0.6);
			const inn = smooth(0, 0.3, k);
			const out = smooth(0.72, 1, k) ** 2;
			const x = Math.round(x1 - d * (1 - inn) * w.W * 0.75 + d * out * w.W * 0.6);
			const y = Math.round(Y(w, 0.7) - (1 - inn) * 26 - out * w.hz * 0.5);
			const on = smooth(0.34, 0.4, k) * (1 - smooth(0.62, 0.68, k));
			for (let j = 3; j < 80 && on > 0; j++)
				for (let i = -1 - j * 0.1; i <= 1 + j * 0.1; i++) if (stipple(x + i, y + j + a * 30, on * 0.6)) put(b, w, x + i, y + j, HOT_DARK);
			for (let i = -9; i <= 9; i++) {
				put(b, w, x + i, y, 4);
				if (Math.abs(i) < 7) put(b, w, x + i, y + 1, 2);
				if (Math.abs(i) < 4) put(b, w, x + i, y - 1, 3);
				if (Math.abs(i) < 2) put(b, w, x + i, y - 2, 4);
			}
			const l = Math.floor(a * 2.5) % 5;
			put(b, w, x - 6 + l * 3, y + 1, WARM);
		}
	},
	{
		id: 'breakup',
		last: 7.5,
		draw(b, w, k, a, r) {
			// Old hardware coming down in pieces.
			const d = r(1) > 0.5 ? 1 : -1;
			const x0 = X(w, 0.5 - d * 0.42);
			for (let i = 0; i < 5; i++) {
				const e = clamp(k * 1.15 - i * 0.02, 0, 1);
				const apart = Math.max(0, e - 0.25) * (i - 2) * 26;
				const x = x0 + d * e * (w.W - w.x0) * 0.8 + apart;
				const y = Y(w, 0.08 + r(2) * 0.1) + e * e * (w.hz - w.y0) * 0.5 + apart * 0.35 * d;
				const hot = (1 - smooth(0.6 + r(i + 5) * 0.2, 0.98, k)) * smooth(0, 0.06, k) * (i === 2 || k > 0.24 ? 1 : 0);
				if (hot < 0.03) continue;
				const len = 26 - Math.abs(i - 2) * 6;
				for (let q = 0; q < len; q++) {
					const v = (1 - q / len) * hot;
					if (q < 2 ? hot > 0.25 : stipple(x - q * d + a * 11, y - q * 0.4, v)) put(b, w, x - q * d, y - q * (0.18 + e * 0.5), q < 2 ? 7 : q < 7 ? WARM : q < 15 ? HOT : HOT_DARK);
				}
			}
		}
	}
];

/** Leathery, long-headed and unhurried. `lift` raises the wrists, `tip` the trailing wing. */
export function pterodactyl(b: Pix, w: Sky, x: number, y: number, d: number, s: number, lift: number, tip: number) {
	w.beast = [x, y];
	const P = (ox: number, oy: number): [number, number] => [x + ox * d * s, y - oy * s];
	const fill = (pts: Array<[number, number]>, i: number) => {
		const q = pts.flat();
		b.poly(q, (px, py) => (px >= 0 && px < w.W && py < w.ridge[px] ? i : -1));
	};
	const edge = (p: [number, number], q: [number, number], i: number) => {
		const n = Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])));
		for (let k = 0; k <= n; k++) put(b, w, lerp(p[0], q[0], k / (n || 1)), lerp(p[1], q[1], k / (n || 1)), i);
	};
	/** Side on and slightly from below, so a level wing still shows its underside. */
	const wing = (side: number, tone: number, rim: number) => {
		const root = P(5, 1);
		const elbow = P(7 + side, 1 + lift * 8 - side * 1.5);
		const wrist = P(11 + side * 2, 2 + lift * 16 - side * 2);
		const end = P(-15 + side * 5, 1 + tip * 27 - side * 4);
		const mid = P(-9 + side * 2, tip * 11 - side * 5 - 1);
		const hip = P(-8, -1.5);
		fill([root, elbow, wrist, end, mid, hip], tone);
		edge(root, elbow, rim);
		edge(elbow, wrist, rim);
		edge(wrist, end, rim);
		edge(wrist, mid, tone === 1 ? 2 : 1);
	};
	wing(-1, 1, 3);
	// Body, trailing feet, short tail.
	fill([P(8, 2), P(2, 3), P(-7, 0.5), P(-11, -0.5), P(-5, -2), P(3, -2.4), P(8, -0.5)], 2);
	edge(P(8, 2), P(-7, 1), 4);
	edge(P(-7, 0), P(-15, -1.6), 2);
	edge(P(-6, -1), P(-13, -3), 1);
	// Neck, crest, and a beak like a pair of shears.
	fill([P(6, 1.6), P(11, 4.2), P(13, 2.6), P(8, -1)], 2);
	fill([P(10, 4.8), P(14, 4.9), P(25, 1.2), P(14, 1.9), P(11, 2.4)], 3);
	fill([P(12, 4.4), P(4, 8), P(10, 3.4)], 3);
	edge(P(12, 5), P(25, 1.4), 5);
	edge(P(12, 5), P(4, 8.2), 4);
	put(b, w, ...P(13, 3.7), WARM);
	wing(1, 2, 5);
}

/** Wings folded, hunched on an edge with its feet at (x, y). `look` turns the head away. */
function roosting(b: Pix, w: Sky, x: number, y: number, d: number, s: number, look: number, folded: number, crouch: number) {
	w.beast = [x, y - 10 * s];
	const sq = 1 - crouch * 0.22;
	const P = (ox: number, oy: number): [number, number] => [x + ox * d * s, y - oy * s * sq];
	const open = 1 - folded;
	b.poly([...P(-4, 3), ...P(1, 2), ...P(5, 11), ...P(3, 15), ...P(-2, 13), ...P(-6, 6)], 3);
	b.line(...P(5, 11), ...P(1, 2), 5);
	// The long finger folds back past the tail.
	b.poly([...P(3, 14), ...P(-3 - open * 6, 13 + open * 10), ...P(-14 - open * 5, 1 + open * 16), ...P(-10, 2), ...P(0, 6)], 2);
	b.line(...P(3, 14), ...P(-3 - open * 6, 13 + open * 10), 5);
	b.line(...P(-3 - open * 6, 13 + open * 10), ...P(-14 - open * 5, 1 + open * 16), 3);
	b.line(...P(-1, 11), ...P(-9, 3), 3);
	for (const o of [-2, 1]) {
		b.line(...P(o, 3), ...P(o + 1, 0), 4);
		b.line(...P(o, 0), ...P(o + 3, 0), 5);
	}
	// Neck and head, in quick small turns.
	const h = look < 0 ? -1 : 1;
	const up = look > 0 ? 2 : 0;
	b.poly([...P(2, 13), ...P(5, 12), ...P(6, 18 + up), ...P(3, 18 + up)], 3);
	b.poly([...P(5 - 3 * h, 20 + up), ...P(5 + 4 * h, 20.5 + up), ...P(5 + 15 * h, 16 + up * 1.6), ...P(5 + 4 * h, 17 + up), ...P(5 - 2 * h, 17 + up)], 4);
	b.line(...P(5 - 2 * h, 20.5 + up), ...P(5 + 15 * h, 16.5 + up * 1.6), 6);
	b.poly([...P(5 + h, 20 + up), ...P(5 - 7 * h, 24 + up), ...P(5 - 2 * h, 18 + up)], 3);
	b.line(...P(5 + h, 21 + up), ...P(5 - 7 * h, 24 + up), 4);
	b.set(...P(5 + 2 * h, 19 + up), WARM);
}

/** Runs one thing at a time, with long quiet gaps in between. */
export class SkyLife {
	private now = 0;
	private next = 6;
	private on: Event | null = null;
	private at = 0;
	private seed = Math.floor(Math.random() * 1e6);
	private left: Event[] = [];
	private prev = '';

	/** Somebody has disturbed it: whatever is up there gets a move on. */
	startle() {
		if (this.on?.id === 'roost' && this.now - this.at > LANDS && this.now - this.at < LEAVES) this.at = this.now - LEAVES;
		else if (this.on?.id === 'pterodactyl') this.hurry = 1.5;
	}
	private hurry = 0;

	draw(b: Pix, w: Sky, dt: number) {
		w.beast = null;
		this.now += dt;
		// A few hard beats, and it is off.
		if ((this.hurry -= dt) > 0) this.at -= dt * 2.2;
		if (!this.on && this.now > this.next) {
			if (!this.left.length) this.left = EVENTS.filter((e) => !e.when || e.when(w));
			let k = Math.floor(hash(this.seed, 77) * this.left.length);
			if (this.left[k].id === this.prev) k = (k + 1) % this.left.length;
			this.on = this.left.splice(k, 1)[0];
			this.prev = this.on.id;
			this.at = this.now;
			this.seed++;
		}
		if (this.on?.when?.(w) === false) this.on = null;
		if (!this.on) return;
		const a = this.now - this.at;
		if (a > this.on.last) {
			this.on = null;
			this.next = this.now + 7 + hash(this.seed, 78) * 11;
			return;
		}
		const s = this.seed;
		this.on.draw(b, w, a / this.on.last, a, (n) => hash(s, n));
	}
}
