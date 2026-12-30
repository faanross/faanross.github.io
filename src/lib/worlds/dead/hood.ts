import { clamp, lerp, smooth } from '../stage.ts';

/**
 * The Reaper's hood. It is not a picture but a piece of cloth: a dozen points, worked out afresh
 * every frame and filled in. Each point knows where it sits from the side and from the front, so
 * he can turn his head to anywhere in between, and each has some slack of its own.
 *
 * Side on there is no opening to look into: only the edge of the brim, and past it the little of
 * him that sticks out. Everything is measured from the neck: x ahead of him, y down.
 */
export interface Head {
	/** 0 ahead, 1 at us, 2 back over his shoulder. */
	face: number;
	/** Bowed (positive) or tipped back to look up, in radians. */
	nod: number;
	/** How far the cloth is carried backwards: 0 hangs, about 4 streams. */
	flow: number;
	/** Where he is in his stride, and how much of a stride it is. */
	ph: number;
	go: number;
	/** 0 still, 1 a hard gust. */
	wind: number;
	t: number;
}
type P = [number, number];

/** Up the brim from the throat, over the crown and down the back: from the side, from the front. */
const EDGE = [
	[2.6, 1, 3.6, 1],
	[2.2, -2.2, 5.4, -2.6],
	[3.2, -5, 6.6, -6.4],
	[5.8, -7.6, 6, -9.8],
	[6.4, -9.8, 3.8, -12.6],
	[3.4, -12, 0.4, -14.4],
	[-0.8, -11.8, -2.8, -13],
	[-3.6, -9.2, -5.8, -9.8],
	[-4.2, -6, -6.6, -6.4],
	[-3.6, -2.6, -5.4, -2.6],
	[-3.8, 1, -3.6, 1]
];
/** The opening, as it is from the front. From the side it closes up against the brim. */
const GAP: P[] = [[0, -0.6], [2.9, -2.2], [4.7, -5.4], [4.5, -8.6], [2.6, -11], [-0.2, -11.8], [-2.9, -10.8], [-4.6, -8.4], [-4.7, -5.2], [-2.8, -2]];
/** His face: just coming round, half way, and straight at us. */
const SKULLS = [
	['.44.', '4666', '6676', '6600', '6600', '.660', '.676', '..06'],
	['.4444.', '466666', '667776', '600700', '600700', '.67067', '.67776', '..6060'],
	['.44444.', '4666664', '6777776', '6007006', '6007006', '6770776', '.67776.', '.60606.']
];
/** What sticks out past the brim from the side: nose, teeth, chin. Rows from the neck up. */
const BONE = ['', '46', '0', '67', '0', '65', '4'];

function spline(p: P[], closed: boolean) {
	const out: P[] = [];
	const at = (i: number) => (closed ? p[(i + p.length) % p.length] : p[clamp(i, 0, p.length - 1)]);
	for (let i = 0; i < p.length - (closed ? 0 : 1); i++) {
		const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
		for (let k = 0; k < 4; k++) {
			const u = k / 4;
			const f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u * u * u);
			out.push([f(0), f(1)]);
		}
	}
	if (!closed) out.push(p[p.length - 1]);
	return out;
}

