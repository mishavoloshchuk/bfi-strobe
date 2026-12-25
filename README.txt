Browser BFI — Reverse v1.4

Video-only strobing:
- Only <video> elements strobe, including videos in embedded frames.
  The rest of the page stays visible.
- Each video is blacked out directly with a CSS brightness filter, both on the
  page and in fullscreen. Native video controls strobe along with the video.
- Newly added videos are picked up within about a second.

Full-page strobing:
- Tick "Strobe full page" in the popup if a video isn't picked up. A black
  overlay then strobes over the whole page, including in fullscreen.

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
