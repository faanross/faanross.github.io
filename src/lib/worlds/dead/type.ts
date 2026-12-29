import { BIO, HELLO, NOTE, flow, lineCount, type Run } from '../content.ts';
import { width, type Font, type Mask, type Paint, type Pix } from '../pixels.ts';

/** Capitals only: lowercase at this size turns round and friendly. */

const toMask = (rows: string[]): Mask => {
	const w = Math.max(...rows.map((r) => r.length));
	const d = new Uint8Array(w * rows.length);
	rows.forEach((r, j) => [...r].forEach((c, i) => (d[j * w + i] = c === '#' ? 1 : 0)));
	return { w, h: rows.length, d };
};
const font = (src: Record<string, string>, gap: number, space: number): Font => {
	const glyphs: Font['glyphs'] = {};
	let cap = 7;
	for (const [c, s] of Object.entries(src)) {
		const rows = s.split('/');
		if (c === 'H') cap = rows.length;
		glyphs[c] = { top: 0, m: toMask(rows) };
	}
	// Punctuation sits on the baseline (or hangs from the cap line).
	for (const c of ['.', ',']) glyphs[c].top = cap - glyphs[c].m.h + (c === ',' ? 1 : 0);
	return { glyphs, gap, space, cap };
};

/** Machined: square bowls with two corners cut off. */
const SQUARE: Record<string, string> = {
	A: '.####/#...#/#...#/#####/#...#/#...#/#...#',
	C: '.####/#..../#..../#..../#..../#..../.####',
	D: '####./#...#/#...#/#...#/#...#/#...#/####.',
	E: '#####/#..../#..../####./#..../#..../#####',
	F: '#####/#..../#..../####./#..../#..../#....',
	G: '.####/#..../#..../#..##/#...#/#...#/.####',
	H: '#...#/#...#/#...#/#####/#...#/#...#/#...#',
	I: '#/#/#/#/#/#/#',
	K: '#...#/#..#./#.#../##.../#.#../#..#./#...#',
	M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#',
	N: '#...#/##..#/##..#/#.#.#/#..##/#..##/#...#',
	O: '.####/#...#/#...#/#...#/#...#/#...#/####.',
	P: '####./#...#/#...#/####./#..../#..../#....',
	R: '####./#...#/#...#/####./#.#../#..#./#...#',
	S: '.####/#..../#..../#####/....#/....#/####.',
	T: '#####/..#../..#../..#../..#../..#../..#..',
	U: '#...#/#...#/#...#/#...#/#...#/#...#/.####',
	V: '#...#/#...#/#...#/#...#/#..#./#.#../##...',
	W: '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#',
	Y: '#...#/#...#/#...#/.####/....#/....#/####.',
	'2': '####./....#/....#/.####/#..../#..../#####',
	'/': '....#/...#./...#./..#../.#.../.#.../#....',
	'?': '####./....#/....#/..##./..#../...../..#..',
	'.': '#',
	',': '.#/#.',
	"'": '#/#'
};
/**
 * The greeting's capitals, cut from plate: stems of `s` pixels and a chamfered corner.
 */
