import { ICONS } from '../icons.ts';
import { FULL_VS, PAL_GLSL, Prog, rng, texture, type Stage } from './stage.ts';

/** "Nothing here": lets the layer underneath show through. */
export const CLEAR = 255;

/** 8x8 Bayer matrix, 0..1. */
export const BAYER = (() => {
	const b2 = (x: number, y: number) => ((x & 1) * 0.5 + (y & 1) * 0.75) % 1;
	const m = new Float32Array(64);
	for (let y = 0; y < 8; y++)
		for (let x = 0; x < 8; x++) m[y * 8 + x] = b2(x >> 2, y >> 2) / 16 + b2(x >> 1, y >> 1) / 4 + b2(x, y) + 1 / 128;
	return m;
})();

/** A flat index, or a function giving an index per pixel (negative: leave it alone). */
export type Paint = number | ((x: number, y: number) => number);

/** Dithered in-between tone: 2.5 is half 2, half 3. */
export const mix = (v: number): Paint => (x, y) => {
	const i = Math.floor(v + BAYER[((y & 7) << 3) | (x & 7)]);
	return i < 0 ? 0 : i > 7 ? 7 : i;
};
export const tone = (v: number, x: number, y: number) => {
	const i = Math.floor(v + BAYER[((y & 7) << 3) | (x & 7)]);
	return i < 0 ? 0 : i > 7 ? 7 : i;
};
/** 64x64 blue-noise thresholds: an even, grainy stipple with no visible pattern. */
export const GRAIN = (() => {
	const n = 64;
	const e = new Float32Array(n * n);
	const out = new Float32Array(n * n);
	const r = rng(5);
	for (let i = 0; i < e.length; i++) e[i] = r() * 0.02;
	const R = 6;
	const kernel: number[] = [];
	for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) kernel.push(Math.exp(-(x * x + y * y) / 4.2));
	// Always fill the emptiest spot next; the order is the threshold.
	for (let k = 0; k < n * n; k++) {
		let best = 0;
		let low = Infinity;
		for (let i = 0; i < e.length; i++)
			if (e[i] < low) {
				low = e[i];
				best = i;
			}
		out[best] = (k + 0.5) / (n * n);
		const bx = best % n;
		const by = (best / n) | 0;
		let q = 0;
		for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) e[((by + y + n) % n) * n + ((bx + x + n) % n)] += kernel[q++];
		e[best] = Infinity;
	}
	return out;
})();
export const grain = (v: number, x: number, y: number) => {
	const i = Math.floor(v + GRAIN[((y & 63) << 6) | (x & 63)]);
	return i < 0 ? 0 : i > 7 ? 7 : i;
};
/** Two flat tones in a coarse checker, the way EGA games faked a colour. */
export const check = (a: number, b: number): Paint => (x, y) => ((x + y) & 1 ? a : b);
export const hatch = (a: number, b: number, step = 4, dir = 1): Paint => (x, y) =>
	(((x * dir + y) % step) + step) % step === 0 ? b : a;

export type Mask = { w: number; h: number; d: Uint8Array };

