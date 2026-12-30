import { HOT, HOT_DARK, WARM } from '../palettes.ts';
import { CLEAR, GRAIN, Pix } from '../pixels.ts';
import { clamp, ease, hash, lerp, noise } from '../stage.ts';
import { metal, type Craft } from './craft.ts';

/**
 * Whoever flies the thing. It leans out of a hatch in the side of the hull when nobody
 * has touched anything for a while, and is in a different mood every time.
 *
 * Nothing here plays back a recording: a performance only says where each part would
 * like to be, and every part gets there on its own loose spring, some slower than others.
 */

const CHANNELS = {
	/** The hatch, 0 shut to 1 up. */
	door: { k: 60, c: 9 },
	/** How far out of it, 0 to 1. */
	out: { k: 34, c: 8 },
	/** Away from the dome (1) or back toward it (-1). */
	lean: { k: 26, c: 6.5 },
	/** Where the face points across the screen, -1 left to 1 right. */
	turn: { k: 60, c: 10 },
	nod: { k: 55, c: 9 },
	tilt: { k: 38, c: 7 },
	/** Where the eyes would like to look, across and down. */
	lx: { k: 400, c: 40 },
	ly: { k: 400, c: 40 },
	/** How much each eye goes its own way. */
	stray: { k: 30, c: 11 },
	/** Lids: 0 open, 1 shut, a little below 0 is wide awake. */
	lids: { k: 130, c: 20 },
	/** 1 glares, -1 worries. */
	brow: { k: 90, c: 15 },
	mouth: { k: 90, c: 14 },
	/** Corners of the mouth: 1 up, -1 down. */
	grin: { k: 60, c: 13 },
	/** Ears: 1 pricked, -1 flat. */
	ears: { k: 70, c: 7 },
	/** The free hand, from its shoulder: out from the body, and up. */
	hx: { k: 42, c: 8 },
	hy: { k: 42, c: 8 },
	/** 0 a fist, 1 spread. */
	hand: { k: 60, c: 9 },
	/** Shaking that hand from side to side. */
	wag: { k: 40, c: 10 }
};
type Chan = keyof typeof CHANNELS;
type Pose = Partial<Record<Chan, number>> & {
	/** Eyes follow somebody on the ground. */
	watch?: boolean;
	/** All six shut and open again, one after the other. */
	blink?: boolean;
};
/** What to aim for, and roughly how long to stay with it. */
type Beat = [number, Pose];

/** Hand on the sill. */
const GRIP: Pose = { hx: 8, hy: -7, hand: 0.15, wag: 0 };
const AWAY: Pose = { ...GRIP, out: 0, lean: 0, nod: 0, tilt: 0, mouth: 0 };

