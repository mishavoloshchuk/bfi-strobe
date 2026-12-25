BFI Strobe: Black Frame Insertion v0.9.0

WARNING - PHOTOSENSITIVE EPILEPSY:
This extension makes the screen flash rapidly, which can trigger seizures in
people with photosensitive epilepsy, including people with no known history.
Do not use it if you or anyone watching may be sensitive. Slower strobes (such
as 4/8 or 1/8) and full-page mode can be riskier. Stop right away if you feel
dizzy, unwell or notice vision changes.

Turning it on:
- Strobing is off until you turn on "Strobe" in the popup. Turn it off to stop.
- The strip in the popup shows the pattern your settings produce. Each cell is
  one screen refresh. The strip itself never flashes.

Screens:
- Results depend on your screen, not only on its refresh rate. Fast-responding
  screens, such as OLED, usually look best.
- Screens with slow pixels or a variable refresh rate can show ghosting, uneven
  flicker or other artifacts. If so, try raising "Brightness between frames",
  or setting the screen to a fixed refresh rate.

Video-only strobing:
- Only <video> elements strobe, including videos in embedded frames.
  The rest of the page stays visible.
- Each video is darkened directly with a CSS brightness filter, both on the
  page and in fullscreen. Native video controls strobe along with the video.
- Newly added videos are picked up within about a second.

Full-page strobing:
- Pick the "Full page" tab in the popup if a video isn't picked up. A black
  overlay then strobes over the whole page, including in fullscreen.
- The selected tab is the active mode. Frames, brightness and compensation are
  shared by both tabs.

Brightness between frames:
- The slider sets how bright the in-between frames are: 0% is black, 100% is
  unchanged (strobing off). The default is 25%.
- Raising it reduces flicker and darkening, but motion gets less clear. Works in
  every mode.

Brightness compensation:
- Turn on "Compensate brightness" to brighten the visible frames to make up for the
  dark ones. The amount follows the selected mode automatically.
- Dark and mid tones keep their apparent brightness. Bright areas clip and still
  look dimmer, because the display can't go above its own white. Raising the
  display's brightness helps with those.

Sync to video frames:
- On by default. Flashes in time with the video's frames instead of using a
  fixed pattern. Turn it off to use the fixed pattern.
- "Visible frames" sets how many screen refreshes each flash stays lit; "Flashes
  per video frame" replaces "Out of total".
- 2 or more flashes per frame flicker less, like a film projector, but can
  double moving edges. Each flash needs a dark refresh after it, so fewer are
  used if the screen is too slow: 2 flashes of 1 visible frame need 4 refreshes
  per video frame (24-30 fps on 120 Hz, 12-15 fps on 60 Hz).
- The screen's refresh rate must be higher than the video's frame rate, or there
  is no room for black. 60 fps video on a 120 Hz screen works best. 24-30 fps
  video flickers heavily.
- Paused and stalled videos stay visible. Not available in full-page mode.

Advanced settings ("Videos only" tab):
- Steady rhythm (off by default, needs sync): flashes on an even beat that
  follows the video, so a late video frame doesn't cause a blip.
- Run as browser animation: lets the browser repeat the flashes by itself, so
  they stay even while the page is busy. Used when each video frame lasts a whole
  number of screen refreshes, and for the fixed pattern. With sync on, it needs
  steady rhythm. Not for full page.
- Speed adjustment (needs steady rhythm): changes the video speed, up to the
  chosen limit, so each video frame lasts a whole number of screen refreshes.
  Examples: 23.976 fps on 120 Hz needs 0.1%, 24 fps on 60 Hz needs 17%, 25 fps
  on 60 Hz needs 20%. Skipped for live streams and sites that reset the speed.
- Keep original pitch: if off, the sound's pitch changes with the speed.

Install/update:
1. Unzip.
2. chrome://extensions or kiwi://extensions
3. Developer mode.
4. Load unpacked and select this folder.
5. If replacing an older unpacked version, remove or disable the old extension first.
6. Refresh tabs that were already open.

Fixed pattern (full page, or videos with sync off):
Pick how many frames are visible and how many frames are in each cycle.
The remaining frames in the cycle are dark.
1/2 = 1 visible + 1 dark (50%)
2/4 = 2 visible + 2 dark (50%, half the strobe rate of 1/2)
1/8 = 1 visible + 7 dark (12.5%)
If visible is equal to or higher than the total, strobing is off.

License:
MIT, see LICENSE.
