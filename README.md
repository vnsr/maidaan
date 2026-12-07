# Maidaan Cricket

A 3D cricket game that runs in the browser on phones, tablets and PCs. It works offline once installed.

- **Bat:** swipe (touch or mouse) or use the arrow keys plus Space/Shift. Timing, shot selection, edges and running between the wickets all matter.
- **Bowl:** pick a delivery (swing, cutters, slower ball, yorker, bouncer, or the spin variations), place the marker for line and length, then time the release meter.
- **Modes:** Quick Match (2/5/10/20 overs), World Cup (8 teams, groups, semi-finals, final), 8 Challenges, Nets and Watch AI.
- **Presentation:** TV-style broadcast camera, replays, DRS ball-tracking for LBWs, day, sunset or floodlit night matches, crowd waves, commentary.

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
| Run / another run | **RUN** button | R |
| Send back | **BACK** button | F |
| Pick a delivery | tap a chip | 1–8 |
| Line and length | drag the cyan marker | mouse or arrow keys |
| Bowl, then release | **BOWL**, then tap in the green | Space, Space |
| Pause | ⏸ | Esc |

## Privacy

Everything runs on the device. Match records, World Cup progress and challenge stars are saved in the browser's local storage. There's no tracking and no account. The only outside request is to Google Fonts for the typeface, which is optional.

## Build from source (optional)

The `source` folder has the full source code. With Node.js 18 or later:

```
cd source
npm install
node build.mjs        # writes dist/index.html (single file) and dist/pwa/index.html
```

Third-party code: three.js (MIT licence), see `THIRD_PARTY_LICENSES.txt`.
