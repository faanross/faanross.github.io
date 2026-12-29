<script lang="ts">
	import { deadChannel } from '$lib/worlds/dead-channel';
	import Scene from '$lib/worlds/Scene.svelte';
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
			.scene .world {
				display: flex;
				flex-wrap: wrap;
				align-content: center;
				gap: 1rem;
				padding: 24px;
				overflow: auto;
			}
			.scene canvas {
				display: none !important;
			}
			.scene .words,
			.scene a,
			.scene a span {
				position: static !important;
				width: auto !important;
				height: auto !important;
				clip-path: none !important;
				white-space: normal !important;
			}
			.scene .words {
				width: 100% !important;
			}
			.scene .words p {
				margin-top: 1em;
			}
			.scene a {
				color: #fcf660 !important;
				text-decoration: underline !important;
			}
		</style>
	</noscript>
</svelte:head>

<Scene def={deadChannel} />
