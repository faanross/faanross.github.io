import { BROKEN, LOST, WAYS_OUT } from './content.ts';
import { HOT, HOT_DARK, WARM } from './palettes.ts';
import { grain, Pix, PixelScreen, width } from './pixels.ts';
import { clamp, ease, hash, lerp, noise, smooth, type Stage, type World, type WorldDef } from './stage.ts';
import { cast, solid, type Draw } from './dead/cargo.ts';
import { beam, cables, HATCH, hull, petals, type Craft } from './dead/craft.ts';
import { density, desert, distance, dunes, measure, type Desert } from './dead/desert.ts';
import { blow, heap, Weed, type Heap } from './dead/ground.ts';
import { Pilot } from './dead/pilot.ts';
import { BODY } from './dead/type.ts';
import { wind } from './dead/wind.ts';

/**
 * The page that is not there: the same desert, another night. The craft has it. Press
 * anywhere and it lets go of the number, thinks again, and picks it back up.
 */
export const lost = (status: number): WorldDef => {
	const line = status === 404 ? LOST : BROKEN;
	return {
		id: 'lost',
		name: 'Lost',
		kind: 'Stippled night desert',
		toys: ['anywhere'],
		maxDpr: density,
		copy: { title: String(status), lines: [line], links: WAYS_OUT },
		create: (stage) => create(stage, String(status), line)
	};
};

/* ----------------------------------------------------------------- numbers -- */

/** Cut from plate like the greeting on the billboard. Size, and thickness of a stroke. */
const GW = 27;
const GH = 38;
const BAR = 8;
/** Which strokes make each figure: top, upper right, lower right, bottom, lower left, upper left, middle. */
const STROKES = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];

function figure(n: number): Draw {
	const on = (c: string) => STROKES[n].includes(c);
	const mid = 17;
	const cut = 8;
	const inside = (x: number, y: number) => {
		if (x < 0 || y < 0 || x >= GW || y >= GH) return false;
		// Two corners off, where there are corners, and the stroke keeps its weight inside.
		if (on('a') && on('f')) {
			if (x + y < cut) return false;
			if (x + y < cut + BAR) return true;
		}
		const far = GW - x + (GH - y);
		if (on('c') && on('d')) {
			if (far < cut) return false;
			if (far < cut + BAR) return true;
		}
		const right = x >= GW - BAR;
		const left = x < BAR;
		return (
			(on('a') && y < BAR - 1) ||
			(on('d') && y >= GH - BAR + 1) ||
			(on('g') && y >= mid && y < mid + BAR - 1) ||
			(right && ((on('b') && y < mid + BAR - 1) || (on('c') && y >= mid))) ||
			(left && ((on('f') && y < mid + BAR - 1) || (on('e') && y >= mid)))
		);
	};
	const deep = 5;
	return (p) =>
		p.fill((px, py) => {
			const x = px + GW / 2 + 1.5;
			const y = py + GH / 2 + 1.5;
			if (inside(x, y)) {
				// The face: painted once. A bright edge where the light comes from.
				if (!inside(x - 1.2, y - 1.2)) return 7;
				const worn = noise(x * 0.22 + n * 7, y * 0.22);
				if (worn > 0.8) return 4;
				return worn > 0.69 || !inside(x + 1.2, y + 1.2) ? 5 : 6;
			}
			// The side, going back.
			for (let k = 1; k <= deep; k++) if (inside(x - k, y - k)) return k < 3 ? 3 : 2;
			return -1;
		});
}

interface Piece {
	shape: Pix;
	/** Across from the middle, how high it hangs, and how it lies when it is down. */
	ox: number;
	oz: number;
	lean: number;
	oy: number;
	x: number;
	z: number;
	v: number;
	turn: number;
	heap: Heap;
	down: boolean;
}

/* ------------------------------------------------------------------- scene -- */