/** `lx` and `turn` below are written for a hatch on the left; the other side mirrors them. */
const MOODS: Record<string, Beat[]> = {
	// Only the eyes, over the edge. Left, right, gone.
	peek: [
		[0.5, { door: 0.45 }],
		[1.1, { out: 0.62, lx: -1, lids: -0.1, ears: -0.6 }],
		[0.9, { lx: 0.9 }],
		[0.35, { blink: true }],
		[1, { lx: 0, ly: 0.4, tilt: 0.35 }],
		[0.5, { ...AWAY }]
	],
	// What is all this, down there? And who is that?
	curious: [
		[0.7, { door: 1 }],
		[0.8, { out: 0.6, lx: -0.8, ears: 0.6 }],
		[0.45, { lx: 0.7 }],
		[1.3, { out: 0.95, lean: 0.7, turn: -0.8, nod: 0.8, lx: -0.5, ly: 1, stray: 0.1 }],
		[1.2, { tilt: 0.9, lean: 1.05 }],
		[1.3, { watch: true, tilt: -0.6, turn: -0.3 }],
		[0.4, { blink: true }],
		[1.2, { turn: 0.05, nod: 0, lx: 0, ly: 0.1, tilt: 0.7, lids: -0.25, ears: 1 }],
		[1.5, { tilt: -0.55, mouth: 0.3, grin: 0.5 }],
		[0.8, { lean: 0.1, mouth: 0, lids: 0 }],
		[0.5, { ...AWAY }]
	],
	// You again. Do you mind?
	annoyed: [
		[0.25, { door: 1 }],
		[1.1, { out: 1, lean: 0.3, turn: -0.2, brow: 1, lids: 0.3, ears: -1, grin: -1, lx: 0, ly: 0.2 }],
		[0.8, { turn: -0.9, nod: 0.7, lx: -0.7, ly: 1 }],
		[1.2, { turn: 0.05, nod: 0, lx: 0, ly: 0.1, lids: 0.42 }],
		[1.1, { hx: 14, hy: 3, hand: 1, wag: 1, mouth: 0.55, tilt: -0.3 }],
		[0.6, { wag: 0, hx: 11, hy: -1, mouth: 0.1 }],
		[0.9, { hx: 15, hy: 4, wag: 1, mouth: 0.7, tilt: 0.3 }],
		[1.3, { ...GRIP, mouth: 0, tilt: 0, lids: 0.5 }],
		[0.4, { lx: 0.8, turn: 0.6 }],
		[0.25, { ...AWAY }]
	],
	// Narrow eyes, one row at a time. Backs away without taking them off you.
	suspicious: [
		[0.9, { door: 0.7 }],
		[1.3, { out: 0.76, lids: 0.5, brow: 0.4, lx: -1, ears: -0.2 }],
		[1.4, { lx: 1, turn: 0.5, stray: 0.35 }],
		[1.2, { turn: -0.6, lx: -0.4, ly: 0.9, stray: 0 }],
		[1.6, { turn: 0, lx: 0, ly: 0.1, lids: 0.62, tilt: -0.4, lean: 0.4 }],
		[1.2, { tilt: 0.3, lids: 0.68 }],
		[1.6, { out: 0.62, lean: -0.1 }],
		[0.7, { out: 0.54 }],
		[0.5, { ...AWAY }]
	],
	// Long shift. Chin in hand, a yawn, and the eyes wander off by themselves.
	bored: [
		[0.8, { door: 1 }],
		[1.6, { out: 0.85, lean: 0.5, lids: 0.45, ears: -0.7, grin: -0.4, lx: -0.6, ly: 0.6 }],
		[2.2, { hx: 7.5, hy: 5, hand: 0.1, tilt: 0.65, turn: -0.35, stray: 0.9, lids: 0.5 }],
		[0.5, { blink: true }],
		[1.7, { watch: true, stray: 0.5, lids: 0.55 }],
		[1.5, { mouth: 1, lids: 1, nod: -0.9, tilt: 0.2, ears: -1 }],
		[0.8, { mouth: 0.1, nod: 0.3, lids: 0.7 }],
		[1.8, { lids: 0.5, tilt: 0.7, stray: 1, lx: 0.3, ly: 0.2, out: 0.78 }],
		[0.7, { ...GRIP, tilt: 0, lids: 0.6 }],
		[0.6, { ...AWAY }]
	],
	// Sees you, is not sure about it, tries anyway.
	greets: [
		[0.7, { door: 1 }],
		[1, { out: 0.7, turn: -0.7, lx: -0.8, ly: 0.7 }],
		[0.7, { turn: 0, lx: 0, ly: 0.1, lids: -0.3, ears: 1, blink: true }],
		[0.8, { out: 0.95, hx: 11, hy: 2, hand: 0.2 }],
		[0.7, { hy: -2, lx: 0.5, brow: -0.5 }],
		[1.5, { hx: 12, hy: 9, hand: 1, wag: 0.55, lx: 0, grin: 0.8, mouth: 0.2, tilt: 0.5 }],
		[0.9, { wag: 0, tilt: 0.1 }],
		[0.8, { ...GRIP, grin: 0.4, brow: 0 }],
		[0.6, { ...AWAY }]
	],
	// Something up there. It forgets about you completely.
	stargazer: [
		[0.9, { door: 1 }],
		[1, { out: 0.8, turn: 0.3, ears: 0.3 }],
		[1.8, { nod: -1, ly: -1, lx: -0.3, turn: -0.4, lean: 0.6, lids: -0.15, mouth: 0.25 }],
		[1.7, { turn: 0.5, lx: 0.5, stray: 0.25 }],
		[1.3, { hx: 13, hy: 11, hand: 0.35, turn: -0.5, lx: -0.6 }],
		[1.2, { mouth: 0.5, tilt: 0.5 }],
		[0.6, { ...GRIP, turn: 0, lx: 0, ly: 0, nod: 0, lids: -0.3, mouth: 0 }],
		[0.9, { lids: 0.1, tilt: -0.3, ears: -0.5, blink: true }],
		[0.5, { ...AWAY }]
	]
};
const REST: Pose = { ...AWAY, door: 0, turn: 0, lx: 0, ly: 0, stray: 0.15, lids: 0, brow: 0, grin: 0, ears: 0 };