function plate(w: number, h: number, s: number, cut: number, gap: number, space: number): Font {
	const bar = Math.max(2, Math.round(s * 0.75));
	const mid = Math.round((h - bar) * 0.48);
	const glyphs: Font['glyphs'] = {};
	const make = (c: string, gw: number, draw: (r: (x: number, y: number, w: number, h: number) => void) => void, corner = 0) => {
		const d = new Uint8Array(gw * h);
		draw((x, y, rw, rh) => {
			for (let j = Math.max(0, Math.round(y)); j < Math.min(h, Math.round(y + rh)); j++)
				for (let i = Math.max(0, Math.round(x)); i < Math.min(gw, Math.round(x + rw)); i++) d[j * gw + i] = 1;
		});
		for (let j = 0; j < h; j++)
			for (let i = 0; i < gw; i++) {
				if (corner && i + j < corner) d[j * gw + i] = 0;
				// Fill the inside of the cut so the stroke keeps its weight.
				else if (corner && i + j < corner + s && i < gw / 2 && j < h / 2) d[j * gw + i] = 1;
			}
		glyphs[c] = { top: 0, m: { w: gw, h, d } };
	};
	make('H', w, (r) => (r(0, 0, s, h), r(w - s, 0, s, h), r(0, mid, w, bar)));
	make('I', s, (r) => r(0, 0, s, h));
	make('F', w - 1, (r) => (r(0, 0, s, h), r(0, 0, w, bar), r(0, mid, w - 3, bar)));
	make('A', w, (r) => (r(0, 0, s, h), r(w - s, 0, s, h), r(0, 0, w, bar), r(0, mid + 1, w, bar)), cut);
	make('N', w + 1, (r) => {
		r(0, 0, s, h);
		r(w + 1 - s, 0, s, h);
		for (let y = 0; y < h; y++) r((y / (h - 1)) * (w + 1 - s), y, s, 1);
	});
	const mw = w + s + 1;
	make('M', mw, (r) => {
		r(0, 0, s, h);
		r(mw - s, 0, s, h);
		const deep = Math.round(h * 0.62);
		for (let y = 0; y < deep; y++) {
			const x = (y / deep) * ((mw - s) / 2);
			r(x, y, s, 1);
			r(mw - s - x, y, s, 1);
		}
	});
	make('.', s, (r) => r(0, h - s, s, s));
	make("'", s, (r) => r(0, 0, s, s + 1));
	const m = new Uint8Array(s * (h + 2));
	for (let j = h - s; j < h; j++) for (let i = 0; i < s; i++) m[j * s + i] = 1;
	for (let i = 0; i < Math.max(1, s - 1); i++) m[h * s + i] = 1;
	for (let i = 0; i < Math.max(1, s - 2); i++) m[(h + 1) * s + i] = 1;
	glyphs[','] = { top: 0, m: { w: s, h: h + 2, d: m } };
	return { glyphs, gap, space, cap: h };
}

/** The greeting, and everything under it. */
const BIG = plate(12, 16, 3, 4, 3, 8);
/** The same, for a phone, where it only has to be a little louder than the rest. */
const SMALL = plate(9, 11, 2, 3, 2, 6);
export const BODY = font(SQUARE, 1, 4);
const LEAD = 12;

/** Everything the sign says, wrapped to a width. Positions from (0, 0). */
export interface Copy {
	big: Font;
	hello: Array<{ t: string; x: number; w: number }>;
	runs: Array<Run & { y: number }>;
	w: number;
	h: number;
}

export function compose(max: number, small = false): Copy {
	const big = small ? SMALL : BIG;
	const measure = (s: string) => width(BODY, s.toUpperCase());
	const bio = flow(BIO, max, measure, BODY.space);
	const note = flow(NOTE, max, measure, BODY.space);
	const y0 = big.cap + (small ? 10 : 11);
	const y1 = y0 + lineCount(bio) * LEAD + 7;
	const at = (y: number) => (r: Run) => ({ ...r, t: r.t.toUpperCase(), y: y + r.line * LEAD });
	const runs = [...bio.map(at(y0)), ...note.map(at(y1))];
	let x = 0;
	const hello = HELLO.toUpperCase()
		.split(' ')
		.map((t) => {
			const w = width(big, t);
			const word = { t, x, w };
			x += w + big.space;
			return word;
		});
	return { big, hello, runs, w: Math.max(x - big.space, ...runs.map((r) => r.x + r.w)), h: y1 + (lineCount(note) - 1) * LEAD + BODY.cap };
}

export type Place = (id: string, x: number, y: number, w: number, h: number) => void;

/**
 * The whole message in one ink. Links are underlined; the one under the pointer inverts.
 * `dy` is the slope of the board: each word drops by its own whole pixels, so no word breaks.
 */
export function write(b: Pix, c: Copy, x: number, y: number, ink: Paint, hover: string | null, link: Place, dy: (x: number) => number) {
	x = Math.round(x);
	y = Math.round(y);
	for (const h of c.hello) b.text(c.big, h.t, x + h.x, y + dy(x + h.x + h.w / 2), ink);
	for (const r of c.runs) {
		const rx = x + r.x;
		const ry = y + r.y + dy(rx + r.w / 2);
		const on = !!r.link && hover === r.link;
		if (on) b.rect(rx - 2, ry - 2, r.w + 3, BODY.cap + 4, ink);
		else if (r.link) b.rect(rx, ry + BODY.cap + 1, r.w - 1, 1, ink);
		if (r.link) link(r.link, rx - 2, ry - 2, r.w + 3, BODY.cap + 5);
		b.text(BODY, r.t, rx, ry, on ? 0 : ink);
	}
}
