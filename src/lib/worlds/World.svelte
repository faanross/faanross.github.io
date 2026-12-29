<script lang="ts">
	import { onMount } from 'svelte';
	import { BIO, HELLO, LINKS, NOTE } from './content.ts';
	import type { Palette } from './palettes.ts';
	import { Stage, type WorldDef } from './stage.ts';

	let { def, palette, wipeFrom }: { def: WorldDef; palette: Palette; wipeFrom?: [number, number] } = $props();

	let root: HTMLElement;
	let canvas: HTMLCanvasElement;
	const anchors: Record<string, HTMLElement> = {};
	let stage: Stage | undefined;
	let failed = $state(false);

	onMount(() => {
		let gone = false;
		const start = () => {
			if (gone) return;
			try {
				stage = new Stage(root, canvas, anchors, def, palette);
			} catch (e) {
				console.error(e);
				failed = true;
			}
		};
		// Phones take the graphics context away from pages in the background. Ask for it
		// back, and open the world again when it comes.
		const lost = (e: Event) => {
			e.preventDefault();
			stage?.destroy();
			stage = undefined;
		};
		canvas.addEventListener('webglcontextlost', lost);
		canvas.addEventListener('webglcontextrestored', start);
		// Glyph worlds rasterise the font once, so it has to be there first.
		document.fonts.load('16px "Geist Mono"').finally(start);
		return () => {
			gone = true;
			canvas.removeEventListener('webglcontextlost', lost);
			canvas.removeEventListener('webglcontextrestored', start);
			stage?.destroy();
		};
	});

	$effect(() => {
		const p = palette;
		stage?.setPalette(p, wipeFrom?.[0], wipeFrom?.[1]);
	});

	const plain = (s: { t: string }[]) => s.map((x) => x.t).join('');
	const copy = $derived(def.copy ?? { title: HELLO, lines: [plain(BIO), plain(NOTE)], links: LINKS });
</script>

<div class="world" class:failed bind:this={root}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	<!-- The words are drawn into the scene; this copy is for screen readers and search. -->
	<div class="words">
		<h1>{copy.title}</h1>
		{#each copy.lines as line (line)}<p>{line}</p>{/each}
	</div>
	{#each [...copy.links, ...(def.extra ?? [])] as l (l.id)}
		<a
			bind:this={anchors[l.id]}
			href={l.href}
			target={/^https/.test(l.href) ? '_blank' : undefined}
			rel={/^https/.test(l.href) ? 'noopener noreferrer' : undefined}
			title={l.label}
			draggable="false"><span>{l.label}</span></a
		>
	{/each}
</div>

<style>
	.world {
		position: absolute;
		inset: 0;
		overflow: hidden;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
	}

	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
	}

	a {
		position: absolute;
		top: 0;
		left: 0;
		width: 0;
		height: 0;
		color: transparent;
		text-decoration: none;
		-webkit-tap-highlight-color: transparent;
	}

	a:focus-visible {
		outline: 2px dashed var(--p7, #fff);
		outline-offset: 3px;
	}

	a span,
	.words {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* No WebGL2: a plain page with the same words and links. */
	.failed {
		display: flex;
		flex-wrap: wrap;
		align-content: center;
		gap: 1rem;
		padding: 24px;
		color: var(--p7, #fff);
		background: var(--p0, #000);
	}
	.failed canvas {
		display: none;
	}
	.failed .words {
		position: static;
		width: 100%;
		height: auto;
		clip-path: none;
		white-space: normal;
	}
	.failed .words p {
		margin-top: 1em;
	}
	.failed a {
		position: static;
		width: auto;
		height: auto;
		color: var(--p6, #fff);
		text-decoration: underline;
	}
	.failed a span {
		position: static;
		clip-path: none;
	}
</style>