interface Eye {
	/** Place on the face, and size. */
	x: number;
	y: number;
	w: number;
	h: number;
	px: number;
	py: number;
	/** When it last started a blink. */
	shut: number;
}
/** The left one, tip to root. */
const HORN = ['..7666..', '.766566.', '7665..66', '766....6', '765.....', '766.....', '.765....', '.7666...', '..7656..', '...7665.'];
/** Three and three, one of them bigger than it should be and one that never grew. */
const EYES = [
	[-6.4, 5, 4, 4],
	[-0.2, 3.6, 5, 5],
	[6, 4.8, 4, 4],
	[-5.8, 10.2, 4, 4],
	[0.2, 9.8, 3, 3],
	[5.9, 10, 4, 4]
];
const FRECKLES = [[-3.4, 0.6], [2.6, 0.4], [4.2, 1.2], [-8.9, 7.6], [9, 7.2], [-7.6, 13], [7.4, 12.8]];
/** Half the width of the head, row by row. */
const SKULL = [5, 7, 8, 9, 10, 10, 10, 10, 10, 10, 10, 9, 9, 8, 7, 7, 6, 4];

const W = 84;
const H = 64;
/** The sill, on the scratch canvas. */
const X0 = W / 2;
const Y0 = 50;
const pad = new Pix(W, H);
const edge = new Pix(W, H);

export class Pilot {
	/** Which side of the hull it is using. */
	side = -1;
	private now = 0;
	private ch = Object.fromEntries(Object.keys(CHANNELS).map((k) => [k, { v: 0, s: 0, to: REST[k as Chan] ?? 0 }])) as Record<Chan, { v: number; s: number; to: number }>;
	private eyes: Eye[] = EYES.map(([x, y, w, h]) => ({ x, y, w, h, px: 0, py: 0, shut: -9 }));
	private script: Beat[] = [];
	private until = 0;
	private watching = false;
	private left: string[] = [];
	private seen = 0;
	/** When it last went in. */
	private gone = -99;
	/** Whether it will be right back. */
	private again = false;

	constructor() {
		for (const c of Object.values(this.ch)) c.v = c.to;
	}

	/** Is any of it showing? */
	get about() {
		return this.script.length > 0 || this.ch.out.v > 0.02 || this.ch.door.v > 0.03;
	}

	/** Come out, if it is time to. `quiet` is how long nobody has touched anything. */
	stir(quiet: number, side: number) {
		if (this.about) return;
		const wait = this.again ? 1.6 : this.seen ? 20 + hash(this.seen, 61) * 20 : 0;
		if (quiet < 14 || this.now - this.gone < wait) return;
		if (!this.again) this.side = side;
		this.play(this.again ? 'peek' : this.next());
		// Sometimes one look is not enough.
		this.again = !this.again && hash(this.seen, 62) > 0.68;
	}
	private next() {
		if (!this.seen++) return 'curious';
		if (!this.left.length) this.left = Object.keys(MOODS).sort(() => Math.random() - 0.5);
		return this.left.pop()!;
	}
	private play(mood: string) {
		Object.values(this.ch).forEach((c, i) => (c.to = REST[Object.keys(CHANNELS)[i] as Chan] ?? 0));
		this.script = [...MOODS[mood]];
		this.until = this.now;
	}
	/** Something happened. Everything goes wide, then it is gone. */
	duck() {
		if (!this.about) return;
		this.script = [[0.12, { lids: -0.4, ears: 1, brow: -1, stray: 0, lx: 0, ly: 0.3, mouth: 0.4 }], [0.2, { ...AWAY, lids: -0.4 }]];
		this.until = this.now;
		this.again = false;
	}

