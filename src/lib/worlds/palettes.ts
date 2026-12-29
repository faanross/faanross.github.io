/**
 * Every world draws in palette indices, never in colours. 0 to 7 run from the darkest
 * tone to the lightest; 8 to 11 are accents. Swapping the palette is therefore a
 * lookup, and nothing in a world needs to know which one is on.
 *
 * A palette has 8 colours, or 12. In an 8-colour palette the accents fall back to
 * tones of the ramp, so it stays strictly 8.
 */
export interface Palette {
	id: string;
	name: string;
	/** Dark to light, then optionally: hot, hot dark, warm, warm dark. */
	hex: string[];
}

/** Accent indices. */
export const HOT = 8;
export const HOT_DARK = 9;
export const WARM = 10;
export const WARM_DARK = 11;
const FALLBACK = [5, 3, 6, 4];

const p = (id: string, name: string, hex: string): Palette => ({ id, name, hex: hex.split(' ').map((h) => '#' + h) });

/** Faan's two, offered in every world. */
export const SHARED: Palette[] = [
	p('ooze', 'Toxic Ooze', '0e0314 281039 2c4273 407292 56a3b2 6dd4c3 95ffcf d5ffcc'),
	p('citrink', 'Citrink', '201533 252446 254d70 166e7a 52c33f b2d942 fcf660 ffffff')
];

/** Two more per world, picked for that scene. */
export const OWN: Record<string, Palette[]> = {
	'rain-district': [
		p('midnight', 'Midnight Arcade', '05060f 0d1240 1a2680 2b4bd0 3f8cf0 6fd0f5 b9f0f5 ffffff ff3d52 8c1238 ffc23d b85a1c'),
		p('sodium', 'Sodium Vapor', '120a14 2e1626 5a2434 96402f d26a2e f0a040 fbd588 fff6dc 3fd0c0 1b5f70 ff5f7a 9c2550')
	],
	'flight-deck': [
		p('amber', 'Long Haul Amber', '0c0906 1f160e 3a2a1a 664425 a66a2a e09a35 fcd06a fff3cf ff5a36 7d2217 7fd6a0 2f6b52'),
		p('mission', 'Mission Control', '0a0d14 1a2230 324257 56708a 8ba3b0 c3cfc8 ecebd8 fffdf2 ff4a3d 8a1f2b ffc845 b3762a')
	],
	'dead-channel': [
		p('dusk', 'Magenta Dusk', '10051f 2a0d45 571668 94247c d94a7e ff8a7a ffc98f fff3c9 7dff8a 1f8a5c ffe04d c97a2a'),
		p('redplanet', 'Red Planet', '14070a 38101a 6b1f22 a63d2a d9703a f0a85c f7d79a fffbe6 4fd8e0 1f6478 b8f06a 4f8a3a')
	],
	'ring-station': [
		p('orbit', 'Cold Orbit', '04060c 0e1626 1d2e4a 365379 6485a8 9db8cc d3e2e8 ffffff ff6a3d 7a2c22 ffd45c a3762a'),
		p('phosphor', 'Amber Phosphor', '0a0500 241200 4a2600 7a4300 b56a00 f09a10 ffc24d ffe9b0')
	],
	'load-simulation': [
		p('grid', 'Grid Blue', '020611 061a33 0a3a66 0f6aa6 19a5df 5fd7ff b5f3ff ffffff ff7a1a 7a2f06 ffd23d a86a08'),
		p('redeye', 'Red Goggles', '0a0002 2a0008 540010 8a0018 c4141f ff3b30 ff8a70 ffe0d0')
	]
};

export const palettesFor = (world: string): Palette[] => [...SHARED, ...(OWN[world] ?? [])];

/** Flat 0..1 RGB triples for a `vec3[12]` uniform. */
export function rgb(pal: Palette): Float32Array {
	const out = new Float32Array(36);
	for (let i = 0; i < 12; i++) {
		const n = parseInt((pal.hex[i] ?? pal.hex[FALLBACK[i - 8]]).slice(1), 16);
		out[i * 3] = (n >> 16) / 255;
		out[i * 3 + 1] = ((n >> 8) & 255) / 255;
		out[i * 3 + 2] = (n & 255) / 255;
	}
	return out;
}
