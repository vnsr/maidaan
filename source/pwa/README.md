# Maidaan Cricket

A 3D cricket game that runs in the browser on phones, tablets and PCs. It works offline once installed.

- **Bat:** swipe (touch or mouse) or use the arrow keys plus Space/Shift. Timing, shot selection, edges and running between the wickets all matter.
- **Special shots:** helicopter, scoop, ramp, reverse sweep, paddle sweep, slog sweep and the inside-out loft. Dance down the pitch to spinners, at the risk of being stumped.
- **Clean batting screen:** while the ball is coming, only the score, a field map and a high-contrast pitch marker stay on screen. A timing bar after each shot shows how early or late you were.
- **Bowl:** pick a delivery (swing, cutters, slower ball, yorker, bouncer, or the spin variations), place the marker for line and length, then time the release meter.
- **Modes:** Quick Match (2/5/10/20 overs), World Cup (8 teams, groups, semi-finals, final), 8 Challenges, Nets, 2 players on one screen, and Watch AI.
- **Test matches:** 2, 3 or 5 days, two innings each, follow-on, declarations, draws when time runs out, stumps at the end of each day, and red ball and whites (pink ball under lights).
- **Franchise league:** eight fictional clubs. As manager you bid in a player auction (100 cr for a squad of 12), then captain a 7-match season with semi-finals and a final. Seasons carry on with a new auction each year.
- **Career:** create your own player, sign for a club and play only your own balls, batting and bowling, while the rest is simulated. Runs, wickets and wins earn XP that raises your ratings season after season.
- **Captaincy:** a field editor (drag fielders on the map, with the circle restrictions enforced) and a choice of which end the fielders throw to.
- **Presentation:** TV-style broadcast camera, replays, DRS ball-tracking for LBWs, day, sunset or floodlit night matches (with floodlight glow on High graphics), crowd waves, commentary.
- **Saves itself:** matches are saved after every ball, so you can close the game and resume later. World Cup progress, challenge stars and records are kept too.
- **Tied games** go to a Super Over (one over, two wickets, repeated if still level).
- **Match centre:** line-ups before the toss, and wagon wheel, Manhattan and worm charts at the innings break and full time.
- **Tutorial and controllers:** a two-minute guided tutorial in the nets, Xbox/PlayStation-style controller support, and a timing offset (with auto-calibration) for screens or Bluetooth setups that feel laggy.

All teams use country names with fictional players. No real players, licensed teams or logos are used.

## Put it online with GitHub Pages

1. Create a new **public** repository on GitHub, for example `maidaan`.
2. Upload everything in this folder to the root of the repository: `index.html`, `sw.js`, `manifest.webmanifest`, the `icons` folder, `.nojekyll` and this README. The `source` folder is optional.
3. In the repository, open **Settings → Pages**. Set **Source** to *Deploy from a branch*, choose the `main` branch and the `/ (root)` folder, then save.
4. After a minute the game is live at `https://<your-github-username>.github.io/maidaan/`.

## Install on a phone

- **iPhone or iPad:** open the link in Safari, tap **Share → Add to Home Screen**. It launches full screen and plays offline after the first load. Turn the phone sideways for the best view.
- **Android:** open the link in Chrome and tap **Install app** (or **⋮ → Add to Home screen**).

## Updating

Replace `index.html` with the new build, then change `VERSION` in `sw.js` (for example to `maidaan-v2`). Installed copies pick up the update the next time they open with internet access.

## Controls

| Action | Touch / mouse | Keyboard |
|---|---|---|
| Aim the shot | swipe toward where the ball should go | ← ↑ → ↓ or WASD (↑ = straight drive) |
| Drive (along the ground) | fast flick | Space |
| Lofted shot | turn on **LOFT**, then flick | Shift |
| Push for a single | slow, gentle stroke | Q |
| Block | tap | E |
| Special shots on/off | **⚡** button, then swipe toward a coloured zone on the field map | Z (toggle) or V (play one in the aimed direction) |
| Charge down the pitch | swipe up during the run-up, or **Charge** | C |
| Run / another run | **RUN** button | R |
| Send back | **BACK** button | F |
| Pick a delivery | tap a chip | 1–8 |
| Line and length | drag the cyan marker | mouse or arrow keys |
| Bowl, then release | **BOWL**, then tap in the green | Space, Space |
| Custom field | **Field** until it says custom, then drag fielders on the map | F, then drag with the mouse |
| Throw to keeper / bowler | **Keeper** / **Bowler** buttons while the batters run | click the buttons |
| Declare (Test) | ⏸ → **Declare innings** | Esc → Declare innings |
| Pause | ⏸ | Esc |

**Controller:** left stick aims, A drive, X loft, B block, LT push, Y special shot, RB run, LB send back, RT or D-pad ↑ charge, View toggles special shots, Menu pauses. In menus the D-pad moves, A selects, B goes back.

## Privacy

Everything runs on the device. The match in progress, match records, World Cup and league progress, your career player, custom fields and challenge stars are saved in the browser's local storage. Clearing the site's data in the browser deletes them. When the game is added to the home screen, Safari keeps this data even if the game isn't opened for a while. There's no tracking and no account. The only outside request is to Google Fonts for the typeface, which is optional.

## Build from source (optional)

The `source` folder has the full source code. With Node.js 18 or later:

```
cd source
npm install
node build.mjs        # writes dist/index.html (single file) and dist/pwa/index.html
```

Third-party code: three.js (MIT licence), see `NOTICE.txt`.
