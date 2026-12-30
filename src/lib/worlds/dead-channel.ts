import { SOCIALS, type Link } from './content.ts';
import { HOT, HOT_DARK, WARM } from './palettes.ts';
import { CLEAR, grain, GRAIN, icon, Pix, PixelScreen } from './pixels.ts';
import { clamp, ease, hash, lerp, noise, smooth, type Stage, type World, type WorldDef } from './stage.ts';
import { billboard, type Sign } from './dead/billboard.ts';
import { Garage } from './dead/buggies.ts';
import { bag, half, item, mass, type Item } from './dead/cargo.ts';
import { Channels } from './dead/channels.ts';
import { beam, cables, HATCH, hull, petals, type Craft } from './dead/craft.ts';
import { density, desert, distance, dunes, measure, type Desert } from './dead/desert.ts';
import { arm, blow, boom, heap, Mole, Weed, type Heap } from './dead/ground.ts';
import { Mouse } from './dead/mouse.ts';
import { Pilot } from './dead/pilot.ts';
import { scavenger } from './dead/scavenger.ts';
import { CARD, Tube } from './dead/shows.ts';
import { SkyLife, type Sky } from './dead/sky.ts';
import { wind } from './dead/wind.ts';

/**
 * A black desert after the broadcast ended. The only light comes from six buried
 * television sets, one billboard, and the thing overhead, which goes where you point.
 */
export const deadChannel: WorldDef = {
	id: 'dead-channel',
	name: 'Dead channel',
	kind: 'Stippled night desert',
	toys: ['the sand', 'the craft', 'the reaper', 'the buggies', 'the desert mouse', 'the television channels', 'radio mast', 'the pterodactyl'],
	maxDpr: density,
	create
};

interface Tv {
	x: number;
	/** Where it meets the sand. */
	y: number;
	w: number;
	h: number;
	/** The strip of controls down the right. */
	side: number;
	/** Lean, in pixels of rise per pixel across. */
	lean: number;
	sink: number;
	lift: number;
	field: Float32Array;
}

/** Two of the sets have been hit, differently. Lines across the glass, 0 to 1 each way. */
const CRACKS = [
	// Something small and hard, low down.
	[[0.1, 0.78, 0.02, 0.6], [0.1, 0.78, 0.06, 0.97], [0.1, 0.78, 0.24, 0.9, 0.31, 0.99], [0.1, 0.78, 0.15, 0.52], [0.07, 0.76, 0.14, 0.76], [0.07, 0.8, 0.14, 0.81]],
	// It was dropped, and the glass went from top to bottom.
	[[0.66, 0.02, 0.74, 0.17, 0.71, 0.28, 0.86, 0.47, 0.83, 0.63, 0.97, 0.82], [0.74, 0.17, 0.93, 0.1], [0.86, 0.47, 0.98, 0.41]]
];

const TVS = 6;
/** Stand-ins on a set's case for what shows through it: see `drawSet`. */
const [BODY, GLASS, PANEL] = [252, 253, 254];
/** The sign loses its signal along with the sets, and gets its own turn to come back. */
const SIGN = TVS;

/** What the beacon on the mast has been saying all this time. On and off, in dots. */
const MORSE = [...'.- .. --- -. ... . -.-.'].flatMap((c) => (c === ' ' ? [0, 0] : [...Array<number>(c === '.' ? 1 : 3).fill(1), 0])).concat(Array<number>(16).fill(0));

