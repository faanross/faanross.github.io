<script lang="ts">
	import { page } from '$app/state';
	import { lost } from '$lib/worlds/lost';
	import Scene from '$lib/worlds/Scene.svelte';

	const def = $derived(lost(page.status));
</script>

<svelte:head>
	<title>{page.status} · Faan Rossouw</title>
</svelte:head>

<Scene {def} />