/** A little software canvas of palette indices. */
export class Pix {
	d: Uint8Array;
	constructor(
		public w: number,
		public h: number
	) {
		this.d = new Uint8Array(w * h);
	}
	clear(i = CLEAR) {
		this.d.fill(i);
		return this;
	}
	get(x: number, y: number) {
		return x < 0 || y < 0 || x >= this.w || y >= this.h ? CLEAR : this.d[y * this.w + x];
	}
	set(x: number, y: number, i: number) {
		x |= 0;
		y |= 0;
		if (i >= 0 && x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = i;
	}
	rect(x: number, y: number, w: number, h: number, p: Paint) {
		x = Math.round(x);
		y = Math.round(y);
		const x1 = Math.min(this.w, x + Math.round(w));
		const y1 = Math.min(this.h, y + Math.round(h));
		for (let j = Math.max(0, y); j < y1; j++) {
			const row = j * this.w;
			if (typeof p === 'number') {
				if (x1 > x) this.d.fill(p, row + Math.max(0, x), row + Math.max(0, x1));
			} else
				for (let i = Math.max(0, x); i < x1; i++) {
					const c = p(i, j);
					if (c >= 0) this.d[row + i] = c;
				}
		}
	}
	frame(x: number, y: number, w: number, h: number, i: number) {
		this.rect(x, y, w, 1, i);
		this.rect(x, y + h - 1, w, 1, i);
		this.rect(x, y, 1, h, i);
		this.rect(x + w - 1, y, 1, h, i);
	}
	/** Raised (or pressed) panel: light edge top-left, dark edge bottom-right. */
	bevel(x: number, y: number, w: number, h: number, face: Paint, light: number, dark: number) {
		this.rect(x, y, w, h, face);
		this.rect(x, y, w, 1, light);
		this.rect(x, y, 1, h, light);
		this.rect(x, y + h - 1, w, 1, dark);
		this.rect(x + w - 1, y, 1, h, dark);
	}
	line(x0: number, y0: number, x1: number, y1: number, p: Paint) {
		x0 = Math.round(x0);
		y0 = Math.round(y0);
		x1 = Math.round(x1);
		y1 = Math.round(y1);
		const dx = Math.abs(x1 - x0);
		const dy = -Math.abs(y1 - y0);
		const sx = x0 < x1 ? 1 : -1;
		const sy = y0 < y1 ? 1 : -1;
		let e = dx + dy;
		for (let n = 0; n < 4000; n++) {
			this.set(x0, y0, typeof p === 'number' ? p : p(x0, y0));
			if (x0 === x1 && y0 === y1) break;
			const e2 = 2 * e;
			if (e2 >= dy) {
				e += dy;
				x0 += sx;
			}
			if (e2 <= dx) {
				e += dx;
				y0 += sy;
			}
		}
	}
	/** Solid polygon, points as [x, y, x, y, ...]. */
	poly(pts: number[], p: Paint) {
		let y0 = Infinity;
		let y1 = -Infinity;
		for (let i = 1; i < pts.length; i += 2) {
			y0 = Math.min(y0, pts[i]);
			y1 = Math.max(y1, pts[i]);
		}
		const n = pts.length / 2;
		for (let y = Math.max(0, Math.ceil(y0 - 0.5)); y <= Math.min(this.h - 1, Math.floor(y1 - 0.5)); y++) {
			const xs: number[] = [];
			const sy = y + 0.5;
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				const ay = pts[i * 2 + 1];
				const by = pts[j * 2 + 1];
				if (ay <= sy !== by <= sy) xs.push(pts[i * 2] + ((sy - ay) / (by - ay)) * (pts[j * 2] - pts[i * 2]));
			}
			xs.sort((a, b) => a - b);
			for (let k = 0; k + 1 < xs.length; k += 2) {
				const a = Math.round(xs[k]);
				this.rect(a, y, Math.round(xs[k + 1]) - a, 1, p);
			}
		}
	}
	outline(pts: number[], i: number) {
		const n = pts.length / 2;
		for (let k = 0; k < n; k++) {
			const j = (k + 1) % n;
			this.line(pts[k * 2], pts[k * 2 + 1], pts[j * 2], pts[j * 2 + 1], i);
		}
	}
	ellipse(cx: number, cy: number, rx: number, ry: number, p: Paint) {
		for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
			for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
				const u = (x + 0.5 - cx) / rx;
				const v = (y + 0.5 - cy) / ry;
				if (u * u + v * v <= 1) this.set(x, y, typeof p === 'number' ? p : p(x, y));
			}
	}
	ring(cx: number, cy: number, rx: number, ry: number, i: number) {
		const n = Math.ceil((rx + ry) * 4);
		for (let k = 0; k < n; k++) {
			const a = (k / n) * Math.PI * 2;
			this.set(Math.round(cx + Math.cos(a) * rx - 0.5), Math.round(cy + Math.sin(a) * ry - 0.5), i);
		}
	}
	/** Sphere-ish shading, light from the upper left. `lo`..`hi` in tones. */
	ball(cx: number, cy: number, rx: number, ry: number, lo: number, hi: number) {
		this.ellipse(cx, cy, rx, ry, (x, y) => {
			const u = (x + 0.5 - cx) / rx;
			const v = (y + 0.5 - cy) / ry;
			const n = Math.sqrt(Math.max(0, 1 - u * u - v * v));
			return tone(lo + (hi - lo) * Math.max(0, -0.5 * u - 0.6 * v + 0.62 * n), x, y);
		});
	}
	/** Draw art given as rows of characters, `key` mapping each to an index. */
	art(rows: string[], x: number, y: number, key: Record<string, number>, flip = false) {
		x = Math.round(x);
		y = Math.round(y);
		for (let j = 0; j < rows.length; j++) {
			const r = rows[j];
			for (let i = 0; i < r.length; i++) {
				const c = key[r[i]];
				if (c !== undefined) this.set(x + (flip ? r.length - 1 - i : i), y + j, c);
			}
		}
	}
	mask(m: Mask, x: number, y: number, p: Paint) {
		x = Math.round(x);
		y = Math.round(y);
		for (let j = 0; j < m.h; j++)
			for (let i = 0; i < m.w; i++)
				if (m.d[j * m.w + i]) this.set(x + i, y + j, typeof p === 'number' ? p : p(x + i, y + j));
	}
	blit(s: Pix, x: number, y: number) {
		x = Math.round(x);
		y = Math.round(y);
		for (let j = 0; j < s.h; j++)
			for (let i = 0; i < s.w; i++) {
				const c = s.d[j * s.w + i];
				if (c !== CLEAR) this.set(x + i, y + j, c);
			}
	}
	copy(s: Pix) {
		this.d.set(s.d);
	}
	/** Recolour every pixel in a box. */
	map(x: number, y: number, w: number, h: number, fn: (i: number, x: number, y: number) => number) {
		const x1 = Math.min(this.w, Math.round(x + w));
		const y1 = Math.min(this.h, Math.round(y + h));
		for (let j = Math.max(0, Math.round(y)); j < y1; j++)
			for (let i = Math.max(0, Math.round(x)); i < x1; i++) {
				const k = j * this.w + i;
				this.d[k] = fn(this.d[k], i, j);
			}
	}
	text(f: Font, s: string, x: number, y: number, p: Paint) {
		x = Math.round(x);
		y = Math.round(y);
		for (const ch of s) {
			const g = f.glyphs[ch];
			if (!g) {
				x += f.space;
				continue;
			}
			this.mask(g.m, x, y + g.top, p);
			x += g.m.w + f.gap;
		}
		return x;
	}
}

