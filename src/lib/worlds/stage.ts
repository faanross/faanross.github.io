import type { Link } from './content.ts';
import { rgb, type Palette } from './palettes.ts';

/** One concept: draws itself into the stage's WebGL canvas, every frame. */
export interface World {
	/** Called once before the first frame and after every size change. */
	resize(): void;
	frame(): void;
	/** A press on the world itself (never on a link), in CSS pixels; `spot` is the toy under it. */
	press?(x: number, y: number, spot: string | null): void;
	drag?(dx: number, dy: number): void;
}

export interface WorldDef {
	id: string;
	name: string;
	/** What it is, for the showcase bar. */
	kind: string;
	/** Things in the scene that react when clicked. */
	toys: string[];
	/**
	 * Pixel worlds render at 1 and let the browser upscale; glyphs and lines want 2.
	 * A world may also decide by the size of the screen.
	 */
	maxDpr: number | ((W: number, H: number) => number);
	/** Words and links of its own, instead of the homepage's. */
	copy?: { title: string; lines: string[]; links: Link[] };
	/** Second places a link appears in this world, under ids of their own. */
	extra?: Link[];
	create(stage: Stage): World;
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * Owns the canvas, the clock, the pointer, the palette and the positions of the
 * real <a> elements that sit on top of whatever the world draws for them.
 */
export class Stage {
	readonly gl: WebGL2RenderingContext;
	/** Size in CSS pixels. */
	W = 0;
	H = 0;
	/** Canvas pixels per CSS pixel. */
	d = 1;
	/** Seconds since the world opened. Barely advances under reduced motion. */
	t = 0;
	dt = 0;
	/** Wall clock, for feedback that must run even when the world is still. */
	now = 0;
	pointer = { x: 0, y: 0, down: false, moved: -99 };
	/** Link under the pointer or focused. */
	hover: string | null = null;
	/** Toy under the pointer. */
	over: string | null = null;
	/** 0..1 while the world fades up from black. */
	reveal = 0;
	readonly still: boolean;

	private palA: Float32Array;
	private palB: Float32Array;
	private wipe = 1;
	private wipeFrom = [0, 0];
	private world: World;
	private raf = 0;
	private last = 0;
	private rects = new Map<string, Rect>();
	private spots = new Map<string, Rect>();
	private ro: ResizeObserver;
	private off: Array<() => void> = [];
	private dragged = false;

	constructor(
		private root: HTMLElement,
		private canvas: HTMLCanvasElement,
		private anchors: Record<string, HTMLElement>,
		private def: WorldDef,
		palette: Palette
	) {
		const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false });
		if (!gl) throw new Error('WebGL2 is not available');
		this.gl = gl;
		this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		this.palA = this.palB = rgb(palette);
		if (this.still) {
			// A settled moment, not the empty first frame.
			this.t = 14;
			this.reveal = 1;
		}
		this.measure();
		this.world = def.create(this);
		this.world.resize();

