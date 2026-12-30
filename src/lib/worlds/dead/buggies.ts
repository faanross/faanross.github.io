import { HOT, HOT_DARK, WARM } from '../palettes.ts';
import { GRAIN, type Pix } from '../pixels.ts';
import { clamp, ease, hash, lerp, noise, smooth } from '../stage.ts';
import { metal } from './craft.ts';

/**
 * Three machines somebody built out of what was left, and their drivers. One is always
 * parked out there with the engine off. Wake it and it coughs, catches, digs in and goes;
 * a while later another one comes in from the other side and takes the same spot.
 *
 * All of them face left. Measured in their own pixels: x from the middle, y up from the sand.
 */

const TAU = Math.PI * 2;

/** What the drawing of a machine needs to know about this moment. */
interface Motion {
	t: number;
	/** Engine, 0 off to 1 flat out. */
	rev: number;
	/** Fire at the pipes, 0 to 1. */
	fire: number;
	lamp: number;
	/** The driver: 0 slumped over the wheel, 1 awake. */
	wake: number;
	/** Air going past, 0 to 1 and more: whatever is loose streams back. */
	air: number;
	/** How far round the wheels are, in pixels of road. */
	road: number;
	/** Speed, 0 to 1, which blurs the spokes. */
	speed: number;
}

/** Draws in a machine's own space. The body tips and shakes; the wheels only go up and down. */
class Rig {
	constructor(
		public b: Pix,
		private X: number,
		private Y: number,
		private s: number,
		private tip: number,
		private drop: number
	) {}
	at(x: number, y: number): [number, number] {
		const dx = Math.round(x * this.s);
		return [this.X + dx, this.Y - Math.round(y * this.s) + this.drop + Math.round(dx * this.tip)];
	}
	line(x0: number, y0: number, x1: number, y1: number, i: number) {
		this.b.line(...this.at(x0, y0), ...this.at(x1, y1), i);
	}
	run(pts: number[], i: number) {
		for (let k = 0; k + 3 < pts.length; k += 2) this.line(pts[k], pts[k + 1], pts[k + 2], pts[k + 3], i);
	}
	/** Steel tube: lit along the top. */
	tube(pts: number[], i = 4, w = 2) {
		for (let k = 0; k + 3 < pts.length; k += 2) {
			const p = this.at(pts[k], pts[k + 1]);
			const q = this.at(pts[k + 2], pts[k + 3]);
			const flat = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]);
			for (let n = w - 1; n >= 0; n--) this.b.line(p[0] + (flat ? 0 : n), p[1] + (flat ? n : 0), q[0] + (flat ? 0 : n), q[1] + (flat ? n : 0), n ? Math.max(1, i - 2) : i);
		}
	}
	rect(x: number, y: number, w: number, h: number, i: number) {
		const [px, py] = this.at(x, y);
		this.b.rect(px, py, Math.max(1, Math.round(w * this.s)), Math.max(1, Math.round(h * this.s)), i);
	}
	dot(x: number, y: number, i: number) {
		this.b.set(...this.at(x, y), i);
	}
	/** Plate, shaded from its top left. `lit` are edges, by first point, that catch the light. */
	plate(pts: number[], v: number, lit: Array<[number, number]> = [], fall = 0.05) {
		const q: number[] = [];
		for (let k = 0; k < pts.length; k += 2) q.push(...this.at(pts[k], pts[k + 1]));
		const top = Math.max(...pts.filter((_, k) => k & 1));
		const [, y0] = this.at(0, top);
		this.b.poly(q, (i, j) => metal(v - (i - this.X) * 0.008 - (j - y0) * fall + (noise(i - this.X + 90, (j - this.Y) * 0.6 + 40) - 0.5) * 0.5, i - this.X + 512, j - this.Y + 512));
		const n = q.length;
		for (const [k, tone] of lit) this.b.line(q[k * 2], q[k * 2 + 1], q[(k * 2 + 2) % n], q[(k * 2 + 3) % n], tone);
	}
	disc(x: number, y: number, r: number, i: number | ((x: number, y: number) => number)) {
		const [px, py] = this.at(x, y);
		const R = Math.max(1, r * this.s);
		this.b.ellipse(px + 0.5, py + 0.5, R, R, i);
	}
	/** Cloth or hair, tied on at one end and blown back. */
	rag(x: number, y: number, len: number, wide: number, m: Motion, seed: number, tone: number, stiff = 0) {
		const [x0, y0] = this.at(x, y);
		const n = Math.round(len * this.s);
		let py = y0;
		for (let k = 0; k < n; k++) {
			const f = k / n;
			// Hangs when nothing moves; streams when something does.
			const blow = clamp(m.air + stiff, 0, 1.2);
			py += (1 - blow) * 0.9 + Math.sin(m.t * (7 + m.air * 9) - k * 0.55 + seed) * 0.55 * blow;
			const px = x0 + k * (0.35 + 0.65 * Math.min(1, blow));
			const w = Math.max(1, Math.round(wide * this.s * (1 - f * 0.6)) - (hash(k >> 1, seed) > 0.75 ? 1 : 0));
			for (let j = 0; j < w; j++) this.b.set(px, py + j, j === 0 ? tone + 1 : f > 0.85 && hash(k, seed + 1) > 0.5 ? -1 : tone);
		}
	}
	/** A tongue of fire from a pipe, pointing (dx, dy). */
	flame(x: number, y: number, dx: number, dy: number, len: number, m: Motion, seed: number) {
		if (m.fire < 0.05) return;
		const n = Math.round(len * m.fire * (0.7 + 0.5 * hash(Math.floor(m.t * 24), seed)) * this.s);
		const [x0, y0] = this.at(x, y);
		for (let k = 0; k < n; k++) {
			const f = k / n;
			const w = Math.round((1 - f) * 1.6 + Math.sin(f * Math.PI) * 1.6);
			const wob = Math.sin(k * 0.9 + m.t * 40 + seed) * f * 1.6;
			for (let j = -w; j <= w; j++) this.b.set(x0 + dx * k - dy * (j * 0.6 + wob), y0 - dy * k - dx * (j * 0.6 + wob), f < 0.35 && Math.abs(j) < w ? 7 : f < 0.7 ? WARM : HOT_DARK);
		}
	}
}

