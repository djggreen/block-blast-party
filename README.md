# Block Blast Party

A block puzzle that runs in the browser and installs to an iPhone home screen. A personal fan project, not affiliated with any other game.

## Install on iPhone

1. Open the game's link in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open it from the new icon. After the first launch it also works offline.

## How to play

- Drag the three pieces onto the 8x8 board. Fill a row or column to clear it.
- Clearing several lines at once scores more.
- Each clearing move builds your combo, which multiplies line points. Three moves in a row without a clear ends it.
- The game ends when none of your remaining pieces fit. Every set of three can be placed in at least one order.

## Modes

- **Classic:** endless play for a high score.
- **Daily:** a new board every day. Collect its gems to keep your streak going.
- **Adventure:** 99 levels with gem or score goals. Each one you beat uncovers a piece of a picture. Every Monday brings 99 new levels and starts you back at level 1.

Progress is saved on the phone itself.

When changing any file, also raise the version number at the top of `sw.js` so phones pick up the update.

There is no build step: these are plain HTML, CSS and JavaScript files.

