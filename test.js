// Run: node test.js
const assert = require('assert');
const { createStudio } = require('./core.js');

function stroke(s, cells, color) {
  s.beginStroke();
  cells.forEach((i) => s.paint(i, color));
  s.endStroke();
}

// README Q1: drag across 5 cells = ONE undo entry with 5 changes
let s = createStudio();
stroke(s, [0, 1, 2, 3, 4], '#f00');
assert.strictEqual(s.counts().undo, 1);
assert.strictEqual(s.peekUndo().changes.length, 5);

// revisiting a cell in one drag keeps the ORIGINAL prev color
s = createStudio();
stroke(s, [7], '#00f');
s.beginStroke();
s.paint(7, '#f00');
s.paint(8, '#f00');
s.paint(7, '#0f0'); // back over cell 7 in the same drag
s.endStroke();
const last = s.peekUndo();
assert.strictEqual(last.changes.filter((c) => c.i === 7).length, 1);
assert.strictEqual(last.changes.find((c) => c.i === 7).prev, '#00f');
s.undo();
assert.strictEqual(s.getCells()[7], '#00f');
assert.strictEqual(s.getCells()[8], '');

// undo / redo round trip and redo-branch clearing
s = createStudio();
stroke(s, [0], 'a');
stroke(s, [1], 'b');
s.undo();
assert.strictEqual(s.canRedo(), true);
stroke(s, [2], 'c'); // new edit after undo
assert.strictEqual(s.canRedo(), false);
assert.strictEqual(s.redo(), false);
assert.deepStrictEqual(s.getCells().slice(0, 3), ['a', '', 'c']);

// painting the same colour again is not an edit
s = createStudio();
stroke(s, [0], 'a');
stroke(s, [0], 'a');
assert.strictEqual(s.counts().undo, 1);

// eraser is just colour ''
stroke(s, [0], '');
assert.strictEqual(s.getCells()[0], '');
s.undo();
assert.strictEqual(s.getCells()[0], 'a');

// replay log follows applied strokes (undo removes, redo restores)
s = createStudio();
stroke(s, [0], 'a');
stroke(s, [1], 'b');
assert.strictEqual(s.getLog().length, 2);
s.undo();
assert.strictEqual(s.getLog().length, 1);
s.redo();
assert.strictEqual(s.getLog().length, 2);

// serialize / restore
const saved = createStudio();
stroke(saved, [3, 4], 'z');
const restored = createStudio(saved.serialize());
assert.deepStrictEqual(restored.getCells(), saved.getCells());
assert.strictEqual(restored.canUndo(), true);

// clear wipes everything, including history
restored.clear();
assert.strictEqual(restored.canUndo() || restored.canRedo(), false);
assert.strictEqual(restored.getLog().length, 0);

// undo during an open stroke is refused
s = createStudio();
stroke(s, [0], 'a');
s.beginStroke();
assert.strictEqual(s.undo(), false);

console.log('pixel-replay core: all tests passed');