function create(stage: Stage): World {
	const scr = new PixelScreen(stage, { glow: 0.55 });
	let W = 0;
	let H = 0;
	let b = new Pix(1, 1);
	let scene!: Desert;
	let wide = true;
	/** On a phone: the board, the craft, six sets and one other person. Nothing else. */
	let spare = false;
	let hz = 0;
	let ripple = new Float32Array(0);
	/** What the sand is getting this frame. */
	let lum = new Float32Array(0);
	let sets: Tv[] = [];
	let links = new Map<Tv, Link>();
	let sign!: Sign;
	let signField = new Float32Array(0);
	const sky: Sky = { W: 0, hz: 0, ridge: new Int16Array(0), x0: 0, y0: 0, s: 1, perch: null, beast: null };
	const life = new SkyLife();

	/** Seconds this frame, for things a press started: runs even under reduced motion. */
	let dt = 0;
	let clock = 0;
	let pressed = 0;

	const pulse = { x: 0, y: 0, at: -99 };
	const mast = { x: 0, y: 0, h: 0, at: -99 };
	/** Whoever is parked out there tonight. */
	const garage = new Garage();

	/* ---------------------------------------------------------------- layout */

	function resize() {
		[W, H] = measure(stage, scr);
		b = new Pix(W, H);
		wide = W >= 300 && W > H;
		sign = billboard({ W, H, wide });
		// Upright, the craft has the open sky between the board and the horizon.
		const under = sign.y + sign.h;
		hz = Math.round(wide ? H * (H < 260 ? 0.66 : 0.6) : clamp(under + (H - under) * 0.47, H * 0.5, H * 0.65));

		// A phone on its side has room for one row of small ones.
		const low = wide && H < 260;
		spare = low || !wide;
		const spots = low
			? [[0.075, 0.86, 0.07, 1], [0.24, 0.92, -0.06, 1], [0.41, 0.87, 0.05, 1], [0.58, 0.93, 0.08, 1], [0.75, 0.86, -0.08, 1], [0.92, 0.92, 0.05, 1]]
			: wide
			? [[0.12, 0.5, 0.09, 1], [0.27, 0.86, -0.07, 1.12], [0.43, 0.38, 0.05, 0.92], [0.585, 0.8, 0.1, 1.12], [0.745, 0.42, -0.1, 0.96], [0.895, 0.78, 0.06, 1.1]]
			: [[0.18, 0.46, 0.08, 0.94], [0.5, 0.39, -0.05, 0.9], [0.82, 0.47, -0.09, 0.94], [0.2, 0.87, -0.07, 1.04], [0.51, 0.81, 0.06, 1], [0.81, 0.89, 0.09, 1.04]];
		const small = low ? 0.83 : wide ? 1 : clamp(W / 290, 0.76, 0.92);
		sets = spots.map(([x, y, lean, s], i) => {
			const z = s * small;
			const set: Tv = {
				x: Math.round(W * x),
				y: Math.round(hz + (H - hz) * y),
				w: Math.round([64, 57, 62, 59, 60, 61][i] * z) + (spare ? 1 : 0),
				h: Math.round([41, 42, 40, 41, 44, 40][i] * z),
				side: spare ? 9 : Math.round(12 * z),
				lean,
				sink: [6, 9, 7, 5, 10, 7][i],
				lift: 0,
				field: new Float32Array(W * (H - hz))
			};
			// What this screen lights: a fan of sand in front of it.
			for (let j = 0; j < H - hz; j++)
				for (let k = 0; k < W; k++) {
					const dx = (k - set.x) / (set.w * 1.15);
					const dy = (j + hz - set.y + 3) / (set.h * 0.62);
					if (dy < -0.4) continue;
					const fan = dx / (1 + Math.max(0, dy) * 0.55);
					const q = fan * fan * 1.3 + dy * dy * 0.5;
					set.field[j * W + k] = q < 6 ? Math.exp(-q * 1.25) * smooth(-0.4, 0.05, dy) : 0;
				}
			return set;
		});
		sets.sort((a, c) => a.y - c.y);
		// Keep link order left to right, top to bottom.
		const order = [...sets].sort((a, c) => (wide ? a.x - c.x : Math.round((a.y - c.y) / 40) || a.x - c.x));
		links = new Map(order.map((s, i) => [s, SOCIALS[i]]));

		ripple = dunes(W, H, hz);
		lum = new Float32Array(W * (H - hz));
		heaps = [];
		signField = new Float32Array(W * (H - hz));
		ship.s = wide ? clamp(W / 720, low ? 0.58 : 0.8, 1.15) : clamp(W / 350, 0.55, 0.85);
		Object.assign(mast, { x: Math.round(W * (wide ? 0.965 : 0.94)), y: hz + 2, h: Math.round(H * (wide ? 0.27 : 0.12)) });
		garage.place(W, Math.round(W * 0.655), hz + 6, clamp(W / 720, 0.8, 1.1));
		paint();
		sign.build(b, hz);
		for (let j = 0; j < H - hz; j++) for (let k = 0; k < W; k++) signField[j * W + k] = sign.spill(k, j + hz);
		ship.x = homeX();
		ship.y = homeY();
		man.x = W * (wide ? 0.3 : 0.62);
	}

	function paint() {
		scene = desert(W, H, hz, wide, (x, y) => x < sign.x - 6 || x > sign.x + sign.w + 6 || y < sign.y - 6 || y > sign.y + sign.h + 6);
		sky.W = W;
		sky.hz = hz;
		sky.s = ship.s;
		sky.x0 = wide ? sign.x + sign.w : 0;
		sky.y0 = wide ? 0 : sign.y + sign.h - 12;
		// Room for something to land on the billboard without losing its head.
		sky.perch = wide && sign.y > 36 * ship.s ? sign.perch : null;
		sky.ridge = scene.ridge;
	}

	/* ---------------------------------------------------------------- signal */

	/** When each set (and the sign) lost its picture, and when it gets it back. */
	const lost = new Array<number>(TVS + 1).fill(-99);
	const back = new Array<number>(TVS + 1).fill(-98);
	let dark = false;
	if (!stage.still) {
		// The first thing that happens: the power comes back. The sign, then the sets.
		dark = true;
		lost.fill(-1);
		const gaps = [1.7, 1.85, 2.6, 3.3, 3.45, 4.3];
		[0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5).forEach((i, n) => (back[i] = gaps[n]));
		back[SIGN] = 1.05;
	}

	/**
	 * Everything goes at once, roughly; it comes back one or two at a time, unevenly,
	 * and in a new order every time.
	 */
	function fail(kind: 'pulse' | 'jam', x: number, y: number) {
		dark = kind === 'pulse';
		const now = stage.now;
		const order = [0, 1, 2, 3, 4, 5].map((i) => [Math.random(), i]).sort((p, q) => p[0] - q[0]);
		const r = Math.random;
		let at = now + (dark ? 2.1 : 1.9) + r() * 0.4;
		// A pair, then one, one more after a wait, another pair, and a straggler.
		const gaps = [0, 0.12 + r() * 0.2, 0.75 + r() * 0.5, 0.4 + r() * 0.5, 0.9 + r() * 0.6, 0.15 + r() * 0.25];
		order.forEach(([, i], n) => {
			at += gaps[n];
			back[i] = at;
			lost[i] = now + Math.hypot(sets[i].x - x, sets[i].y - y) / (W * 1.4);
		});
		back[SIGN] = now + (dark ? 2.6 : 1.5) + r() * 0.8;
		lost[SIGN] = now + Math.abs(sign.x + sign.w / 2 - x) / (W * 1.4);
	}

	/** Brightness, static, and how far the picture is out of register, each 0 to 1. */
	function signal(i: number) {
		const now = stage.now;
		const since = now - back[i];
		if (now < lost[i] || since > 0.9) return { p: 0.93 + 0.07 * noise(stage.t * 3.1, i * 9), snow: 0, tear: 0 };
		if (since >= 0) {
			// The picture drops in, rolls, and locks.
			const k = since / 0.9;
			return { p: 1, snow: hash(Math.floor(now * 16), i + 7) > 0.35 + k * 0.9 ? 1 : 0, tear: (1 - k) ** 2 };
		}
		if (!dark) return { p: 1, snow: 1, tear: 0 };
		// Dead, then a couple of tries at a heater, then static.
		if (since < -1) return { p: 0, snow: 0, tear: 0 };
		if (since < -0.5) return { p: hash(Math.floor(now * 14), i) > 0.6 ? 0.45 : 0, snow: 1, tear: 0 };
		return { p: smooth(-0.5, -0.2, since), snow: 1, tear: 0 };
	}

	/* ----------------------------------------------------------------- craft */

	/** `lift` takes things, `search` looks for someone, `drop` puts them back, `dump` has had enough,
	 * and `go` only wants to be somewhere else. */
	type Job = 'rest' | 'go' | 'lift' | 'search' | 'drop' | 'dump';
	const ship = {
		x: 0, y: 0, vx: 0, s: 1,
		job: 'rest' as Job,
		tx: 0, ty: 0,
		/** When it got to where it was going, and when it was last busy. */
		there: 0, idle: 0,
		open: 0, beam: 0, busy: 0,
		/** How far its load pulls it down, on a spring. */
		dip: 0, sink: 0
	};
	const pilot = new Pilot();
	/** Where the light meets the sand. */
	const pool = { x: 0, y: 0, r: 30 };
	const next = bag();
	type Load = Item & { state: 'up' | 'fall' | 'sink' | 'down'; /** Where and when the sand got hold of it again. */ from?: number; at?: number; heap?: Heap; vx?: number; /** Thrown out, rather than let go. */ out?: boolean };
	let load: Load[] = [];
	/** Disturbed sand. It outlasts whatever disturbed it. */
	let heaps: Heap[] = [];
	/** `loose` grains run off something and ignore the beam. */
	type Grit = { x: number; y: number; z: number; v: number; w: number; i: number; loose?: boolean };
	let dust: Grit[] = [];
	let grit = 0;
	let lifts = 0;
	/** When somebody last prodded the craft, and how much it still has to throw out. */
	let prods: number[] = [];
	let junk = 0;
	let shake = 0;
	const blast = { x: 0, y: 0, at: -99 };
	/** Something under the sand that pulls back. */
	const grip = { on: false, at: -1, x: 0, y: 0, tx: 0, ty: 0, reach: 0 };

	const span = () => 96 * ship.s;
	/** It keeps to the open sky beside the sign. */
	function homeX() {
		if (!wide) return W * 0.6 + Math.sin(stage.t * 0.17) * W * 0.09;
		const lo = Math.min(sign.x + sign.w + span() + 14, W - span() - 6);
		const hi = W - span() - 3;
		return (lo + hi) / 2 + (Math.sin(stage.t * 0.15) * (hi - lo)) / 2;
	}
	const homeY = () => (wide ? H * 0.27 : lerp(sign.y + sign.h, hz, 0.5));

	/** Is it in front of the sign when it is here? */
	const across = (x: number) => wide && x - span() < sign.x + sign.w + 4;

	function fly() {
		const now = stage.now;
		const rest = ship.job === 'rest';
		let gx = rest ? (pilot.about ? ship.x : homeX()) : ship.tx;
		if (ship.job === 'search') gx += Math.sin((now - ship.there) * 0.8) * 9;
		const go = ship.job === 'go';
		let gy = go ? ship.ty : homeY();
		const under = sign.y + sign.h + 46 * ship.s;
		// In front of the sign it stays low, so the words can be read. It gets down there
		// before it goes in, and is out again before it climbs.
		if ((!rest && across(gx)) || across(ship.x)) {
			gy = go ? Math.max(gy, under) : clamp(under, gy, Math.max(gy, (rest ? hz + 20 : ship.ty) - 74 * ship.s));
			const edge = sign.x + sign.w + span() + 6;
			if (ship.x > edge - 12 && ship.y < gy - 16) gx = Math.max(gx, edge);
		}
		if (!rest && !go) gy = Math.min(gy, ship.ty - 46 * ship.s);
		// Whoever leans out keeps their head on the screen.
		if (pilot.about) gy = Math.max(gy, 24 * ship.s + 44);
		gy += Math.sin(stage.t * 0.55) * 1.8 + (noise(stage.t * 0.37, 6) - 0.5) * 5;

		// Accelerate, coast, brake: no step ever changes its speed abruptly.
		const want = clamp((gx - ship.x) * 1.9, -260, 260);
		ship.vx += (want - ship.vx) * ease(3.4, dt);
		ship.x += ship.vx * dt;
		ship.y += (gy - ship.y) * ease(1.9, dt);

		const near = Math.abs(ship.tx - ship.x) < (ship.job === 'search' ? 26 : 7) && Math.abs(ship.vx) < 40;
		if (!rest && !near && ship.there < 0) ship.idle = now;
		if (!rest && near && ship.there < 0) ship.there = now;
		const on = !rest && ship.there > 0;
		const wide_ = ship.job === 'search' ? 0.32 : 1;
		const opening = !go && (on || !rest) && (on || Math.abs(ship.tx - ship.x) < 70);
		ship.open += clamp((opening ? wide_ : ship.beam > 0.1 ? ship.open : 0) - ship.open, -1.1 * dt, 1.5 * dt);
		const fire = on && !go && ship.job !== 'dump' && ship.open > wide_ * 0.85;
		ship.beam += ((fire ? 1 : 0) - ship.beam) * ease(fire ? 5 : 6, dt);
		ship.busy += ((rest ? (stage.over === 'ship' ? 0.6 : 0) : 1) - ship.busy) * ease(1.6, dt);

		// It feels what it carries.
		const held = grip.on && grip.at > 0 ? now - grip.at : 0;
		const tug = smooth(2, 2.3, held) * (held < 4.9 ? 1 : 0) * (24 + 16 * noise(now * 2.6, 2)) * ship.s;
		const heavy = ship.job === 'lift' && ship.beam > 0.75 ? Math.max(0, ...load.map((q) => (q.state === 'up' && q.z > 0 ? mass(q.kind) : 0))) : 0;
		ship.sink += ((heavy * 9 + tug - ship.dip) * 46 - ship.sink * 5.5) * dt;
		ship.dip += ship.sink * dt;

		const a = now - ship.there;
		pool.x = ship.x;
		pool.y = ship.ty;
		pool.r = 34 * ship.s;
		if (go) {
			// Sent up here for nothing. It waits a while, in case.
			if (on && a > 7) release();
		} else if (ship.job === 'search') {
			// The light goes over the lump, back over it, and gives up.
			pool.x = ship.tx + Math.sin(a * 1.25) * 44 * (wide ? 1 : 0.7);
			pool.r = 19 * ship.s;
			if (on && a > 6) release();
		} else if (ship.job === 'lift' && on) {
			if (!load.some((q) => q.state === 'up') && a > 2.2 && !grip.on) release();
			else if (a > 15) release();
		} else if (ship.job === 'drop' && on && a > 1.2 && !load.some((q) => q.state === 'down')) {
			release();
			// Knees first.
			Object.assign(man, { state: 'walk', x: ship.tx + 17, dir: 1, hide: 0, peek: 0, walked: 0, lamp: 0, crouch: 0.6, stand: 1, y: ship.ty });
		} else if (ship.job === 'dump' && on) {
			// Everything it has picked up tonight, back where it came from.
			if (junk > 0 && ship.open > 0.9 && a > 1 + (7 - junk) * 0.3) {
				junk--;
				const y = clamp(ship.ty + (Math.random() - 0.4) * 50, hz + 14, H - 8);
				load.push({ kind: next(), x: ship.x, y, z: y - bay(), v: -20, vx: (Math.random() - 0.5) * 90 * ship.s, age: 0.7, seed: Math.random(), state: 'fall', out: true });
				ship.sink -= 45;
			}
			if (!junk && !load.length && a > 3) release();
		}

		// Nobody has touched anything for a while. Someone comes up to see why.
		if (stage.still) return;
		if (rest && now - ship.idle > 7 && Math.abs(ship.vx) < 14 && ship.open < 0.02) pilot.stir(now - pressed, ship.x > W / 2 ? -1 : 1);
		const there = man.state === 'walk' ? man.x : sets[2].x;
		pilot.step(dt, [clamp((there - ship.x) / (W * 0.3), -1, 1), 0.9]);
	}
	/** Height of the hatch right now. */
	const bay = () => ship.y + ship.dip + HATCH.y * ship.s;
	function release() {
		ship.job = 'rest';
		ship.idle = stage.now;
	}
	function send(job: Job, x: number, y: number) {
		Object.assign(ship, { job, tx: x, ty: y, there: -1 });
	}

	/** What is in the beam. Drawn between the far blades of the hatch and the near ones. */
	function haul() {
		const now = stage.now;
		const top = bay();
		const on = ship.beam > 0.75;
		const lifting = on && ship.job === 'lift';
		for (const q of load) {
			q.age += dt * (q.state === 'down' ? 0 : 1);
			if (q.state === 'up') {
				if (lifting) {
					q.v += (58 - 22 * mass(q.kind) - q.v) * ease(0.9, dt);
					q.x += (ship.x - q.x) * ease(1.1, dt);
				} else if (q.z > 0 && ship.job !== 'lift') q.state = 'fall';
				else q.v = 0;
				q.z += q.v * dt;
			} else if (q.state === 'fall') {
				q.v -= 190 * dt;
				q.z += q.v * dt;
				q.x += (q.vx ?? 0) * dt;
				// It sticks where it lands. If it was hardly out yet, it just stops.
				const rest = half(q.kind) * 0.55;
				if (q.z < rest && !person(q)) {
					if (q.v < -34) land(q);
					Object.assign(q, { state: 'sink', at: now, from: Math.min(rest, q.z - q.v * dt), held: q.age });
				}
			} else if (q.state === 'sink') {
				// A moment to settle, and then the sand takes it: slowly, all at once, slowly.
				const a = now - q.at!;
				const deep = half(q.kind) * 1.4;
				const k = smooth(0.25, 1.1 + (q.from! + deep) * 0.034, a);
				q.z = lerp(q.from!, -deep, k + Math.sin(k * 19) * 0.018) - Math.sin(a * 21) * Math.exp(-a * 7) * 1.8;
				q.tip = (q.seed > 0.5 ? 1 : -1) * (0.2 * k + Math.sin(a * 13) * Math.exp(-a * 5) * 0.06);
				if (Math.random() < dt * 26 * (1 - k)) trickle(q, 1);
			} else if (on) {
				q.v += (-46 - q.v) * ease(2, dt);
				// Set down, not dropped.
				const h = q.z - half(q.kind) * 0.8;
				q.z += Math.max(q.v, -Math.max(5, h * 2.2)) * dt;
			}
		}
		for (const q of load) {
			if (person(q)) continue;
			// Sand piles up while it is coming through, and runs back once it is clear.
			const r = half(q.kind);
			if (!q.heap && Math.abs(q.z) < r * 1.45) heaps.push((q.heap = { x: q.x, y: q.y, w: 13 + r * 0.55, k: 0, seed: q.seed }));
			if (!q.heap) continue;
			const through = lifting || q.state !== 'up' ? 1 - smooth(r * 0.7, r * 1.5, Math.abs(q.z)) : 0.25;
			if (q.state !== 'up') q.heap.x = q.x;
			q.heap.k = Math.max(q.heap.k, q.heap.k + (through - q.heap.k) * ease(q.state === 'up' ? 2.4 : 7, dt));
			if (q.state === 'up' && q.z > 0 && q.z < r * 2.6 && Math.random() < dt * 30) trickle(q, 1);
		}
		for (const h of heaps) h.k -= h.k * ease(load.some((q) => q.heap === h && Math.abs(q.z) < half(q.kind)) ? 0.4 : 1.1, dt);
		heaps = heaps.filter((h) => h.k > 0.03 || load.some((q) => q.heap === h));
		load = load.filter((q) => {
			const high = q.y - q.z;
			if (q.state === 'up') {
				if (high > top - 4) return true;
				// In it goes. The craft hops as the weight comes off the beam.
				ship.sink -= 14 + mass(q.kind) * 30;
				return false;
			}
			if (q.kind === 'bomb' && now === blast.at) return false;
			if (q.state === 'sink') return q.z > -half(q.kind) * 1.32;
			if (q.state === 'fall') {
				// Let go of halfway up: the scavenger lands and carries on.
				if (q.kind === 'man' && q.z < 15) {
					puff(q.x, q.y, 10);
					// In a heap. He gets up, and looks for a light.
					Object.assign(man, { state: 'walk', x: clamp(q.x, 60, W - 60), hide: 0, peek: 0, lamp: 0, crouch: 1.25, stand: 1 });
					return false;
				}
				if (q.kind === 'sled' && q.z < 7) return false;
				return true;
			}
			if (q.z > half(q.kind) * 0.8 + 0.6) return true;
			puff(q.x, q.y, 12);
			return false;
		});
		for (const q of load) {
			// Shrinks a little to fit through the door.
			const room = q.y - q.z - top;
			const k = lerp(0.42, 1, smooth(0, 58, room)) * (wide ? 1 : 0.86);
			const sway = Math.sin(q.age * 1.7 + q.seed * 6) * 2.5 * smooth(0, 40, q.z);
			item(b, q, k, q.x + (q.state === 'sink' ? sway * Math.exp(-(now - q.at!) * 6) : sway), (q.state === 'fall' || q.state === 'sink') && !q.out ? -1e9 : top - HATCH.ry, person(q) ? q.y : q.y + 1);
		}
		for (const h of heaps) heap(b, h, (x, y) => {
			for (const s of sets) if (s.y > h.y && Math.abs(x - s.x) < s.w / 2 && y > s.y - s.h + s.sink) return -1;
			return lum[clamp(Math.round(h.y) - hz + 1, 0, H - hz - 1) * W + clamp(x, 0, W - 1)];
		});
		if (grip.on) {
			if (grip.at < 0 && lifting) grip.at = now;
			const g = grip.at < 0 ? 0 : now - grip.at;
			if (g < 4.9) Object.assign(grip, { tx: ship.x + 9 * ship.s, ty: top + 21 * ship.s });
			else if (g - dt < 4.9 && ship.job === 'lift') {
				// Enough. It lets everything go at once, and that settles it.
				Object.assign(pulse, { at: now, x: ship.x, y: ship.y });
				fail('pulse', ship.x, ship.y);
				ship.sink -= 110;
			}
			grip.reach = smooth(0.7, 2.1, g) * (1 - smooth(4.95, 5.7, g));
			if (g > 0.2 && g < 1 && Math.random() < dt * 30) puff(grip.x, grip.y, 2);
			if (g > 5.8) grip.on = false;
		}
		// The sand knows first.
		if (ship.job === 'lift' && !on && Math.random() < dt * 9) puff(ship.tx, ship.ty, 1);
		// Sand and pebbles go too.
		if (lifting && (grit += dt * 34) > 1) {
			for (; grit > 1; grit--) {
				const s = Math.random();
				dust.push({ x: pool.x + (Math.random() - 0.5) * pool.r * 1.8, y: pool.y + (Math.random() - 0.5) * 9, z: 0, v: 8, w: 1 + s, i: s > 0.86 ? 6 : s > 0.4 ? 5 : 3 });
			}
		}
		for (const d of dust) {
			const inside = !d.loose && on && ship.job === 'lift' && Math.abs(d.x - ship.x) < pool.r * 1.2;
			d.v += (inside ? 62 * d.w - d.v : -140) * (inside ? ease(1.4, dt) : dt);
			d.z += d.v * dt;
			if (inside) d.x += (ship.x - d.x) * ease(0.7, dt);
			b.set(d.x, d.y - d.z, d.i);
			if (d.w > 1.9) b.set(d.x + 1, d.y - d.z, d.i);
		}
		dust = dust.filter((d) => d.z >= 0 && d.y - d.z > top).slice(-160);
	}
	const person = (q: Load) => q.kind === 'man' || q.kind === 'sled';
	/** Sand running off something, or down into where it went. */
	function trickle(q: Load, n: number) {
		const r = half(q.kind);
		for (let i = 0; i < n; i++) dust.push({ x: q.x + (Math.random() - 0.5) * r * 1.3, y: q.y + Math.random() * 3, z: Math.max(2, q.z + (Math.random() - 0.7) * r * 0.8), v: 0, w: 1, i: Math.random() > 0.5 ? 4 : 3, loose: true });
	}
	/** Something hits the sand from a height. */
	function land(q: Load) {
		const m = mass(q.kind);
		puff(q.x, q.y, 5 + Math.round(m * 18));
		if (q.kind === 'bomb') {
			Object.assign(blast, { x: q.x, y: q.y, at: stage.now });
			shake = 1;
			ship.sink -= 90;
			fail('jam', q.x, q.y);
			for (let i = 0; i < 46; i++) dust.push({ x: q.x + (Math.random() - 0.5) * 24, y: q.y + Math.random() * 4, z: 1, v: 40 + Math.random() * 110, w: 1 + Math.random(), i: Math.random() > 0.6 ? 6 : 4 });
		} else if (m > 0.55) shake = Math.max(shake, m * 0.6);
	}
	function puff(x: number, y: number, n: number) {
		for (let i = 0; i < n; i++) dust.push({ x: x + (Math.random() - 0.5) * 30, y: y + Math.random() * 3, z: 0.1, v: 14 + Math.random() * 28, w: 1, i: Math.random() > 0.5 ? 4 : 2 });
	}

	function drawCraft() {
		const c: Craft = {
			x: Math.round(ship.x), y: Math.round(ship.y + ship.dip), z: ship.s, vx: ship.vx,
			t: stage.t, open: ship.open, busy: ship.busy, wind: wind(stage.t, ship.x), pilot
		};
		hull(b, c);
		beam(b, c, pool.x, pool.y, pool.r, ship.beam, stage.now, ship.job === 'search' || ship.open < 0.5);
		haul();
		petals(b, c, true);
		if (grip.on) arm(b, grip.x, grip.y, grip.tx, grip.ty, grip.reach, stage.now, ship.s);
		cables(b, c);
		const k = scr.cell;
		stage.spot('ship', (c.x - span()) * k, (c.y - 44 * c.z) * k, span() * 2 * k, 62 * c.z * k);
	}

	/* ------------------------------------------------------------- scavenger */

	const man = {
		x: 0, y: 0, dir: 1, walked: 0, hide: 0, peek: 0, lamp: 1,
		state: 'walk' as 'walk' | 'hide' | 'wait' | 'taken' | 'gone' | 'drop',
		at: -99,
		/** On his feet: walking, looking up, stopped with his head down, or having a look round. */
		mood: 'go' as 'go' | 'look' | 'rest' | 'round',
		since: 0, until: 9,
		/** 0 straight ahead, 1 at us, 2 behind him. */
		face: 0,
		/** How long somebody has been pointing at him, and how long since. */
		seen: 0, unseen: 9,
		stand: 0, raise: 0, rest: 0, crouch: 0,
		/** What his lantern gives the sand: it follows the flame, a little late. */
		glow: 1,
		/** The robe, on a spring of its own. */
		flow: 1.5, sway: 0
	};
	const line = () => hz + (wide ? 19 : 21);

	function drawMan() {
		const now = stage.now;
		const a = now - man.at;
		if (man.state === 'taken' && !load.some((q) => q.kind === 'man' || q.kind === 'sled')) {
			man.state = 'gone';
			man.at = now;
		} else if (man.state === 'gone' && a > 7 && ship.job === 'rest' && now - ship.idle > 3 && !pilot.about) {
			// It has had a look. It puts them down somewhere else.
			man.state = 'drop';
			const x = man.x > W * 0.55 ? W * (0.16 + Math.random() * 0.2) : W * (0.6 + Math.random() * 0.24);
			man.y = line();
			send('drop', wide ? x : W * (man.x > W / 2 ? 0.34 : 0.66), man.y);
			const z = man.y - ship.y;
			load.push({ kind: 'sled', x: ship.tx - 17, y: man.y, z, v: 0, age: 0, seed: 0.4, state: 'down' }, { kind: 'man', x: ship.tx + 17, y: man.y, z: z + 46, v: 0, age: 0, seed: 0.4, state: 'down' });
		}
		if (man.state === 'drop')
			for (const q of load) {
				// They come down with the craft, wherever it has got to.
				if (q.state === 'down' && ship.beam < 0.75) q.z = q.y - ship.y + (q.kind === 'man' ? 46 : 0);
				if (q.state === 'down') q.x = ship.x + (q.kind === 'man' ? 17 : -17) * smooth(0, 90, ship.ty - (q.y - q.z) < 0 ? 0 : 110 - q.z);
			}
		if (man.state === 'taken' || man.state === 'gone' || man.state === 'drop') return;

		man.y = line();
		const hunted = ship.job === 'search';
		if (man.state === 'hide') {
			const was = man.hide;
			man.hide = Math.min(1, man.hide + dt / 1.75);
			// The hem comes down.
			if (was < 0.93 && man.hide >= 0.93) puff(man.x + 9 * man.dir, man.y, 5);
			man.lamp = Math.max(0, man.lamp - dt * 3.4);
			// Wait until it has gone, then have a careful look.
			if (hunted || a < 4) man.peek = Math.max(0, man.peek - dt * 5);
			else if (now - ship.idle > 1.2) man.peek = Math.min(1, man.peek + dt * 1.6);
			if (man.peek >= 1 && now - ship.idle > 4.4) man.state = 'wait';
		} else if (man.state === 'wait') {
			man.peek = Math.max(0, man.peek - dt * 3);
			if (man.peek === 0) man.hide = Math.max(0, man.hide - dt / 2.1);
			if (man.hide === 0) man.state = 'walk';
		} else {
			// He is in no hurry, but he keeps moving. Every so often he stops to see who is there.
			if (stage.t > man.until) {
				const p = Math.random();
				man.mood = man.mood !== 'go' ? 'go' : p > 0.42 ? 'round' : p > 0.2 ? 'look' : 'rest';
				man.since = stage.t;
				man.until = stage.t + (man.mood === 'go' ? 16 + Math.random() * 15 : man.mood === 'round' ? 6.2 : 2.5 + Math.random() * 1.5);
			}
			// Point at him and he looks back, for a moment. Then he has work to do.
			if (stage.over === 'man') {
				man.seen += dt;
				man.unseen = 0;
			} else if ((man.unseen += dt) > 1.5) man.seen = 0;
			const met = stage.over === 'man' && man.seen < 3.2;
			const loud = !spare && garage.loud && Math.abs(garage.x - man.x) < 120;
			const over = Math.abs(ship.x - man.x) < 75 * ship.s && ship.y > H * 0.2 && Math.abs(ship.vx) > 14;
			const m = stage.t - man.since;
			const round = man.mood === 'round' && !met;
			const up = !met && (man.mood === 'look' || over);
			const tired = man.mood === 'rest' && !up && !met;
			man.stand += (+(up || tired || met || round || loud) - man.stand) * ease(4, dt);
			man.raise += (+(up || (round && m > 1.2 && m < 3)) * (up ? 1 : 0.45) - man.raise) * ease(3.2, dt);
			man.rest += (+tired - man.rest) * ease(3, dt);
			// Over his shoulder first, and then, slowly, at you.
			const face = met ? 1 : loud ? ((garage.x - man.x) * man.dir < 0 ? 2 : 0) : round ? (m < 0.7 ? 0 : m < 2.6 ? 2 : m < 5.6 ? 1 : 0) : 0;
			man.face += clamp(face - man.face, -3.4 * dt, 3.4 * dt);
			const go = stage.dt * 9 * smooth(0, 1, man.lamp) * (1 - smooth(0, 0.9, man.stand));
			man.lamp = Math.min(1, man.lamp + dt * 0.9);
			man.x += man.dir * go;
			man.walked += go;
			const drag = (go / Math.max(dt, 1e-3)) * 0.28 - wind(stage.t, man.x) * man.dir * 2.6;
			man.sway += ((drag - man.flow) * 9 - man.sway * 2.1) * dt;
			man.flow += man.sway * dt;
			// Off one side, and back again a little later.
			if (man.dir > 0 ? man.x > W + 56 : man.x < -56) {
				man.dir *= -1;
				man.x += man.dir * -2;
			}
		}
		if (man.state !== 'walk') {
			man.stand += (1 - man.stand) * ease(7, dt);
			man.raise -= man.raise * ease(7, dt);
			man.rest -= man.rest * ease(7, dt);
			man.face -= clamp(man.face, -5 * dt, 5 * dt);
		}
		man.crouch = Math.max(0, man.crouch - dt / 1.1);
		scavenger(b, { ...man, crouch: smooth(0, 1, man.crouch), t: stage.still ? stage.t : stage.now, wind: wind(stage.t, man.x) });
		const k = scr.cell;
		const x0 = man.dir > 0 ? man.x - 54 : man.x - 20;
		stage.spot('man', x0 * k, (man.y - 40) * k, 74 * k, 44 * k);
	}
	const lump = () => man.x - 17 * man.dir;

	function grab() {
		man.state = 'taken';
		man.at = stage.now;
		puff(man.x, man.y, 9);
		const base = { v: 0, age: 0, seed: 0.7, state: 'up' as const };
		load.push({ ...base, kind: 'man', x: man.x, y: man.y, z: 14 }, { ...base, kind: 'sled', x: man.x - 34 * man.dir, y: man.y, z: 6, seed: 0.2 });
	}

	/* --------------------------------------------------------------- the ground */

	function drawGround() {
		const n = H - hz;
		const now = stage.now;
		const flicker = 0.8 + 0.2 * hash(Math.floor(now * 14), 5);
		const on = sets.map((s, i) => {
			const g = signal(i);
			return g.p * (g.snow ? flicker : 1) * shine[i] * 3.5 * (1 - s.lift * 0.02) + (links.get(s)!.id === stage.hover ? 1.7 : 0);
		});
		const glow = signal(SIGN).p * 3.2;
		const br = pool.r;
		// The scavenger's lantern.
		man.glow += ((man.state === 'walk' || man.state === 'hide' ? man.lamp : 0) - man.glow) * ease(7, dt);
		const lamp = man.glow * (2.1 + man.raise * 0.5) * (0.92 + 0.16 * noise(now * 5, 2));
		// What the craft's own lamps throw down.
		const below = line() + 8;
		const hum = 0.42 + 0.14 * Math.sin(stage.t * 0.9);
		const bang = now - blast.at < 1.6 ? Math.exp(-(now - blast.at) * 3.2) * (stage.still ? 1.5 : 4.2) : 0;
		const lx = man.x + 15 * man.dir;
		const beams = spare ? { x: 0, y: 0, power: 0 } : garage.beams;
		for (let j = 0; j < n; j++) {
			const near = j / n;
			for (let x = 0; x < W; x++) {
				const k = j * W + x;
				let l = 0.12 + near * 0.12 + signField[k] * glow;
				for (let s = 0; s < TVS; s++) l += sets[s].field[k] * on[s];
				if (lamp > 0.02) {
					const u = (x - lx) / 27;
					const v = (j + hz - man.y) / 8;
					const q = u * u + v * v;
					if (q < 6) l += Math.exp(-q) * lamp;
				}
				const du = (x - ship.x) / (105 * ship.s);
				const dv = (j + hz - below) / 15;
				if (du * du < 3 && dv * dv < 5) l += Math.exp(-du * du * 1.4 - dv * dv) * hum;
				if (beams.power > 0.02) {
					const u = (x - beams.x) / 46;
					const v = (j + hz - beams.y) / 7;
					const q = u * u + v * v;
					if (q < 6) l += Math.exp(-q) * beams.power;
				}
				if (mole.on) l = Math.max(0, l + mole.swell(x, j + hz) * (0.5 + l * 0.3));
				if (bang) l += Math.exp(-(((x - blast.x) / 150) ** 2) - ((j + hz - blast.y) / 46) ** 2) * bang;
				let shaft = 0;
				if (ship.beam > 0.02) {
					const u = (x - pool.x) / br;
					const v = (j - pool.y + hz) / (br * 0.3);
					const q = u * u + v * v;
					if (q < 9) shaft = Math.exp(-q * 0.9) * ship.beam * 4.4;
				}
				lum[k] = (l + shaft) * ripple[k];
				const c = grain(lum[k], x, j);
				b.d[(j + hz) * W + x] = shaft > l && c > 2 ? (c > 4 ? 7 : c > 3 ? HOT : HOT_DARK) : c;
			}
		}
	}

	const weed = new Weed();
	const mole = new Mole();
	const mouse = new Mouse();
	let blown = 0;
	let nextUp = 24;
	let nextMouse = 13;

	/** One thing at a time down here too, and nothing while the craft is at work. */
	function stirGround() {
		blown += stage.dt * (6 + 130 * wind(stage.t));
		weed.step(stage.dt, stage.t, W);
		mole.step(stage.dt, W);
		if (mouse.step(stage.dt, hz + 24, H)) puff(mouse.x, mouse.y, 2);
		// The buggy, the light, whatever is going by under there: all good reasons to leave.
		if (ship.beam > 0.5) mouse.scare(ship.tx, ship.ty, W, 60);
		if (mole.on) mouse.scare(mole.x, mole.y, W, 40);
		// Now and then, counted from when it was last seen.
		if (mouse.on) nextMouse = stage.t + 45 + Math.random() * 50;
		else if (!stage.still && stage.t > nextMouse && !weed.on && !mole.on && ship.job === 'rest') {
			// It likes to stop for a minute in front of something that is on.
			const seat = sets[Math.floor(Math.random() * TVS)];
			const free = () => ({ x: W * (0.15 + Math.random() * 0.7), y: hz + (H - hz) * (0.35 + Math.random() * 0.6), stay: 1.4 + Math.random() * 2 });
			mouse.start(W, [{ x: Math.round(seat.x - seat.side / 2 + (Math.random() - 0.5) * seat.w * 0.4), y: Math.min(H - 3, seat.y + 9), stay: 4.5 + Math.random() * 3.5, watch: true }, ...(spare || Math.random() > 0.4 ? [] : [free()])]);
		}
		if (stage.t < nextUp || ship.job !== 'rest' || weed.on || mole.on || mouse.on) return;
		nextUp = stage.t + (spare ? 50 : 26) + Math.random() * 30;
		if (spare || Math.random() > 0.42) weed.start(Math.round(hz + (H - hz) * 0.63));
		else mole.start(W, Math.round(hz + (H - hz) * (Math.random() > 0.5 ? 0.3 : 0.66)));
	}

	function drawMouse() {
		if (!mouse.on) return;
		const x = clamp(Math.round(mouse.x), 0, W - 1);
		mouse.draw(b, lum[clamp(Math.round(mouse.y) - hz, 0, H - hz - 1) * W + x] / 2);
		const k = scr.cell;
		stage.spot('mouse', (mouse.x - 13) * k, (mouse.y - mouse.z - 18) * k, 26 * k, 22 * k);
	}

	/* ------------------------------------------------------------ the televisions */

	const tv = new Channels(TVS);
	const tube = new Tube();
	/** A small copy of the last frame, for the set that picks up its own signal. */
	const feed = new Pix(56, 40);
	const works = (i: number) => {
		const g = signal(i);
		return !g.snow && g.p > 0.9;
	};
	const wanted = (i: number) => stage.hover === links.get(sets[i])!.id;
	/** How bright each picture is, next to its usual one. The sand gets that too. */
	const shine = new Array<number>(TVS).fill(1);

	function drawSet(s: Tv, i: number) {
		const l = links.get(s)!;
		const hover = stage.hover === l.id;
		const { p, snow, tear } = signal(i);
		const t = Math.floor(stage.now * 15);
		const { w, h } = s;
		const c = new Pix(w + 30, h + 34).clear();
		// The case leans, a pixel at a time, and that would cut anything on it into strips. So the
		// picture and the controls are drawn level, on a sheet of their own, and show through.
		const level = new Pix(c.w, c.h).clear();
		/** How far the level sheet runs past what is cut out for it, above and below. */
		const over = 4;
		const ox = 15;
		const oy = 28;
		// Bent aerial.
		const ax = ox + w * 0.55;
		const g0 = wind(stage.t, s.x);
		const whip = g0 * 3.4 + Math.sin(stage.t * 11 + i) * g0 * 1.3;
		const up = spare ? 11 : 18;
		if (i % 3 !== 2) {
			c.line(ax, oy, ax - up / 2 - i + whip, oy - up, 3);
			c.line(ax - up / 2 - i + whip, oy - up, ax - up / 2 - 5 - i + whip * 1.5, oy - up + 1 + whip * 0.3, 3);
		}
		if (i % 2 === 0 && !spare) c.line(ax + 2, oy, ax + 13 + whip * 0.8, oy - 14 - i * 2, 2);
		// Case: dark, chipped, lit only by its own tube.
		c.rect(ox, oy, w, h, 0);
		c.rect(ox + 1, oy + 1, w - 2, h - 2, BODY);
		c.rect(ox + 1, oy, w - 2, 1, 3);
		c.rect(ox, oy + 1, 1, h, 2);
		const { side } = s;
		const rim = spare ? 3 : 4;
		const sx = ox + rim;
		const sy = oy + rim;
		const sw = w - rim * 2 - side;
		const sh = h - rim * 2 - 1 - Math.max(0, s.sink - 7);
		c.rect(sx - 1, sy - 1, sw + 2, sh + 2, 0);
		const lit = p > 0.3;
		const px = ox + w - side - 1;
		c.rect(px, oy + 2, side, h - s.sink - 3, PANEL);
		controls(level, px, oy + 2, side, h - s.sink - 3, i, lit);
		// Tube.
		const tint = [6, HOT, 6, WARM, 6, 6][SOCIALS.indexOf(l)];
		const on = lit && snow < 0.5 ? tv.look(i, stage.now) : null;
		const noisy = snow > 0.5 || (on === 'snow' && !stage.still) || (!on && (hash(Math.floor(stage.t * 3), i + 20) > 0.992 || (hover && stage.now % 0.9 < 0.12)));
		const away = !noisy && on !== null && on !== 'snow';
		let mean = 1;
		if (away) {
			// Under reduced motion, the best moment of it.
			on.show.draw(tube, stage.still ? on.show.len * 0.62 : on.t, feed);
			mean = 0.3 + (tube.p.d.reduce((q, v) => q + v, 0) / tube.p.d.length) * 0.17;
		}
		shine[i] += (mean - shine[i]) * ease(14, dt);
		const slide = Math.max(tear, on || stage.still ? 0 : tv.settle(i, stage.now));
		const roll = (stage.t * 13 + i * 17) % (sh + 26);
		const cx = sx + sw / 2;
		const cy = sy + sh / 2;
		const glass = (x: number, y: number) => ((x + 0.5 - cx) / (sw / 2)) ** 6 + ((y + 0.5 - cy) / (sh / 2)) ** 6;
		c.rect(sx, sy, sw, sh, (x, y) => {
			const edge = glass(x, y);
			if (edge > 1.25) return 0;
			if (!lit || noisy) return GLASS;
			if (away) return edge > 0.86 ? 1 : GLASS;
			return edge > 0.72 ? (tint >= 8 ? tint + 1 : 4) : GLASS;
		});
		level.rect(sx, sy - over, sw, sh + over * 2, (x, y) => {
			if (!lit) return grain(0.7 + (x < cx - sw * 0.15 && y < cy - sh * 0.1 ? 1.2 : 0), x, y);
			if (noisy) return hash(x + t * 7, y * 3 + t) > 0.55 / Math.max(0.55, p) ? (hash(x, y + t) > 0.7 ? 7 : 5) : 1;
			const band = Math.abs(y - sy - roll) < 5 ? 1 : 0;
			if (away) {
				const v = tube.p.get(clamp(Math.floor(x + 0.5 - cx + CARD.w / 2), 0, CARD.w - 1), clamp(Math.floor(y + 0.5 - cy + CARD.h / 2), 0, CARD.h - 1));
				return v > 4 && !((y + band) & 1) ? v - 1 : v;
			}
			if (hover) return 7;
			return (y + band) & 1 ? tint : tint === 6 ? (band ? 7 : 5) : tint;
		});
		if (lit && !away && !(noisy && (snow > 0.5 || on))) {
			const g = icon(l.id, sh > 27 && sw > 34 ? 20 : 16);
			const x0 = Math.round(cx - g.w / 2 + (noisy ? (hash(t, i) - 0.5) * 4 : 0));
			// Out of hold the picture rolls round the tube and each strip lags the last.
			const y0 = Math.round(cy - g.h / 2 + slide * sh * 2.2);
			for (let y = 0; y < g.h; y++) {
				const yy = sy + ((((y0 + y - sy) % sh) + sh) % sh);
				const slip = Math.round(slide * Math.sin(y * 0.5 + stage.now * 21) * 9);
				for (let x = 0; x < g.w; x++) if (g.d[y * g.w + x] && glass(x0 + x + slip, yy) < 0.8) level.set(x0 + x + slip, yy, 0);
			}
		}
		if (!spare && (i === 2 || i === 4)) {
			for (const run of CRACKS[i === 2 ? 0 : 1])
				for (let q = 2; q < run.length; q += 2) c.line(sx + run[q - 2] * sw, sy + run[q - 1] * sh, sx + run[q] * sw, sy + run[q + 1] * sh, (x, y) => (glass(x, y) < 0.9 ? 1 : -1));
		}
		// Lean it, bury the base, throw sand against it.
		const lift = s.lift + mole.bump(s.x, s.y);
		const top = s.y - h + s.sink - oy;
		const x0 = s.x - Math.round(w / 2) - ox;
		const sway = Math.sin(stage.now * 2.3 + i) * 0.06 * smooth(1, 14, lift);
		const drop = (k: number) => Math.round((k - c.w / 2) * (s.lean + sway) - lift);
		const rest = [Math.round(-lift), drop(cx), drop(px + side / 2)];
		for (let k = 0; k < c.w; k++) {
			const dy = drop(k);
			const sand = s.y + Math.round(noise(k * 0.11 + i * 7, 3) * 5 - 2 + Math.abs(k / c.w - 0.5) * -5);
			for (let j = 0; j < c.h; j++) {
				const v = c.d[j * c.w + k];
				if (v === CLEAR) continue;
				const y = top + j + dy;
				if (lift < s.sink + 3 && y > sand) break;
				if (v < BODY) b.set(x0 + k, y, v);
				else {
					const q = j + dy - rest[v - BODY];
					b.set(x0 + k, y, v === BODY ? grain(0.8 + noise(k * 0.2 + i * 9, q * 0.2) * 0.9, k, q) : level.get(k, q));
				}
			}
		}
		const k = scr.cell;
		const y = (s.y - h + s.sink - 3 - lift) * k;
		const tall = (h - s.sink + 6) * k;
		// The glass is the link. The strip beside it is only a television.
		const seam = s.x + w / 2 - side - 1;
		stage.place(l.id, (s.x - w / 2 - 2) * k, y, (w - side + 1) * k, tall);
		stage.spot(`tv${i}`, seam * k, y, Math.max(side + 4, 30 / k) * k, tall);
	}

	/** The strip down the side. Three makes of set, one idea: a knob that finds something else. */
	function controls(c: Pix, x: number, y: number, w: number, h: number, i: number, lit: boolean) {
		const { dial, show } = tv.slots[i];
		const over = stage.over === `tv${i}`;
		const face = over ? 3 : 2;
		// A little taller than it needs to be: the case leans, and this does not.
		c.rect(x, y - 3, w, h + 6, (px, py) => (px === x ? 0 : px === x + 1 ? face : grain(1.15 + noise(px * 0.3, py * 0.15 + i * 5) * 0.8, px, py)));
		const mid = x + 1 + (w - 1) / 2;
		const knob = (ky: number, r: number, a: number) => {
			c.ellipse(mid, ky, r + 1, r + 1, 0);
			c.ellipse(mid, ky, r, r, over ? 5 : 3);
			c.line(mid, ky, mid + Math.sin(a) * (r - 0.5), ky - Math.cos(a) * (r - 0.5), over ? 7 : 6);
		};
		const r = w > 10 ? 3.5 : 2.6;
		const a = dial * 0.785 - 0.8 + i;
		const make = i % 3;
		const lamp = (px: number, py: number) => c.rect(px, py, 2, 1, lit ? (show ? 7 : HOT) : 1);
		if (make === 0) {
			// Two knobs and a grille.
			knob(y + r + 3, r, a);
			knob(y + r * 3 + 5, r - 1, -a * 0.6);
			for (let q = y + r * 4 + 8; q < y + h - 4; q += 2) c.rect(x + 3, q, w - 4, 1, 0);
			lamp(mid - 1, y + h - 2);
		} else if (make === 1) {
			// A dial with a needle in it, and one knob to move it.
			const tall = Math.max(7, Math.round(h * 0.36));
			c.rect(x + 3, y + 3, w - 4, tall, 0);
			for (let q = 1; q < tall; q += 2) c.rect(x + w - 3, y + 3 + q, 1, 1, lit ? 4 : 1);
			const at = 0.5 - 0.5 * Math.cos(dial * 0.9 + i);
			c.rect(x + 3, y + 4 + Math.round(at * (tall - 3)), w - 5, 1, lit ? 7 : 2);
			knob(y + tall + r + 6, r, a);
			lamp(mid - 1, y + h - 2);
		} else {
			// Push buttons. One of them is always in.
			const n = Math.max(3, Math.floor((h - r * 2 - 8) / 3));
			const down = ((Math.round(dial) % n) + n) % n;
			for (let q = 0; q < n; q++) {
				c.rect(x + 3, y + 3 + q * 3, w - 4, 2, q === down ? (lit ? 6 : 3) : over ? 4 : 3);
				if (q !== down) c.rect(x + 3, y + 4 + q * 3, w - 4, 1, 1);
			}
			knob(y + h - r - 3, r, a);
		}
	}

	/* ------------------------------------------------------------- what else is here */

	function drawMast() {
		const { x, y, h } = mast;
		const a = stage.now - mast.at;
		const lean = 0.05;
		for (let j = 0; j < h; j++) {
			const w = 1 + (j / h) * 6;
			const cx = x - (h - j) * lean;
			b.set(cx - w, y - h + j, 2);
			b.set(cx + w, y - h + j, 3);
			const s = j % 12;
			b.set(cx - w + (s / 12) * w * 2, y - h + j, 2);
			b.set(cx + w - (s / 12) * w * 2, y - h + j, 1);
		}
		const tx = x - h * lean;
		b.line(tx, y - h, tx, y - h - 9, 3);
		const blink = a < 2.4 ? Math.floor(a * 14) & 1 : stage.over === 'mast' ? 1 : MORSE[Math.floor(stage.t / 0.24) % MORSE.length];
		b.rect(tx - 1, y - h - 10, 2, 2, blink ? HOT : 1);
		if (a < 2.4)
			for (let k = 0; k < 4; k++) {
				const r = ((a * 1.1 + k / 4) % 1) * H * 0.6;
				for (let q = 0; q < r * 4; q++) {
					const t = (q / (r * 4)) * 6.28;
					const px = Math.round(tx + Math.cos(t) * r);
					const py = Math.round(y - h - 9 + Math.sin(t) * r);
					if (py < hz && GRAIN[((py & 63) << 6) | (px & 63)] < (0.5 - r / H) * (1 - smooth(1.5, 2.4, a))) b.set(px, py, r < H * 0.2 ? HOT : HOT_DARK);
				}
			}
		const k = scr.cell;
		stage.spot('mast', (x - 14) * k, (y - h - 14) * k, 26 * k, (h + 16) * k);
	}

	function drawBuggy() {
		garage.step(dt, stage.now, stage.over === 'buggy');
		const r = garage.draw(b, stage.now, wind(stage.t, garage.x));
		const k = scr.cell;
		if (r) stage.spot('buggy', r.x * k, r.y * k, r.w * k, r.h * k);
	}

	return {
		resize,
		frame() {
			dt = Math.min(0.12, stage.now - clock);
			clock = stage.now;
			fly();
			stirGround();
			tv.step(stage.now, dt, works, wanted, !stage.still);
			const pulling = ship.job === 'lift' && ship.beam > 0.75;
			for (const s of sets) {
				const caught = pulling && Math.abs(s.x - ship.x) < s.w * 0.55 && Math.abs(s.y - ship.ty) < 26;
				s.lift += ((caught ? 25 + Math.sin(stage.now * 1.6) * 3 : 0) - s.lift) * ease(caught ? 1.5 : 5, dt);
				if (!caught && s.lift < 0.4) s.lift = 0;
			}

			distance(b, scene, stage.t, WARM);
			life.draw(b, sky, stage.dt);
			stage.clearSpots();
			if (!spare) drawMast();
			drawGround();
			blow(b, hz, stage.t, blown);
			mole.spray(b, stage.t);
			if (!spare) drawBuggy();
			const g = signal(SIGN);
			const k = scr.cell;
			// The loose sheet feels the craft go by as well as the wind.
			const wash = Math.max(0, 1 - Math.abs(ship.x - sign.x - sign.w) / 160) * clamp(ship.vx / 130, -1, 1);
			sign.draw(b, { t: stage.t, dt: stage.dt, now: stage.now, power: g.p, snow: Math.max(g.snow, g.tear), hover: stage.hover, push: wind(stage.t, sign.x + sign.w) + wash }, (id, x, y, w, h) => stage.place(id, x * k, y * k, w * k, h * k));
			drawMan();
			// Back to front.
			const row: Array<[number, () => void]> = sets.flatMap((s, i) => (s.lift < 1 ? [[s.y, () => drawSet(s, i)]] : []));
			row.push([weed.y, () => weed.draw(b, wide ? 1 : 0.8)], [mouse.y, drawMouse]);
			row.sort((p, q) => p[0] - q[0]).forEach(([, draw]) => draw());
			if (sky.beast) stage.spot('beast', (sky.beast[0] - 22) * k, (sky.beast[1] - 16) * k, 44 * k, 32 * k);
			boom(b, blast.x, blast.y, stage.now - blast.at, ship.s);
			drawCraft();
			sets.forEach((s, i) => s.lift >= 1 && drawSet(s, i));
			const e = stage.now - pulse.at;
			if (e < 0.9) {
				// One white ring, outward.
				const r = e * W * 0.95;
				b.map(0, 0, W, H, (c, x, y) => {
					const d = Math.hypot(x - pulse.x, (y - pulse.y) * 1.5) - r;
					return d < 0 && d > -26 && GRAIN[((y & 63) << 6) | (x & 63)] < (1 + d / 26) * (1 - e / 0.9) ? 7 : c;
				});
			}
			if (tv.watched) for (let y = 0; y < feed.h; y++) for (let x = 0; x < feed.w; x++) feed.d[y * feed.w + x] = b.d[Math.floor(((y + 0.5) * H) / feed.h) * W + Math.floor(((x + 0.5) * W) / feed.w)];
			shake *= Math.exp(-dt * 5);
			const jolt = stage.still ? 0 : Math.round(Math.sin(stage.now * 55) * shake * 3.4);
			if (jolt > 0) b.d.copyWithin(jolt * W, 0, (H - jolt) * W);
			else if (jolt < 0) b.d.copyWithin(0, -jolt * W);
			scr.show(b);
		},
		press(cx, cy, id) {
			const now = stage.now;
			pressed = now;
			pilot.duck();
			mouse.scare(cx / scr.cell, cy / scr.cell, W, 85);
			const px = cx / scr.cell;
			const py = cy / scr.cell;
			if (id === 'ship') {
				prods = [...prods.filter((t) => t > now - 7), now];
				if (prods.length > 3 && ship.job === 'rest') {
					// All right. You want it? Have it.
					prods = [];
					junk = 7;
					send('dump', ship.x, Math.round(hz + (H - hz) * 0.4));
					return;
				}
				Object.assign(pulse, { at: now, x: ship.x, y: ship.y });
				fail('pulse', ship.x, ship.y);
			} else if (id === 'beast') {
				life.startle();
			} else if (id === 'mast') {
				mast.at = now;
				fail('jam', mast.x, mast.y - mast.h);
			} else if (id?.startsWith('tv')) {
				tv.turn(+id.slice(2), now);
			} else if (id === 'mouse') {
				puff(mouse.x, mouse.y, 4);
			} else if (id === 'buggy') {
				garage.start(now);
			} else if (id === 'man') {
				// Seen. Down, under the tarp, and here it comes.
				if (man.state === 'walk') man.at = now;
				man.mood = 'go';
				man.state = 'hide';
				if (ship.job !== 'drop') send('search', lump(), man.y + 1);
			} else {
				if (ship.job === 'drop') return;
				if (py < hz) {
					// Pointed at the sky: it goes there, hatch shut. Never over the words.
					for (const q of load) if (q.state === 'up') q.state = 'fall';
					const lo = span() + 2;
					let x = clamp(px, lo, W - lo);
					let y = clamp(py, 48 * ship.s + 6, hz - 16 * ship.s);
					const below = sign.y + sign.h + 46 * ship.s;
					const beside = sign.x + sign.w + span() + 6;
					if (y < below && x < beside) {
						if (wide && beside - x < below - y && beside <= W - lo) x = beside;
						else y = below;
					}
					send('go', x, y);
					return;
				}
				const x = clamp(px, 24, W - 24);
				const y = clamp(py, hz + 14, H - 6);
				for (const q of load) if (q.state === 'up') q.state = 'fall';
				if (grip.on && now - grip.at < 4.9) grip.at = grip.at < 0 ? now - 5.8 : now - 4.95;
				puff(x, y, 6);
				send('lift', x, y);
				const off = Math.abs(x - lump());
				const level = Math.abs(y - man.y) < 24;
				if (man.state === 'walk' && level && off < 64) {
					// Standing right where the light lands.
					ship.tx = lump();
					ship.ty = man.y;
					grab();
				} else {
					if (man.state === 'walk' && off < 140 && level) {
						man.state = 'hide';
						man.at = now;
					}
					// Once in a long while, what is down there has other ideas.
					if (++lifts > 5 && !grip.on && Math.random() < 0.11) {
						lifts = 0;
						Object.assign(grip, { on: true, at: -1, x, y, reach: 0 });
						return;
					}
					const kind = next();
					load.push({ kind, x, y, z: -half(kind) * 1.2, v: 0, age: 0, seed: Math.random(), state: 'up' });
				}
			}
		}
	};
}
