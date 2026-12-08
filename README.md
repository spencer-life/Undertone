# Undertone

A static ambient audio PWA with stereo FLAC music, live binaural beats, and generative scenes. Build the styles and GPU scenes before serving the app. The release runs over HTTPS or localhost without external fonts, runtime packages, streaming services, accounts, or API keys. Recorded tracks download on demand. Live ambient compositions play directly on the device.

## Run and verify

```sh
pnpm dev
# Vite development server at http://127.0.0.1:4178
# Or serve compiled assets with the QA preview:
pnpm preview
# Open http://localhost:4178
# Or: pnpm preview --port 4192
pnpm run check
pnpm test
```

Both local development commands disable new service-worker registration. The QA preview sends `Cache-Control: no-store`. Use a fresh port if a previous production preview already controls the origin; production files retain their normal offline behavior.

Open `/tests/audio-browser.html` from a fresh origin (for example
`http://127.0.0.1:4178/tests/audio-browser.html`) and press **Run audio checks**.
This renders the actual Web Audio graph using OfflineAudioContext, measuring the
full mix and validating left/right carrier separation and speaker modulation.
It does not emit sound. Tests are developer files and are excluded from the
release ZIP. A service-worker-controlled origin deliberately routes navigation
to the cached app shell, so use the fresh origin for this harness.

## Source and baseline

The starting source was `/home/mlpc/Downloads/undertone-netlify-final.zip`,
whose `index.html` SHA-256 was
`334a3bc5db9366e455fe7a80ed15f75a8db39f09deff5e33bb1556049c274258`.
It matched the public production app on inspection, except for Netlify-injected
hosting metadata and its HUD script. The older `undertone-netlify-deploy.zip`
was also found; `undertone-netlify-v4.zip` was not found. No existing Undertone
Git checkout was found in the local development or Downloads directories.

