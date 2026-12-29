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
	/** 0 upright and walking, 1 flat under the tarp; everything between is on the way. */
	hide: number;
	/** Folded down for some other reason, 0 to 1. */
	crouch: number;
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
	/** 0 upright, 1 folded up small inside his own robe. */
	duck?: number;
	t?: number;
}

/** How far his shoulders come down when he folds up. */
const FOLD = 15.6;

/** Him alone, feet at (x, y), nothing drawn below `floor`. */
export function figure(b: Pix, x: number, y: number, dir: number, m: Body, floor = 1e9) {
	const { walked, stand = 0, raise = 0, rest = 0, flow = 0, duck = 0, t = 0 } = m;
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
		// Cloth that has nowhere to hang piles up round him.
		const half = lerp(4.4, 3.2, smooth(0, 0.34, k)) + smooth(0.25, 1.05, k) * 3.1 + duck * (1.5 + k * 4);
		const x0 = -1.2 - half - trail * 1.35 + wave(k) - k * k * 1.2 - duck * 5 * Math.sqrt(k);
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
			put(i, (j < 0 ? j * (1 - (duck * (FOLD - 3)) / 23) : j) - bob, clamp(c, 0, 4));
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
			put(i, j - bob + duck * FOLD, j > end - 1 ? 0 : i === Math.round(x1) ? 4 : f > 0.7 ? 3 : i === Math.round(x0) || f > 0.38 ? 2 : 1);
		}
	}
	// The hood tips back to look up and forward when he rests. The point has gone soft.
	const tip = go * Math.cos(ph) * 0.7 - flow * 0.45 + Math.sin(t * 1.4) * 0.6;
	const nod = rest * 0.16 - raise * 0.2 + duck * 0.14;
	COWL.forEach((row, j) => {
		const up = 15 - j;
		const ox = Math.round(-9 + duck * 2 + up * nod + tip * Math.max(0, 1 - j / 4));
		for (let i = 0; i < row.length; i++) if (KEY[row[i]] !== undefined) put(i + ox, j - 36 - bob + Math.round(rest * 2 - raise * 0.6 + duck * (FOLD + 5)), KEY[row[i]]);
	});
	return bob;
}

/** A dead set, a bundle and a bent aerial on runners. */
export function sled(b: Pix, x: number, y: number, dir: number, floor = 1e9, aerial = 1) {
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
	if (aerial < 0.1) return;
	// It gives when something is pulled over it.
	const d = dir;
	const up = 6 * aerial;
	b.line(x + 2 * d, y - 17, x + (8 - 3 * aerial) * d, y - 17 - up, 3);
	b.line(x + (8 - 3 * aerial) * d, y - 17 - up, x + (12 - 4 * aerial) * d, y - 17 - up * 0.85, 3);
}

/** Height of the tarp along its length, 0 at the sled's tail to 1 at their head. */
const FOLDS = [0, 0, 0.05, 6, 0.1, 9, 0.17, 18, 0.4, 19, 0.47, 10, 0.6, 8, 0.69, 12, 0.8, 14, 0.88, 12, 0.95, 7, 1, 0];
function drape(w: number) {
	for (let i = 2; i < FOLDS.length; i += 2)
		if (w <= FOLDS[i]) return lerp(FOLDS[i - 1], FOLDS[i + 1], clamp((w - FOLDS[i - 2]) / (FOLDS[i] - FOLDS[i - 2]), 0, 1));
	return 0;
}

/** The tarp's full length. */
const TARP = 67;

