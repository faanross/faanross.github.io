import type { Pix } from '../pixels.ts';
import { clamp, hash, lerp, smooth } from '../stage.ts';

/* Facing right. The head is separate: it looks about while the rest of it sits still. */
const HEAD = ['.555..555..', '53335.5335.', '53335.5335.', '.5335.5335.', '..555.555..', '..5555555..', '.555550755.', '.5555500556', '..555555555', '...567777..'];
/** Ears flat, for speed. */
const HEAD_FAST = ['.5555......', '53335555...', '.5333555...', '..55555555.', '.555550755.', '.5555500556', '..555555555', '...567777..'];
const SIT = ['...555556..', '..55555677.', '.455555677.', '.4555556767', '44555556777', '44555555677', '.4455555...', '..444466666'];
const CROUCH = ['...555555..', '.4555555677', '44555556777', '44445555577', '.4444666666'];
const LEAP = ['...5555556..', '.45555555677', '445555556777', '.4445555666.', '444....44...', '44......44..', '.66.........'];
/** Legs coming forward again, ready for the sand. */
const FALL = ['...5555556..', '.45555555677', '445555556777', '.444555566..', '..444444.44.', '....44466...', '......666...'];
/** From behind, with a television in front of it. */
const BACK = ['.66...66.', '6116.6116', '6116.6116', '6116.6116', '.61666116', '..61116..', '..61116..', '.6111116.', '611111116', '611111116', '611111116', '.6111116.', '.55...55.'];

interface Stop {
	x: number;
	y: number;
	stay: number;
	/** It has found something to watch. */
	watch?: boolean;
}

/** A jerboa. Lives under set number four, probably. Comes out when it thinks nobody is about. */
export class Mouse {
	on = false;
	x = 0;
	y = 0;
	z = 0;
	private dir = 1;
	private mood: 'ready' | 'hop' | 'sit' | 'watch' = 'ready';
	/** Seconds into the mood, and how long it will last. */
	private a = 0;
	private len = 0;
	private from = [0, 0];
	private to = [0, 0];
	private high = 0;
	private hops = 3;
	private scared = 0;
	private path: Stop[] = [];
	private tail = 0;

	/** In from one side, past a few places, and away. */
	start(W: number, stops: Stop[]) {
		// Usually the short way in, and the short way out.
		const left = (Math.random() > 0.2) === stops[0].x < W / 2;
		const way = [...stops].sort((a, b) => (left ? a.x - b.x : b.x - a.x));
		const last = way[way.length - 1];
		Object.assign(this, { on: true, x: left ? -14 : W + 14, y: way[0].y + (Math.random() - 0.5) * 14, z: 0, dir: left ? 1 : -1, hops: 4, scared: 0 });
		this.path = [...way, { x: (Math.random() > 0.25) === last.x > W / 2 ? W + 26 : -26, y: last.y + (Math.random() - 0.5) * 16, stay: 0 }];
		this.be('ready', 0.05);
	}
	/** Something happened at (x, y). Up in the air first, and then elsewhere. */
	scare(x: number, y: number, W: number, reach: number) {
		if (!this.on || Math.hypot(this.x - x, (this.y - y) * 1.6) > reach || this.scared > 0) return;
		this.scared = 1;
		const away = Math.abs(this.x - x) < 6 ? (this.x > W / 2 ? 1 : -1) : this.x > x ? 1 : -1;
		this.path = [{ x: away > 0 ? W + 30 : -30, y: this.y, stay: 0 }];
		this.dir = away;
		if (this.mood === 'hop') return;
		this.from = [this.x, this.y];
		this.to = [this.x + away * 5, this.y];
		this.high = 21;
		this.be('hop', 0.5);
	}
	private be(mood: Mouse['mood'], len: number) {
		this.mood = mood;
		this.a = 0;
		this.len = len;
	}

	/** Returns true on the frame it lands. */
	step(dt: number, floor: number, H: number) {
		if (!this.on) return false;
		this.a += dt;
		const goal = this.path[0];
		if (this.mood === 'hop') {
			const k = Math.min(1, this.a / this.len);
			this.x = lerp(this.from[0], this.to[0], k);
			this.y = lerp(this.from[1], this.to[1], k);
			this.z = 4 * this.high * k * (1 - k);
			this.tail += (lerp(1, -0.6, k) - this.tail) * Math.min(1, dt * 14);
			if (k < 1) return false;
			this.z = 0;
			const there = Math.hypot(goal.x - this.x, goal.y - this.y) < 4;
			if (there) {
				this.path.shift();
				if (!this.path.length) {
					this.on = false;
					return false;
				}
				if (goal.stay) this.be(goal.watch ? 'watch' : 'sit', goal.stay);
				else this.be('ready', 0.1);
				this.hops = 2 + Math.floor(Math.random() * 4);
			} else if (!this.scared && --this.hops < 1) {
				// Is anybody looking?
				this.hops = 3 + Math.floor(Math.random() * 5);
				this.be('sit', 0.6 + Math.random() * 1.3);
			} else this.be('ready', this.scared ? 0.03 : 0.06 + Math.random() * 0.1);
			return true;
		}
		this.tail += ((this.mood === 'ready' ? -0.4 : 0) - this.tail) * Math.min(1, dt * 8);
		if (this.a < this.len) return false;
		if (this.mood !== 'ready') {
			this.be('ready', 0.16);
			return false;
		}
		// The next one: towards wherever it is going, never quite straight.
		const dx = goal.x - this.x;
		const dy = goal.y - this.y;
		const far = Math.hypot(dx, dy) || 1;
		const reach = Math.min(far, this.scared ? 30 + Math.random() * 8 : 21 + Math.random() * 14);
		const last = reach === far;
		this.from = [this.x, this.y];
		this.to = [this.x + (dx / far) * reach, clamp(this.y + (dy / far) * reach + (last ? 0 : (Math.random() - 0.5) * 5), floor, H - 3)];
		if (last) this.to[1] = goal.y;
		if (Math.abs(dx) > 1) this.dir = Math.sign(dx);
		this.high = this.scared ? 9 + Math.random() * 3 : 4 + reach * 0.23 + Math.random() * 2.5;
		this.be('hop', this.scared ? 0.27 : 0.3 + reach * 0.005);
		return false;
	}

