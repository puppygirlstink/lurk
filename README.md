# Lurk

Boxes, ASCII, heat and more that follow whatever moves in your camera or video. Live at https://lurk.ryona.online

Everything runs in the browser. Nothing is uploaded.

## Run it

    npm install
    npm run build
    npm start

Then open http://localhost:4173. `npm run build` turns `src/` into `index.html`, which GitHub Pages serves from `main`.

## Files

- `src/tracker.js` finds and follows moving, bright, dark or coloured areas
- `src/renderer.js` draws every effect with WebGL2
- `src/depth.js` estimates depth with WebGPU (beta, loads only when turned on)
- `src/link.js` reads and makes the OBS links, such as `/?obs&look=typed`
- `src/presets.js` holds the looks and the settings panel
- `depth/` holds the depth model and the runtime that runs it; see `depth/LICENSES.txt`