/** A wheel standing at (x, 0): a fat tyre with lugs, and a rim that shows it is turning. */
function wheel(b: Pix, X: number, Y: number, r: number, turn: number, speed: number, lugs: number, rim: 'spoke' | 'dish' | 'star', far = false) {
	const cy = Y - r;
	const k0 = far ? 1 : 0;
	for (let j = -Math.ceil(r) - 1; j <= r + 1; j++)
		for (let i = -Math.ceil(r) - 1; i <= r + 1; i++) {
			const d = Math.hypot(i, j);
			const q = d / r;
			const a = Math.atan2(j, i);
			const lap = ((a - turn) / TAU) * lugs;
			const lug = lap - Math.floor(lap);
			// Lugs stand out past the edge.
			if (q > 1.0) {
				if (q < 1 + 1.3 / r && lug < 0.5) b.set(X + i, cy + j, far ? 0 : 1);
				continue;
			}
			const light = (-i * 0.6 - j * 0.8) / r;
			let c: number;
			if (q > 0.6) {
				c = lug < 0.5 && q > 0.82 ? 2 : 1;
				if (light > 0.55 && q > 0.86) c = lug < 0.5 ? 4 : 2;
				else if (Math.abs(q - 0.7) < 0.05) c = light > 0 ? 2 : 0;
			} else if (q > 0.52) c = light > 0.1 ? 5 : 3;
			else if (d < 1.6) c = 5;
			else if (speed > 0.5) c = q > 0.3 ? 2 : 3;
			else if (rim === 'spoke') c = Math.abs(Math.sin((a - turn) * 2.5)) < 0.32 ? 4 : 0;
			else if (rim === 'star') c = Math.abs(Math.sin((a - turn) * 1.5)) < 0.42 ? 3 : 1;
			else c = q < 0.28 ? 3 : Math.abs(Math.sin((a - turn) * 3)) < 0.35 && Math.abs(q - 0.4) < 0.09 ? 0 : light > 0.05 ? 3 : 2;
			b.set(X + i, cy + j, Math.max(0, c - k0));
		}
}

const WARBOY = ['..55555.', '.5555555', '55555555', '00000000', '07700055', '55555554', '.5555544', '.0055544', '..55544.'];

/** Goggles, a mohawk, and not much patience. (x, y) is the top of the shoulders. */
function driver(g: Rig, x: number, y: number, m: Motion) {
	const up = m.wake;
	g.plate([x - 4, y - 11, x - 4, y - 1, x - 1, y + 1, x + 4, y + 1, x + 7, y - 11], 3, [[1, 5], [2, 5]], 0.02);
	g.line(x - 3, y - 8, x + 4, y, 1);
	// Bare arm, out to the wheel.
	g.tube([x, y - 1, x - 5, y - 7, x - 11, y - 4], 5);
	// Asleep, the head hangs forward on the chest.
	const [px, py] = g.at(x - 4 - (1 - up) * 3, y + lerp(6, 9, up) + (up > 0.9 ? 0 : Math.sin(m.t * 1.3) * 0.5));
	WARBOY.forEach((row, j) => [...row].forEach((c, i) => c !== '.' && g.b.set(px + i, py + j, up < 0.35 && c === '7' ? 1 : +c)));
	for (let k = 0; k < 7; k++) {
		const tall = 2 + Math.round(Math.sin(((k + 0.5) / 7) * Math.PI) * 2.4);
		g.b.line(px + 1 + k, py + (k < 2 ? 1 : 0) - 1, px + 2 + k + m.air * 2.5, py - tall, k & 1 ? 4 : 6);
	}
	g.rag(x + 2, y + 1, 14, 3, m, 7, 4);
}

interface Model {
	/** Wheels, front to back: place, radius, rim, and whether it is on the far side. */
	wheels: Array<{ x: number; r: number; rim: 'spoke' | 'dish' | 'star'; lugs: number; far?: boolean }>;
	/** Half its length, and its height. */
	half: number;
	tall: number;
	/** Where the headlamp is, and where smoke comes out. */
	lamp: [number, number];
	pipe: [number, number];
	/** How far the body sinks and squats. */
	soft: number;
	draw(g: Rig, m: Motion): void;
	/** Whatever goes in front of the wheels. */
	fire(g: Rig, m: Motion): void;
}

/* ---------------------------------------------------------------- the rail -- */

