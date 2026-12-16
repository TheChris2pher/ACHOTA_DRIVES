# ACHOTA DRIVES — CrazyGames submission sheet

Upload file: `dist/achota-drives-crazygames.zip` (make it with `node tools/build-portal.mjs crazygames`).

| Field | Value |
|---|---|
| Title | ACHOTA DRIVES |
| Category | Driving → Racing |
| Tags | racing, car, drift, 3d, combat, multiplayer-style AI, arcade |
| Orientation | Landscape (desktop + mobile) |
| Mobile support | Yes (on-screen buttons; shown when the SDK reports a phone/tablet) |
| Age | PEGI 12 compatible: cartoon car combat, no blood |
| Engine | HTML5 (three.js) |
| Covers | `cover_1920x1080.png`, `cover_800x1200.png`, `cover_800x800.png` |

## Short description (one line)
Arcade 3D racing with drifts, nitro and car combat on 8 tracks, from sunset beaches to neon city streets.

## Description
Floor it on 8 hand-built tracks: Sunset Coast, Canyon Run, Neon City, Mountain Rush, Coastal Run, Snow Valley, Desert Storm and Industrial Zone, plus a Battle Arena.

Race up to four AI rivals in Classic Racing, or turn on the weapons in Combat Racing, Team Battle, Survival and Arena: hit rivals with EMP and shockwaves, block with shields, repair on the move.

Pick a driver with a special ability (Inferno Boost, Cloak, Phase, Overload and more), tune your car's paint, rims and spoiler in the Garage, and earn XP to unlock faster cars, new drivers and rare helmets. Play the Career events, beat your best times in Time Trial, or cruise in Free Roam with rain, snow, fog, sandstorms and night driving.

## Controls
- **Drive:** W A S D or arrow keys
- **Nitro:** Space · **Drift:** Shift · **Driver ability:** E
- **Combat modes:** Q = EMP, F = Shockwave, R = Shield, C = Repair (or 1–4)
- **Camera:** V · **Pause:** Esc
- Gamepad supported; all keys can be remapped in Settings. Phones and tablets get on-screen buttons.

## Ads in this build (CrazyGames SDK v3)
- `gameplayStart` / `gameplayStop` around actual driving (countdown, race, free roam); stopped on pause and on result screens.
- **Midgame** ad only when a race ends (natural break), before the results; the UI waits for `adFinished`/`adError`, sound is muted only while the ad plays.
- **Rewarded** ad is optional and player-initiated: "📺 Watch ad & try it" to drive one locked car / driver / helmet for the next race. Shown only on menus/results (never while driving), with an equally big "No thanks" button. The non-ad way is earning XP. If ads are disabled or blocked, the button is hidden.
- No banners, no external links, no in-game fullscreen button.
