import { WARM } from '../palettes.ts';
import { type Pix } from '../pixels.ts';
import { clamp, hash, lerp, noise, smooth } from '../stage.ts';
import { metal } from './craft.ts';

/** Death, on a long night with not much to collect: he goes round picking up old televisions. */
export interface Scavenger {
	x: number;
	/** Ground line under his feet. */
	y: number;
	/** 1 walks right, -1 left. */
	dir: number;
	/** Distance walked, which drives the feet. */
	walked: number;
	/** 0 upright and walking, 1 flat under the tarp. */
	hide: number;
	/** Peeking out from under it. */
	peek: number;
	/** Lantern brightness. */
	lamp: number;
	/** 0 walking, 1 standing still. */
	stand: number;
	/** Lantern up, head back: something is up there. */
	raise: number;
	/** Stopped, head bowed. It has been a long shift. */
	rest: number;
	/** How far the robe trails behind him, in pixels at the hem. */
	flow: number;
	wind: number;
	t: number;
}

/**
 * Hood and face in one, because the one has to sit inside the other: the brim throws the
 * brow into shade, the near side of the cloth comes round over the cheek and the jaw, and
 * the far side shows as a lit edge behind it. The lantern is out in front, low down.
 */
const COWL = [
	'....33............',
	'...32233..........',
	'...212223333......',
	'..21112222233.....',
	'..211112222223....',
	'.21111112222233...',
	'.211111122233334..',
	'.2111112300000034.',
	'.2111123003344034.',
	'.2111123034555024.',
	'.2111123400500424.',
	'.2111123500600524.',
	'..211112366066424.',
	'..211111236666034.',
	'...2111112360604..',
	'....21111123334...'
];
const KEY: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7 };
/** The sled rides this far behind. */
const TOW = 34;

interface Body {
	walked: number;
	stand?: number;
	raise?: number;
	rest?: number;
	flow?: number;
	wind?: number;
	t?: number;
}

