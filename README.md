# fidle.

A pocket fidget notebook for your browser. Pop it out into a small floating window that stays on top of your lecture slides, and fidget quietly during class.

## What's inside

Toys live on a shelf at the bottom. Drag one up onto the desk to play with it, move it by the handle on top, and drop it back on the shelf to put it away. Your desk is saved, so it's set up the way you left it next time.

- **Pencil and eraser:** draw straight on the desk, underneath the toys. Strokes are stored as points and drawn as smoothed curves, so they look clean and redraw crisply when the window changes size.
- **Notebook:** pen, eraser, paint bucket, undo, and a new randomly generated mandala colouring page every time. Resizable, and your drawing saves automatically.
- **Pop-it:** drag across to pop a row; finish the sheet and it flips over.
- **Spinner:** flick it and it keeps going, with momentum and friction. Six kinds (classic, quad, bar, wheel, shuriken, gear), and the heavier ones keep spinning longer.
- **Zipper:** a zipper on a winding track. Drag the pull along the curve to zip and unzip; the teeth interlock behind it and spread open ahead of it, with a click per tooth.
- **Squish:** a soft-body slime ball: 36 points held to a circle by soft springs, with smoothing between neighbours. Press and hold to flatten it, drag to stretch it, let go and it oozes back with a wobble.
- **Counter, switches, dial:** a tally counter, toggle switches, and a dial with clicky detents.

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