/** Nothing but tube, an engine that was meant for something bigger, and a dead ram on the nose. */
const RAIL: Model = {
	wheels: [
		{ x: -39, r: 9, rim: 'spoke', lugs: 12, far: true },
		{ x: 27, r: 14, rim: 'dish', lugs: 13, far: true },
		{ x: -43, r: 9, rim: 'spoke', lugs: 12 },
		{ x: 31, r: 16, rim: 'dish', lugs: 15 }
	],
	half: 62,
	tall: 50,
	lamp: [-37, 23],
	pipe: [47, 48],
	soft: 1.3,
	draw(g, m) {
		const thump = m.rev * (Math.sin(m.t * 60) > 0 ? 1 : 0);
		// Far side of the frame.
		g.run([-34, 15, -12, 21, -3, 41, 13, 41, 24, 24], 2);
		g.run([-34, 12, 20, 12], 1);
		// Whip aerial with the colours on it.
		const bend = m.air * 9 + Math.sin(m.t * 3) * 0.8;
		g.line(20, 26, 21 + bend * 0.4, 45, 3);
		g.line(21 + bend * 0.4, 45, 22 + bend, 59, 3);
		g.rag(22 + bend, 59, 14, 6, m, 3, 4, 0.25);
		// Engine: a block, a blower with four mouths, and pipes that come up out of it like a hand.
		g.plate([17, 14, 18, 32, 40, 32, 43, 15], 2.5, [[1, 5], [0, 4]]);
		for (let k = 0; k < 4; k++) g.rect(20 + k * 5, 30, 3, 3, k & 1 ? 1 : 4);
		g.plate([18, 33, 19, 39, 35, 39, 36, 33], 3.3, [[1, 6], [0, 5]]);
		for (let k = 0; k < 4; k++) {
			g.plate([20 + k * 4, 39 + thump, 19 + k * 4, 44 + thump, 22.5 + k * 4, 44 + thump, 21.5 + k * 4, 39 + thump], 3.5, [[1, 7]]);
		}
		g.disc(16, 30, 4.4, 1);
		g.disc(16, 30, 2.4, 4);
		g.line(16, 34, 20, 39, 3);
		for (let k = 3; k >= 0; k--) {
			const x = 25 + k * 5;
			g.tube([x, 26, x + 5, 27, x + 9, 34, x + 12, 46 + (k & 1)], 5 + (k & 1), 3);
			g.rect(x + 11, 47 + (k & 1), 4, 1, 0);
		}
		// Seat, and whoever is in it.
		g.plate([4, 13, 6, 28, 11, 28, 12, 13], 1.6, [[1, 3]]);
		driver(g, 2, 25, m);
		// Steering column.
		g.line(-16, 15, -9, 21, 3);
		g.line(-11, 24, -7, 18, 5);
		// Belly pan, scorched, with a row of holes in it.
		g.plate([-36, 15, -14, 19, 14, 16, 18, 9, -30, 9], 2.6, [[0, 5], [1, 4]]);
		for (let k = 0; k < 5; k++) g.disc(-24 + k * 8, 12.5, 1.2, 0);
		// Near side of the cage.
		g.tube([-47, 13, -34, 17, -13, 23, -5, 43, 12, 43, 24, 25], 5);
		g.tube([-5, 43, 5, 12], 3);
		g.tube([12, 43, 15, 14], 4);
		g.tube([-44, 9, -28, 10, 24, 10], 4);
		g.tube([24, 25, 31, 16], 4);
		// Net where a roof should be, and a row of lamps along it.
		for (let k = 0; k < 5; k++) g.line(-3 + k * 3, 43, -1 + k * 3, 40, 2);
		// Front beam, coil spring.
		g.tube([-43, 9, -33, 16], 4);
		for (let k = 0; k < 4; k++) g.line(-41 + k * 2, 12 + k * 2, -38 + k * 2, 11 + k * 2, k & 1 ? 6 : 3);
		// The ram. It was here first.
		g.tube([-47, 13, -50, 17], 3);
		lamp(g, -37, 23, m);
		g.line(-37, 20, -37, 16, 3);
		ram(g, -50, 17);
		// Trailing arm and a can of water, or not water.
		g.tube([14, 11, 31, 16], 3);
		g.plate([-2, 9, -2, 16, 5, 16, 5, 9], 3.2, [[0, 5], [1, 5]]);
		g.line(-1, 15, 4, 10, 1);
		g.line(4, 15, -1, 10, 1);
	},
	fire(g, m) {
		for (let k = 0; k < 4; k++) g.flame(39 + k * 5, 49 + (k & 1), 0.3, 0.95, 20, m, k);
	}
};

/** A skull with horns, wired to the front. */
function ram(g: Rig, x: number, y: number) {
	const [px, py] = g.at(x, y);
	[
		'..6665.....5666..',
		'.66.665...566.66.',
		'66...66...66...65',
		'6..6.667776.6..5.',
		'65.66677777665.5.',
		'.665.6777776.55..',
		'....600777006....',
		'....660777066....',
		'.....6777776.....',
		'......67776......',
		'......60706......',
		'......65756......',
		'.......666.......'
	].forEach((row, j) =>
		[...row].forEach((c, i) => c !== '.' && g.b.set(px + i - 8, py + j - 6, +c))
	);
}

/** Round, caged, and only on when the engine is. */
function lamp(g: Rig, x: number, y: number, m: Motion) {
	g.disc(x, y, 3.4, 1);
	g.disc(x, y, 2.4, m.lamp > 0.6 ? 7 : m.lamp > 0.15 ? 5 : 2);
	const [px, py] = g.at(x, y);
	g.b.set(px - 1, py - 1, m.lamp > 0.15 ? 7 : 4);
}

