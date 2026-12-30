# faanross-svelte

Personal site for faanross.com, built with SvelteKit (static adapter, deployed to
GitHub Pages on every push to `main`).

The site is intentionally tiny: one landing page that points to aionsec.ai, plus the
archive for the AntiSyphon course "Building a C2 Framework in Go", which paid students
still reach at `/courses/course01`. Do not remove or rename that route while the course
is still in AntiSyphon's catalogue.

## Structure

| Path | Purpose |
|------|---------|
| `src/routes/+page.svelte` | Landing page: the "Dead channel" scene (bio on the billboard, socials on the TVs) |
| `src/lib/worlds/Scene.svelte`, `World.svelte` | A scene as a whole page; canvas, the real links on top, plain-text fallback |
| `src/lib/worlds/content.ts` | Every word and link on the homepage and the error page |
| `src/lib/worlds/dead-channel.ts`, `src/lib/worlds/dead/` | The scene itself |
| `src/lib/worlds/lost.ts` | The 404 scene: the saucer has taken the page |
| `src/lib/worlds/stage.ts`, `pixels.ts`, `palettes.ts` | Clock, pointer, links, pixel canvas, WebGL output, palettes |
| `src/routes/+error.svelte` | 404/error page (old URLs land here), same desert as the homepage |
| `src/routes/courses/course01/+page.svelte` | Course archive index (table of contents) |
| `src/routes/courses/course01/*/+page.md` | Lessons (mdsvex, `layout: course01` in frontmatter) |
| `src/lib/layouts/course01.svelte` | Lesson layout: breadcrumbs, prose and code styling |
| `src/lib/components/EyeField.svelte` | Full-screen canvas of ASCII eyes (no page uses it now) |
| `src/lib/eyes/field.ts` | The eye engine (layout, gaze, blinks, click wave) |
| `src/lib/components/ScrollProgress.svelte` | Section dots on lesson pages |
| `src/lib/utils/addCopyButtons.ts` | Adds copy buttons to every `<pre>` |
| `src/lib/styles/global.css` | Tokens, Geist Mono `@font-face`, base styles |

## The homepage scene

- "Dead channel" in the Citrink palette: a night desert with a broken billboard, a saucer,
  a reaper and six buried TVs. Drawn pixel by pixel into an indexed `Pix` buffer (tones 0-7
  dark to light, 8-11 accents) and coloured in one WebGL2 pass (`PixelScreen`).
- The words are drawn into the scene; `World.svelte` keeps a screen-reader copy and places the
  real `<a>` elements over the drawing with `stage.place(id, ...)`. Change text or links only
  in `content.ts`. Without WebGL2 or JavaScript the same words and links show as plain text.
- `dead/` modules: `billboard`, `type` (lettering), `craft` (saucer), `pilot` (the six-eyed
  alien), `cargo` (things the beam lifts), `scavenger` (the reaper), `hood` (his hood), `buggies` (three dune
  buggies and the `Garage` that sends them), `mouse` (the jerboa), `desert` (sky, ruins and
  dunes, shared with the 404), `sky`, `ground`, `channels` (which set is tuned to what),
  `shows` (what is on), `wind`.
- Every TV has two halves: the glass is the link, the strip of controls beside it is a toy
  (`tv0`..`tv5`) that changes the channel. A show runs twice round and drifts back to the icon;
  a second press goes back at once. Now and then a set wanders off by itself.
- Shows are drawn on a 46x36 card (`Tube`, origin in the middle) and cropped by each tube: keep
  what matters within 15 across and 11 up and down. Digits only, never words.
- One buggy is parked out there. Press it: it starts, revs and leaves to the left; about ten
  seconds later a different one arrives from the right and parks on the same spot.
- The reaper walks nearly all the time, in profile: side on there is no opening to look into,
  only the edge of the brim and a little bone past it. Now and then he stops, looks over his
  shoulder and then at the visitor: only then is the skull seen.
- His hood (`hood.ts`) is cloth, not a picture: points with a side and a front position, filled
  in every frame, with a long tip that trails and flaps. Keep it slim, no wider than the robe.
- The saucer never tilts. It moves in whole pixels, as one piece: a small tilt can only be drawn
  as steps, and those run along the hull as vertical lines. Everything under it is drawn as
  seen from below (`FLAT` in `craft.ts`), so the hatch belongs in the middle of the underside.
- The TV cases lean by whole columns; what is on them does not. The picture and the controls
  are drawn level on a second sheet that shows through the case (`BODY`, `GLASS`, `PANEL`).
- Pointing at a TV's screen always shows its icon, full size. A show somebody asked for waits
  meanwhile, and carries on when they move away.
- Nothing pops: anything that changes state gets frames in between (the reaper folds up as the
  tarp comes over; things leaving or entering the sand push up a `heap` and sink slowly).
- A press on the sand lifts something; a press on the sky only moves the saucer. When nobody
  presses for a while the alien leans out.
- Phones get their own, emptier composition (`spare` in `dead-channel.ts`): no buggies,
  no radio mast. Check upright, sideways and desktop after any change.
- Respects `prefers-reduced-motion` (a settled, still scene).
- Never put new copy in the scene that is not in `content.ts`.

## The eye field

The previous design of the homepage and the error page. No page uses it now; kept for reuse.

- `<EyeField />` renders behind the page. Mark text blocks with `data-eye-avoid`: the
  big eye keeps clear of them; every other eye may sit behind them, dimmed to ~20%
  inside a soft invisible frame (`dimRects`/`dimAlpha` on the scene).
- The default cast is `HOME_CAST` in `src/lib/eyes/field.ts` (design ids from the
  catalogue in `src/lib/eyes/designs.ts`; `'C02:aion'` pins a palette). The big eye has a fixed anchor; the others
  are randomised per load and keep their places on resize.
- `visible={false}` keeps the eyes hidden; flipping it to true fades them in, big
  eye first, the rest staggered.
- A press anywhere (except links/buttons) calls `poke(x, y)`: an ASCII ping expands from
  the point and each eye turns toward it as the wave reaches it. Eyes close to the point
  flinch (blink).
- Eye kinds: `sigil` (the large AIONSEC eye with ring and dial), `owl`, `serpent` (slit
  pupil), `hooded`, `goat` (bar pupil), `almond`, plus tiny glyph eyes like `(o)` that
  often come in pairs. Recipes live in `variantSpec()` and `layout()`.
- Glyphs are blitted from per-size/per-colour sprite atlases (much cheaper than
  `fillText`); a full desktop frame is ~2.5k glyphs at ~2 ms.
- Respects `prefers-reduced-motion` (static eyes; a click still turns them).

## Style

- Dark only. Colours are CSS variables in `global.css`: `--bg`, `--fg`, `--fg-dim`,
  `--fg-faint`, `--line`, `--purple` (#bd93f9), `--yellow` (#f1fa8c).
- Everything except the two scenes (their own pixel lettering and the Citrink palette) is set
  in Geist Mono (self-hosted in `static/fonts`, OFL licence alongside).
- Svelte 5 runes, TypeScript, no Tailwind.
