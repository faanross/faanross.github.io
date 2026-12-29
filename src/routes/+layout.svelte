<script lang="ts">
	import '$lib/styles/global.css';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { addCopyButtons } from '$lib/utils/addCopyButtons';

	let { children } = $props();

	// Runs on first mount and after every navigation; lesson code blocks get copy buttons.
	afterNavigate(() => {
		setTimeout(addCopyButtons, 100);
	});
</script>

<svelte:head>
	<link rel="preload" href="/fonts/GeistMono.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="icon" href="/favicon.ico?v=2" sizes="48x48" />
	<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=2" />
	<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png?v=2" />
	<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=2" />
	<!-- Phone browsers tint their bars with this; the scenes have their own night sky. -->
	<meta name="theme-color" content={page.route.id === '/' || page.error ? '#201533' : '#0e0e10'} />
</svelte:head>

{@render children()}