export function scavenger(b: Pix, m: Scavenger) {
	const { dir, t } = m;
	const x = Math.round(m.x);
	const y = m.y;
	const h = m.hide;
	const sx = x - TOW * dir;
	// One movement: the lantern goes in under the robe, he folds up, and the tarp follows him down.
	const duck = Math.max(smooth(0.06, 0.52, h), m.crouch);
	const tuck = smooth(0.04, 0.42, h);
	const drop = duck * FOLD;
	const under = h > 0.985;

	if (!under) {
		sled(b, sx, y, dir, undefined, 1 - smooth(0.12, 0.3, h));
		// Rope, sagging.
		const hand = y - 15 + drop;
		for (let q = 0; q <= 14; q++) {
			const k = q / 14;
			b.set(lerp(x - 5 * dir, sx + 14 * dir, k), Math.min(y, lerp(hand, y - 5, k) + Math.sin(k * Math.PI) * (2 + m.stand * 2)), 3);
		}
		const bob = figure(b, x, y, dir, { ...m, duck }, y);
		// Arm out, lantern swinging on a slow pendulum, or held up to see by.
		const up = m.raise * 13;
		const ay = Math.round(y - 18 - bob + drop - up * 0.55);
		const hx = x + Math.round(lerp(lerp(15, 13, m.raise), 4, tuck)) * dir;
		if (tuck < 0.97) {
			// A sleeve several sizes too big, open at the wrist. The slack in it swings.
			const sy = y - 21 - bob + drop;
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
			const swing = Math.sin(m.walked * 0.42) * 0.22 * (1 - m.stand) + Math.sin(t * 1.9) * 0.08 + m.wind * 0.5;
			const lx = Math.round(hx + Math.sin(swing) * 6 * (1 - tuck));
			const ly = Math.min(ay + 3, y - 8);
			// Finger bones round the ring.
			b.rect(hx - 1, ay, 3, 1, 6);
			b.set(hx - dir, ay + 1, 6);
			b.set(hx + dir, ay + 1, 5);
			b.line(hx, ay + 1, lx, ly + 1, 3);
			// It goes dim as it goes in, and it is cloth-coloured by the time it is gone.
			const tin = tuck > 0.7 ? 2 : tuck > 0.4 ? 3 : 4;
			b.rect(lx - 2, ly + 1, 5, 1, tin);
			b.rect(lx - 2, ly + 7, 5, 1, tin);
			b.rect(lx - 2, ly + 2, 5, 5, m.lamp > 0.5 ? WARM : m.lamp > 0.22 ? 4 : m.lamp > 0.08 ? 2 : 0);
			// A flame, not a bulb.
			if (m.lamp > 0.5) b.rect(lx - 1 + Math.round(noise(t * 5, 2) - 0.5), ly + 3, 3, noise(t * 7, 1) > 0.35 ? 3 : 2, 7);
			else b.rect(lx - 1, ly + 4, m.lamp > 0.22 ? 3 : 1, m.lamp > 0.08 ? 2 : 1, m.lamp > 0.22 ? 6 : 2);
			// Snuffed: a thread of smoke.
			if (m.lamp < 0.3 && h > 0)
				for (let q = 0; q < 9 * (1 - tuck); q++) b.set(lx + Math.sin(q * 0.7 + t * 3) * 1.4 + m.wind * q, ly - q * 2 - Math.floor((t * 9) % 2), q < 5 ? 3 : 2);
		}
	}

	// The tarp: thrown forward from the sled, over his head, down in front of him. Then the
	// air goes out of it.
	const over = smooth(0.2, 0.8, h);
	if (over < 0.01) return;
	const settle = smooth(0.7, 1, h);
	const back = sx - 19 * dir;
	const span = Math.round(lerp(6, TARP, over));
	const rise = smooth(0, 0.16, over);
	/** How high the leading edge is held on its way across. */
	const edge = Math.sin(Math.min(1, over * 1.04) * Math.PI) ** 0.7 * 27;
	/** Where it stops lying on the sled and starts to be in the air. */
	const hold = Math.min(0.42, (span / TARP) * 0.6);
	const lift = Math.round(m.peek * 5);
	for (let q = 0; q <= span; q++) {
		const i = Math.round(back + q * dir);
		const w = q / TARP;
		// Draped over what they own, then over them: hard corners, slack between.
		const lying = Math.min(drape(w), (TARP - q) * 2.2);
		let top = lying * rise;
		let hem = 0;
		if (w > hold && settle < 1) {
			const u = (w - hold) / Math.max(0.01, span / TARP - hold);
			const air = Math.sin(u * Math.PI) * 6 * rise + Math.sin(u * 7 - t * 8) * 1.7 * u;
			const fly = lerp(drape(hold) * rise, edge, u) + air;
			hem = Math.max(0, fly - lerp(24, 6, u ** 0.7)) * (1 - settle);
			top = Math.max(lerp(fly, lying, settle), hem + 1);
		}
		// Somebody is under there, holding very still, nearly.
		const shake = Math.sin(t * 17 + q * 0.2) * 0.35 * smooth(0.6, 0.9, w) * smooth(0.9, 1, h);
		const high = Math.round(top + shake);
		const gap = Math.max(Math.round(hem), w > 0.8 ? lift : 0);
		// Faces that fall away from the craft's side of the sky are darker.
		const l = clamp((drape(w + 0.02) - drape(w - 0.02)) * -0.35 * dir, -1, 1);
		for (let j = hem > 0.5 ? gap : 0; j <= high; j++) {
			const yy = y - j;
			if (j < gap) {
				b.set(i, yy, 0);
				continue;
			}
			// Creases run from the high corners to the hem.
			const crease = Math.abs(((q * 0.19 + (high - j) * 0.055 + noise(q * 0.1, 3)) % 1) - 0.5);
			let c = metal(1.75 + l * 0.8 + (j / 20) * 0.9 + (noise(q * 0.2 + 5, j * 0.12) - 0.5) * 0.9, q, j);
			if (crease < 0.05) c = 0;
			else if (crease < 0.11) c = Math.min(c + 1, 4);
			if (j === high) c = l > 0.1 ? 5 : 4;
			else if (j <= gap + 1) c = j === gap ? 0 : 1;
			// A patch, stitched on.
			if (w > 0.44 && w < 0.55 && j > gap + 1 && j < gap + 7 && j < high) c = w < 0.455 || w > 0.54 || j === gap + 2 || j === gap + 6 ? ((q + j) & 1 ? 4 : 1) : 2;
			b.set(i, yy, c);
		}
	}
	// A skull in the gap, looking one way, then the other. The edge of the tarp uncovers it.
	if (lift > 1 && under) {
		const look = Math.round(Math.sin(t * 1.9) * 2);
		const gx = Math.round(x + 6 * dir) + look;
		const see = (ox: number, oy: number, i: number) => oy < lift && b.set(gx + ox, y - oy, i);
		for (let k = -3; k <= 3; k++) for (let j = 1; j <= 4; j++) see(k, j, j === 4 && Math.abs(k) < 3 ? 7 : 6);
		const open = hash(Math.floor(t * 2.3), 5) > 0.06;
		const o = look > 0 ? 1 : 0;
		for (const k of [-2, 1]) for (let q = 0; q < 4; q++) if (open) see(k + o + (q & 1), 2 + (q >> 1), 0);
		see(o, 1, 0);
	}
}
