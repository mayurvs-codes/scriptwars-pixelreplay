# PixelReplay — 16×16 Pixel Art Studio with Time-Lapse Replay

Script Wars 2026 · Task 02 · Pure vanilla HTML, CSS and JavaScript. No libraries, no canvas needed for drawing (the board is 256 DOM cells).

**Live demo:** https://mayurvs-codes.github.io/scriptwars-pixelreplay/  

**Screenshots:**

| Drawing with undo history | Time-lapse replay running |
|---|---|
| ![Drawing](docs/drawing.png) | ![Replay](docs/replay.png) |


## Features
- 16×16 CSS Grid board with click and click-and-drag painting, 16-colour palette, custom colour picker, Eraser, and a Paint Bucket (flood fill).
- Undo / Redo buttons plus `Ctrl+Z`, `Ctrl+Y` (and `Ctrl+Shift+Z`). One drag = one undo step. A new edit after undoing clears the redo branch.
- Time-lapse Replay at 1×, 2× and 4×. The board is locked while it runs; only Stop, Clear and the speed buttons stay active.
- Autosave to `localStorage` (cells, undo stack, redo stack). Refresh keeps your artwork and history.
- Keyboard: focus the board, move with arrow keys, paint with Space or Enter.
- Export PNG.

## Files
| File | Role |
|---|---|
| `core.js` | `createStudio()`: cells, `undoStack`, `redoStack`, replay `log`, stroke recording. No DOM. |
| `app.js` | DOM, pointer events (delegated on the grid), replay loop, persistence |
| `test.js` | Node tests for the history logic: `node test.js` |

## Data structures
```
stroke      = { changes: [ { i: cellIndex, prev: colour, next: colour } ] }
undoStack   = [ stroke, stroke, ... ]      // applied strokes
redoStack   = [ stroke, ... ]              // undone strokes, emptied by any new edit
log         = [ stroke, ... ]              // separate copy used only by Replay
saved JSON  = { cells: [256 colours], undo: [...], redo: [...] }
```
An empty colour string `''` means an empty cell, so the Eraser is simply "paint `''`".

## Answers to the questions

**Q1. I drag across 5 cells in one go. What exactly goes onto `undoStack`? What if the mouse crosses the same cell twice?**  
Exactly **one** entry: `{ changes: [ {i, prev, next} × 5 ] }`. `pointerdown` calls `studio.beginStroke()`, each cell visited calls `studio.paint(i, colour)`, and `pointerup` calls `endStroke()`, which pushes the single stroke (see `core.js`).  
If the pointer crosses the same cell twice in a drag, `paint` finds the cell in the stroke's `seen` map and only updates `next`; it never rewrites `prev`. So undo restores the colour from **before the drag started**, not the colour from the first pass. `test.js` checks this ("revisiting a cell keeps the ORIGINAL prev").

**Q2. Does Replay read `undoStack` or a separate log? What happens on speed change or Clear during a replay?**  
Replay reads a **separate `log`** (`studio.getLog()`), kept in lockstep with applied strokes (undo pops it, redo pushes it back). The replay loop never touches `undoStack` or `redoStack`.  
- **Speed change:** the loop reads the live `speed` variable before every `sleep(STEP_MS / speed)`, so the new speed applies from the next cell.
- **Clear Board:** the handler calls `stopReplay()`, which increments `replayRun`. The running loop captured its own `run` id and checks `run !== replayRun` before every cell and every pause, so it exits at once and cannot repaint anything. Then `studio.clear()` empties cells, both stacks and the log.
- **Stop** works the same way and restores the real board.

## Run locally
Open `index.html`, or serve the folder: `python -m http.server 8000`.
