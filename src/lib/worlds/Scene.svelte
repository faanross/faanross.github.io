<script lang="ts">
	import { palettesFor } from './palettes.ts';
	import type { WorldDef } from './stage.ts';
	import World from './World.svelte';

	/** A world as a whole page, in the site's palette. */
	let { def }: { def: WorldDef } = $props();

	const palette = palettesFor('dead-channel').find((p) => p.id === 'citrink')!;
</script>

<main class="scene" style={palette.hex.map((h, i) => `--p${i}:${h}`).join(';')}>
	{#key def}
		<World {def} {palette} />
	{/key}
</main>

<style>
	.scene {
		position: fixed;
		inset: 0;
		background: var(--p0);
		color: var(--p7);
	}

	/* Whatever the browser shows around the scene (notch, overscroll) matches the sky. */
	:global(html:has(.scene)),
	:global(html:has(.scene) body) {
		background: #201533;
	}
</style>