/* --------------------------------------------------------------- the coupe -- */

/** It was a small, friendly car once. */
const COUPE: Model = {
	wheels: [
		{ x: -27, r: 12, rim: 'star', lugs: 12, far: true },
		{ x: 31, r: 12, rim: 'star', lugs: 12, far: true },
		{ x: -31, r: 13, rim: 'star', lugs: 12 },
		{ x: 29, r: 14, rim: 'star', lugs: 13 }
	],
	half: 58,
	tall: 50,
	lamp: [-36, 27],
	pipe: [18, 24],
	soft: 1,
	draw(g, m) {
		const thump = m.rev * (Math.sin(m.t * 52) > 0 ? 1 : 0);
		// Under everything: chassis, prop shaft.
		g.plate([-40, 9, -38, 15, 40, 15, 42, 9], 1.2);
		// Bar work at the back, holding a spare and two drums.
		g.tube([30, 34, 47, 26, 46, 14], 4);
		g.plate([36, 17, 36, 28, 45, 28, 45, 17], 2.6, [[1, 4]]);
		g.line(36, 24, 45, 24, 1);
		g.line(36, 21, 45, 21, 1);
		// The shell: one long curve, dented, patched, painted by nobody.
		g.plate([-42, 15, -44, 21, -40, 27, -30, 30, -20, 31, -13, 41, -4, 46, 9, 46, 21, 41, 31, 32, 38, 22, 38, 14], 3.1, [[2, 5], [3, 6], [4, 5], [5, 6], [6, 6], [7, 5], [8, 4], [9, 3], [10, 2]], 0.06);
		// Arches, cut out with a torch.
		g.disc(-31, 14, 16.5, 0);
		g.disc(29, 15, 17.5, 0);
		for (let k = 0; k <= 16; k++) {
			const a = (k / 16) * Math.PI;
			g.dot(-31 + Math.cos(a) * 16.5, 14 + Math.sin(a) * 16.5, k > 7 ? 5 : 3);
			g.dot(29 + Math.cos(a) * 17.5, 15 + Math.sin(a) * 17.5, k > 7 ? 4 : 2);
		}
		// Windows: a slot to look out of, and mesh on the rest.
		g.plate([-17, 32, -11, 40, -4, 43, -3, 32], 0, [], 0);
		g.plate([0, 32, 0, 43, 9, 43, 18, 38, 21, 32], 0, [], 0);
		if (m.wake > 0.02) {
			const [px, py] = g.at(-10, 37 + (m.wake - 1) * 5);
			g.b.rect(px - 1, py, 6, 5, 3);
			g.b.rect(px - 1, py + 1, 5, 2, 0);
			g.b.set(px, py + 1, 6);
			g.b.set(px + 2, py + 1, 6);
		}
		for (let k = 0; k < 6; k++) g.line(1 + k * 3.4, 32, 1 + k * 3.4, k < 3 ? 43 : 43 - (k - 2) * 2, 2);
		g.line(0, 38, 17, 38, 2);
		g.tube([-15, 37, -4, 38], 4, 1);
		g.tube([-16, 34, -3, 35], 4, 1);
		// Door, welded shut.
		g.run([-3, 32, -4, 15], 0);
		g.run([13, 32, 11, 18], 0);
		g.line(-2, 31, -3, 16, 4);
		for (let k = 0; k < 5; k++) g.dot(0 + k * 2.6, 29, 5);
		g.plate([0, 18, 0, 26, 10, 27, 9, 18], 2, [[1, 4], [0, 4]]);
		for (const [x, y] of [[1, 19], [1, 25], [8, 25.5], [8, 19]]) g.dot(x, y, 6);
		// Rust, running.
		for (const [x, y, h] of [[-26, 29, 4], [-23, 29, 2], [16, 34, 5], [24, 34, 3], [20, 33, 4]]) g.line(x, y, x, y - h, 1);
		// What comes up through the bonnet.
		g.plate([-35, 29, -34, 34, -22, 35, -21, 30], 2.4, [[1, 5]]);
		g.plate([-37, 35 + thump, -35, 40 + thump, -23, 41 + thump, -22, 35 + thump], 3.3, [[1, 6], [0, 5]]);
		g.rect(-36, 39 + thump, 2, 4, 0);
		for (let k = 0; k < 3; k++) g.rect(-32 + k * 4, 38 + thump, 2, 2, 0);
		// Spikes along the roof, and four lamps that point at whatever is about to happen.
		for (let k = 0; k < 6; k++) {
			const x = -3 + k * 5;
			const y = [46, 46, 46, 44, 42, 38][k];
			g.line(x, y, x + 3, y + 6, 5);
			g.line(x + 1, y, x + 3, y + 6, 2);
		}
		for (let k = 0; k < 2; k++) {
			g.disc(-8 + k * 5, 47 + k, 2.4, 1);
			g.disc(-8 + k * 5, 47 + k, 1.6, m.lamp > 0.5 ? 7 : 3);
		}
		// Ram: a wedge with teeth.
		g.plate([-55, 5, -49, 23, -43, 24, -42, 6], 2.5, [[0, 6], [1, 5]]);
		for (let k = 0; k < 4; k++) {
			g.line(-53 + k * 1.4, 9 + k * 4, -58 + k * 1.4, 10 + k * 4, 6);
			g.line(-53 + k * 1.4, 8 + k * 4, -57 + k * 1.4, 9 + k * 4, 3);
		}
		for (let k = 0; k < 3; k++) g.line(-51 + k * 3, 8, -47 + k * 1.6, 21, 1);
		lamp(g, -40, 25, m);
		// Side pipes, wrapped, straight out behind the door.
		for (let k = 0; k < 3; k++) g.tube([-15, 17 - k * 3, 4, 15 - k * 3, 10 + k, 17 - k * 3, 13 + k, 21 - k * 3], 6 - k);
		// A chain, for whoever broke down.
		for (let k = 0; k < 9; k++) g.dot(39 + k, 19 - Math.sin((k / 8) * Math.PI) * 5 + Math.sin(m.t * 5 + k) * m.air, k & 1 ? 5 : 3);
		g.rag(43, 33, 12, 4, m, 11, 3, 0.15);
	},
	fire(g, m) {
		for (let k = 0; k < 3; k++) g.flame(14 + k, 22 - k * 3, 0.8, 0.6, 17 - k * 3, m, k);
	}
};

