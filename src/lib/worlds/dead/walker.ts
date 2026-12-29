import { HOT, HOT_DARK } from '../palettes.ts';
import { GRAIN, type Pix } from '../pixels.ts';
import { clamp, hash, lerp, smooth } from '../stage.ts';
import { metal } from './craft.ts';

/**
 * A war machine built like an animal: one armoured body, a head, four thick legs. It
 * ran dry here and lies where it folded. Prod it and it stands, searches the sand,
 * finds no war, and lies down again.
 */
export interface Walker {
	/** Middle of its stance, and the ground under it. */
	x: number;
	y: number;
	s: number;
	/** Seconds since it was woken; large when it never was. */
	a: number;
	t: number;
	/** The pointer is on it. */
	near?: boolean;
}

export const AWAKE = 12.5;

/** 0 at both ends, 1 between, with soft shoulders. */
const during = (a: number, i0: number, i1: number, o0: number, o1: number) => smooth(i0, i1, a) * (1 - smooth(o0, o1, a));

/** Every joint is a function of time alone, so nothing can stutter. */
function pose({ a, t, near }: Walker) {
	const on = a < AWAKE;
	// Asleep, not dead: now and then the eye comes half on, and it thinks better of it.
	const doze = Math.max(near ? 0.45 : 0, hash(Math.floor(t / 11), 71) > 0.6 ? during(t % 11, 1, 1.5, 2.6, 4) * 0.42 : 0);
	const d = (i0: number, i1: number, o0: number, o1: number) => (on ? during(a, i0, i1, o0, o1) : 0);
	const up = d(1.3, 4, 8.8, 11.2);
	const settle = on && a > 11 ? Math.exp(-(a - 11) * 3.2) * Math.sin((a - 11) * 8) * 1.2 : 0;
	return {
		up,
		// Hindquarters first, the way a heavy animal gets up.
		tilt: d(1.3, 2.3, 2.9, 3.9) * -0.13 + d(8.8, 9.6, 10, 11) * -0.09,
		y: -lerp(9, 45, up) + settle + Math.sin(t * 1.4) * 0.5 * up,
		x: d(4.2, 5, 6.6, 7.4) * 3,
		/** Head: how far lifted, and where it is looking. */
		head: d(0.7, 1.8, 8.4, 10.4),
		look: on ? Math.sin(smooth(3.6, 8.4, a) * Math.PI * 2) : 0,
		eye: on ? (a < 0.8 ? 0.5 * during(a, 0.05, 0.25, 0.3, 0.55) + smooth(0.6, 0.8, a) : 1 - smooth(9.6, 11.6, a)) : doze,
		lamp: d(2.8, 3.8, 8.2, 9.2),
		paw: d(4.6, 5.4, 6.2, 7),
		reach: d(4.8, 5.7, 5.9, 7)
	};
}