Original September 2026 baseline: Netlify site `024413a7-613e-4a9c-9240-02ef9be77984`,
manual production deploy `6ab1192844f2652114e323b5`, published
2026-09-21T11:46:53Z. Source is now maintained in [spencer-life/Undertone](https://github.com/spencer-life/Undertone).
The original ZIP remains available for rollback.

## Structure

- `index.html`, `undertone.css`, `styles.css`, `layout.css`: accessible controls and integrated stage. Vite combines scoped Tailwind utilities with the existing stylesheet cascade.
- `app.js`: settings, saved mixes, playback, timer, TV navigation, PWA lifecycle.
- `visuals.js`: seeded Canvas scenes and nine dark palettes, including Noir.
- `audio.js`, `audio-worklet.js`: live tones, generated music, effects and continuous textures.
- `tracks.js`, `music-library.js`, `assets/music/`: lossless-source track playback and credits.
- `sw.js`: atomic versioned offline app shell.
- `manifest.webmanifest`, `icons/`, `_headers`: installation and Netlify metadata.

The old saved-mix IDs (`tides`, `dunes`, `orbit`, `rain`), theme IDs, storage key
and score IDs are preserved. `dunes` now selects Silk drift; saved settings do not
break. Old saved mixes without a music-source field retain Generated music. Existing mix levels remain intact; selecting a preset applies the
new music-forward balance.

## Listening

Choose **Focus**, **Steady focus**, **Relaxed focus**, **Wind down**, **Slow drift**, or **Ambient only** right on the player. New listeners start with **Relaxed focus** and **Velvet room**, a live composition that plays without a recording download. Audio starts only when you press Play. Change the soundtrack beside the intention chooser; switching intentions keeps your soundtrack. For deeper controls, including volume and auto mix, open **Settings → Sound**. Changing the beat frequency or switching the beat layer on or off shows **Custom** when the result differs from the selected preset.

These are listening defaults, not scientifically optimized doses. **Focus** adds a 40 Hz beat (340 Hz carrier and light white noise); **Steady focus** uses 16 Hz (340 Hz carrier and light pink noise); **Relaxed focus** uses 10 Hz (250 Hz carrier); **Wind down** uses a softer 6 Hz beat (250 Hz carrier); **Slow drift** uses 3 Hz (250 Hz carrier), a quieter beat and soft ocean; **Ambient only** leaves music and textures on but turns the beat layer off. The distinct 40 Hz bass tone starts off. The [40 Hz attention experiment](https://doi.org/10.1038/s41598-025-88517-z), [16 Hz attention study](https://pubmed.ncbi.nlm.nih.gov/33978805/), [3 Hz sleep-stage study](https://pubmed.ncbi.nlm.nih.gov/30319382/) and [systematic review](https://doi.org/10.1371/journal.pone.0286023) do not establish ideal settings or guaranteed focus or sleep effects.

Wind down and Slow drift start with a 30-minute fade-out timer, 20% scene brightness, and screen wake lock off. Adjust the timer, brightness, black screen, or keep-awake setting in **Settings → Sound → Bedtime setup**. Undertone remembers those choices for the next bedtime session and restores your previous screen and timer settings when you switch to a daytime intention.

Other modes start at 25 minutes for new listeners and keep your chosen daytime duration. The dock shows the remaining listening time, which pauses with playback. In **Settings → Timer**, choose a duration, enter custom minutes, or select **Off** for no countdown. These are suggested session lengths, not minimum or maximum listening times. A [30-minute pre-bed study](https://pubmed.ncbi.nlm.nih.gov/31433343/) found minimal added effects; there is no established ideal duration.

Open **Settings → Sound → Music → Soundtrack** to choose a recording or a live ambient composition. The six recordings include the rhythmic synth loop **Lights** and the softer, spacious **Moongate**. Recordings support automatic crossfades. Live compositions range from felt keys and plucked strings to coastal swells and low drones. In the same Sound panel, Beats changes the listening mode and beat frequency, and Output controls the listening route and volume. Scene settings group scene choices, New view, and the color palette.

In the immersive player, the controls fade after 6.5 seconds of mouse inactivity during playback. Moving the mouse reveals them. On a touchscreen, tap the scene or the compact Playing control to bring back the dock.

## Deployment and updates

Run `pnpm install --frozen-lockfile` and `pnpm build` to compile styles, rebuild Energy Orbit and Event Horizon, and assemble `dist/`. On the first build, the build host needs access to OpenGameArt to download Lights and Moongate unless their verified FLACs are already in `assets/music/`. Subsequent builds reuse those files. The release serves all six recordings from its own origin. Commit the rebuilt `vendor/energy-orbit.js` alongside changes to its inputs. Event Horizon is generated during preview, test, and release builds. The explicit runtime allowlist includes the lossless music, credits, icons and vendor license, and excludes developer tests and handoffs.

The live player is [undertone-dusky.vercel.app](https://undertone-dusky.vercel.app). Vercel builds `main` with `pnpm build` and serves `dist/`. Check the production alias’s Git SHA before comparing it with a checkout. The repository also retains its Netlify build configuration. See [CI](docs/ci.md).

When changing runtime files, increment `CACHE` in `sw.js`. New service workers
wait for existing tabs to close so a playing session is not replaced midway.
Offline assets use one coherent cached version; activation deletes only old
`undertone-v` app-shell caches and preserves the separate music cache. The first online load must finish before offline use.

## Design and sound evidence

See [design decisions](docs/design-decisions.md), [audio research](docs/audio-research.md), [lossless music integration](docs/music-library.md),
and [verification](docs/verification.md). React Bits was read as a motion and
lighting reference. The default renderer is original Canvas code; Energy Orbit bundles vgpu under its MIT license.

Physical phone/TV, Bluetooth, device DAC, and headphones affect the listening
experience. Browser/OS background suspension remains outside the app's control;
this app does not promise dependable locked-screen playback. The supplied
SoundCloud reference was identified from metadata, not audibly evaluated.

## Agent controls

`webmcp.js` progressively enhances supporting browsers with same-origin tools
for reading current settings and changing scenes, sound levels, presets, and
music. They use the same application state transitions as the visible controls.
Unsupported browsers keep the normal UI. No arbitrary URLs, code execution,
file access, saved history, or external publication tools are exposed.

## Energy Orbit

Energy Orbit layers an etched, slowly tilting ring over magnetic field lines
that flow to the edges of the viewport. Bass swells expand the field, mids
bend the winding, and higher notes catch the rim. WebGPU runs on supported
browsers. The Canvas renderer carries the same composition when WebGPU is
unavailable. Use `/?renderer=canvas` to check that path.

All five scenes follow smoothed musical levels. The visual signal comes from
the recorded track or the generated score. The binaural tones and speaker
pulse stay out of the visual signal. Silent scenes continue their idle motion.
Zero motion and the system reduced-motion preference keep the scene still.

The checked-in vendor bundle needs no build to run. To edit the shader, use the
[official project skill](.agents/skills/vgpu/SKILL.md), install the pinned tools
with `mise install` and `pnpm install --frozen-lockfile`, then run
`pnpm check:orbit`, `pnpm build:orbit`, and `pnpm render:orbit`. The render check
writes deterministic PPM frames under the ignored `artifacts/` directory.
See the [experiment record](docs/energy-orbit-webgpu.md) for tooling provenance,
headed-browser access, measured software performance, and current limitations.