/* --------------------------------------------------------------- the choir -- */

/** Six wheels, a cab like a safe, and a wall of loudspeakers. It arrives before it arrives. */
const CHOIR: Model = {
	wheels: [
		{ x: -30, r: 11, rim: 'dish', lugs: 11, far: true },
		{ x: 12, r: 11, rim: 'dish', lugs: 11, far: true },
		{ x: 38, r: 11, rim: 'dish', lugs: 11, far: true },
		{ x: -34, r: 12, rim: 'dish', lugs: 11 },
		{ x: 9, r: 12, rim: 'dish', lugs: 11 },
		{ x: 36, r: 12, rim: 'dish', lugs: 11 }
	],
	half: 60,
	tall: 66,
	lamp: [-47, 20],
	pipe: [-9, 58],
	soft: 0.8,
	draw(g, m) {
		const beat = m.rev > 0.05 ? Math.max(0, Math.sin(m.t * 19)) ** 3 * (0.4 + m.rev) : 0;
		// Frame.
		g.plate([-48, 10, -48, 17, 50, 17, 52, 10], 1.5, [[1, 3]]);
		// Flag pole behind it all.
		g.line(49, 16, 50 + m.air * 3, 62, 3);
		g.rag(50 + m.air * 3, 62, 17, 9, m, 5, 3, 0.3);
		// The stack: a steel frame, four big cones, horns on top.
		g.plate([1, 17, 1, 57, 46, 57, 46, 17], 1.4, [[0, 4], [1, 5]], 0.015);
		g.line(46, 57, 46, 17, 2);
		g.line(23, 57, 23, 17, 0);
		g.line(1, 37, 46, 37, 0);
		for (const [x, y, r] of [[12, 47, 8.5], [35, 47, 8.5], [12, 27, 8.5], [35, 27, 8.5]]) {
			const push = beat * 1.6;
			g.disc(x, y, r + 0.8, 0);
			g.disc(x, y, r, 3);
			g.disc(x, y, r - 1.2, 1);
			g.disc(x, y, r - 2.6 + push * 0.5, 2);
			g.disc(x - push * 0.4, y + push * 0.4, 3 + push, beat > 0.5 ? 5 : 4);
			g.disc(x - push * 0.4, y + push * 0.4, 1.4 + push * 0.6, beat > 0.5 ? 7 : 5);
			for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.dot(x + i * (r - 0.6), y + j * (r - 0.6), 4);
		}
		for (let k = 0; k < 3; k++) {
			const x = 6 + k * 14;
			g.plate([x + 9, 58, x + 9, 61, x, 65, x, 55.5], 3, [[1, 5], [2, 6]]);
			g.plate([x, 56.5, x, 64, x + 2, 62.5, x + 2, 58], 0, [], 0);
		}
		// Cab: flat plate, folded once. A slot, a door, a number nobody remembers.
		g.plate([-51, 14, -52, 26, -44, 30, -39, 44, -13, 44, -11, 14], 2.9, [[1, 5], [2, 6], [3, 6], [0, 5]], 0.04);
		g.run([-52, 26, -28, 27, -11, 26], 0);
		g.plate([-42, 32, -38, 41, -30, 41, -30, 32], 0, [], 0);
		g.plate([-27, 32, -27, 41, -16, 41, -16, 32], 0, [], 0);
		if (m.wake > 0.02) {
			const [px, py] = g.at(-24, 40 + (m.wake - 1) * 7);
			['.3333.', '333332', '066002', '333332', '.3032.'].forEach((row, j) => [...row].forEach((c, i) => c !== '.' && py + j < g.at(0, 32)[1] && g.b.set(px + i, py + j, +c)));
		}
		for (let k = 0; k < 4; k++) g.line(-41 + k * 3, 32, -39 + k * 3, 41, 3);
		g.line(-16, 36, -27, 36, 3);
		g.run([-28, 44, -28, 15], 0);
		g.line(-27, 43, -27, 16, 4);
		g.rect(-18, 25, 4, 1, 5);
		for (const [x, y, h] of [[-36, 29, 5], [-33, 29, 3], [-22, 24, 6], [-15, 30, 4]]) g.line(x, y, x, y - h, 1);
		// Visor over the slot, bolted on.
		g.plate([-45, 40, -38, 47, -12, 47, -12, 43], 3.4, [[0, 6], [1, 6]]);
		for (let k = 0; k < 5; k++) g.dot(-34 + k * 5, 45, 0);
		// Two stacks behind the cab. The lids lift when it breathes.
		for (const x of [-9, -4]) {
			g.tube([x, 16, x, 57], 4, 3);
			g.rect(x, 34, 3, 1, 1);
			g.rect(x, 48, 3, 1, 1);
			g.line(x - 1, 58, x + 3, 58 + m.rev * 3 * hash(Math.floor(m.t * 20), x + 9), 5);
		}
		// Bumper made of a railway line, and the teeth of something.
		g.plate([-57, 7, -57, 15, -49, 16, -49, 6], 2.7, [[0, 6], [1, 5]]);
		for (let k = 0; k < 3; k++) g.line(-57, 8 + k * 3, -61, 9 + k * 3, 6);
		lamp(g, -50, 21, m);
		lamp(g, -44, 21, m);
		// Drums and rope along the side, chains under the bed.
		g.plate([-24, 9, -24, 17, -7, 17, -7, 9], 2.3, [[1, 5]]);
		g.line(-19, 17, -19, 9, 1);
		g.line(-12, 17, -12, 9, 1);
		for (let k = 0; k < 14; k++) g.dot(17 + k, 12 - Math.abs(Math.sin(k * 0.45)) * 4, k & 1 ? 4 : 2);
		for (let k = 0; k < 9; k++) g.line(2 + k * 5, 17, 3 + k * 5, 14, 3);
	},
	fire(g, m) {
		for (const x of [-9, -4]) g.flame(x + 1, 59, 0.12, 1, 22, m, x + 20);
	}
};