/* ---------------------------------------------------------------- fonts -- */

export interface Font {
	glyphs: Record<string, { top: number; m: Mask }>;
	gap: number;
	space: number;
	/** Rows from the top of a capital to the baseline. */
	cap: number;
}

const toMask = (rows: string[]): Mask => {
	const w = Math.max(...rows.map((r) => r.length));
	const d = new Uint8Array(w * rows.length);
	rows.forEach((r, j) => [...r].forEach((c, i) => (d[j * w + i] = c === '#' ? 1 : 0)));
	return { w, h: rows.length, d };
};

/** Small text face: 7-pixel capitals, 5-pixel x-height. "top:row/row/row". */
const SMALL: Record<string, string> = {
	a: '2:.##./...#/.###/#..#/.###',
	b: '0:#.../#.../###./#..#/#..#/#..#/###.',
	c: '2:.##/#../#../#../.##',
	d: '0:...#/...#/.###/#..#/#..#/#..#/.###',
	e: '2:.##./#..#/####/#.../.###',
	f: '0:.##/#../###/#../#../#../#..',
	g: '2:.###/#..#/#..#/#..#/.###/...#/.##.',
	h: '0:#.../#.../###./#..#/#..#/#..#/#..#',
	i: '0:#/./#/#/#/#/#',
	j: '0:.#/../.#/.#/.#/.#/.#/.#/#.',
	k: '0:#.../#.../#..#/#.#./##../#.#./#..#',
	l: '0:#./#./#./#./#./#./.#',
	m: '2:####./#.#.#/#.#.#/#.#.#/#.#.#',
	n: '2:###./#..#/#..#/#..#/#..#',
	o: '2:.##./#..#/#..#/#..#/.##.',
	p: '2:###./#..#/#..#/#..#/###./#.../#...',
	q: '2:.###/#..#/#..#/#..#/.###/...#/...#',
	r: '2:#.#/##./#../#../#..',
	s: '2:.###/#.../.##./...#/###.',
	t: '1:.#./###/.#./.#./.#./..#',
	u: '2:#..#/#..#/#..#/#..#/.###',
	v: '2:#...#/#...#/.#.#./.#.#./..#..',
	w: '2:#...#/#.#.#/#.#.#/#.#.#/.#.#.',
	x: '2:#...#/.#.#./..#../.#.#./#...#',
	y: '2:#..#/#..#/#..#/#..#/.###/...#/.##.',
	z: '2:####/...#/.##./#.../####',
	A: '0:.##./#..#/#..#/####/#..#/#..#/#..#',
	C: '0:.##./#..#/#.../#.../#.../#..#/.##.',
	F: '0:####/#.../#.../###./#.../#.../#...',
	G: '0:.##./#..#/#.../#.##/#..#/#..#/.##.',
	H: '0:#..#/#..#/#..#/####/#..#/#..#/#..#',
	I: '0:###/.#./.#./.#./.#./.#./###',
	S: '0:.###/#.../#.../.##./...#/...#/###.',
	T: '0:#####/..#../..#../..#../..#../..#../..#..',
	'2': '0:.##./#..#/...#/..#./.#../#.../####',
	'?': '0:.##./#..#/...#/..#./.#../..../.#..',
	'.': '6:#',
	',': '6:.#/#.',
	"'": '0:#/#',
	'[': '0:##/#./#./#./#./#./##',
	']': '0:##/.#/.#/.#/.#/.#/##'
};

