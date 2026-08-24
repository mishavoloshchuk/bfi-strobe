Browser BFI — Reverse v1.2

Fullscreen fix:
- Normal page: uses a black fullscreen overlay.
- Native fullscreen <video>: strobes the video's opacity directly instead
  of trying to place a DOM element above the browser's fullscreen video compositor.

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