/** Him alone, feet at (x, y), nothing drawn below `floor`. */
export function figure(b: Pix, x: number, y: number, dir: number, m: Body, floor = 1e9) {
	const { walked, stand = 0, raise = 0, rest = 0, flow = 0, t = 0 } = m;
	const put = (ox: number, oy: number, i: number) => {
		ox = Math.round(ox);
		oy = Math.round(oy);
		if (y + oy <= floor) b.set(x + ox * dir - (dir < 0 ? 1 : 0), y + oy, i);
	};
	// Bare bones for feet, seen as the hem swings clear of them.
	const ph = walked * 0.42;
	const go = 1 - stand;
	for (const [k, tone] of [[Math.PI, 3], [0, 6]] as const) {
		const s = Math.sin(ph + k) * go + (k ? -0.35 : 0.35) * stand;
		const lift = Math.max(0, Math.cos(ph + k)) * 2.4 * go;
		const fx = s * 5;
		for (let q = 0; q < 3; q++) put(-0.5 + fx * (0.7 + q * 0.1), -3 + q - lift, tone);
		for (let i = 0; i < 4; i++) put(-1 + fx + i, -lift, i === 1 ? 0 : tone);
	}
	const bob = Math.round((0.5 + 0.5 * Math.cos(ph * 2)) * 1.2 * go);

	// The robe hangs from the shoulders and everything below them arrives late: waves run
	// down it, each fold keeps its place in the cloth, and the hem swings on after he stops.
	const wave = (k: number) => k ** 1.4 * (Math.sin(t * 1.9 - k * 4.2) * 1.3 + Math.sin(t * 1.15 - k * 2.4 + 2) * 0.9);
	const knee = Math.max(0, Math.sin(ph + 0.5)) * 1.8 * go;
	for (let j = -23; j <= 2; j++) {
		const k = (j + 23) / 24;
		const trail = flow * k * k;
		const half = lerp(4.4, 3.2, smooth(0, 0.34, k)) + smooth(0.25, 1.05, k) * 3.1;
		const x0 = -1.2 - half - trail * 1.35 + wave(k) - k * k * 1.2;
		const x1 = -0.6 + half * 0.92 - trail * 0.7 + wave(k + 0.12) * 0.7 + knee * Math.sin(clamp(k * 1.25, 0, 1) * Math.PI);
		for (let i = Math.round(x0); i <= Math.round(x1); i++) {
			const f = clamp((i - x0) / (x1 - x0), 0, 1);
			// Longest behind, and in rags. The rags belong to the cloth, so they move with it.
			const rag = Math.floor(f * 7.99);
			if (j > lerp(2, -3.4, f ** 0.8) - hash(rag, 31) * 2.6 + Math.sin(t * 2.6 - f * 5) * 0.7) continue;
			const fold = f * 2.9 + 0.1 + (Math.sin(t * 1.5 - k * 3.4) * 0.16 + Math.sin(ph + k * 2) * 0.12 * go) * k;
			const slope = Math.sin(fold * Math.PI * 2);
			const deep = Math.cos(fold * Math.PI * 2);
			let c = Math.round(0.85 + f * 1.35 + slope * 0.55 * (0.35 + k * 0.65));
			if (deep < -0.86 && k > 0.12) c = 0;
			if (i === Math.round(x0)) c = 2;
			// The lantern is in front of him, so that side has an edge to it.
			else if (i === Math.round(x1)) c = k < 0.55 ? 4 : 3;
			put(i, j - bob, clamp(c, 0, 4));
		}
	}
	// A short cape, frayed, so the hood grows out of something. It lifts a little as he goes.
	for (let j = -23; j <= -13; j++) {
		const k = (j + 23) / 10;
		const x0 = -4.8 - k * 1.5 - flow * k * 0.35 + wave(k * 0.4);
		const x1 = 2.6 + Math.sqrt(k) * 2.3;
		for (let i = Math.round(x0); i <= Math.round(x1); i++) {
			const f = clamp((i - x0) / (x1 - x0), 0, 1);
			const end = -17 + f * 2 + hash(Math.floor(f * 5.99), 77) * 2.4 + Math.sin(t * 2.1 - f * 3) * 0.5;
			if (j > end) continue;
			put(i, j - bob, j > end - 1 ? 0 : i === Math.round(x1) ? 4 : f > 0.7 ? 3 : i === Math.round(x0) || f > 0.38 ? 2 : 1);
		}
	}
	// The hood tips back to look up and forward when he rests. The point has gone soft.
	const tip = go * Math.cos(ph) * 0.7 - flow * 0.45 + Math.sin(t * 1.4) * 0.6;
	const nod = rest * 0.16 - raise * 0.2;
	COWL.forEach((row, j) => {
		const up = 15 - j;
		const ox = Math.round(-9 + up * nod + tip * Math.max(0, 1 - j / 4));
		for (let i = 0; i < row.length; i++) if (KEY[row[i]] !== undefined) put(i + ox, j - 36 - bob + Math.round(rest * 2 - raise * 0.6), KEY[row[i]]);
	});
	return bob;
}

/** A dead set, a bundle and a bent aerial on runners. */
export function sled(b: Pix, x: number, y: number, dir: number, floor = 1e9, aerial = true) {
	const r = (ox: number, oy: number, w: number, h: number, i: number) => {
		const x0 = dir > 0 ? x + ox : x - ox - w;
		const y1 = Math.min(y + oy + h, floor + 1);
		if (y1 > y + oy) b.rect(x0, y + oy, w, y1 - y - oy, i);
	};
	r(-13, -4, 26, 1, 4);
	r(-14, -1, 27, 1, 3);
	r(13, -3, 1, 2, 3);
	r(14, -5, 1, 3, 4);
	for (const k of [-10, 0, 9]) r(k, -3, 1, 2, 2);
	// The set.
	r(-6, -16, 16, 12, 0);
	r(-5, -15, 14, 10, 2);
	r(-6, -16, 16, 1, 4);
	r(9, -15, 1, 11, 3);
	r(-4, -13, 9, 7, 0);
	r(-3, -12, 3, 1, 2);
	r(7, -13, 1, 1, 4);
	r(7, -10, 1, 1, 3);
	// Bundle, lashed down.
	r(-13, -10, 7, 6, 0);
	r(-12, -9, 6, 5, 2);
	r(-12, -10, 5, 1, 3);
	r(-10, -10, 1, 6, 4);
	if (!aerial) return;
	const d = dir;
	b.line(x + 2 * d, y - 17, x + 5 * d, y - 23, 3);
	b.line(x + 5 * d, y - 23, x + 8 * d, y - 22, 3);
}