const MODELS = [RAIL, COUPE, CHOIR];

/* -------------------------------------------------------------- the garage -- */

interface Puff {
	x: number;
	y: number;
	vx: number;
	vy: number;
	r: number;
	a: number;
	life: number;
	/** Exhaust rather than sand. */
	smoke: boolean;
	seed: number;
}
interface Grit {
	x: number;
	y: number;
	vx: number;
	vy: number;
	i: number;
}

type State = 'parked' | 'start' | 'leave' | 'away' | 'arrive' | 'settle';

export class Garage {
	x = 0;
	private y = 0;
	private s = 1;
	private W = 0;
	private home = 0;
	private kind = Math.floor(Math.random() * MODELS.length);
	private state: State = 'parked';
	/** Seconds in this state. */
	private a = 0;
	private wait = 10;
	private v = 0;
	private road = 0;
	/** Nose up is positive, and how fast it is getting there; the same for the ride height. */
	private tip = 0;
	private tipV = 0;
	private ride = 0;
	private rideV = 0;
	private rev = 0;
	private fire = 0;
	private lamp = 0;
	private wake = 0;
	private puffs: Puff[] = [];
	private grit: Grit[] = [];
	/** What the headlamps throw on the sand. */
	beams = { x: 0, y: 0, power: 0 };

	place(W: number, home: number, y: number, s: number) {
		const moved = this.state === 'parked' || this.state === 'start' || this.state === 'settle';
		Object.assign(this, { W, home, y, s });
		if (moved) this.x = home;
	}
	/** Loud enough to turn round for. */
	get loud() {
		return this.rev > 0.35 && this.state !== 'away';
	}
	start(_now: number) {
		if (this.state === 'parked') this.go('start');
	}
	private go(state: State) {
		this.state = state;
		this.a = 0;
	}

