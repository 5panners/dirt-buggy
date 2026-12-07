# Dirt Buggy

The Rascal XR off-road buggy on three dirt ovals, a mountain circuit and four tarmac road courses, picked from cards on the opening screen. Plain Three.js r160 from a CDN, no build step.

```bash
npm start          # http://localhost:8105
npm test           # headless: a pursuit driver laps the oval (~33 s laps; reports the hump airtime)
node tools/lap-test.mjs dustbowl   # or flats: the same on another circuit
```

## Circuits

The opening screen shows a card per circuit: its outline (all drawn to the same scale), length, banking, surface,
humps and your best valid lap there (`dirtBuggy.best.<id>`). Click one, or ← → and Enter, or d-pad / stick and A;
the last one you picked is preselected. **Esc > Race > Change circuit** comes back to the cards.

| Circuit | Length | Bends | Surface | Humps |
| --- | --- | --- | --- | --- |
| Red Clay Oval | 1000 m, 311.5 m straights | 60 m radius, 10° | Dirt | one, 0.9 m, mid back straight |
| Dust Bowl | 600 m bullring, 187 m straights | 36 m radius, 18° | Gravel | none |
| Thunder Flats | 1600 m speedway, 501 m straights | 95 m radius, 6° | Dirt | two, 0.9 m, on the back straight |
| Frostpeak | 900 m loop round and up a snowy mountain | 41 m tightest, flat | Dirt, snow verges | climb 42 m (9% average, 25% steepest) |
| Kestrel Park | 1110 m mini GP road course | 9 corners, 20 m hairpin | Asphalt, kerbs, gravel traps | flat |
| Ardenne Ring (after Spa) | 1860 m, fast and flowing | 12 corners, 23 m tightest | Asphalt, kerbs, gravel traps | 33 m: the dip and steep climb, a long uphill straight |
| Port Royale (after Monaco) | 1160 m street circuit, 9 m wide | 19 corners, 17 m hairpin | Asphalt between concrete walls with a catch fence | 20 m: up to the casino, down to the hairpin |
| Corkscrew Hills (after Laguna Seca) | 1070 m | 9 corners, 21 m tightest | Asphalt, kerbs, gravel traps | 36 m: a long climb, then a blind left-right dropping at 20% |

The ovals come from `makeOval` in `src/world/oval.js`; Frostpeak is `src/world/mountain.js`: a 52 m dome with rocky
noise, the track one loop round it at a distance from the peak of r = 130 + 80 cos φ (plus a small wiggle), so it
climbs the east flank, passes just below the summit and drops down the west side. A barrier on the downhill side only,
snow off the track (bare rock on the steepest slopes), pines, no grandstand. A first layout for testing; scenery to come.
The road courses are `src/world/roadcourses.js`, all built by `makeCircuit` from control points `[x, z, height]`
(scaled, then centred, the world sized to fit); the land follows the track's height (inverse-distance weighted from the
centreline) so climbs sit in hillsides rather than on embankments. Kestrel Park is an original flat tarmac course (start straight, a fast right-left into a
tightening right, a chicane, the back straight, a hairpin, esses, the final corner) with red-and-white kerb strips
through every corner under 70 m radius, gravel on the outside of the slower ones and tyre barriers 8 m back (left
out on the insides of tight corners). The other three are loosely based on real circuits, simplified and scaled
down (about 0.3-0.5x) and given original names. All four are first layouts for testing: no circuit-specific
scenery yet. In 10-bot races about one bot per race at Port Royale gets stuck against a wall in traffic and
resets itself.
All are listed in `src/world/circuits.js`; the scenery in `TrackView.js` (grandstand, gantry banner, lights, trees)
follows each one's size and name, with per-map switches (`grandstand: false`, `pines`, `plainColor`, `kerbStrips`); the grandstand sits beside
whichever straight the line is on.

## Controls

