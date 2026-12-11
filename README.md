# Dirt Buggy

Three cars, the Rascal XR off-road buggy, a four-wheel-drive Corvo Rally 4x4 and a rear-drive Halden CS touring coupe, on a dirt oval, three tarmac road courses, a dirt pretzel and a mixed-surface test circuit, picked from cards on the opening screen. Plain Three.js r160 from a CDN, no build step.

```bash
npm start          # http://localhost:8105
npm test           # headless: a pursuit driver laps the oval (~33 s laps; reports the hump airtime)
node tools/lap-test.mjs gp         # or ardenne, corkscrew, pretzel, test: the same on another circuit
```

## Circuits

The opening screen shows a card per circuit: its outline (all drawn to the same scale), length, banking, surface,
humps and your best valid lap there (`dirtBuggy.best.<id>`). Click one, or ← → and Enter, or d-pad / stick and A;
the last one you picked is preselected. **Esc > Race > Change circuit** comes back to the cards.

| Circuit | Length | Bends | Surface | Humps |
| --- | --- | --- | --- | --- |
| Red Clay Oval | 1000 m, 311.5 m straights | 60 m radius, 10° | Dirt | one, 0.9 m, mid back straight |
| Kestrel Park | 1110 m mini GP road course | 9 corners, 20 m hairpin | Asphalt, white edge lines, corner kerbs, gravel traps | flat |
| Ardenne Ring (after Spa) | 1860 m, fast and flowing | 12 corners, 23 m tightest | Asphalt, white edge lines, corner kerbs, gravel traps | 33 m: the dip and steep climb, a long uphill straight |
| Corkscrew Hills (after Laguna Seca) | 1070 m | 9 corners, 21 m tightest | Asphalt, white edge lines, corner kerbs, gravel traps | 36 m: a long climb, then a blind left-right dropping at 20% |
| Pretzel Park | 998 m | 8 corners, two crossings | Dirt | flat; a level crossroads, and a 2 m kicker that jumps the cross road onto a landing ramp |
| Test Circuit | 1860 m, 13 m wide | bowls banked 20° (tarmac) and 14° (dirt), a 10° berm, esses | half asphalt, half dirt | tabletop, crest, big jump and a double; whoops, ruts, broken tarmac |

The Test Circuit (`src/world/testcircuit.js`) is a proving ground with a named board before each thing to try. `CORNERS` is its
outline (`[along, across, radius, banking]`), `DIRT` says where the surface changes, and `FEATURES` places the jumps and bumps
(`tabletop`, `crest`, `kicker`, `whoops`, `rough`), which are shaped into the ground itself. Lips and crests have a painted band.

The oval comes from `makeOval` in `src/world/oval.js`.
The road courses are `src/world/roadcourses.js`, all built by `makeCircuit` from control points `[x, z, height]`
(scaled, then centred, the world sized to fit); the land follows the track's height (inverse-distance weighted from the
centreline) so climbs sit in hillsides rather than on embankments. Kestrel Park is an original flat tarmac course (start straight, a fast right-left into a
tightening right, a chicane, the back straight, a hairpin, esses, the final corner) with a white line along each edge and grubby, tyre-marked kerbs at the corners
all the way round both edges (on all three road courses) and grass right up to them, gravel on the outside of the slower ones and tyre barriers 8 m back (left
out on the insides of tight corners). The other two are loosely based on real circuits, simplified and scaled
down (about 0.3-0.5x) and given original names. All three are first layouts for testing: no circuit-specific
scenery yet.
All are listed in `src/world/circuits.js`; the scenery in `TrackView.js` (grandstand, gantry banner, lights, trees)
follows each one's size and name, with `kerbStrips` per map; the grandstand sits beside
whichever straight the line is on.

## Controls