		this.ro = new ResizeObserver(() => {
			if (this.measure()) this.world.resize();
		});
		this.ro.observe(root);
		this.listen();
		this.raf = requestAnimationFrame(this.tick);
	}

	/** Place the real link over whatever was drawn for it (CSS pixels). */
	place(id: string, x: number, y: number, w: number, h: number) {
		const el = this.anchors[id];
		if (!el) return;
		// A comfortable target, however small the drawing.
		const px = Math.max(0, (32 - w) / 2);
		const py = Math.max(0, (28 - h) / 2);
		x = Math.round(x - px);
		y = Math.round(y - py);
		w = Math.round(w + px * 2);
		h = Math.round(h + py * 2);
		const r = this.rects.get(id);
		if (r && r.x === x && r.y === y && r.w === w && r.h === h) return;
		this.rects.set(id, { x, y, w, h });
		el.style.transform = `translate(${x}px, ${y}px)`;
		if (!r || r.w !== w) el.style.width = `${w}px`;
		if (!r || r.h !== h) el.style.height = `${h}px`;
	}

	/** Mark a region as a toy (CSS pixels). Later spots win over earlier ones. */
	spot(id: string, x: number, y: number, w: number, h: number) {
		this.spots.set(id, { x, y, w, h });
	}
	clearSpots() {
		this.spots.clear();
	}
	private spotAt(x: number, y: number) {
		let hit: string | null = null;
		for (const [id, r] of this.spots) if (x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h) hit = id;
		return hit;
	}

	/** Switch palette with a dithered wipe spreading from a point. */
	setPalette(pal: Palette, x = this.W / 2, y = this.H) {
		const next = rgb(pal);
		if (next.every((v, i) => v === this.palB[i])) return;
		this.palA = this.wipe > 0.5 ? this.palB : this.palA;
		this.palB = next;
		this.wipe = this.still ? 1 : 0;
		this.wipeFrom = [x, y];
	}

	/** Uniforms for the PAL_GLSL block. */
	paletteUniforms(p: Prog) {
		const gl = this.gl;
		gl.uniform3fv(p.loc('uPalA'), this.wipe >= 1 ? this.palB : this.palA);
		gl.uniform3fv(p.loc('uPalB'), this.palB);
		gl.uniform4f(p.loc('uWipe'), this.wipeFrom[0] * this.d, this.wipeFrom[1] * this.d, this.wipe, this.reveal);
		gl.uniform2f(p.loc('uRes'), this.canvas.width, this.canvas.height);
	}

	destroy() {
		cancelAnimationFrame(this.raf);
		this.ro.disconnect();
		this.off.forEach((f) => f());
		this.gl.getExtension('WEBGL_lose_context')?.loseContext();
	}

	private measure(): boolean {
		const W = this.root.clientWidth;
		const H = this.root.clientHeight;
		const cap = this.def.maxDpr;
		const d = Math.min(devicePixelRatio || 1, typeof cap === 'number' ? cap : cap(W, H));
		if (!W || !H || (W === this.W && H === this.H && d === this.d)) return false;
		this.W = W;
		this.H = H;
		this.d = d;
		this.canvas.width = Math.round(W * d);
		this.canvas.height = Math.round(H * d);
		return true;
	}

	private tick = (ms: number) => {
		this.raf = requestAnimationFrame(this.tick);
		const now = ms / 1000;
		const real = Math.min(0.05, this.last ? now - this.last : 0.016);
		// Reduced motion: hold the scene, refresh a few times a second for hover and palette.
		if (this.still && now - this.last < 0.12) return;
		this.last = now;
		this.step(real);
	};

	private step(real: number) {
		this.now += real;
		this.dt = this.still ? 0 : real;
		this.t += this.dt;
		this.reveal = Math.min(1, this.reveal + real / 1.1);
		this.wipe = Math.min(1, this.wipe + real / 0.9);
		const p = this.pointer;
		this.over = this.hover || p.moved < 0 ? null : this.spotAt(p.x, p.y);
		const cursor = this.over ? 'pointer' : 'default';
		if (this.root.style.cursor !== cursor) this.root.style.cursor = cursor;
		this.world.frame();
	}

	private listen() {
		const on = <K extends keyof HTMLElementEventMap>(
			el: HTMLElement,
			ev: K,
			fn: (e: HTMLElementEventMap[K]) => void
		) => {
			el.addEventListener(ev, fn);
			this.off.push(() => el.removeEventListener(ev, fn));
		};
		const at = (e: PointerEvent) => {
			const r = this.root.getBoundingClientRect();
			return [e.clientX - r.left, e.clientY - r.top];
		};
		on(this.root, 'pointermove', (e) => {
			const [x, y] = at(e);
			const p = this.pointer;
			if (p.down) {
				const dx = x - p.x;
				const dy = y - p.y;
				if (Math.abs(dx) + Math.abs(dy) > 0) this.world.drag?.(dx, dy);
				if (Math.abs(dx) + Math.abs(dy) > 2) this.dragged = true;
			}
			p.x = x;
			p.y = y;
			p.moved = this.now;
		});
		on(this.root, 'pointerdown', (e) => {
			if ((e.target as HTMLElement).closest('a')) return;
			const [x, y] = at(e);
			Object.assign(this.pointer, { x, y, down: true, moved: this.now });
			this.dragged = false;
		});
		const up = (e: PointerEvent) => {
			if (this.pointer.down && !this.dragged && e.type === 'pointerup') {
				const { x, y } = this.pointer;
				this.world.press?.(x, y, this.spotAt(x, y));
			}
			this.pointer.down = false;
		};
		on(this.root, 'pointerup', up);
		on(this.root, 'pointercancel', up);
		on(this.root, 'pointerleave', up);
		for (const [id, el] of Object.entries(this.anchors)) {
			const enter = () => (this.hover = id);
			const leave = () => this.hover === id && (this.hover = null);
			on(el, 'pointerenter', enter);
			on(el, 'pointerleave', leave);
			on(el, 'focus', enter);
			on(el, 'blur', leave);
		}
	}
}

/* ------------------------------------------------------------------ GL -- */

export class Prog {
	readonly p: WebGLProgram;
	private locs = new Map<string, WebGLUniformLocation | null>();