function create(stage: Stage, digits: string, words: string): World {
	const scr = new PixelScreen(stage, { glow: 0.55 });
	let W = 0;
	let H = 0;
	let hz = 0;
	let b = new Pix(1, 1);
	let scene!: Desert;
	let ripple = new Float32Array(0);
	let lum = new Float32Array(0);
	let dt = 0;
	let clock = 0;
	let blown = 0;
	let nextWeed = 9;
	const weed = new Weed();
	const pilot = new Pilot();
	const ship = { x: 0, y: 0, s: 1, dip: 0, sink: 0, beam: 1, busy: 0.5, bank: 0 };
	const pool = { x: 0, y: 0, r: 60 };
	/** When it let go, and when anybody last did anything. */
	let dropped = -99;
	let pressed = 0;
	const text = { y: 0, gap: 0 };
	type Grit = { x: number; y: number; z: number; v: number; w: number; i: number; loose: boolean };
	let dust: Grit[] = [];
	let grit = 0;

	const n = digits.length;
	const pieces: Piece[] = [...digits].map((c, i) => ({
		shape: cast(figure(+c)), ox: 0, oz: 0, oy: 0, lean: [-0.24, 0.13, 0.34][i % 3], x: 0, z: 0, v: 0, turn: 0, down: false,
		heap: { x: 0, y: 0, w: 0, k: 0, seed: hash(i, 3) }
	}));
	/** Size of a figure against its drawing. */
	const size = () => ship.s * 1.12;
	const homeX = () => W / 2 + (stage.still ? 0 : Math.sin(stage.t * 0.23) * 7);
	const homeY = () => H * (W > H ? 0.235 : 0.22) + (stage.still ? 0 : Math.sin(stage.t * 0.55) * 1.8);

	function resize() {
		[W, H] = measure(stage, scr);
		b = new Pix(W, H);
		const wide = W >= 300 && W > H;
		hz = Math.round(H * (H < 260 ? 0.64 : 0.6));
		ship.s = wide ? clamp(Math.min(W / 640, H / 400), 0.58, 1.3) : clamp(W / 330, 0.6, 1);
		scene = desert(W, H, hz, wide);
		ripple = dunes(W, H, hz);
		lum = new Float32Array(W * (H - hz));
		ship.x = homeX();
		ship.y = homeY();
		text.gap = 15;
		text.y = Math.round(H - Math.max(24, (H - hz) * 0.36));
		pool.y = Math.round(Math.min(hz + (H - hz) * 0.36, text.y - 20));
		pool.r = 82 * ship.s;
		const bay = ship.y + HATCH.y * ship.s;
		pieces.forEach((p, i) => {
			const k = i - (n - 1) / 2;
			p.ox = k * 35 * size();
			p.oy = [2, -3, 5][i % 3];
			// Not in a row: the beam is not that careful.
			p.oz = (pool.y - bay) * 0.47 + [7, -5, 3][i % 3] * ship.s;
			p.x = ship.x + p.ox;
			// It has only just been picked up when you get here.
			p.z = stage.still || stage.now > 1 ? p.oz : rest(p);
			p.turn = stage.still ? p.lean * 0.4 : p.lean;
			p.heap.w = 21 * size();
		});
	}
	/** Height of the middle of a figure when it is lying in the sand. */
	const rest = (_: Piece) => GH * 0.4 * size();

	function step() {
		const now = stage.now;
		dt = Math.min(0.12, now - clock);
		clock = now;
		const since = now - dropped;
		const holding = since > 2.3 && now > 0.9;
		ship.beam += ((holding ? 1 : 0) - ship.beam) * ease(holding ? 4 : 9, dt);
		ship.busy += ((holding ? 0.35 : 1) - ship.busy) * ease(2, dt);
		const gx = homeX();
		const v = (gx - ship.x) * 1.4;
		ship.x += v * dt;
		ship.y += (homeY() - ship.y) * ease(1.9, dt);
		ship.bank = stage.still ? 0 : (noise(stage.t * 0.21, 4) - 0.5) * 0.05;
		// It feels the weight come on, and go.
		const load = pieces.reduce((a, p) => a + (!p.down && ship.beam > 0.5 ? 1 / n : 0), 0);
		ship.sink += ((load * 6 - ship.dip) * 46 - ship.sink * 5.5) * dt;
		ship.dip += ship.sink * dt;
		pool.x = ship.x;

		pieces.forEach((p, i) => {
			const low = rest(p);
			// One after another, not all at the same moment.
			const up = holding && since > 2.7 + i * 0.28 && ship.beam > 0.6 && (dropped > 0 || now > 1.2 + i * 0.3);
			if (up) {
				p.down = false;
				const bob = stage.still ? 0 : Math.sin(stage.t * 0.8 + i * 2.1) * 4 * ship.s;
				p.v += ((p.oz + bob - p.z) * 5 - p.v * 3.6) * dt;
				p.v = Math.min(p.v, 78);
				p.z += p.v * dt;
				p.x += (ship.x + p.ox - p.x) * ease(1.6, dt);
				const drift = stage.still ? p.lean * 0.4 : Math.sin(stage.t * 0.43 + i * 2.4) * 0.17;
				p.turn += (drift - p.turn) * ease(0.9, dt);
				if (p.z < low * 2.4 && Math.random() < dt * 40) trickle(p);
			} else if (!p.down) {
				p.v -= 210 * dt;
				p.z += p.v * dt;
				p.turn += (p.lean - p.turn) * ease(2.6, dt);
				if (p.z < low) {
					p.z = low;
					// Heavy. One small hop, and then it lies there.
					if (p.v < -60) {
						ship.sink -= 14;
						for (let q = 0; q < 14; q++) grain_(p.x + (Math.random() - 0.5) * 44 * ship.s, pool.y + p.oy + Math.random() * 3, 0.1, 16 + Math.random() * 42);
						p.v *= -0.2;
					} else Object.assign(p, { v: 0, down: true });
				}
			}
			const deep = 1 - smooth(low * 1.05, low * 1.9, p.z);
			p.heap.x = p.x;
			p.heap.y = pool.y + p.oy;
			p.heap.k += (deep - p.heap.k) * ease(deep > p.heap.k ? 9 : 1.6, dt);
		});

		// Sand goes up with it.
		if (ship.beam > 0.75 && !stage.still && (grit += dt * 24) > 1)
			for (; grit > 1; grit--) {
				const s = Math.random();
				dust.push({ x: pool.x + (Math.random() - 0.5) * pool.r * 1.7, y: pool.y + (Math.random() - 0.5) * 11, z: 0, v: 8, w: 1 + s, i: s > 0.86 ? 6 : s > 0.4 ? 5 : 3, loose: false });
			}
		const top = ship.y + HATCH.y * ship.s;
		for (const d of dust) {
			const held = !d.loose && ship.beam > 0.5;
			d.v += (held ? 62 * d.w - d.v : -140) * (held ? ease(1.4, dt) : dt);
			d.z += d.v * dt;
			if (held) d.x += (ship.x - d.x) * ease(0.5, dt);
		}
		dust = dust.filter((d) => d.z >= 0 && d.y - d.z > top).slice(-160);

		if (stage.still) return;
		blown += stage.dt * (6 + 130 * wind(stage.t));
		weed.step(stage.dt, stage.t, W);
		if (stage.t > nextWeed && !weed.on) {
			nextWeed = stage.t + 24 + Math.random() * 20;
			weed.start(Math.round(hz + (H - hz) * 0.16));
		}
		if (holding && since > 6) pilot.stir(now - pressed, Math.random() > 0.5 ? 1 : -1);
		pilot.step(dt, [0, 0.9]);
	}
	const grain_ = (x: number, y: number, z: number, v: number, loose = true) => dust.push({ x, y, z, v, w: 1, i: Math.random() > 0.5 ? 4 : 3, loose });
	const trickle = (p: Piece) => grain_(p.x + (Math.random() - 0.5) * GW * size(), pool.y + p.oy, Math.max(1, p.z - Math.random() * GH * 0.5 * size()), 0);

	function ground() {
		const rows = H - hz;
		const wash = 0.5 + 0.1 * Math.sin(stage.t * 0.9);
		// The sand stays dark behind the words.
		const wide = width(BODY, words.toUpperCase()) * 0.62 + 24;
		for (let j = 0; j < rows; j++)
			for (let x = 0; x < W; x++) {
				const k = j * W + x;
				const u = (x - pool.x) / pool.r;
				const v = (j + hz - pool.y) / (pool.r * 0.2);
				const q = u * u + v * v;
				const shaft = q < 9 ? Math.exp(-q * 0.95) * ship.beam * 4.2 : 0;
				const du = (x - pool.x) / (190 * ship.s);
				const dv = (j + hz - pool.y) / 34;
				const near = Math.exp(-du * du - dv * dv) * (wash + ship.beam * 0.7);
				const tu = (x - W / 2) / wide;
				const tv = (j + hz - text.y - 10) / 19;
				const dim = 1 - 0.85 * Math.exp(-((tu * tu) ** 2) - (tv * tv) ** 2);
				lum[k] = ((0.14 + (j / rows) * 0.12 + near) * dim + shaft) * ripple[k];
				const c = grain(lum[k], x, j);
				b.d[(j + hz) * W + x] = shaft > 1 && c > 2 ? (c > 4 ? 7 : c > 3 ? HOT : HOT_DARK) : c;
			}
	}

	function writing() {
		const k = scr.cell;
		const line = words.toUpperCase();
		b.text(BODY, line, Math.round((W - width(BODY, line)) / 2), text.y, 6);
		const names = WAYS_OUT.map((l) => l.label.toUpperCase());
		const sep = 17;
		let x = Math.round((W - names.reduce((a, t) => a + width(BODY, t), 0) - sep * (names.length - 1)) / 2);
		const y = text.y + text.gap;
		WAYS_OUT.forEach((l, i) => {
			const w = width(BODY, names[i]);
			const on = stage.hover === l.id;
			if (i) b.text(BODY, '/', x - 11, y, 3);
			if (on) b.rect(x - 2, y - 2, w + 3, BODY.cap + 4, 6);
			else b.rect(x, y + BODY.cap + 1, w - 1, 1, 6);
			b.text(BODY, names[i], x, y, on ? 0 : 6);
			stage.place(l.id, (x - 2) * k, (y - 2) * k, (w + 3) * k, (BODY.cap + 5) * k);
			x += w + sep;
		});
	}

	return {
		resize,
		frame() {
			step();
			distance(b, scene, stage.t, WARM);
			ground();
			blow(b, hz, stage.t, blown);
			weed.draw(b, 1);
			const c: Craft = {
				x: Math.round(ship.x), y: Math.round(ship.y + ship.dip), z: ship.s, bank: ship.bank, vx: 0,
				t: stage.t, open: 1, busy: ship.busy, wind: wind(stage.t, ship.x), pilot
			};
			hull(b, c);
			beam(b, c, pool.x, pool.y, pool.r, ship.beam, stage.now);
			const order = [...pieces].sort((p, q) => p.oy - q.oy);
			for (const p of order) {
				solid(b, p.shape, p.x, pool.y + p.oy - p.z, p.turn, size(), pool.y + p.oy + 1);
				heap(b, p.heap, (x, y) => lum[clamp(Math.min(y, pool.y + p.oy) - hz, 0, H - hz - 1) * W + clamp(x, 0, W - 1)]);
			}
			for (const d of dust) b.set(d.x, d.y - d.z, d.i);
			petals(b, c, true);
			cables(b, c);
			writing();
			scr.show(b);
		},
		press() {
			pressed = stage.now;
			pilot.duck();
			// Not while it is still falling.
			if (stage.now - dropped < 1.2 || stage.now < 1) return;
			dropped = stage.now;
			for (const p of pieces) p.v = Math.min(p.v, lerp(0, -20, Math.random()));
		}
	};
}