/** Height of the tarp along its length, 0 at the sled's tail to 1 at their head. */
const FOLDS = [0, 0, 0.05, 6, 0.1, 9, 0.17, 18, 0.4, 19, 0.47, 10, 0.6, 7, 0.7, 11, 0.84, 12, 0.93, 8, 1, 0];
function drape(w: number) {
	for (let i = 2; i < FOLDS.length; i += 2)
		if (w <= FOLDS[i]) return lerp(FOLDS[i - 1], FOLDS[i + 1], clamp((w - FOLDS[i - 2]) / (FOLDS[i] - FOLDS[i - 2]), 0, 1));
	return 0;
}

export function scavenger(b: Pix, m: Scavenger) {
	const { dir, t } = m;
	const x = Math.round(m.x);
	const y = m.y;
	const h = m.hide;
	const sx = x - TOW * dir;
	const sink = Math.round(smooth(0.1, 0.62, h) * 19);
	const under = h > 0.97;

	if (!under) {
		sled(b, sx, y, dir, undefined, h < 0.6);
		// Rope, sagging.
		const hand = y - 15 + sink;
		for (let q = 0; q <= 14; q++) {
			const k = q / 14;
			b.set(lerp(x - 5 * dir, sx + 14 * dir, k), lerp(hand, y - 5, k) + Math.sin(k * Math.PI) * (2 + m.stand * 2), 3);
		}
		const bob = figure(b, x, y + sink, dir, m, y);
		// Arm out, lantern swinging on a slow pendulum, or held up to see by.
		const up = m.raise * 13;
		const ay = Math.round(y - 18 - bob + sink - up * 0.55);
		const hx = x + Math.round(lerp(15, 13, m.raise)) * dir;
		if (ay < y) {
			// A sleeve several sizes too big, open at the wrist. The slack in it swings.
			const sy = y - 21 - bob + sink;
			const n = 12;
			for (let q = 0; q <= n; q++) {
				const k = q / n;
				const px = lerp(x + 2 * dir, hx - 2 * dir, k);
				const top = lerp(sy, ay, k) + Math.sin(k * Math.PI) * 0.8;
				const slack = 3 + k ** 1.5 * (7 - m.raise * 1.5) + Math.sin(t * 2 - k * 3) * 1.1 * k + Math.sin(m.walked * 0.42 - k * 1.5) * 0.9 * k * (1 - m.stand);
				const end = Math.round(top + slack - (q === n ? 5 : q === n - 1 ? 2 : 0) - hash(q >> 1, 41) * k * 1.6);
				for (let j = Math.round(top); j <= end && j <= y; j++) {
					const f = (j - top) / Math.max(1, slack);
					b.set(px, j, j === Math.round(top) ? 4 : j === end ? (k > 0.55 ? 3 : 1) : q >= n - 1 ? 0 : Math.abs(f - 0.25 - k * 0.3) < 0.1 ? 1 : f < 0.3 ? 3 : 2);
				}
			}
			// Finger bones round the ring.
			b.rect(hx - 1, ay, 3, 1, 6);
			b.set(hx - dir, ay + 1, 6);
			b.set(hx + dir, ay + 1, 5);
			const swing = Math.sin(m.walked * 0.42) * 0.22 * (1 - m.stand) + Math.sin(t * 1.9) * 0.08 + m.wind * 0.5;
			const lx = Math.round(hx + Math.sin(swing) * 6);
			const ly = Math.min(ay + 3, y - 8);
			b.line(hx, ay + 1, lx, ly + 1, 3);
			b.rect(lx - 2, ly + 1, 5, 1, 4);
			b.rect(lx - 2, ly + 7, 5, 1, 4);
			b.rect(lx - 2, ly + 2, 5, 5, m.lamp > 0.5 ? WARM : m.lamp > 0.1 ? 4 : 0);
			// A flame, not a bulb.
			if (m.lamp > 0.5) b.rect(lx - 1 + Math.round(noise(t * 5, 2) - 0.5), ly + 3, 3, noise(t * 7, 1) > 0.35 ? 3 : 2, 7);
			else b.rect(lx - 1, ly + 3, 1, 2, 2);
			// Snuffed: a thread of smoke.
			if (m.lamp < 0.5 && h > 0)
				for (let q = 0; q < 9; q++) b.set(lx + Math.sin(q * 0.7 + t * 3) * 1.4 + m.wind * q, ly - q * 2 - Math.floor((t * 9) % 2), q < 5 ? 3 : 2);
		}
	}

	// The tarp comes over from the sled end and settles.
	const over = smooth(0.35, 0.95, h);
	if (over > 0.01) {
		const back = sx - 19 * dir;
		const front = lerp(sx - 10 * dir, x + 14 * dir, over);
		const span = Math.abs(front - back);
		const lift = Math.round(m.peek * 5);
		for (let q = 0; q <= span; q++) {
			const i = Math.round(back + q * dir);
			const w = q / 67;
			// Draped over what they own, then over them: hard corners, slack between.
			const hump = drape(w);
			const wave = over < 1 ? Math.sin(q * 0.3 - t * 9) * (1 - over) * 3 : 0;
			const shake = under ? Math.sin(t * 17 + q * 0.2) * 0.35 * smooth(0.6, 0.9, w) : 0;
			const top = Math.round(Math.min(hump, (span - q) * 2.2) + wave + shake);
			const gap = w > 0.8 ? lift : 0;
			// Faces that fall away from the craft's side of the sky are darker.
			const l = clamp((drape(w + 0.02) - drape(w - 0.02)) * -0.35 * dir, -1, 1);
			for (let j = 0; j <= top; j++) {
				const yy = y - j;
				if (j < gap) {
					b.set(i, yy, 0);
					continue;
				}
				// Creases run from the high corners to the hem.
				const crease = Math.abs(((q * 0.19 + (top - j) * 0.055 + noise(q * 0.1, 3)) % 1) - 0.5);
				let c = metal(1.75 + l * 0.8 + (j / 20) * 0.9 + (noise(q * 0.2 + 5, j * 0.12) - 0.5) * 0.9, q, j);
				if (crease < 0.05) c = 0;
				else if (crease < 0.11) c = Math.min(c + 1, 4);
				if (j === top) c = l > 0.1 ? 5 : 4;
				else if (j <= gap + 1) c = j === gap ? 0 : 1;
				// A patch, stitched on.
				if (w > 0.44 && w < 0.55 && j > 1 && j < 7) c = w < 0.455 || w > 0.54 || j === 2 || j === 6 ? ((q + j) & 1 ? 4 : 1) : 2;
				b.set(i, yy, c);
			}
		}
		// A skull in the gap, looking one way, then the other.
		if (m.peek > 0.6) {
			const look = Math.round(Math.sin(t * 1.9) * 2);
			const gx = Math.round(x + 6 * dir) + look;
			b.rect(gx - 3, y - 4, 7, 4, 6);
			b.rect(gx - 2, y - 4, 5, 1, 7);
			if (hash(Math.floor(t * 2.3), 5) > 0.06) for (const k of [-2, 1]) b.rect(gx + k + (look > 0 ? 1 : 0), y - 3, 2, 2, 0);
			b.set(gx + (look > 0 ? 1 : 0), y - 1, 0);
		}
	}
}