	/** `gaze` points from the hatch to whoever is walking about down there. */
	step(dt: number, gaze: [number, number]) {
		this.now += dt;
		const { ch, now } = this;
		if (now >= this.until) {
			const beat = this.script.shift();
			if (beat) {
				const [wait, { watch, blink, ...pose }] = beat;
				for (const [k, v] of Object.entries(pose)) ch[k as Chan].to = v * (k === 'lx' || k === 'turn' ? -this.side : 1);
				if (watch) this.watching = true;
				else if ('lx' in pose || 'out' in pose) this.watching = false;
				if (blink) this.eyes.forEach((e, i) => (e.shut = now + i * 0.055));
				// Never quite the same timing twice.
				this.until = now + wait * (0.8 + Math.random() * 0.5);
			} else if (ch.out.v < 0.05 && ch.door.to > 0) {
				ch.door.to = 0;
				this.gone = now;
			}
		}
		if (this.watching) [ch.lx.to, ch.ly.to] = gaze;
		// Small steps, so a stiff spring stays stable on a slow frame.
		const n = Math.ceil(dt / 0.012);
		for (const [name, { k, c }] of Object.entries(CHANNELS)) {
			const q = ch[name as Chan];
			for (let i = 0; i < n; i++) {
				q.s += ((q.to - q.v) * k - q.s * c) * (dt / n);
				q.v += q.s * (dt / n);
			}
		}
		if (ch.door.v < 0 && ch.door.s < 0) ch.door.s *= -0.35;
		ch.door.v = Math.max(0, ch.door.v);
		this.eyes.forEach((e, i) => {
			// Each looks where it likes, more or less, and holds it for a moment.
			const beat = Math.floor(now * (0.7 + hash(i, 5) * 0.5) + hash(i, 6) * 9);
			const go = ease(16 + hash(i, 7) * 14, dt);
			e.px += (ch.lx.v + (hash(beat, i) - 0.5) * 2.4 * ch.stray.v - e.px) * go;
			e.py += (ch.ly.v + (hash(beat, i + 9) - 0.5) * 1.8 * ch.stray.v - e.py) * go;
			if (now > e.shut + 1.6 + hash(beat, i + 20) * 7) e.shut = now;
		});
	}

	/** Behind the hull. The shell hides whatever is still inside. */
	back(b: Pix, c: Craft) {
		if (!this.about) return;
		const { ch, side: d, now } = this;
		const [bx, by] = sill(c, d);
		const door = ch.door.v;
		// Light from the cabin, on whatever dust is about.
		b.ellipse(bx, by, 17, 15, (x, y) => {
			const q = Math.hypot((x - bx) / 17, (y - by) / 15);
			return y < by && GRAIN[((y & 63) << 6) | (x & 63)] < (1 - q) * 0.42 * door ? HOT_DARK : -1;
		});
		// The opening is a slot in the shell, so it keeps to the shell's own line.
		for (let x = Math.round(bx) - 9; x < bx + 9; x++) b.rect(x, Math.floor(shell(c, x)) - 1, 1, 4, door > 0.1 ? WARM : 0);
		// The hatch cover, hinged on the dome side.
		const a = clamp(door, 0, 1.15) * 1.95;
		const hx = bx - d * 10;
		const hy = shell(c, hx) + 1;
		const [tx, ty] = [hx + d * Math.cos(a) * 17, hy - Math.sin(a) * 17];
		// Thick enough to be a door from any side.
		const [nx, ny] = [-d * Math.sin(a) * 1.6, -Math.cos(a) * 1.6];
		if (door > 0.04) {
			b.poly([hx - nx, hy - ny, tx - nx, ty - ny, tx + nx, ty + ny, hx + nx, hy + ny], 2);
			b.line(hx - nx, hy - ny, tx - nx, ty - ny, 5);
			b.line(hx + nx, hy + ny, tx + nx, ty + ny, 1);
		}
		if (ch.out.v > 0.02) this.body(b, c, bx, by, now);
	}

