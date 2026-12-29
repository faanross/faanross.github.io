import { GRAIN, grain, Pix, type PixelScreen } from '../pixels.ts';
import { hash, noise, type Stage } from '../stage.ts';

/** The place itself, before anybody arrives: sky, ruins, ridge and sand. */

/** A phone gets finer pixels, or nothing would fit without crowding. */
export const density = (W: number, H: number) => (Math.min(W, H) < 500 || H > W ? 3 : 1);

/** Size of the scene in its own pixels, each a whole number of the real screen's. */
export function measure(stage: Stage, scr: PixelScreen) {
	const want = stage.H > stage.W ? Math.min(stage.W / 250, stage.H / 410) : Math.min(stage.H / 400, stage.W / 600);
	return scr.fit(Math.max(2, Math.round(Math.max(1.5, want) * stage.d)) / stage.d);
}

export interface Desert {
	/** Everything that never moves. */
	still: Pix;
	twinkle: Array<[number, number, number]>;
	/** What is left of the towers: a window's place, and how many floors there are. */
	towers: Array<[number, number, number]>;
	/** Top of whatever stands on the horizon, per column. */
	ridge: Int16Array;
}

/** `free` says where a star may go. */
export function desert(W: number, H: number, hz: number, wide: boolean, free: (x: number, y: number) => boolean = () => true): Desert {
	const still = new Pix(W, H);
	still.rect(0, 0, W, hz + 1, (x, y) => {
		const k = y / hz;
		const glow = Math.exp(-((hz - y) / (H * 0.055))) * (1.25 + 0.7 * Math.exp(-(((x / W - 0.62) / 0.3) ** 2)));
		const cloud = Math.max(0, noise(x * 0.006 + 3, y * 0.03) - 0.62) * k * 1.4;
		return grain(glow + cloud, x, y);
	});
	const twinkle: Desert['twinkle'] = [];
	for (let i = 0; i < W / 8; i++) {
		const x = Math.floor(hash(i, 1) * W);
		const y = Math.floor(hash(i, 2) ** 1.4 * hz * 0.88);
		if (!free(x, y)) continue;
		still.set(x, y, hash(i, 3) > 0.9 ? 5 : 3);
		if (hash(i, 4) > 0.72) twinkle.push([x, y, i]);
	}
	// What is left of a city, a long way behind the near ridge.
	const far = (x: number) => 7 + noise(x * 0.008 + 20, 2) * 15 + noise(x * 0.05, 4) * 3;
	for (let x = 0; x < W; x++) still.rect(x, hz - far(x), 1, far(x), (i, j) => (GRAIN[((j & 63) << 6) | (i & 63)] < 0.5 - (j - hz + far(x)) * 0.035 ? 1 : 0));
	const towers: Desert['towers'] = [];
	for (let i = 0; i < (wide ? 9 : 4); i++) {
		const x = Math.round(W * (0.1 + hash(i, 50) * 0.86));
		const w = 5 + Math.floor(hash(i, 51) * 8);
		const h = 9 + hash(i, 52) * (wide ? 30 : 17);
		const y = hz - far(x) - h + 5;
		// Snapped off at an angle, floors showing.
		for (let k = 0; k < w; k++) still.rect(x + k, y + k * (hash(i, 53) - 0.3) * 1.8, 1, h, k === 0 ? 2 : k === w - 1 ? 0 : 1);
		for (let k = 4; k < h - 3; k += 4) if (hash(i, 60 + k) > 0.35) still.rect(x + 1, y + k + 3, w - 2, 1, 0);
		towers.push([x + 2, Math.round(y), Math.max(1, Math.floor((Math.min(h, hz - y - 12) - 4) / 4))]);
		if (hash(i, 54) > 0.6) still.line(x + w / 2, y, x + w / 2 + 2, y - 7, 1);
	}
	const ridge = new Int16Array(W);
	for (let x = 0; x < W; x++) {
		const h = 3 + noise(x * 0.013, 5) * 11 + noise(x * 0.06, 9) * 3;
		still.rect(x, hz - h, 1, h + 2, 0);
		if (hash(x, 8) > 0.4) still.set(x, Math.round(hz - h), 2);
		ridge[x] = Math.round(hz - Math.max(h, far(x)));
	}
	return { still, twinkle, towers, ridge };
}

/** How the sand below the horizon catches light: row by row, `W` wide. */
export function dunes(W: number, H: number, hz: number) {
	const out = new Float32Array(W * (H - hz));
	for (let j = 0; j < H - hz; j++)
		for (let k = 0; k < W; k++) {
			const d = 1 + (j / (H - hz)) * 5;
			const u = (k - W / 2) / d;
			const v = 60 / d;
			const wave = Math.sin(v * 5.2 + noise(u * 0.09, v * 0.6) * 9 + u * 0.035);
			out[j * W + k] = 0.78 + wave * 0.26 + (noise(k * 0.02, j * 0.06) - 0.5) * 0.5;
		}
	return out;
}

/** The far end of the scene for this moment: stars, and whoever is still up in the ruins. */
export function distance(b: Pix, d: Desert, t: number, lamp: number) {
	b.copy(d.still);
	// Somebody still lives over there, and goes from floor to floor.
	const round = Math.floor(t / 31);
	const [wx, wy, floors] = d.towers[Math.floor(hash(round, 40) * d.towers.length)];
	const since = t % 31;
	if (since > 6 && since < 19 && Math.floor(since * 0.5) % 5 !== 2) b.rect(wx, wy + 5 + ((Math.floor(since / 4.4) + round) % floors) * 4, 2, 1, lamp);
	for (const [x, y, i] of d.twinkle) {
		const v = Math.sin(t * (0.5 + hash(i, 5) * 0.8) + i);
		b.set(x, y, v > 0.93 ? 7 : v > 0.5 ? 5 : v < -0.5 ? 2 : 3);
	}
}
