/* PixelReplay core: board + undo/redo + replay log. No DOM. Works in browser and Node. */
(function (root) {
  'use strict';

  var SIZE = 16;
  var CELLS = SIZE * SIZE;

  function createStudio(initial) {
    var cells = Array(CELLS).fill('');
    var undoStack = [];  // applied strokes; each stroke = { changes: [{ i, prev, next }] }
    var redoStack = [];  // undone strokes, cleared by any new edit
    var log = [];        // separate chronological record of applied strokes, read by Replay
    var open = null;     // stroke in progress: { changes, seen: Map(cellIndex -> change) }

    function clone(x) { return JSON.parse(JSON.stringify(x)); }

    if (initial) {
      cells = initial.cells.slice(0, CELLS);
      undoStack = clone(initial.undo || []);
      redoStack = clone(initial.redo || []);
      log = clone(undoStack);
    }

    function beginStroke() {
      if (!open) open = { changes: [], seen: new Map() };
    }

    /** Paint one cell inside the current stroke. Returns true if the cell actually changed. */
    function paint(i, color) {
      if (!open || i < 0 || i >= CELLS) return false;
      var existing = open.seen.get(i);
      if (existing) {
        // Same cell visited twice in one drag: keep the ORIGINAL prev, only update next.
        if (existing.next === color) return false;
        existing.next = color;
        cells[i] = color;
        return true;
      }
      if (cells[i] === color) return false;
      var change = { i: i, prev: cells[i], next: color };
      open.seen.set(i, change);
      open.changes.push(change);
      cells[i] = color;
      return true;
    }

    /** Close the stroke. One undo step per drag. Empty strokes are dropped. */
    function endStroke() {
      if (!open) return false;
      var stroke = { changes: open.changes.filter(function (c) { return c.prev !== c.next; }) };
      open = null;
      if (!stroke.changes.length) return false;
      undoStack.push(stroke);
      log.push(clone(stroke));
      redoStack = []; // a new edit kills the redo branch
      return true;
    }

    function undo() {
      if (open || !undoStack.length) return false;
      var stroke = undoStack.pop();
      for (var k = stroke.changes.length - 1; k >= 0; k--) cells[stroke.changes[k].i] = stroke.changes[k].prev;
      redoStack.push(stroke);
      log.pop();
      return true;
    }

    function redo() {
      if (open || !redoStack.length) return false;
      var stroke = redoStack.pop();
      stroke.changes.forEach(function (c) { cells[c.i] = c.next; });
      undoStack.push(stroke);
      log.push(clone(stroke));
      return true;
    }

    function clear() {
      open = null;
      cells = Array(CELLS).fill('');
      undoStack = [];
      redoStack = [];
      log = [];
    }

    return {
      SIZE: SIZE,
      beginStroke: beginStroke,
      paint: paint,
      endStroke: endStroke,
      undo: undo,
      redo: redo,
      clear: clear,
      getCells: function () { return cells.slice(); },
      getLog: function () { return clone(log); },
      canUndo: function () { return undoStack.length > 0; },
      canRedo: function () { return redoStack.length > 0; },
      counts: function () { return { undo: undoStack.length, redo: redoStack.length, log: log.length }; },
      serialize: function () { return { cells: cells.slice(), undo: clone(undoStack), redo: clone(redoStack) }; },
      peekUndo: function () { return undoStack.length ? clone(undoStack[undoStack.length - 1]) : null; }
    };
  }

  var COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  var MAX_SAVED_STROKES = 5000;

  function validColor(v) { return v === '' || (typeof v === 'string' && COLOR_RE.test(v)); }

  function validStrokes(list) {
    if (!Array.isArray(list) || list.length > MAX_SAVED_STROKES) return false;
    return list.every(function (s) {
      return s && Array.isArray(s.changes) && s.changes.length <= CELLS && s.changes.every(function (c) {
        return c && Number.isInteger(c.i) && c.i >= 0 && c.i < CELLS && validColor(c.prev) && validColor(c.next);
      });
    });
  }

  /** Check untrusted saved data (localStorage). Returns a clean { cells, undo, redo } or null. */
  function validateSaved(data) {
    if (!data || !Array.isArray(data.cells) || data.cells.length !== CELLS || !data.cells.every(validColor)) return null;
    var undo = data.undo === undefined ? [] : data.undo;
    var redo = data.redo === undefined ? [] : data.redo;
    if (!validStrokes(undo) || !validStrokes(redo)) return null;
    return { cells: data.cells.slice(), undo: undo, redo: redo };
  }

  var api = { SIZE: SIZE, CELLS: CELLS, createStudio: createStudio, validateSaved: validateSaved };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PixelCore = api;
})(typeof self !== 'undefined' ? self : this);