	private body(b: Pix, c: Craft, bx: number, by: number, now: number) {
		const { ch, side: d } = this;
		const v = (k: Chan) => ch[k].v;
		pad.clear();
		// Breathing, and never quite holding still.
		const breath = Math.sin(now * 1.9) * 0.55;
		const drift = (noise(now * 0.6, 3) - 0.5) * 2.4 * v('out');
		const sink = (1 - v('out')) * 35;
		const lean = v('lean') * d;
		const chest = [X0 + lean * 2.5 + drift * 0.4, Y0 - 4 + sink + breath * 0.4];
		const neck = [X0 + lean * 6 + drift, Y0 - 9 + sink + breath + Math.abs(lean) * 1.2];
		// The head arrives a little after the neck does.
		const hx = neck[0] - ch.lean.s * d * 0.5 + v('turn') * 1.4;
		const top = neck[1] - 16 + v('nod') * 1.6 + ch.out.s * 0.7;

		// A worn flight suit, straps and all.
		pad.poly([chest[0] - 8, Y0 + 30, chest[0] - 8, chest[1] - 1, chest[0] - 5, chest[1] - 4, chest[0] + 5, chest[1] - 4, chest[0] + 8, chest[1] - 1, chest[0] + 8, Y0 + 30], (x, y) => metal(1.7 - (x - chest[0]) * 0.08, x, y));
		pad.line(chest[0] - 4, chest[1] - 3, chest[0] - 2, Y0 + 20, 4);
		pad.line(chest[0] + 4, chest[1] - 3, chest[0] + 2, Y0 + 20, 3);
		pad.poly([chest[0] - 3, chest[1] - 2, neck[0] - 2.5, neck[1] - 5, neck[0] + 2.5, neck[1] - 5, chest[0] + 3, chest[1] - 2], 3);
		pad.rect(chest[0] - 4, chest[1] - 4, 8, 2, 5);

		// The arm at the back just holds on.
		this.arm(chest[0] - d * 7, chest[1], X0 - d * 9, Y0 - 1 + sink * 0.7, -d, 3, 0.1, 0);
		this.head(hx, top);
		const wag = Math.sin(now * 9.5) * v('wag');
		const sx = chest[0] + d * 7;
		this.arm(sx, chest[1], sx + d * (v('hx') + wag * 1.8), chest[1] - v('hy') - Math.abs(wag) + (v('hy') < -4 ? sink * 0.6 : 0), d, 3, v('hand'), wag);

		// Black edge all round, so it holds against the hull and the dome.
		edge.copy(pad);
		for (let y = 1; y < H - 1; y++)
			for (let x = 1; x < W - 1; x++) {
				const k = y * W + x;
				if (pad.d[k] === CLEAR && (pad.d[k - 1] !== CLEAR || pad.d[k + 1] !== CLEAR || pad.d[k - W] !== CLEAR || pad.d[k + W] !== CLEAR)) edge.d[k] = 0;
			}
		const [ox, oy] = [Math.round(bx) - X0, Math.round(by) - Y0];
		for (let x = 0; x < W; x++) {
			const floor = shell(c, ox + x) + 2;
			for (let y = 0; y < H && oy + y < floor; y++) if (edge.d[y * W + x] !== CLEAR) b.set(ox + x, oy + y, edge.d[y * W + x]);
		}
	}

	private arm(x0: number, y0: number, x1: number, y1: number, out: number, tone: number, open: number, wag: number) {
		const l = 8.5;
		const d = clamp(Math.hypot(x1 - x0, y1 - y0), 3, l * 1.98);
		const h = Math.sqrt(l * l - (d / 2) ** 2);
		const [ux, uy] = [(x1 - x0) / d, (y1 - y0) / d];
		// Elbows stay low and outside.
		const flip = uy * out > 0 ? 1 : -1;
		const kx = (x0 + x1) / 2 + Math.abs(uy) * h * out;
		const ky = (y0 + y1) / 2 + Math.abs(ux) * h * (flip > 0 ? 0.5 : 1);
		for (let k = 0; k < 3; k++) {
			pad.line(x0 + k - 1, y0, kx + k - 1, ky, k ? tone - 1 : tone);
			if (k < 2) pad.line(kx + k, ky, x1 + k, y1, k ? tone : tone + 1);
		}
		// Three long fingers and a thumb that is on the wrong side.
		pad.rect(x1 - 1, y1 - 1, 3, 3, tone + 1);
		for (const f of [-1, 0, 1]) {
			const a = f * lerp(0.12, 0.62, open) + wag * 0.35 + out * 0.12;
			const n = lerp(1.5, 5.5 - Math.abs(f), open);
			pad.line(x1 + f, y1 - 1, x1 + f + Math.sin(a) * n, y1 - 1 - Math.cos(a) * n, f ? tone + 1 : tone + 2);
		}
		if (open > 0.3) pad.line(x1 + out, y1 + 1, x1 + out * 3.5, y1 - 1, tone + 1);
	}