	/** `lit` is how much light reaches it, 0 to 1. */
	draw(b: Pix, lit: number) {
		if (!this.on) return;
		const x = Math.round(this.x);
		const y = Math.round(this.y - this.z);
		const { dir, mood, a } = this;
		const back = dir < 0;
		const shade = lit < 0.35 ? 1 : 0;
		const put = (rows: string[], px: number, py: number, flip: boolean) => {
			rows.forEach((row, j) => {
				for (let i = 0; i < row.length; i++) {
					const c = row[flip ? row.length - 1 - i : i];
					if (c !== '.') b.set(px + i, py + j, c < '2' || c === '7' ? +c : Math.max(2, +c - shade));
				}
			});
		};
		// It throws a shadow, such as it is.
		for (let i = -5; i <= 5; i++) if (Math.abs(i) < 6 - this.z * 0.18) b.set(x + i, Math.round(this.y) + 1, 0);
		if (mood === 'watch') {
			// Tail out to one side, tapping.
			this.brush(b, x + dir * 4, y - 1, dir, Math.sin(a * 2.1) * 0.35 + (hash(Math.floor(a * 1.4), 3) > 0.7 ? Math.sin(a * 16) * 0.25 : 0), shade);
			// One ear at a time tips outward, and back.
			const ear = hash(Math.floor(a * 2.3), 8);
			const flick = ear > 0.7 && a % 0.43 < 0.16 ? (ear > 0.85 ? 1 : -1) : 0;
			put(BACK.slice(3), x - 4, y - 9, false);
			BACK.slice(0, 3).forEach((row, j) => {
				put([row.slice(0, 4)], x - 4 - (flick < 0 && j < 2 ? 1 : 0), y - 12 + j, false);
				put([row.slice(5)], x + 1 + (flick > 0 && j < 2 ? 1 : 0), y - 12 + j, false);
			});
			return;
		}
		const air = mood === 'hop';
		const low = mood === 'ready' && this.a < this.len * 0.9;
		this.brush(b, x - dir * (air ? 5 : 4), y - (air ? 5 : 2), -dir, this.tail, shade);
		if (air) {
			const k = this.a / this.len;
			// Stretched out on the way up, legs under it on the way down.
			put(k > 0.62 ? FALL : LEAP, x - 6, y - 7, back);
			put(HEAD_FAST, x + (back ? -12 : 2), y - 13 + Math.round(k * 2), back);
			return;
		}
		if (low) {
			put(CROUCH, x - 5, y - 4, back);
			put(HEAD, x + (back ? -10 : 0), y - 12, back);
			return;
		}
		// Up on its toes to see better, then a look the other way.
		const tall = Math.round(smooth(0.1, 0.3, a) * smooth(this.len, this.len - 0.2, a) * 1.4);
		put(SIT, x - 5, y - 7 - tall, back);
		if (tall) put(['..444466666'], x - 5, y, back);
		const look = a > 0.7 && hash(Math.floor(a * 0.9), Math.floor(this.from[0])) > 0.55 ? !back : back;
		const sniff = Math.floor(a * 9) & 1 && a % 1.3 < 0.7 ? 1 : 0;
		put(HEAD, x + (look ? -7 : -3) + (back ? -1 : 1), y - 15 - tall, look);
		const nose = x + (look ? -7 : -3) + (back ? -1 : 1) + (look ? 0 : 10);
		b.set(nose, y - 15 - tall + (sniff ? 7 : 8), 7);
		// Hands together, washing them of all this.
		if (a % 1.7 > 1.1) b.set(x + dir * 6, y - 4 - tall - (Math.floor(a * 11) & 1), 7);
	}

	/** The tail, longer than the rest of it, with a flag on the end. `lift` -1 to 1. */
	private brush(b: Pix, x: number, y: number, way: number, lift: number, shade: number) {
		let a = 0.15 + lift * 0.5;
		for (let q = 0; q < 15; q++) {
			x += Math.cos(a) * way;
			y -= Math.sin(a);
			a += (this.mood === 'hop' ? 0.02 : 0.13) - lift * 0.05;
			if (q < 11) b.set(x, y, 4 - shade);
			else if (q === 11) b.rect(Math.round(x), Math.round(y) - 1, 1, 3, 1);
			else b.rect(Math.round(x), Math.round(y) - (q < 14 ? 1 : 0), 1, q < 14 ? 3 : 1, 7);
		}
	}
}
