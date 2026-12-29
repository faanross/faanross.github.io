import { noise, smooth } from '../stage.ts';

/**
 * One wind for the whole desert, from left to right: 0 is a lull, 1 a hard gust. Whatever
 * hangs, blows or trails asks here, a moment later the further right it stands, so a gust
 * can be seen crossing the scene.
 */
export function wind(t: number, x = 0) {
	const at = t - x * 0.006;
	return smooth(0.42, 0.86, noise(at * 0.11, 3)) * (0.72 + 0.28 * noise(at * 0.9, 9)) + 0.07 * noise(at * 0.5, 5);
}