	private head(cx: number, top: number) {
		const v = (k: Chan) => this.ch[k].v;
		const tilt = v('tilt') + this.ch.lean.s * this.side * 0.05;
		const turn = clamp(v('turn'), -1.2, 1.2);
		/** Face space (column from the middle, row from the crown) to canvas, leaning with the tilt. */
		const at = (x: number, y: number): [number, number] => [Math.round(cx + x - (y - 9) * tilt * 0.2), Math.round(top + y + x * tilt * 0.2)];
		const dot = (x: number, y: number, i: number) => pad.set(...at(x, y), i);
		const stroke = (pts: number[], i: number, w = 1) => {
			for (let k = 0; k + 3 < pts.length; k += 2) for (let n = 0; n < w; n++) pad.line(...at(pts[k] + n, pts[k + 1]), ...at(pts[k + 2] + n, pts[k + 3]), i);
		};

		// Ears first: soft, notched, and they say more than the mouth does.
		for (const s of [-1, 1]) {
			const e = v('ears') + this.ch.tilt.s * s * 0.05;
			const x = s * (9.5 - turn * s * 1.2);
			const [ex, ey] = [x + s * (6 - Math.abs(e) * 1.2), 8 - e * 5.5];
			pad.poly([...at(x, 6), ...at(ex, ey - 1), ...at(ex, ey + 1.5), ...at(x, 11)], 2);
			stroke([x, 7, ex, ey], s < 0 ? 4 : 3);
		}
		// A pair of horns, each grown round on itself. Light from the left, so the right one
		// carries its shade on the outside.
		for (const s of [-1, 1]) {
			const [x, y] = at(s * 8 + turn * 1.5, 3);
			HORN.forEach((row, j) => {
				for (let i = 0; i < row.length; i++) if (row[i] !== '.') pad.set(x + s * (4 - i), y + j - 9, s > 0 && row[i] === '7' ? 4 : +row[i]);
			});
		}

		// The head itself: wide at the crown, a rim of light down the left, the right in
		// shade. Flat tones; at this size a stipple would only look like dirt.
		for (let y = 0; y < SKULL.length; y++) {
			const mid = turn * (y > 9 ? 1.6 : 0.6);
			const r = SKULL[y];
			for (let x = -r; x <= r; x += 0.5) {
				const left = x + r;
				let i = 3;
				if (y < 13 && left < (y < 2 ? 5 - y : 1)) i = 5;
				else if (left < 2.5 - y * 0.05 || (y < 2 && x < 3 - y * 3)) i = 4;
				else if (r - x < 1.5 + Math.max(0, y - 11) * 0.5 || y > 15) i = 2;
				dot(x + mid, y, i);
			}
		}
		for (const [x, y] of FRECKLES) {
			const a = Math.asin(x / 11) + turn * 0.42;
			if (Math.abs(a) < 1.2) dot(Math.sin(a) * 11, y, 2);
		}

		// Six eyes. The face turns under them, so the far ones crowd together. Each is placed
		// with the head but drawn upright, or the tilt would chew holes in it.
		const lids = v('lids');
		const brow = v('brow');
		this.eyes.forEach((e) => {
			const a0 = Math.asin(e.x / 11.5);
			const a = clamp(a0 + turn * 0.42, -1.25, 1.25);
			const since = this.now - e.shut;
			const blink = since > 0 && since < 0.24 ? Math.sin((since / 0.24) * Math.PI) : 0;
			const wide = lids < -0.12 && blink < 0.2 ? 1 : 0;
			const w = Math.max(e.w > 3 ? 3 : 2, Math.round((e.w * Math.cos(a)) / Math.cos(a0)));
			const h = e.h + wide;
			const [cx0, cy0] = at(Math.sin(a) * 11.5, e.y + v('nod') * 1.2);
			const x0 = cx0 - (w >> 1);
			const y0 = cy0 - (h >> 1);
			const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < w && j < h && (w < 4 || (i > 0 && i < w - 1) || (j > 0 && j < h - 1));

			// Short of a blink there is always something left to look out of.
			const shut = Math.max(lids, blink * 1.1);
			const closed = shut > 0.72;
			const cover = Array.from({ length: w }, (_, i) => {
				// Lids come down at an angle when it is cross, and the other way when it worries.
				const inner = e.x < -1 ? i / (w - 1) : e.x > 1 ? 1 - i / (w - 1) : 0.5;
				return clamp(Math.round(shut * h + brow * (inner - 0.25) * 2), 0, h - 2);
			});
			for (let j = -1; j <= h; j++)
				for (let i = -1; i <= w; i++) {
					const put = (tone: number) => pad.set(x0 + i, y0 + j, tone);
					const near = inside(i, j) || inside(i - 1, j) || inside(i + 1, j) || inside(i, j - 1) || inside(i, j + 1);
					if (!near) continue;
					const end = i <= 0 || i >= w - 1;
					if (closed) {
						// Shut: one soft curve.
						const line = h - 2 - (end ? 1 : 0);
						if (j === line) put(0);
						else if (inside(i, j)) put(j < line ? (j === 0 ? 4 : 3) : 2);
						continue;
					}
					const c = cover[clamp(i, 0, w - 1)];
					// The line under a lid stops where the eye does, or the row would join up.
					if (j < c - 1) put(3);
					else if (j === c - 1) put(i < 0 || i >= w ? 3 : 0);
					else put(inside(i, j) ? 7 : j >= h ? 1 : 2);
				}
			if (closed) return;
			// The pupil stays below the lid, and rounds off against the edge of the eye.
			const pw = w > 3 ? 2 : 1;
			const px = clamp(Math.round((w - pw) / 2 + e.px * (w - pw) * 0.55), 0, w - pw);
			const c = Math.max(cover[px], cover[Math.min(w - 1, px + pw - 1)]);
			const ph = Math.min(2, h - c - 1);
			const py = clamp(Math.round((h - ph) / 2 + e.py * (h - ph) * 0.55), c, h - ph);
			for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) if (inside(px + i, py + j)) pad.set(x0 + px + i, y0 + py + j, 0);
		});