export function walker(b: Pix, w: Walker) {
	const { s, t, a } = w;
	const X = Math.round(w.x);
	const Y = Math.round(w.y);
	const p = pose(w);
	const cs = Math.cos(p.tilt);
	const sn = Math.sin(p.tilt);
	/** Body space to scene. It faces left. */
	const at = (x: number, y: number): [number, number] => [X + (p.x + x * cs + y * sn) * s, Y + (p.y + y * cs - x * sn) * s];
	type At = typeof at;
	const flat = (f: At, pts: number[]) => {
		const q: number[] = [];
		for (let i = 0; i < pts.length; i += 2) q.push(...f(pts[i], pts[i + 1]));
		return q;
	};
	/** A plate, shaded from its top left. `lit` edges (point index to the next) get a highlight. */
	const plate = (f: At, pts: number[], v: number, lit: Array<[number, number]> = []) => {
		const q = flat(f, pts);
		const [ox, oy] = f(0, 0);
		const [rx, ry] = [Math.round(ox) - 512, Math.round(oy) - 512];
		b.poly(q, (i, j) => (j > Y + 3 ? -1 : metal(v - (i - ox) * 0.012 / s - (j - oy) * 0.055 / s, i - rx, j - ry)));
		const n = q.length;
		for (const [k, tone] of lit) b.line(q[k * 2], q[k * 2 + 1], q[(k * 2 + 2) % n], q[(k * 2 + 3) % n], tone);
	};
	const seam = (f: At, x0: number, y0: number, x1: number, y1: number, i: number) => b.line(...f(x0, y0), ...f(x1, y1), i);

	const bone = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, v: number) => {
		const l = Math.hypot(x1 - x0, y1 - y0) || 1;
		let [nx, ny] = [-(y1 - y0) / l, (x1 - x0) / l];
		if (nx > 0 || (nx === 0 && ny > 0)) [nx, ny] = [-nx, -ny];
		b.poly([x0 + nx * w0, y0 + ny * w0, x1 + nx * w1, y1 + ny * w1, x1 - nx * w1, y1 - ny * w1, x0 - nx * w0, y0 - ny * w0], v);
		b.line(x0 + nx * w0, y0 + ny * w0, x1 + nx * w1, y1 + ny * w1, v + 2);
		b.line(x0 - nx * w0, y0 - ny * w0, x1 - nx * w1, y1 - ny * w1, 0);
	};
	/** Two thick bones; the knee finds its own place between hip and foot. */
	const leg = (ox: number, oy: number, fx: number, fy: number, out: number, v: number) => {
		const [x0, y0] = at(ox, oy);
		const x2 = X + fx * s;
		const y2 = Y + fy * s;
		const l1 = 20 * s;
		const l2 = 21 * s;
		const d = clamp(Math.hypot(x2 - x0, y2 - y0), 6 * s, (l1 + l2) * 0.99);
		const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
		const h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
		const [ux, uy] = [(x2 - x0) / d, (y2 - y0) / d];
		// Folded flat, the knee must still stay above the sand.
		const kx = x0 + ux * k + Math.abs(uy) * h * out;
		const ky = Math.min(y0 + uy * k - Math.abs(ux) * h, Y - 4 * s);
		bone(kx, ky, x2, y2 - 3 * s, 3.4 * s, 2.6 * s, v);
		// Foot: a heavy pad.
		b.poly([x2 - 7 * s, y2 + 2, x2 - 5 * s, y2 - 4 * s, x2 + 4 * s, y2 - 4 * s, x2 + 6 * s, y2 + 2], v);
		b.line(x2 - 5 * s, y2 - 4 * s, x2 + 4 * s, y2 - 4 * s, v + 2);
		bone(x0, y0, kx, ky, 4.6 * s, 3.8 * s, v);
		b.ellipse(kx, ky, 4.4 * s, 4.4 * s, v + 1);
		b.ellipse(kx, ky, 2 * s, 2 * s, 0);
	};

	const spread = 1 - p.up;
	leg(-14, 5, -13 - spread * 8, -1, -1, 1);
	leg(23, 5, 29 + spread * 5, -1, 1, 1);

	// Head on a short thick neck. It hangs into the sand until something wakes it.
	const [nx, ny] = [lerp(-38, -45, p.head) + p.look * 1.5, lerp(7, -9, p.head) - p.look * 1.5];
	const ht = lerp(0.42, -0.04, p.head) + p.look * 0.12 + p.tilt;
	const [hc, hs] = [Math.cos(ht), Math.sin(ht)];
	const [hx, hy] = at(nx, ny);
	const head = (x: number, y: number): [number, number] => [hx + (x * hc + y * hs) * s, hy + (y * hc - x * hs) * s];

	if (p.lamp > 0.02) {
		const [ex, ey] = head(-13, 0);
		const ang = 0.5 + p.look * 0.27;
		const len = 135 * s;
		const [dx, dy] = [-Math.cos(ang), Math.sin(ang)];
		for (let j = Math.floor(ey - 14); j < Math.min(b.h, Y + 18); j++)
			for (let i = Math.floor(ex - len); i <= ex; i++) {
				const along = (i - ex) * dx + (j - ey) * dy;
				if (along < 0 || along > len) continue;
				const off = Math.abs((i - ex) * dy - (j - ey) * dx) / (2.5 * s + along * 0.15);
				if (off > 1) continue;
				const v = p.lamp * (1 - along / len) * (1 - off * off) * 0.8;
				const g = GRAIN[((j & 63) << 6) | (i & 63)];
				if (g < v * 0.4) b.set(i, j, HOT);
				else if (g < v) b.set(i, j, HOT_DARK);
			}
	}

	// Nothing solid shows below the sand line; the ground there is put back at the end.
	const gx = Math.max(0, Math.floor(X - 70 * s));
	const gw = Math.min(b.w, Math.ceil(X + 70 * s)) - gx;
	const gy = Y + 3;
	const ground: Uint8Array[] = [];
	for (let j = gy; j < Math.min(b.h, gy + 24 * s); j++) ground.push(b.d.slice(j * b.w + gx, j * b.w + gx + gw));

	const [ax, ay] = at(-27, -1);
	const [bx, by] = head(7, 0);
	bone(ax, ay, bx, by, 5.5 * s, 4.5 * s, 2);
	for (let k = 1; k < 4; k++) {
		const [mx, my] = [lerp(ax, bx, k / 4), lerp(ay, by, k / 4)];
		b.line(mx + 1, my - 4 * s, mx - 1, my + 4 * s, 0);
	}

	// Body: one long armoured hull.
	plate(at, [-30, -7, -23, -14, 21, -15, 33, -8, 34, 5, 25, 12, -24, 11, -31, 5], 2.7, [[0, 6], [1, 5], [2, 4], [3, 3]]);
	seam(at, -30, -1, 34, -2, 0);
	seam(at, -9, -14, -9, 11, 0);
	seam(at, 11, -15, 11, 12, 0);
	seam(at, -8, -13, -8, -2, 4);
	seam(at, 12, -14, 12, -3, 4);
	// A shell went through here once: ribs show.
	plate(at, [-4, -10, 5, -11, 8, -5, 4, -3, -3, -4], 0);
	for (const x of [-1, 2, 5]) seam(at, x, -10, x, -4, 3);
	// Vents aft, numbers rubbed off forward.
	for (let i = 0; i < 4; i++) seam(at, 17 + i * 4, -9, 16 + i * 4, -4, 0);
	for (const [x, h] of [[-24, 5], [-21, 3], [-18, 5], [-15, 4]]) seam(at, x, -10, x, -10 + h, 5);
	for (const x of [-26, -13, -5, 7, 15, 29]) b.set(...at(x, 1), 5);
	// Aerial, whipping a little as it moves.
	const whip = Math.sin(t * 2) * 1.4 * p.up + p.tilt * -18;
	seam(at, 26, -12, 28 + whip * 0.4, -24, 3);
	b.line(...at(28 + whip * 0.4, -24), ...at(29 + whip, -36), 2);

	// Head: a wedge with a brow and a jaw.
	plate(head, [-14, 1, -13, 7, 5, 8, 7, 2], 1.9, [[0, 3]]);
	plate(head, [-15, -2, -8, -9, 6, -9, 10, -2, 8, 4, -14, 3], 3.3, [[0, 7], [1, 5], [2, 4]]);
	seam(head, -1, -9, 0, 3, 1);
	seam(head, 2, -6, 7, -5, 1);
	const slit = (x0: number, x1: number, i: number) => b.poly(flat(head, [x0, -2.5, x1, -3.5, x1, 0, x0, 0.8]), i);
	slit(-13, -2, 0);
	if (p.eye > 0.06) {
		if (p.eye > 0.35) slit(-13, -3, HOT_DARK);
		slit(-12, p.eye > 0.35 ? -7 : -9, p.eye > 0.7 ? 7 : p.eye > 0.3 ? HOT : HOT_DARK);
	}

	leg(-19, 6, -23 - spread * 12 - p.reach * 8, 2 - p.paw * 9, -1, 2);
	leg(18, 6, 21 + spread * 14, 2, 1, 2);
	// Hip covers.
	for (const x of [-19, 18]) {
		const [cx, cy] = at(x, 6);
		b.ellipse(cx, cy, 6 * s, 6 * s, 3);
		b.ring(cx, cy, 6 * s, 6 * s, 1);
		b.ellipse(cx - 1, cy - 1, 2.4 * s, 2.4 * s, 5);
	}

	ground.forEach((row, j) => b.d.set(row, (gy + j) * b.w + gx));

	// Sand it had collected, coming off as it stands.
	if (a > 1.3 && a < 6)
		for (let i = 0; i < 44; i++) {
			const q = a - 1.3 - hash(i, 60) * 2.8;
			if (q < 0 || q > 1.1) continue;
			const [x, y] = at(-28 + hash(i, 61) * 60, -13 + hash(i, 62) * 4);
			const fy = y + q * q * 58 * s;
			if (fy < Y + 2) b.set(x + (hash(i, 63) - 0.5) * 7 * q, fy, i % 3 ? 3 : 5);
		}
	// Something in there still lets off pressure.
	const q0 = t % 17;
	if (a > AWAKE && q0 < 2.6)
		for (let i = 0; i < 26; i++) {
			const q = q0 - hash(i, 80) * 1.1;
			if (q < 0 || q > 1.5 || GRAIN[(i * 97) & 4095] < q / 1.5) continue;
			const [x, y] = at(16 + hash(i, 81) * 14, -10);
			b.set(x + q * (5 + hash(i, 82) * 11), y - (1 - Math.exp(-q * 2)) * (9 + hash(i, 83) * 13) * s, q < 0.5 ? 4 : 3);
		}
	const y0 = Y + (p.y - 20) * s;
	return { x: X - 58 * s, y: y0, w: 100 * s, h: Y + 4 - y0 };
}