W / ↑ throttle · S / ↓ brake and reverse · A D / ← → steer · Space handbrake · C camera · B look back ·
R reset onto the track · F next spawn point · G auto/manual gearbox · E / Q shift · U mph / km/h (mph by default) · M sound · H help.
**Tab** opens the developer tab: live sliders for the buggy's chassis, suspension, tyres, engine, diff, brakes, steering
and aero, plus the track's dirt and grass surfaces; a telemetry readout (per-wheel surface, load, slip, suspension);
export/import of the config as JSON. Tweaks are saved in the browser (`dirtBuggy.dev.*` in localStorage) until **Reset all**.
The **drift meter** (top centre, only while you drift and for 2 s after) counts the metres you travel sideways through the bends (slides on the straights don't count): body slip over 12°, above 20 km/h, rear wheels
down. Gaps under 0.6 s keep the drift going; spinning past 100° or hitting the wall loses it. Best is saved in the browser.
A **jump** shows its length (take-off to landing, flights over 0.2 s above 30 km/h) for a couple of seconds, flagged
when it beats your saved best.
**Esc** (or a controller's Start) opens the **Race panel**: choose 0-10 bots, their difficulty and the number of laps,
then Start race (0 bots is a timed run). Mouse, arrows + Enter, or d-pad + A; the game pauses while it's open.
Its **Graphics** tab (Q / E or LB / RB to switch tabs) sets the **time of day** (fixed, or a running clock at an hour a
minute) with a sun that crosses the sky, sunset glow, a moon with markings and stars at night, and the floodlights and
headlights coming on after dark; plus the **sun** and **moon brightness** at their highest, the **shadow distance** (15-150 m
round the car) and the **resolution scale** (Auto lowers it when the frame rate drops, or fix it at 50-100%). Saved in the
browser (`dirtBuggy.gfx`); `src/render/Graphics.js`.
**O** starts a race straight away with those settings, against up to **10 bots** (the Vehicle Sim's AI driver, `src/game/BotDriver.js`), all in Rascals with your
exact setup (developer-tab changes are copied to them live). You start at the back of the grid; five red lights, then go.
Position, lap and gap show under the lap times, the running order down the right, results at the flag. **O** again ends
it, **K** cycles bot skill (Rookie / Club / Pro / Alien), **L** race length. The bots start with
no calibration for this track and learn the Rascal's grip as they drive. `node tools/race-test.mjs [skill]` runs a
headless race.
Gamepads work too (same default mapping as the Vehicle Sim).

## Where it comes from

The physics and the buggy are copied from the Vehicle Sim (`../Vehicle Sim`), not linked, so this app stands alone:

| Here | From the Vehicle Sim |
| --- | --- |
| `src/physics/*` | unchanged (600 Hz fixed step) |
| `src/vehicles/presets.js` | `BASE`/`makeVehicle` plus the Rascal XR Buggy only |
| `src/world/World.js`, `Surfaces.js`, `noise.js` | unchanged apart from the default map |
| `src/render/CarView.js`, `CameraRig.js`, `Effects.js`, `Roost.js`, `Ruts.js`, `Exhaust.js`, `batch.js`, `lighting.js` | unchanged (no Follow camera) |
| `src/input/InputManager.js`, `src/audio/VehicleAudio.js`, `src/game/LapTimer.js` | unchanged apart from storage keys (`dirtBuggy.*`) |

New for Dirt Buggy: `src/world/oval.js` and `circuits.js` (the tracks), `src/ui/CircuitSelect.js` (the cards), `src/render/TrackView.js` (ground, walls, fence, gantry, grandstand,
lights, trees), `src/ui/Hud.js`, `src/ui/DevPanel.js`, `src/game/Race.js`, `src/ui/RacePanel.js`, `src/main.js`.
Also copied: `src/game/BotDriver.js` (storage key changed, no offline calibration) and `src/game/RaceStart.js` (grid and lights).

## The track

A stadium oval run anticlockwise: two 311.5 m straights and two 60 m-radius bends, 1000 m on the centreline, 16 m wide.
The bends are banked at 10°, the straights flat apart from a smooth 0.9 m hump (24 m long, cos² profile, no lip) halfway
down the back straight: the buggy goes light from about 90 km/h and flies roughly a second flat out. The whole racing surface is `Dirt` (friction 0.68, the Rascal's knobbly
tyres get ×1.4 on it). A concrete wall with a catch fence runs round the outside, a tyre wall round the infield. Laps are
timed from the start/finish gantry; leaving the track by more than 45 m invalidates the lap.
