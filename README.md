# fidle.

A pocket fidget notebook for your browser. Pop it out into a small floating window that stays on top of your lecture slides, and fidget quietly during class.

## What's inside

- **Doodle:** pen, eraser, paint bucket, undo, and a new randomly generated mandala colouring page every time. Your drawing saves automatically.
- **Pop:** a rainbow bubble sheet. Drag across to pop a row; finish the sheet and it flips over.
- **Spin:** a fidget spinner you flick, with momentum and friction and a best-RPM record.
- **Click:** a clicky button, toggle switches, a dial with detents, a squishy blob, and a slider.

Sound is off by default (you're in class).

## How it works

- **Floating window:** uses the [Document Picture-in-Picture API](https://developer.chrome.com/docs/web-platform/document-picture-in-picture) to move the live app into an always-on-top window. The page's stylesheets are copied over, the canvas contents are kept safe during the move, and the animation loop switches to the floating window so the spinner keeps spinning while the original tab is in the background. Browsers without the API get a regular popup instead.
- **Paint bucket:** a scanline flood fill over the canvas pixels, with a colour tolerance so it fills cleanly up to anti-aliased line edges.
- **Colouring pages:** mandalas are generated procedurally from random rings of petals, spikes, dots, and scallops.
- **Spinner physics:** fling velocity is measured from your drag and then decays with air drag plus a constant bearing friction.
- No frameworks, no build step: plain HTML, CSS, and JavaScript.

## Run it locally

```bash
python3 -m http.server 5178
```

Then open http://localhost:5178. The floating window needs Chrome or Edge.