		// Mouth: a crooked line with a few teeth that never fitted.
		const m = Math.max(0, v('mouth'));
		const mx = turn * 3.4;
		const my = 14.2 + v('nod') * 0.8;
		const tall = Math.round(m * 4.4);
		for (let i = -4; i <= 4; i++) {
			const bend = -v('grin') * (Math.abs(i) / 4) ** 2 * 1.7;
			const gap = Math.max(0, tall - (Math.abs(i) > 3 ? 1 : 0));
			for (let j = 0; j <= gap; j++) dot(i + mx, my + bend + j, 0);
			if (i === -2 || i === 3) dot(i + mx, my + bend + (gap > 1 ? 0 : 1), 7);
			if (gap > 2 && (i === 0 || i === -3)) dot(i + mx, my + bend + gap, 7);
		}
		// Nostrils.
		dot(-1 + mx * 0.9, 12.4, 1);
		dot(1 + mx * 0.9, 12.4, 1);
		if (hash(Math.floor(this.now * 0.5), 3) > 0.9) dot(6, 1, HOT);
	}

	/** Fingers over the sill, in front of the hull. */
	front(b: Pix, c: Craft) {
		const { ch, side: d } = this;
		if (!this.about || ch.out.v < 0.25) return;
		const [bx] = sill(c, d);
		const hold = (x: number, on: boolean) => {
			if (!on) return;
			for (const f of [-2, 0, 2]) {
				const i = Math.round(bx + x + f);
				const y = Math.round(shell(c, i));
				b.rect(i, y - 1, 1, 3, f ? 4 : 5);
				b.set(i + 1, y + 1, 0);
			}
		};
		hold(-d * 9, true);
		hold(d * (15 + ch.lean.v * 2), ch.hy.v < -5 && ch.out.v > 0.35);
	}
}

/** Middle of the hatch, on the upper shell. */
function sill(c: Craft, d: number): [number, number] {
	const x = c.x + d * 45 * c.z;
	return [x, shell(c, x) + 1];
}
/** Top edge of the hull at a column of the scene. */
function shell(c: Craft, x: number) {
	const o = (x - c.x) / c.z;
	const cap = (r: number, h: number, y: number) => (Math.abs(o) < r ? y - h * Math.sqrt(1 - (o / r) ** 2) : 99);
	return c.y + Math.min(cap(78, 31, 0), cap(96, 17.5, -5), 12) * c.z;
}