	constructor(
		private gl: WebGL2RenderingContext,
		vs: string,
		fs: string
	) {
		const mk = (type: number, src: string) => {
			const s = gl.createShader(type)!;
			gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + src);
			gl.compileShader(s);
			if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
				throw new Error(gl.getShaderInfoLog(s) ?? 'shader error');
			return s;
		};
		this.p = gl.createProgram()!;
		gl.attachShader(this.p, mk(gl.VERTEX_SHADER, vs));
		gl.attachShader(this.p, mk(gl.FRAGMENT_SHADER, fs));
		gl.linkProgram(this.p);
		if (!gl.getProgramParameter(this.p, gl.LINK_STATUS) && !gl.isContextLost())
			throw new Error(gl.getProgramInfoLog(this.p) ?? 'link error');
	}

	loc(name: string) {
		if (!this.locs.has(name)) this.locs.set(name, this.gl.getUniformLocation(this.p, name));
		return this.locs.get(name)!;
	}
	use() {
		this.gl.useProgram(this.p);
		return this;
	}
	f(name: string, ...v: number[]) {
		const l = this.loc(name);
		if (v.length === 1) this.gl.uniform1f(l, v[0]);
		else if (v.length === 2) this.gl.uniform2f(l, v[0], v[1]);
		else if (v.length === 3) this.gl.uniform3f(l, v[0], v[1], v[2]);
		else this.gl.uniform4f(l, v[0], v[1], v[2], v[3]);
		return this;
	}
	i(name: string, v: number) {
		this.gl.uniform1i(this.loc(name), v);
		return this;
	}
	tex(name: string, unit: number, t: WebGLTexture | null) {
		this.gl.activeTexture(this.gl.TEXTURE0 + unit);
		this.gl.bindTexture(this.gl.TEXTURE_2D, t);
		return this.i(name, unit);
	}
}

/** Full-screen triangle; pair with `gl.drawArrays(gl.TRIANGLES, 0, 3)` and no attributes. */
export const FULL_VS = `void main(){
	vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
	gl_Position = vec4(p, 0., 1.);
}`;

export const DITHER_GLSL = `
float bayer2(vec2 a){ a = mod(floor(a), 2.); return fract(a.x * .5 + a.y * a.y * .75); }
float bayer4(vec2 a){ return bayer2(.5 * a) * .25 + bayer2(a); }
float bayer8(vec2 a){ return bayer4(.5 * a) * .25 + bayer2(a); }
float hash1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

/**
 * Palette lookup shared by every final pass. `tone(i, px, cell)` returns the colour of
 * index i at a canvas pixel, handling the palette wipe and the fade-up on open.
 */
export const PAL_GLSL =
	DITHER_GLSL +
	`
uniform vec3 uPalA[12];
uniform vec3 uPalB[12];
uniform vec4 uWipe;
uniform vec2 uRes;
bool wiped(vec2 px, float cell){
	float d = distance(px, uWipe.xy) / length(uRes);
	return (uWipe.z * 1.35 - d) / .22 > bayer8(px / cell);
}
vec3 tone(int i, vec2 px, float cell){
	/* Accents (8 and up) cannot fade through the ramp; they dither in. */
	int k = i > 7 ? (bayer8(px / cell) < uWipe.w ? min(i, 11) : 0)
	              : clamp(int(float(i) * uWipe.w + bayer8(px / cell)), 0, 7);
	return wiped(px, cell) ? uPalB[k] : uPalA[k];
}
/* Same, but gliding between neighbouring tones. */
vec3 glide(float v, vec2 px, float cell){
	v = clamp(v * uWipe.w, 0., 6.999);
	int k = int(v);
	float f = fract(v);
	return wiped(px, cell) ? mix(uPalB[k], uPalB[k + 1], f) : mix(uPalA[k], uPalA[k + 1], f);
}
`;

export function texture(gl: WebGL2RenderingContext, filter: number = gl.NEAREST) {
	const t = gl.createTexture()!;
	gl.bindTexture(gl.TEXTURE_2D, t);
	for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
	for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
	return t;
}

/** An RGBA8 texture you can draw into, optionally with depth. */
export class Target {
	readonly tex: WebGLTexture;
	readonly fb: WebGLFramebuffer;
	private rb: WebGLRenderbuffer | null = null;
	w = 0;
	h = 0;

	constructor(
		private gl: WebGL2RenderingContext,
		filter: number = gl.NEAREST,
		depth = false
	) {
		this.tex = texture(gl, filter);
		this.fb = gl.createFramebuffer()!;
		if (depth) this.rb = gl.createRenderbuffer();
	}

	size(w: number, h: number) {
		const gl = this.gl;
		this.w = w;
		this.h = h;
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
		if (this.rb) {
			gl.bindRenderbuffer(gl.RENDERBUFFER, this.rb);
			gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rb);
		}
		gl.viewport(0, 0, w, h);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
	}

	bind() {
		this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.fb);
		this.gl.viewport(0, 0, this.w, this.h);
	}
}

/* ---------------------------------------------------------------- maths -- */

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, v: number) => {
	const k = clamp((v - a) / (b - a), 0, 1);
	return k * k * (3 - 2 * k);
};
/** Frame-rate independent easing factor. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Repeatable random numbers. */
export function rng(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let k = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		k = (k + Math.imul(k ^ (k >>> 7), 61 | k)) ^ k;
		return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
	};
}

export function hash(x: number, y = 0) {
	let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, 0..1. */
export function noise(x: number, y = 0) {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	let fx = x - xi;
	let fy = y - yi;
	fx = fx * fx * (3 - 2 * fx);
	fy = fy * fy * (3 - 2 * fy);
	const a = hash(xi, yi);
	const b = hash(xi + 1, yi);
	const c = hash(xi, yi + 1);
	const d = hash(xi + 1, yi + 1);
	return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}
