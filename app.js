(function () {
  'use strict';

  var SIZE = PixelCore.SIZE;
  var STORE_KEY = 'pixelreplay.board.v1';
  var STEP_MS = 55;     // delay per painted cell at 1x
  var STROKE_GAP_MS = 220; // extra pause between strokes at 1x
  var PALETTE = ['#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179',
                 '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57'];

  var $ = function (id) { return document.getElementById(id); };
  var grid = $('grid');
  var statusEl = $('status');

  // ---------- state ----------
  var studio = PixelCore.createStudio(loadSaved());
  var color = PALETTE[2];
  var tool = 'brush'; // brush | eraser | bucket
  var speed = 1;
  var drawing = false;
  var lastCell = -1;
  var replaying = false;
  var replayRun = 0;  // bumps on every start/stop/clear; an old loop sees a stale id and exits
  var cursor = 0;     // keyboard cursor
  var cellEls = [];

  function loadSaved() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      return raw ? PixelCore.validateSaved(JSON.parse(raw)) : null; // null = nothing usable, start fresh
    } catch (err) { /* corrupt save: start fresh */ }
    return null;
  }
  function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(studio.serialize())); } catch (err) { /* ignore quota errors */ }
  }

  // ---------- build DOM ----------
  var frag = document.createDocumentFragment();
  for (var i = 0; i < SIZE * SIZE; i++) {
    var c = document.createElement('div');
    c.className = 'cell';
    c.dataset.i = String(i);
    c.setAttribute('role', 'gridcell');
    frag.appendChild(c);
    cellEls.push(c);
  }
  grid.appendChild(frag);

  var swatchEls = PALETTE.map(function (hex) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.backgroundColor = hex;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', 'Colour ' + hex);
    b.dataset.color = hex;
    $('palette').appendChild(b);
    return b;
  });

  // ---------- rendering ----------
  function paintEl(i, value) {
    var el = cellEls[i];
    el.style.backgroundColor = value || '';
    el.classList.toggle('filled', !!value);
  }
  function renderBoard(cells) {
    cells.forEach(function (v, i) { paintEl(i, v); });
  }
  function renderCursor() {
    cellEls.forEach(function (el, i) { el.classList.toggle('cursor', i === cursor && document.activeElement === grid); });
  }
  function updateUI() {
    var n = studio.counts();
    $('undo').disabled = replaying || !studio.canUndo();
    $('redo').disabled = replaying || !studio.canRedo();
    $('replay').disabled = replaying || n.log === 0;
    $('counts').textContent = n.undo + ' stroke' + (n.undo === 1 ? '' : 's') + ' · ' + n.redo + ' redo';
    swatchEls.forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.color === color && tool !== 'eraser')); });
    [['brush', 'tool-brush'], ['eraser', 'tool-eraser'], ['bucket', 'tool-bucket']].forEach(function (p) {
      $(p[1]).setAttribute('aria-checked', String(tool === p[0]));
    });
    document.querySelectorAll('[data-speed]').forEach(function (b) {
      b.setAttribute('aria-checked', String(Number(b.dataset.speed) === speed));
    });
    $('stop').hidden = !replaying;
    $('replay').hidden = replaying;
    grid.classList.toggle('locked', replaying);
    document.body.classList.toggle('replaying', replaying);
  }
  function say(msg) { statusEl.textContent = msg; }

  // ---------- painting ----------
  function cellIndex(el) {
    return el && el.dataset && el.dataset.i !== undefined ? Number(el.dataset.i) : -1;
  }
  function activeColor() { return tool === 'eraser' ? '' : color; }

  function applyCell(i) {
    if (studio.paint(i, activeColor())) paintEl(i, activeColor());
  }

  /** Fill every cell between two indices so fast drags leave no gaps (Bresenham). */
  function applyLine(from, to) {
    var x0 = from % SIZE, y0 = Math.floor(from / SIZE);
    var x1 = to % SIZE, y1 = Math.floor(to / SIZE);
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    var err = dx + dy;
    for (;;) {
      applyCell(y0 * SIZE + x0);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  function floodFill(start) {
    var cells = studio.getCells();
    var target = cells[start];
    var fillWith = activeColor();
    if (target === fillWith) return;
    var stack = [start];
    var seen = new Set();
    while (stack.length) {
      var i = stack.pop();
      if (seen.has(i) || cells[i] !== target) continue;
      seen.add(i);
      var x = i % SIZE, y = Math.floor(i / SIZE);
      if (x > 0) stack.push(i - 1);
      if (x < SIZE - 1) stack.push(i + 1);
      if (y > 0) stack.push(i - SIZE);
      if (y < SIZE - 1) stack.push(i + SIZE);
    }
    seen.forEach(applyCell);
  }

  function finishStroke() {
    if (!drawing) return;
    drawing = false;
    lastCell = -1;
    if (studio.endStroke()) persist();
    updateUI();
  }

  // Event delegation: ONE set of listeners on the grid, not 256.
  grid.addEventListener('pointerdown', function (e) {
    if (replaying || e.button !== 0) return;
    var i = cellIndex(e.target);
    if (i < 0) return;
    e.preventDefault();
    grid.focus({ preventScroll: true });
    cursor = i;
    studio.beginStroke();
    if (tool === 'bucket') {
      floodFill(i);
      studio.endStroke();
      persist();
      updateUI();
      return;
    }
    try {
      grid.setPointerCapture(e.pointerId); // keeps events coming even if the pointer leaves the grid
    } catch (err) { /* pointer already gone: ignore, window blur / pointerup still end the stroke */ }
    drawing = true;
    lastCell = i;
    applyCell(i);
  });

  grid.addEventListener('pointermove', function (e) {
    if (!drawing) return;
    var i = cellIndex(document.elementFromPoint(e.clientX, e.clientY));
    if (i < 0 || i === lastCell) return;
    applyLine(lastCell, i);
    lastCell = i;
  });

  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
    grid.addEventListener(type, finishStroke);
  });
  window.addEventListener('blur', finishStroke);

  // ---------- keyboard ----------
  grid.addEventListener('focus', renderCursor);
  grid.addEventListener('blur', renderCursor);
  grid.addEventListener('keydown', function (e) {
    if (replaying) { if (e.key === ' ') e.preventDefault(); return; } // do not let Space scroll the page
    var x = cursor % SIZE, y = Math.floor(cursor / SIZE);
    var moved = true;
    if (e.key === 'ArrowLeft') x = Math.max(0, x - 1);
    else if (e.key === 'ArrowRight') x = Math.min(SIZE - 1, x + 1);
    else if (e.key === 'ArrowUp') y = Math.max(0, y - 1);
    else if (e.key === 'ArrowDown') y = Math.min(SIZE - 1, y + 1);
    else moved = false;
    if (moved) {
      e.preventDefault();
      cursor = y * SIZE + x;
      renderCursor();
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      studio.beginStroke();
      if (tool === 'bucket') floodFill(cursor); else applyCell(cursor);
      studio.endStroke();
      persist();
      updateUI();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    var k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); doRedo(); }
  });

  // ---------- undo / redo / clear ----------
  function doUndo() {
    if (replaying || drawing) return;
    if (studio.undo()) { renderBoard(studio.getCells()); persist(); updateUI(); say('Undid last stroke.'); }
  }
  function doRedo() {
    if (replaying || drawing) return;
    if (studio.redo()) { renderBoard(studio.getCells()); persist(); updateUI(); say('Redid stroke.'); }
  }
  $('undo').addEventListener('click', doUndo);
  $('redo').addEventListener('click', doRedo);

  $('clear').addEventListener('click', function () {
    stopReplay(); // bumps replayRun, so a running replay loop exits on its next check
    drawing = false;
    studio.clear();
    renderBoard(studio.getCells());
    persist();
    updateUI();
    say('Board cleared.');
  });

  // ---------- tools ----------
  swatchEls.forEach(function (b) {
    b.addEventListener('click', function () {
      color = b.dataset.color;
      $('color-picker').value = color;
      if (tool === 'eraser') tool = 'brush';
      updateUI();
    });
  });
  $('color-picker').addEventListener('input', function () {
    color = this.value;
    if (tool === 'eraser') tool = 'brush';
    updateUI();
  });
  $('tool-brush').addEventListener('click', function () { tool = 'brush'; updateUI(); });
  $('tool-eraser').addEventListener('click', function () { tool = 'eraser'; updateUI(); });
  $('tool-bucket').addEventListener('click', function () { tool = 'bucket'; updateUI(); });

  // ---------- replay ----------
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  function stopReplay() {
    replayRun++;
    if (replaying) {
      replaying = false;
      renderBoard(studio.getCells());
      updateUI();
    }
  }

  async function startReplay() {
    var strokes = studio.getLog(); // separate log, not undoStack
    if (replaying || !strokes.length) return;
    finishStroke(); // close any stroke still open so core state and `drawing` agree
    var run = ++replayRun;
    replaying = true;
    renderBoard(Array(SIZE * SIZE).fill(''));
    updateUI();
    say('Replaying ' + strokes.length + ' strokes…');

    for (var s = 0; s < strokes.length; s++) {
      var changes = strokes[s].changes;
      for (var k = 0; k < changes.length; k++) {
        if (run !== replayRun) return; // stopped, cleared or restarted
        paintEl(changes[k].i, changes[k].next);
        await sleep(STEP_MS / speed); // reads the live speed every step
      }
      await sleep(STROKE_GAP_MS / speed);
      if (run !== replayRun) return;
    }
    replaying = false;
    renderBoard(studio.getCells());
    updateUI();
    say('Replay finished.');
  }

  $('replay').addEventListener('click', startReplay);
  $('stop').addEventListener('click', function () { stopReplay(); say('Replay stopped.'); });
  document.querySelectorAll('[data-speed]').forEach(function (b) {
    b.addEventListener('click', function () { speed = Number(b.dataset.speed); updateUI(); });
  });

  // ---------- export ----------
  $('export').addEventListener('click', function () {
    var scale = 20;
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE * scale;
    var ctx = canvas.getContext('2d');
    studio.getCells().forEach(function (v, i) {
      if (!v) return;
      ctx.fillStyle = v;
      ctx.fillRect((i % SIZE) * scale, Math.floor(i / SIZE) * scale, scale, scale);
    });
    canvas.toBlob(function (blob) {
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'pixelreplay.png';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  });

  // ---------- init ----------
  renderBoard(studio.getCells());
  updateUI();
})();
