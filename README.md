# VYPER

Static prototype for a "cinematic utilities" product direction.

Current prototype:
- Replaces the old hacker-dashboard aesthetic with a focused cinematic UI
- Ships a working "Detective Zoom" image inspector
- Supports upload, drag and drop, clipboard paste, crop export, and optional OCR

To run:
1. Open `index.html` in a browser.
2. Load or paste an image into the inspector.
3. Move the focus reticle, tune the look controls, and export the crop you need.

Notes:
- OCR lazy-loads `Tesseract.js` from a CDN, so text extraction will not work offline.
- Everything else runs locally in the browser.
