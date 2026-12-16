# Making money with ACHOTA DRIVES

The game earns from ads through one wrapper, `ads.js`. With no ad provider set, nothing changes: no ads, no extra buttons.

## 1. Web portals (main plan)
| Portal | How | Build |
|---|---|---|
| CrazyGames | Upload the loose files of `dist/crazygames/` (CrazyGames does not take zips). Starts in Basic Launch: SDK events and Data-module saves, no ads (CrazyGames forbids ads there). When invited to Full Launch, upload `dist/crazygames-full/` instead, which turns on midgame + rewarded ads. | `node tools/build-portal.mjs crazygames` / `crazygames-full` |
| Poki | Curated; apply at developers.poki.com. Usually web-exclusive, so decide before uploading elsewhere. | `node tools/build-portal.mjs poki` |
| Playgama | Upload at developer.playgama.com. Non-exclusive; Bridge SDK also distributes to partner sites. | `node tools/build-portal.mjs playgama` |
| GameDistribution | Create the game in the GD control panel, copy its game id, then build. Non-exclusive syndication network. | `node tools/build-portal.mjs gamedistribution GAME_ID` |
| itch.io | Upload as an HTML5 game; no ads, but itch lets players donate / pay what they want. | `node tools/build-portal.mjs itch` |

`node tools/build-portal.mjs all` builds every portal (GameDistribution only when a game id is given).
Poki is web-exclusive: if Poki accepts the game, it must come off the other web portals.

Portal builds are single-player (AI races, career, time trial, free roam). Accounts, quick match and leaderboards need the Node server, so they are hidden there; XP and unlocks are saved in the browser instead.
Submission text and covers: `marketing/crazygames/`.

## 2. Your own website (Google AdSense H5 Games Ads)
1. Get an AdSense account approved for your own domain, then apply for H5 Games Ads.
2. In `index.html`, before `main.js`, add:
   `<script>window.ACHOTA_ADSENSE='ca-pub-XXXXXXXXXXXXXXXX'</script>`
3. Test with `?adtest` in the URL (test ads only).
On your own site a race-end ad plays; the rewarded "test drive" is offered only when there is no game server (logged-in players unlock things with XP instead).

## Testing
Open the game with `?portal=mock` to see fake 3-second ads in the same places real ads appear.

## Where ads appear
- Midgame (interstitial): when a race ends, before the results. At most one every 2 minutes, never in the first 2 minutes.
- Rewarded: "📺 Watch ad & try it" on a locked car / driver / helmet, and "Try the … next race" on the results screen. Lasts one race.