/** A scrap of paper to cut the shapes out of first, so that they share one outline. */
const [W, H, CX, CY] = [52, 44, 26, 30];
const cut = new Uint8Array(W * H);
const [NONE, CLOTH, POINT, HOLE] = [0, 1, 2, 3];
function fill(p: P[], v: number, only = -1) {
	for (let y = 0; y < H; y++) {
		const yy = y - CY + 0.5;
		const xs: number[] = [];
		for (let i = 0, j = p.length - 1; i < p.length; j = i++)
			if (p[i][1] > yy !== p[j][1] > yy) xs.push(((p[j][0] - p[i][0]) * (yy - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]);
		xs.sort((a, b) => a - b);
		for (let k = 0; k + 1 < xs.length; k += 2)
			for (let x = Math.max(0, Math.round(xs[k] + CX)); x < Math.min(W, Math.round(xs[k + 1] + CX)); x++)
				if (only < 0 || cut[y * W + x] === only) cut[y * W + x] = v;
	}
}

export function hood(put: (x: number, y: number, tone: number) => void, m: Head) {
	const { flow, ph, go, wind, t } = m;
	// Past the middle it is the same hood, the other way round.
	const flip = m.face > 1 ? -1 : 1;
	const turn = Math.sin((clamp(flip < 0 ? 2 - m.face : m.face, 0, 1) * Math.PI) / 2);
	const nod = (m.nod + 0.06 + Math.sin(ph * 2 - 0.4) * 0.05 * go) * (1 - turn * 0.6);
	const [sn, cs] = [Math.sin(nod), Math.cos(nod)];
	const spin = (x: number, y: number): P => [(x * cs - y * sn) * flip, y * cs + x * sn];
	// The cloth hears about a step after the head does.
	const late = (lag: number) => Math.cos(ph * 2 - lag) * go;
	// Each step lifts him a pixel or so, and the cloth follows from the front to the back. That
	// goes into the shape before it is cut out: added afterwards, the two would round to a pixel
	// at different moments, and the edge would flicker.
	const rise = (lag: number) => -0.6 * (go + late(lag));

	cut.fill(NONE);
	// The long point of it: hangs down his back, and lifts and snakes out behind when he goes.
	const carried = clamp((flow * flip) / 4, -0.12, 1.2);
	const long = lerp(13, 6, turn);
	const spine: P[] = [];
	let [px, py] = [lerp(-1, 0, turn), lerp(-9, -11.4, turn) + rise(0.8)];
	for (let k = 0; k <= 8; k++) {
		const u = k / 8;
		spine.push([px, py]);
		const wave = (Math.sin(t * 2.4 - u * 4.2) * 0.3 + Math.sin(t * 1.3 - u * 2.6 + 1) * 0.2 + late(1.2 + u * 2.4) * 0.3 + Math.sin(t * 6.1 - u * 5) * wind * 0.5) * (0.2 + u);
		const a = lerp(lerp(0.12, 1.5, u ** 1.4), lerp(0.36, 0.04, u), carried) + wave;
		px -= (Math.cos(a) * long) / 8;
		py += (Math.sin(a) * long) / 8;
	}
	const wide = (u: number) => lerp(2.8, 0.55, smooth(0, 0.85, u));
	const side = (s: number) => spine.map(([x, y], k): P => {
		const [q, r] = [spine[Math.max(0, k - 1)], spine[Math.min(8, k + 1)]];
		const n = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
		const w = wide(k / 8) * s;
		return spin(x - ((r[1] - q[1]) / n) * w, y + ((r[0] - q[0]) / n) * w);
	});
	fill([...side(1), ...side(-1).reverse()], POINT);

	const last = EDGE.length - 1;
	const slack = (i: number) => (Math.sin(t * 1.7 - i * 0.8) * 0.4 + late(1.1 + i * 0.25) * 0.45) * Math.sin((i / last) * Math.PI);
	const edge = EDGE.map(([sx, sy, fx, fy], i) => spin(lerp(sx, fx, turn) + slack(i), lerp(sy, fy, turn) + rise(Math.max(0, i - 3) * 0.16)));
	fill(spline(edge, false), CLOTH);

	// Where the point leaves the crown the two can miss each other by a hair.
	for (let i = W + 2; i < cut.length - W; i++) if (!cut[i] && cut[i - 1] && (cut[i + 1] || cut[i + 2]) && cut[i + W]) cut[i] = CLOTH;
	// And one pixel sticking up on its own is a spike, not cloth.
	for (let i = W + 1; i < cut.length - W; i++) if (cut[i] && !cut[i - 1] && !cut[i + 1] && !cut[i - W] && cut[i + W] === CLOTH) cut[i] = NONE;

	/** The brim, from the side, at a height. */
	const brim = (y: number) => {
		for (let i = 0; i < 4; i++) if (y >= EDGE[i + 1][1]) return lerp(EDGE[i][0], EDGE[i + 1][0], clamp((y - EDGE[i][1]) / (EDGE[i + 1][1] - EDGE[i][1]), 0, 1)) + slack(i + 1);
		return EDGE[4][0];
	};
	if (turn > 0.12) fill(spline(GAP.map(([x, y]) => spin(lerp(brim(y) - 0.6, x, turn) + slack(2) * 0.4, y + rise(0))), true), HOLE, CLOTH);

	const at = (x: number, y: number) => cut[(y + CY) * W + x + CX];
	// Bone, past the edge. The lantern has it from below.
	if (turn < 0.3)
		BONE.forEach((row, j) => {
			const [bx, by] = spin(brim(-j), -j - 0.5 + rise(0));
			for (let i = 0; i < row.length; i++) put(Math.round(bx - 0.5) + (i + (turn < 0.15 ? 0 : -1)) * flip, Math.floor(by), +row[i]);
		});
	const [gx, gy] = spin(1.4, 1.5 + rise(0));
	for (let y = -CY + 1; y < H - CY - 1; y++)
		for (let x = -CX + 1; x < W - CX - 1; x++) {
			const v = at(x, y);
			if (v === NONE) continue;
			if (v === HOLE) {
				put(x, y, 0);
				continue;
			}
			const f = flip;
			const ahead = at(x + f, y);
			const behind = at(x - f, y);
			const above = at(x, y - 1);
			const below = at(x, y + 1);
			let c: number;
			if (v === POINT) {
				c = above === NONE || behind === NONE ? 3 : 2;
			} else if (ahead === NONE) c = y > -2 ? 3 : y > -9 ? 4 : 3;
			else if (above === NONE) c = 3;
			else if (behind === NONE && y < 0) c = 2;
			else if (behind === HOLE) c = 4;
			else if (ahead === HOLE || above === HOLE || below === HOLE) c = 3;
			else if (y > gy - 2) c = 2;
			else {
				// Folds gather at the throat and run up and back from there. They shift as he moves.
				const a = Math.atan2(gy - y, (gx - x) * f);
				const s = Math.sin(a * 6.4 + Math.sin(t * 1.4 + y * 0.25) * 0.5 + late(1.6) * 0.5 + turn * 2);
				c = s > 0.62 ? 1 : s < -0.72 ? 3 : 2;
				if (at(x + 2 * f, y) === NONE && turn < 0.5) c = 1;
				if ((x - gx) * f < -4.2 && c > 1) c--;
			}
			put(x, y, c);
		}
	if (turn < 0.3) return;
	const art = SKULLS[turn < 0.62 ? 0 : turn < 0.95 ? 1 : 2];
	const [sx, sy] = spin(lerp(brim(-6) - 0.6, 0, turn), -9.6 + rise(0));
	art.forEach((row, j) => {
		for (let i = 0; i < row.length; i++) {
			const q = row[flip > 0 ? i : row.length - 1 - i];
			if (q === '.') continue;
			const x = Math.round(sx - row.length / 2) + i;
			const y = Math.round(sy) + j;
			if (at(x, y) === HOLE) put(x, y, +q);
		}
	});
}