W / ↑ throttle · S / ↓ brake and reverse · A D / ← → steer · Space handbrake · C camera · B look back · V watch the next car ·
R reset onto the track · F next spawn point · G auto/manual gearbox · E / Q shift · U mph / km/h (mph by default) · M sound · H help.
**Tab** opens the developer tab: live sliders for the buggy's chassis, suspension, tyres, engine, diff, brakes, steering
and aero, plus the track's dirt and grass surfaces; a telemetry readout (per-wheel surface, load, slip, suspension);
export/import of the config as JSON. Tweaks are saved in the browser (`dirtBuggy.dev.*` in localStorage) until **Reset all**.
The **drift meter** (top centre, only while you drift and for 2 s after) counts the metres you travel sideways through the bends (slides on the straights don't count): body slip over 12°, above 20 km/h, rear wheels
down. Gaps under 0.6 s keep the drift going; spinning past 100° or hitting the wall loses it. Best is saved in the browser.
A **jump** shows its length (take-off to landing, flights over 0.2 s above 30 km/h) for a couple of seconds, flagged
when it beats your saved best.
**Esc** (or a controller's Start) opens the **Race panel**: choose 0-10 bots, their difficulty, the number of laps and
the car in each bot's slot (Rascal, Corvo or Halden; the one you are driving until you change it; **Bot cars** sets the whole field at once, including alternating), then Start race (0 bots is a timed run). Mouse, arrows + Enter, or d-pad + A; the game pauses while it's open.
Its **Graphics** tab (Q / E or LB / RB to switch tabs) sets the **time of day** (fixed, or a running clock at an hour a
minute) with a sun that crosses the sky, sunset glow, a moon with markings and stars at night, and the floodlights and
headlights coming on after dark; plus the **sun** and **moon brightness** at their highest, the **shadow distance** (15-150 m
round the car) and the **resolution scale** (Auto lowers it when the frame rate drops, or fix it at 50-100%). Saved in the
browser (`dirtBuggy.gfx`); `src/render/Graphics.js`.
**O** starts a race straight away with those settings, against up to **10 bots** (the Vehicle Sim's AI driver, `src/game/BotDriver.js`). Bots in the same model as you
have your exact setup (developer-tab changes are copied to them live); the others use that car's own saved tweaks, if any. You start at the back of the grid; five red lights, then go.
Position, lap and gap show under the lap times, the running order down the right, results at the flag. **O** again ends
it, **K** cycles bot skill (Rookie / Club / Pro / Alien), **L** race length. The bots start with
no calibration for this track and learn the car's grip as they drive. `node tools/race-test.mjs [skill]` runs a
headless race (`node tools/race-test.mjs 2 oval rascal mix` with alternating cars).
Gamepads work too (same default mapping as the Vehicle Sim).

## Bot AI and engine failures

The Esc panel's **Bot AI** tab edits each difficulty level (Rookie, Club, Pro, Alien): pace, braking, inconsistency,
mistake chance and size, drift chance and start reaction. Changes apply at once, even mid-race, and are kept in the
browser. It also sets **engine failures** (the chance that each bot's engine blows once in a race, 5% by default) and
**oil spills** (the share of failures that drop oil), **engine fires** (the share that catch fire, 25% by default) and
how long a fire burns (2 minutes by default): flames at the engine, a column of black smoke and orange firelight, all
dying down over that time. A blown engine pours blue smoke and goes silent; with oil, it leaves
a trail of slippery stains on the road (the Oil surface) for the rest of the race; the car coasts onto the verge and
parks there, and shows as OUT in the tower and DNF in the results. `FAIL=0.5 OIL=1 node tools/race-test.mjs 2 gp` checks
where the failed cars end up.

## Trees

Every circuit's parkland is oaks and beeches from `src/render/Trees.js` (500 to 1,300 of them, standing alone or in
small woods), placed in `TrackView._lightsAndTrees`. They are cheap enough to place by the hundred: each tree is three upright planes crossed
at 60 degrees (12 triangles), carrying pictures of a detailed 3D tree taken from the same three directions. Each of the
eight variants is one InstancedMesh, so a whole wood is eight draw calls; they cast cut-out shadows.
`makeForest([{ kind, x, y, z, scale, turn, variant }])` returns the group.

The pictures (`assets/trees.png`, with their layout in `src/render/treeAtlas.js`) are baked from the 3D generator in
`tools/trees/grow.js`: change it, start the server, then `node tools/trees/bake.mjs`. See the trees at
`/tools/trees/view.html` (`?scene=park` for a woodland edge and parkland seen from a track; `&v=` picks a camera,
`&seed=` reshuffles).

## Crowd

The grandstand (`src/render/Crowd.js`) stands up and waves as cars come by, the cheer following them along the stand.
Win a race and the whole stand goes wild for 25 seconds, with flags, confetti, whistles and a roar.

## Engine sound

`assets/engine-idle.wav` is a supplied idle recording (`idle4.idle2.mp3`, ~60 Hz). `src/audio/RecordedEngine.js` finds
its firing pulses and plays overlapping slices from random places in it, sped up to follow the revs (as recorded at
idle, about 4.5× at the redline), so nothing loops. A synth engine plays until the file has loaded, or if it can't.

Every part of it can be tuned on the **Engine** tab of the Esc panel: recording or synth, pitch at idle / half revs /
redline and how it climbs, volume (overall, idle, on throttle, at high revs), tone (brightness, resonance, bass,
presence, grit), slice length, intake hiss and turbo whine. **Listen** plays your engine at set revs, a rev sweep or
throttle blips while the game is paused. Settings are kept in the browser (`dirtBuggy.engineTune`); the defaults are
`ENGINE_TUNE_DEFAULTS` in `src/audio/VehicleAudio.js`. The synth follows the same settings
(each relative to its default), except slice length.

## Where it comes from

The physics and the buggy are copied from the Vehicle Sim (`../Vehicle Sim`), not linked, so this app stands alone:

| Here | From the Vehicle Sim |
| --- | --- |
| `src/physics/*` | unchanged (600 Hz fixed step) |
| `src/vehicles/presets.js` | `BASE`/`makeVehicle`, the Rascal XR Buggy, the Corvo Rally 4x4 and the Halden CS; `figures` feed the vehicle panel (`node tools/sprint-test.mjs`) |
| `src/ui/Showroom.js` | the turntable in the opening screen's vehicle panel |
| `src/render/carEnv.js` | painted sky reflections for glossy car models |
| `assets/models/delta.glb` | the Corvo (29,792 triangles with wheels), generated by `tools/delta/` |
| `assets/models/halden.glb` | the Halden CS (28,441 triangles with wheels), generated by `tools/halden/` |
| `src/world/World.js`, `Surfaces.js`, `noise.js` | unchanged apart from the default map |
| `src/render/CarView.js`, `CameraRig.js`, `Effects.js`, `Roost.js`, `Ruts.js`, `Exhaust.js`, `batch.js`, `lighting.js` | unchanged (no Follow camera) |
| `src/input/InputManager.js`, `src/audio/VehicleAudio.js`, `src/game/LapTimer.js` | storage keys changed, a new engine sound (`dirtBuggy.*`) |

New for Dirt Buggy: `src/world/oval.js` and `circuits.js` (the tracks), `src/ui/CircuitSelect.js` (the cards), `src/render/TrackView.js` (ground, walls, fence, gantry, grandstand,
lights, trees), `src/ui/Hud.js`, `src/ui/DevPanel.js`, `src/game/Race.js`, `src/ui/RacePanel.js`, `src/main.js`.
Also copied: `src/game/BotDriver.js` (storage key changed, no offline calibration) and `src/game/RaceStart.js` (grid and lights).

## The track

A stadium oval run anticlockwise: two 311.5 m straights and two 60 m-radius bends, 1000 m on the centreline, 16 m wide.
The bends are banked at 10°, the straights flat apart from a smooth 0.9 m hump (24 m long, cos² profile, no lip) halfway
down the back straight: the buggy goes light from about 90 km/h and flies roughly a second flat out. The whole racing surface is `Dirt` (friction 0.68, the Rascal's knobbly
tyres get ×1.4 on it). A concrete wall with a catch fence runs round the outside, a tyre wall round the infield. Laps are
timed from the start/finish gantry; leaving the track by more than 45 m invalidates the lap.

## Vehicles

The opening screen's vehicle panel picks the car (↑/↓, d-pad or click); Esc > Change vehicle or circuit returns to it. The choice
(`dirtBuggy.vehicle`), developer tweaks and best laps are kept per car; the Rascal uses the original storage keys.

The Corvo (id `delta`, its working title; all its names and badges are made up) is built by script, so any dimension can be changed and the model regenerated:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/delta/build_delta.py

`kit.py` holds the geometry, ambient-occlusion and GLB-writing helpers, `textures.py` paints the atlases, and the build stops if the car reaches
30,000 triangles. View the result at `/tools/delta/view.html` (`?tiles=f34,r34,fc,rc` for several angles, `&bf` to show back faces).
The race and lap tests take a vehicle: `node tools/race-test.mjs 2 gp delta`.

The Halden CS (id `halden`; a late-80s two-door rear-drive touring coupe with box flares and a boot wing, its names, badges and
plates made up) is built the same way, with a different method for the body:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/halden/build_halden.py   (-- --quick skips the ambient occlusion)

The whole shell is one signed-distance field (centre-line height and crown, half width with the flares, side skirts, shoulder
crease and the glasshouse leaning in, nose and tail faces with their bumpers, the arches), meshed by OpenVDB, with the windows
cut out, decimated, evened out (edges flipped in flat areas, long edges halved) and put back on the field with its own normals.
Glass, seals, the grille panel, badges, bumper strips, lamps and shut lines are outlines projected onto the field along a view;
the four round headlamps, kidney grilles, mirrors, wing, tailpipes and the cabin (seats, dash, a right-hand-drive driver) are
parts of their own. `halden_tex.py` paints its detail atlas (cross-spoke wheel faces, lenses, slats, tail lamps, lettering,
plates), reusing the Corvo's drawing helpers. View it at `/tools/halden/view.html` (`?cam=x,y,z&tgt=x,y,z&fov=` for any camera,
`&o=side|sideL|top&px=&cx=&gy=` for an orthographic one to lay over a photo, `&nosh` without shadows).