export const small: Font = {
	gap: 1,
	space: 3,
	cap: 7,
	glyphs: Object.fromEntries(
		Object.entries(SMALL).map(([c, s]) => {
			const k = s.indexOf(':');
			return [c, { top: +s.slice(0, k), m: toMask(s.slice(k + 1).split('/')) }];
		})
	)
};

/** Display face for the greeting: only the letters of "Hi, I'm Faan." exist. */
const rep = (s: string, n: number) => Array<string>(n).fill(s);
const BIG: Record<string, [number, string[]]> = {
	H: [0, [...rep('###...###', 6), ...rep('#########', 2), ...rep('###...###', 6)]],
	i: [0, [...rep('###', 2), ...rep('...', 2), ...rep('###', 10)]],
	',': [11, ['###', '###', '###', '.##', '##.']],
	I: [0, rep('###', 14)],
	"'": [0, ['###', '###', '.##', '##.']],
	m: [4, ['############.', '#############', ...rep('###..###..###', 8)]],
	F: [0, [...rep('#########', 2), ...rep('###......', 4), ...rep('#######..', 2), ...rep('###......', 6)]],
	a: [4, ['.#######.', '#########', '......###', '......###', '.########', '#########', '###...###', '###...###', '#########', '.########']],
	n: [4, ['########.', '#########', ...rep('###...###', 8)]],
	'.': [11, rep('###', 3)]
};

export const big: Font = {
	gap: 2,
	space: 6,
	cap: 14,
	glyphs: Object.fromEntries(Object.entries(BIG).map(([c, [top, rows]]) => [c, { top, m: toMask(rows) }]))
};

export const width = (f: Font, s: string) => {
	let w = 0;
	for (const c of s) w += f.glyphs[c] ? f.glyphs[c].m.w + f.gap : f.space;
	return w;
};

/* ---------------------------------------------------------------- icons -- */

const icons = new Map<string, Mask>();