	step(dt: number, now: number, near: boolean) {
		if (dt <= 0) return;
		const { s } = this;
		const m = MODELS[this.kind];
		this.a += dt;
		const a = this.a;
		const was = this.v;
		let rev = 0;
		let spin = 0;
		let wake = 0;
		let lamp = 0;
		const during = (i0: number, i1: number, o0: number, o1: number) => smooth(i0, i1, a) * (1 - smooth(o0, o1, a));
		if (this.state === 'parked') {
			// Point at it and somebody in there opens one eye.
			wake = near ? 0.55 : 0;
		} else if (this.state === 'start') {
			wake = smooth(0, 0.4, a);
			// It turns over, and over, and nearly, and then all of it at once.
			const crank = during(0.3, 0.4, 0.95, 1.05) + during(1.25, 1.35, 1.7, 1.8);
			rev = crank * (0.12 + 0.1 * Math.max(0, Math.sin(a * 34))) + during(1.8, 1.9, 2.1, 2.5) * 0.9 + smooth(1.9, 2.1, a) * 0.28;
			rev += during(2.65, 2.85, 2.95, 3.3) * 0.6 + during(3.45, 3.7, 9, 9.1) * 0.72;
			lamp = a < 1.8 ? crank * 0.35 : 1;
			if (a - dt < 1.82 && a >= 1.82) this.cough(6, 1);
			if ((a - dt < 0.6 && a >= 0.6) || (a - dt < 1.5 && a >= 1.5)) this.cough(2, 0.2);
			if (a - dt < 2.8 && a >= 2.8) this.cough(3, 0.8);
			if (a - dt < 3.6 && a >= 3.6) this.cough(4, 1);
			// Wheels first, then the machine.
			spin = smooth(3.55, 3.9, a);
			if (a > 4.15) this.go('leave');
		} else if (this.state === 'leave') {
			rev = 1;
			wake = lamp = 1;
			spin = 1 - smooth(0.6, 1.8, a);
			this.v += (-245 * s - this.v) * ease(0.35 + smooth(0, 1.4, a) * 1.1, dt);
			if (hash(Math.floor(now * 3), 9) > 0.5 && Math.random() < dt * 9) this.fire = 1;
			if (this.x < -(m.half + 30) * s) {
				this.go('away');
				this.wait = 9 + Math.random() * 4;
				this.v = 0;
			}
		} else if (this.state === 'away') {
			if (a > this.wait) {
				this.kind = (this.kind + 1 + Math.floor(Math.random() * (MODELS.length - 1))) % MODELS.length;
				this.x = this.W + (MODELS[this.kind].half + 24) * s;
				this.v = -215 * s;
				this.go('arrive');
			}
		} else if (this.state === 'arrive') {
			wake = lamp = 1;
			const left = this.x - this.home;
			// Late on the brakes, every time.
			const cap = Math.sqrt(Math.max(0, 2 * 95 * s * left)) + 3;
			this.v = -Math.min(215 * s, cap);
			rev = left > 215 * s ? 0.9 : 0.3;
			if (left < 0.6) {
				this.x = this.home;
				this.v = 0;
				this.tipV += 0.42;
				this.go('settle');
			}
		} else {
			// One more, because it can. Then the key.
			rev = a < 1.9 ? 0.26 + during(0.8, 1, 1.1, 1.5) * 0.6 : 0;
			if (a - dt < 1 && a >= 1) this.cough(3, 0.7);
			if (a - dt < 2.05 && a >= 2.05) {
				this.cough(2, 0);
				this.rideV -= 26;
			}
			lamp = 1 - smooth(2.1, 2.7, a);
			wake = 1 - smooth(2.9, 4.3, a);
			if (a > 4.4) this.go('parked');
		}
		this.rev += (rev - this.rev) * ease(rev > this.rev ? 16 : 7, dt);
		this.wake += (wake - this.wake) * ease(9, dt);
		this.lamp += (lamp - this.lamp) * ease(14, dt);
		this.fire *= Math.exp(-dt * 4);
		this.x += this.v * dt;
		this.road += (-this.v + spin * 190 * s) * dt;

		// The body leans back when it pulls and dives when it brakes, and rides over what is there.
		const pull = clamp((was - this.v) / dt / 160, -1, 1);
		const speed = Math.abs(this.v) / (245 * s);
		const [f, r] = [this.bump(this.x - 34 * s), this.bump(this.x + 30 * s)];
		const want = pull * 0.075 * m.soft + ((f - r) / (64 * s)) * 0.7 + (this.rev - 0.25) * 0.012 * (this.rev > 0.3 ? 1 : 0) * m.soft;
		this.tipV += ((want - this.tip) * 130 - this.tipV * 8.5) * dt;
		this.tip += this.tipV * dt;
		this.rideV += (((f + r) / 2 - this.ride) * 170 - this.rideV * 9) * dt;
		this.ride += this.rideV * dt;

		// Sand: thrown back by a wheel that spins or drives, thrown forward by one that locks.
		const back = m.wheels.at(-1)!;
		const front = m.wheels.find((w) => !w.far)!;
		const throwing = Math.max(spin, speed > 0.12 && this.state === 'leave' ? 0.75 : speed * 0.6);
		const locked = this.state === 'arrive' && this.x - this.home < 215 * s ? smooth(0, 0.25, speed) : 0;
		if (throwing > 0.05)
			for (let n = 0; n < 5; n++)
				if (Math.random() < dt * 60 * throwing) {
					const k = Math.random();
					this.grit.push({ x: this.x + (back.x + 4 + k * 6) * s, y: 1 + k * 5, vx: (60 + Math.random() * 130) * s + this.v * 0.25, vy: (30 + Math.random() * 95) * s, i: Math.random() > 0.75 ? 5 : Math.random() > 0.4 ? 4 : 3 });
				}
		if (Math.random() < dt * 34 * Math.max(throwing, locked)) this.sand(this.x + (back.x + 8) * s, throwing > locked ? 34 + Math.random() * 30 : -30, 1);
		if (locked && Math.random() < dt * 26 * locked) this.sand(this.x + (front.x - 8) * s, -46 - Math.random() * 30, 0.8);
		// It smokes when it runs and ticks when it does not.
		if (this.state !== 'away' && Math.random() < dt * (this.rev > 0.1 ? 9 : this.state === 'parked' ? 0.35 : 0)) this.breath();
		for (const p of this.puffs) {
			p.a += dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.vx -= p.vx * ease(p.smoke ? 0.8 : 1.9, dt);
			p.vy -= p.vy * ease(1.5, dt);
		}
		this.puffs = this.puffs.filter((p) => p.a < p.life).slice(-90);
		for (const g of this.grit) {
			g.x += g.vx * dt;
			g.y += g.vy * dt;
			g.vy -= 260 * dt;
		}
		this.grit = this.grit.filter((g) => g.y > -3).slice(-220);
		Object.assign(this.beams, { x: this.x + (m.lamp[0] - 48) * s, y: this.y + 3, power: this.state === 'away' ? 0 : this.lamp * 2.6 });
	}

