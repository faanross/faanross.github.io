<script lang="ts">
	import { deadChannel } from '$lib/worlds/dead-channel';
	import { palettesFor } from '$lib/worlds/palettes';
	import World from '$lib/worlds/World.svelte';

	const palette = palettesFor(deadChannel.id).find((p) => p.id === 'citrink')!;
</script>

<svelte:head>
	<title>Faan Rossouw</title>
	<meta
		name="description"
		content="Faan Rossouw, founder of aionsec.ai, where he teaches defenders to master agents."
	/>
	<meta property="og:title" content="Faan Rossouw" />
	<meta property="og:description" content="Founder of aionsec.ai, teaching defenders to master agents." />
	<meta property="og:url" content="https://www.faanross.com/" />
	<!-- The scene needs JavaScript; without it the same words and links show as plain text. -->
	<noscript>
		<style>
			.home .world {
				display: flex;
				flex-wrap: wrap;
				align-content: center;
				gap: 1rem;
				padding: 24px;
				overflow: auto;
			}
			.home canvas {
				display: none !important;
			}
			.home .words,
			.home a,
			.home a span {
				position: static !important;
				width: auto !important;
				height: auto !important;
				clip-path: none !important;
				white-space: normal !important;
			}
			.home .words {
				width: 100% !important;
			}
			.home .words p {
				margin-top: 1em;
			}
			.home a {
				color: #fcf660 !important;
				text-decoration: underline !important;
			}
		</style>
	</noscript>
</svelte:head>

<main class="home" style={palette.hex.map((h, i) => `--p${i}:${h}`).join(';')}>
	<World def={deadChannel} {palette} />
</main>

<style>
	.home {
		position: fixed;
		inset: 0;
		background: var(--p0);
		color: var(--p7);
	}

	/* Whatever the browser shows around the scene (notch, overscroll) matches the sky. */
	:global(html:has(.home)),
	:global(html:has(.home) body) {
		background: #201533;
	}
</style>