/** The homepage's SVG icons, sampled down to n x n one-bit pixels. */
export function icon(id: string, n: number): Mask {
	const key = `${id}${n}`;
	const hit = icons.get(key);
	if (hit) return hit;
	const S = 8;
	const c = document.createElement('canvas');
	c.width = c.height = n * S;
	const g = c.getContext('2d', { willReadFrequently: true })!;
	const def = ICONS[id];
	g.scale((n * S) / 24, (n * S) / 24);
	g.lineWidth = (24 / n) * 1.15;
	// At a dozen pixels the play triangle all but closes up, so YouTube gets a bigger one.
	const paths = id === 'youtube' ? ['M0 3h24v18H0zM8.6 6.6v10.8L18 12z'] : def.paths;
	for (const p of paths) {
		if (def.stroke) g.stroke(new Path2D(p));
		else g.fill(new Path2D(p), id === 'youtube' ? 'evenodd' : 'nonzero');
	}
	for (const r of def.rects ?? []) {
		const o = g.lineWidth / 2;
		if (def.stroke) g.strokeRect(1 + o, 4 + o, 22 - o * 2, 16 - o * 2);
		else g.fillRect(r.x, r.y, r.width, r.height);
	}
	const px = g.getImageData(0, 0, n * S, n * S).data;
	const d = new Uint8Array(n * n);
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) {
			let a = 0;
			for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) a += px[((y * S + j) * n * S + x * S + i) * 4 + 3];
			d[y * n + x] = a > 255 * S * S * 0.5 ? 1 : 0;
		}
	const m = { w: n, h: n, d };
	icons.set(key, m);
	return m;
}

/* --------------------------------------------------------------- screen -- */

/**
 * Puts a Pix on the stage: palette lookup, a soft halo around the brightest tones,
 * and optionally a GPU-drawn layer (red channel = index / 255) wherever it is CLEAR.
 */
export class PixelScreen {
	/** CSS pixels per scene pixel. */
	cell = 1;
	private tex: WebGLTexture;
	private p: Prog;

	constructor(
		private stage: Stage,
		private opt: { glow?: number; scan?: number } = {}
	) {
		const gl = stage.gl;
		this.tex = texture(gl);
		this.p = new Prog(
			gl,
			FULL_VS,
			PAL_GLSL +
				`
uniform highp usampler2D uIdx;
uniform sampler2D uUnder;
uniform float uHasUnder, uCell, uGlow, uScan;
out vec4 o;
int at(ivec2 c){
	c = clamp(c, ivec2(0), textureSize(uIdx, 0) - 1);
	uint i = texelFetch(uIdx, c, 0).r;
	if (i == 255u) return uHasUnder > .5 ? int(texelFetch(uUnder, c, 0).r * 255. + .5) : 0;
	return int(i);
}
void main(){
	vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
	vec2 q = px / uCell;
	ivec2 c = ivec2(q);
	vec3 col = tone(at(c), px, uCell);
	if (uGlow > 0.) {
		vec3 g = vec3(0.);
		for (int k = 1; k <= 14; k++) {
			float a = float(k) * 2.39996;
			float r = sqrt(float(k)) * 2.1;
			int i = at(ivec2(q + r * vec2(cos(a), sin(a))));
			if (i == 6 || i == 7 || i == 8 || i == 10) g += tone(i, px, uCell) * (1. - r / 9.);
		}
		col += g * uGlow / 14.;
	}
	if (uScan > 0.) col *= 1. - uScan * step(.66, fract(q.y));
	o = vec4(col, 1.);
}`
		);
	}

	/** Scene size for a given cell size. */
	fit(cell: number) {
		this.cell = cell;
		return [Math.ceil(this.stage.W / cell), Math.ceil(this.stage.H / cell)];
	}

	show(b: Pix, under: WebGLTexture | null = null) {
		const gl = this.stage.gl;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, b.w, b.h, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, b.d);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
		const p = this.p.use();
		this.stage.paletteUniforms(p);
		p.tex('uIdx', 0, this.tex).tex('uUnder', 1, under);
		p.f('uHasUnder', under ? 1 : 0)
			.f('uCell', this.cell * this.stage.d)
			.f('uGlow', this.opt.glow ?? 0)
			.f('uScan', this.opt.scan ?? 0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}
}
