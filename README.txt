Browser BFI — Reverse v1.5

Video-only strobing:
- Only <video> elements strobe, including videos in embedded frames.
  The rest of the page stays visible.
- Each video is blacked out directly with a CSS brightness filter, both on the
  page and in fullscreen. Native video controls strobe along with the video.
- Newly added videos are picked up within about a second.

Full-page strobing:
- Tick "Strobe full page" in the popup if a video isn't picked up. A black
  overlay then strobes over the whole page, including in fullscreen.

Brightness compensation:
- Tick "Compensate brightness" to brighten the visible frames to make up for the
  black ones. The amount follows the selected mode automatically.
- Dark and mid tones keep their apparent brightness. Bright areas clip and still
  look dimmer, because the display can't go above its own white. Raising the
  display's brightness helps with those.

Install/update:
1. Unzip.
2. chrome://extensions or kiwi://extensions
3. Developer mode.
4. Load unpacked and select this folder.
5. If replacing an older unpacked version, remove or disable the old extension first.

Modes:
1/2 = 1 visible + 1 black
...
1/8 = 1 visible + 7 black