	/** The desert is not flat, and it matters when you are going this fast. */
	private bump(x: number) {
		return (noise(x * 0.034, 12) - 0.5) * 9 * clamp(Math.abs(this.v) / (150 * this.s), 0, 1);
	}
	private mouth(): [number, number] {
		const p = MODELS[this.kind].pipe;
		return [this.x + p[0] * this.s, p[1] * this.s];
	}
	private cough(n: number, fire: number) {
		this.fire = Math.max(this.fire, fire);
		for (let k = 0; k < n; k++) this.breath(1.6);
		this.rideV -= 10 + fire * 14;
	}
	private breath(big = 1) {
		const [x, y] = this.mouth();
		this.puffs.push({ x: x + (Math.random() - 0.5) * 6, y, vx: 8 + Math.random() * 16 * big, vy: 14 + Math.random() * 12, r: (2.4 + Math.random() * 2.4) * big * this.s, a: 0, life: 1.1 + Math.random() * 0.9, smoke: true, seed: Math.random() * 99 });
	}
	private sand(x: number, vx: number, k: number) {
		this.puffs.push({ x, y: 2 + Math.random() * 4, vx: vx * (0.5 + Math.random() * 0.7), vy: 10 + Math.random() * 16, r: (5 + Math.random() * 6) * k * this.s, a: 0, life: 1.2 + Math.random() * 1.3, smoke: false, seed: Math.random() * 99 });
	}

	/** Returns the box to press, when there is something to press. */
	draw(b: Pix, now: number, breeze: number) {
		const { s, y } = this;
		const X = Math.round(this.x);
		const model = MODELS[this.kind];
		if (this.state !== 'away') {
			const speed = clamp(Math.abs(this.v) / (245 * s), 0, 1);
			const shake = this.rev > 0.05 ? (Math.sin(now * (34 + this.rev * 40)) > 0.2 ? 1 : 0) : 0;
			const m: Motion = { t: now, rev: this.rev, fire: this.fire, lamp: this.lamp, wake: this.wake, air: speed + Math.max(0, breeze) * 0.6, road: this.road, speed };
			if (this.lamp > 0.1) this.cone(b, X + model.lamp[0] * s, y - model.lamp[1] * s);
			// Shade under it, so it stands on something.
			for (let i = -model.half * s + 4; i < model.half * s - 4; i++) for (let j = 0; j < 3; j++) if (GRAIN[(((y + j) & 63) << 6) | (i & 63)] > j * 0.3) b.set(X + i, y + j, 0);
			const stand = (w: Model['wheels'][number]) => {
				const wx = X + Math.round(w.x * s);
				wheel(b, wx, y + 2 - Math.round(this.bump(this.x + w.x * s)) - (w.far ? 1 : 0), Math.round(w.r * s), -this.road / (w.r * s) + w.x, speed, w.lugs, w.rim, w.far);
			};
			for (const w of model.wheels) if (w.far) stand(w);
			const g = new Rig(b, X, y, s, this.tip, -Math.round(this.ride) - shake + (this.state === 'parked' ? 1 : 0));
			model.draw(g, m);
			for (const w of model.wheels) if (!w.far) stand(w);
			model.fire(g, m);
			// Settled into the sand it has been standing on.
			if (speed < 0.05) for (const w of model.wheels) if (!w.far) for (let i = -w.r * s - 2; i <= w.r * s + 2; i++) if (hash(Math.round(i), w.x) > 0.35) b.set(X + w.x * s + i, y + 2, hash(Math.round(i), 5) > 0.7 ? 2 : 1);
		}
		for (const g of this.grit) b.set(g.x, y + 2 - g.y, g.i);
		for (const p of this.puffs) {
			const k = p.a / p.life;
			const r = p.r * (0.7 + k * 1.6);
			const cy = y - p.y;
			for (let j = Math.floor(cy - r); j <= Math.min(cy + r, y + 3); j++)
				for (let i = Math.floor(p.x - r); i <= p.x + r; i++) {
					const q = ((i - p.x) ** 2 + ((j - cy) * 1.25) ** 2) / (r * r);
					if (q > 1) continue;
					const thick = (1 - k) * (p.smoke ? 0.5 : 0.62) * (1 - q * 0.75) + (noise(i * 0.2 + p.seed, j * 0.2) - 0.5) * 0.35 * (1 - k);
					if (GRAIN[((j & 63) << 6) | (i & 63)] < thick) b.set(i, j, j < cy - r * 0.35 ? 3 : 2);
				}
		}
		if (this.state !== 'parked') return null;
		return { x: X - model.half * s, y: y - model.tall * s, w: model.half * 2 * s, h: model.tall * s + 5 };
	}

	/** Headlamps, in the dust. */
	private cone(b: Pix, ex: number, ey: number) {
		const len = 96 * this.s;
		const ang = 0.13;
		const [dx, dy] = [-Math.cos(ang), Math.sin(ang)];
		for (let j = Math.floor(ey - 16); j < this.y + 5; j++)
			for (let i = Math.floor(ex - len); i <= ex; i++) {
				const along = (i - ex) * dx + (j - ey) * dy;
				if (along < 0 || along > len) continue;
				const off = Math.abs((i - ex) * dy - (j - ey) * dx) / (2 + along * 0.15);
				if (off > 1) continue;
				const v = this.lamp * (1 - along / len) ** 1.4 * (1 - off * off) * 0.62;
				const g = GRAIN[((j & 63) << 6) | (i & 63)];
				if (g < v * 0.35) b.set(i, j, HOT);
				else if (g < v) b.set(i, j, HOT_DARK);
			}
	}
}
