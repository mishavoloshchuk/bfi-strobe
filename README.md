# BFI Strobe: Black Frame Insertion

A browser extension that makes motion look sharper by showing dark frames between video frames, much like the black frame insertion (BFI) mode on some TVs and monitors.

> [!WARNING]
> **Seizure warning:** this extension makes the screen flash rapidly, which can trigger seizures in people with photosensitive epilepsy, including people with no known history. Don't use it if you or anyone watching may be sensitive. Slower strobes and full-page mode can be riskier. Stop right away if you feel dizzy or unwell, or notice vision changes.

<p>
  <img src="docs/popup-videos.png" width="312" alt="The popup in Videos only mode, with the strobe pattern preview and settings">
  <img src="docs/popup-full-page.png" width="312" alt="The popup in Full page mode, in the dark theme">
</p>

## Features

- **Videos only:** strobes just the videos, including embedded and fullscreen ones, and leaves the rest of the page alone.
- **Full page:** strobes everything, for videos that aren't picked up.
- **Sync to video frames:** flashes in time with the video, which avoids doubled motion.
- **Pattern preview:** shows which screen refreshes are lit and which are dark. The preview itself never flashes.
- **Adjustable:** choose how long each flash lasts, how dark the frames in between are, and whether to make up for the lost brightness.
- **Private:** makes no network requests and collects no data. Your settings stay in the browser. See the [privacy policy](PRIVACY.md).

## Install

You need Chrome 114 or newer, or another browser based on it.

1. Download this repository (**Code**, then **Download ZIP**) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Refresh any tabs that were already open.

Some Android browsers, such as Kiwi, can install extensions from a zip file. `manifest.json` has to be at the top level of the zip, so use one made with:

```sh
git archive --format=zip -o bfi-strobe.zip main
```

## Use

Open the popup and turn on **Strobe**. It's off until you do. The selected tab, **Videos only** or **Full page**, is the active mode.

| Setting | What it does |
|---|---|
| **Visible frames** | How many screen refreshes each flash stays lit |
| **Flashes per video frame** | More flashes flicker less but can double moving edges. Used when synced |
| **Out of total** | Length of the repeating pattern. Used in full-page mode, or with sync off |
| **Sync to video frames** | Follows the video's frames instead of a fixed pattern |
| **Brightness between frames** | 0% is black and 100% turns strobing off. Higher values flicker less but look less sharp |
| **Compensate brightness** | Brightens the visible frames to make up for the dark ones. Loses detail in bright areas |

### Advanced settings

These apply to videos. With sync on, the last three need **Steady rhythm**.

| Setting | What it does |
|---|---|
| **Steady rhythm** | Flashes on an even beat that follows the video, so late frames don't cause blips |
| **Run as browser animation** | Keeps flashing evenly while the page is busy |
| **Speed adjustment** | Changes the video's speed, within your limit, so its frames fit the screen's refresh rate |
| **Keep original pitch** | Keeps the sound's pitch the same when the speed changes |

## What to expect

- **It depends on your screen.** Fast-responding screens, such as OLED, usually look best. Slower ones, or ones with a variable refresh rate, can show ghosting, uneven flicker or other artifacts.
- **The screen has to be faster than the video.** A 60 fps video needs more than 60 Hz to leave room for dark frames. 60 fps on a 120 Hz screen works best.
- **24–30 fps video flickers heavily** with one flash per frame. On a 120 Hz screen, try two flashes per frame or raise **Brightness between frames**.
- **The picture gets darker,** because the screen is lit for less of the time. Raising the screen's own brightness helps most.
- **Built-in video controls flash too,** because they're part of the video. Most sites' own controls don't.

## License

[MIT](LICENSE)
