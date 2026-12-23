// End-to-end: the real glasses C code (compiled natively by test/host_sim.c)
// talks to the real phone ReaderController over the real wire format.

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { decodeEvent } from '../phone/md-reader/md-protocol.js';
import { ReaderController } from '../phone/md-reader/reader-controller.js';
import { TUTORIAL_NOTES, TUTORIAL_START } from '../phone/md-reader/tutorial.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const simPath = join(root, '.build', 'host_sim');
const sdkInclude = process.env.GM_SDK_INCLUDE ?? join(root, '..', 'plugin-open-platform', 'GlassSDK', 'include');

const BUTTON = { primary: 1, up: 2, down: 3, left: 4, right: 5, back: 10 };
const GESTURE = { nod: 1, shake: 4 };
const ACTION = { single: 1, double: 2, long: 3, veryLong: 4, release: 5, trigger: 6 };
// A ring or remote through the HOGP Input extension: `RING <key> <phase> [axis value source]`.
const RING = {
  up: 0, down: 1, left: 2, right: 3, select: 4, back: 5, home: 6, wheel: 31, scrollUp: 56, scrollDown: 57,
  tap: 45, longPress: 47, swipeUp: 48, swipeDown: 49, swipeLeft: 50, swipeRight: 51,
};
const PHASE = { down: 0, up: 1, repeat: 2, move: 3 };
const TOUCH_SOURCE = '0 0 4'; // no axis, no value, digitizer
const AXIS_WHEEL = 7;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function longNote() {
  const lines = ['# Long', '', 'Intro links to [[Short]].', ''];
  for (let section = 1; section <= 40; section += 1) {
    lines.push(`## Section ${section}`, '');
    for (let paragraph = 0; paragraph < 3; paragraph += 1) {
      lines.push(`Paragraph ${paragraph} of section ${section} talks about head-tracked reading on small displays and keeps going for a while so that it wraps across several lines.`);
    }
    if (section % 10 === 0) lines.push(`Jump to [[#Section ${section + 5}]] or back to [[Short]].`);
    lines.push('');
  }
  return lines.join('\n');
}

const notes = {
  'Short.md': '# Short\n\nGo to [[Other|the other note]] or [[Long#Section 33]].\nMissing: [[Nowhere]].\n',
  'Other.md': '# Other\n\nBack to [[Short]].\n',
  'TopLink.md': '[[Other]] is the first word of this note.\n',
  'Breaks.md': '# A\n\nOne.\n\n<!-- pagebreak -->\n\n# B\n\nTwo [[Other]] and [[Short]].\n<!-- pagebreak -->\nThree.\n',
  'Wrapped.md': '# Wrapped\n\nThis sentence runs on long enough to [[Other|the other note with a long name]] wraps.\n',
  'Long.md': longNote(),
};

class Sim {
  constructor(env = {}) {
    this.process = spawn(simPath, [], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, ...env } });
    this.lines = createInterface({ input: this.process.stdout });
    this.waiters = [];
    this.buffer = [];
    this.lines.on('line', (line) => {
      this.buffer.push(line);
      if (line === 'OK') {
        const output = this.buffer;
        this.buffer = [];
        this.waiters.shift()?.(output);
      }
    });
  }

  next() {
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  command(line) {
    const reply = this.next();
    this.process.stdin.write(`${line}\n`);
    return reply;
  }

  close() {
    this.process.stdin.end();
  }
}

async function harness({ startPitch = 0, vaultNotes = notes, env = {} } = {}) {
  const sim = new Sim(env);
  const outbox = [];
  const vault = { paths: Object.keys(vaultNotes), readNote: async (path) => vaultNotes[path] };
  const diagnostics = [];
  const controller = new ReaderController({
    vault,
    send: async (bytes) => { outbox.push(bytes); },
    onChange: (reason, detail) => { if (reason === 'diag') diagnostics.push(detail); },
  });
  const rejected = [];

  async function feed(output) {
    for (const line of output) {
      if (line === 'REJECTED') rejected.push(line);
      if (!line.startsWith('EVT ')) continue;
      await controller.handleEvent(decodeEvent(Uint8Array.from(Buffer.from(line.slice(4), 'hex'))));
    }
    while (outbox.length) {
      const bytes = outbox.shift();
      await feed(await sim.command(`MSG ${Buffer.from(bytes).toString('hex')}`));
    }
  }

  // Phone-initiated sends (controller.open, applySettings) wait in the outbox.
  const run = async (line) => {
    await feed([]);
    await feed(await sim.command(line));
  };
  const state = async () => {
    await feed([]);
    return JSON.parse((await sim.command('DUMP')).find((line) => line.startsWith('{')));
  };
  await feed(await sim.next());
  // Head tracking calibrates on the pose held at start.
  await run(`IMU ${startPitch} 0 0 0`);
  await run('TICK 400');
  return { sim, controller, run, state, rejected, diagnostics };
}

function selectedText(view) {
  return view.selectedText;
}

// Rendered text of the glasses page as reported by the phone controller.
function phonePage(controller) {
  const { pageStart, pageEnd } = controller.page;
  return decoder.decode(controller.current.bytes.subarray(pageStart, pageEnd)).replace(/\n$/u, '');
}

test.before(() => {
  mkdirSync(join(root, '.build'), { recursive: true });
  execFileSync('cc', [
    '-std=c11', '-Wall', '-Wextra', '-Werror', '-Wno-unused-parameter', '-g', '-D_FORTIFY_SOURCE=0',
    '-fsanitize=address,undefined', '-I', sdkInclude,
    '-o', simPath, join(root, 'test', 'host_sim.c'),
  ], { stdio: 'inherit' });
});

test('opens a note, highlights links by head turn, follows and goes back', async () => {
  const { sim, controller, run, state, rejected } = await harness();
  try {
    await controller.open('Short.md');
    let view = await state();
    assert.equal(view.title, 'Short');
    assert.match(view.page, /^Short\nGo to the other note or Long > Section 33\.\nMissing: Nowhere\./u);
    // The heading line is drawn bold; it is not a link.
    assert.deepEqual(view.bold, ['Short']);
    assert.equal(view.links, 3);
    assert.equal(view.hint, '3 links');
    assert.equal(view.underlines.length, 3);
    assert.equal(view.guideHidden, 0);
    assert.equal(view.selectedText, '');
    assert.deepEqual(view.boxes, []);

    // Flick right: the first link. The return swing must not move it back.
    await run('IMU 0 200 0 0');
    await run('TICK 100');
    await run('IMU 0 -200 0 0');
    await run('TICK 100');
    view = await state();
    assert.equal(selectedText(view), 'the other note');
    await run('IMU 0 0 0 0');
    await run('TICK 400');
    // A look right is a flick: turn, then come back to centre.
    await run('IMU 0 200 0 0');
    await run('TICK 100');
    await run('IMU 0 -150 0 0');
    await run('TICK 100');
    await run('IMU 0 0 0 0');
    await run('TICK 400');
    assert.equal(selectedText(await state()), 'Long > Section 33');
    // A left flick from centre goes back to the previous link.
    await run('IMU 0 -200 0 0');
    await run('TICK 100');
    await run('IMU 0 150 0 0');
    await run('TICK 100');
    await run('IMU 0 0 0 0');
    await run('TICK 400');
    assert.equal(selectedText(await state()), 'the other note');

    // Double-click follows the selected link.
    await run(`BTN ${BUTTON.primary} ${ACTION.double}`);
    view = await state();
    assert.equal(view.title, 'Other');
    assert.equal(controller.history.length, 1);
    assert.equal(view.hint, '1 link');

    // Long press goes back and restores the selection.
    await run(`BTN ${BUTTON.primary} ${ACTION.long}`);
    await run(`BTN ${BUTTON.primary} ${ACTION.veryLong}`);
    await run(`BTN ${BUTTON.primary} ${ACTION.release}`);
    view = await state();
    assert.equal(view.title, 'Short');
    assert.equal(view.exitActive, 0);
    assert.equal(selectedText(view), 'the other note');
    assert.equal(controller.history.length, 0);

    // A link to a missing note says so on the glasses.
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    assert.equal(selectedText(await state()), 'Nowhere');
    await run(`BTN ${BUTTON.primary} ${ACTION.double}`);
    view = await state();
    assert.equal(view.title, 'Short');
    assert.equal(view.hint, 'Not found: Nowhere');
    assert.deepEqual(rejected, []);
  } finally {
    sim.close();
  }
});

test('head tilt pages through a long note one window at a time', async () => {
  const { sim, controller, run, state, rejected } = await harness();
  try {
    await controller.open('Long.md');
    let view = await state();
    assert.equal(view.pageIndex, 0);
    assert.equal(view.page, phonePage(controller));

    // Below the threshold nothing moves.
    await run('IMU 8 0 0 0');
    await run('TICK 2000');
    assert.equal((await state()).pageIndex, 0);

    // A quick glance down shorter than the dwell does not page.
    await run('IMU -20 0 0 0');
    await run('TICK 200');
    await run('IMU 0 0 0 0');
    await run('TICK 200');
    assert.equal((await state()).pageIndex, 0);

    // Continuous mode: holding a look down pages once after the dwell, then
    // after every pause. The arrow below the text points down.
    await controller.applySettings({ continuous: true, pauseMs: 1500 });
    await run('IMU -20 0 0 0');
    await run('TICK 400');
    view = await state();
    assert.equal(view.pageIndex, 1);
    assert.equal(view.arrow, 1);
    assert.equal(view.arrowBright, 1);
    assert.ok(view.arrowTipY > view.viewportBottom, 'down arrow sits below the text');
    await run('TICK 1500');
    view = await state();
    assert.equal(view.pageIndex, 2);
    assert.equal(view.page, phonePage(controller));
    assert.equal(view.tiltZone, -1);

    // Back to centre, then looking up pages back with an up arrow on top.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    await run('IMU 20 0 0 0');
    await run('TICK 400');
    view = await state();
    assert.equal(view.pageIndex, 1);
    assert.equal(view.page, phonePage(controller));
    assert.equal(view.arrow, -1);
    assert.ok(view.arrowTipY < view.viewportTop, 'up arrow sits above the text');
    await run('IMU 0 0 0 0');
    await run('TICK 2500');
    // The arrow dims but stays until the next page turn.
    view = await state();
    assert.equal(view.arrow, -1);
    assert.equal(view.arrowBright, 0);

    // Walk to the end with the ring: every page matches the phone text, and
    // pages tile the document with only blank lines between them.
    const text = controller.current.bytes;
    let previousEnd = controller.page.pageEnd;
    for (let guard = 0; guard < 500; guard += 1) {
      await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
      view = await state();
      if (view.hint === 'End of note') break;
      assert.equal(view.page, phonePage(controller));
      const gap = decoder.decode(text.subarray(previousEnd, controller.page.pageStart));
      assert.match(gap, /^\n*$/u);
      previousEnd = controller.page.pageEnd;
    }
    assert.equal(view.complete, 1);
    assert.equal(previousEnd, text.length);
    assert.equal(view.footer, `${view.pageCount} / ${view.pageCount}`);
    assert.ok(view.pageCount > 20, `expected many pages, got ${view.pageCount}`);
    assert.ok(text.length > 8192 * 2, 'the note must span several windows');

    // Back to the top with the ring, then one more press reports the top.
    for (let guard = 0; guard < 500 && (await state()).pageIndex > 0; guard += 1) {
      await run(`BTN ${BUTTON.up} ${ACTION.trigger}`);
    }
    await run(`BTN ${BUTTON.up} ${ACTION.trigger}`);
    view = await state();
    assert.equal(view.pageIndex, 0);
    assert.equal(view.hint, 'Top of note');
    assert.deepEqual(rejected, []);
  } finally {
    sim.close();
  }
});

test('heading links land on the right page, and font changes keep the place', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Short.md');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run(`BTN ${BUTTON.primary} ${ACTION.double}`);
    let view = await state();
    assert.equal(view.title, 'Long');
    assert.ok(view.pageIndex > 5);
    assert.match(view.page, /^Section 33$/mu);
    assert.ok(view.bold.includes('Section 33'));

    // Same-note heading link reuses the layout and jumps forward.
    await controller.open('Long.md', { offset: 0 });
    for (let guard = 0; guard < 200 && !/Jump to Section 15/u.test((await state()).page); guard += 1) {
      await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    }
    view = await state();
    const before = view.pageIndex;
    while (selectedText(view) !== 'Section 15') {
      await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
      view = await state();
    }
    await run(`BTN ${BUTTON.primary} ${ACTION.double}`);
    view = await state();
    assert.ok(view.pageIndex > before);
    assert.match(view.page, /^Section 15$/mu);

    // Large font: fewer lines per page, same reading position.
    const start = controller.page.pageStart;
    await controller.applySettings({ largeFont: true });
    await run('TICK 100');
    view = await state();
    assert.ok(view.linesPerPage < 9);
    assert.ok(controller.page.pageStart <= start && controller.page.pageEnd > start);
    assert.equal(view.page, phonePage(controller));
  } finally {
    sim.close();
  }
});

test('single click pauses head control; long press with no history exits', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    await run(`BTN ${BUTTON.primary} ${ACTION.single}`);
    let view = await state();
    assert.equal(view.headEnabled, 0);
    assert.equal(view.guideHidden, 1);
    await run('IMU 25 0 0 0');
    await run('TICK 3000');
    assert.equal((await state()).pageIndex, 0);

    // Re-enabling recenters on the current pose, so the tilt is now neutral.
    await run(`BTN ${BUTTON.primary} ${ACTION.single}`);
    await run('TICK 3000');
    view = await state();
    assert.equal(view.headEnabled, 1);
    assert.equal(view.pageIndex, 0);
    await run('IMU 5 0 0 0');
    await run('TICK 400');
    assert.equal((await state()).pageIndex, 1);

    await run(`BTN ${BUTTON.primary} ${ACTION.long}`);
    assert.equal((await state()).exitActive, 1);
    await run(`BTN ${BUTTON.primary} ${ACTION.release}`);
    assert.equal((await state()).exitActive, 0);
    await run(`BTN ${BUTTON.primary} ${ACTION.long}`);
    await run('TICK 3100');
    assert.equal((await state()).exited, 1);
  } finally {
    sim.close();
  }
});

test('calibrating while looking down at the phone settles instead of paging forever', async () => {
  const { sim, controller, run, state } = await harness({ startPitch: -35 });
  try {
    await controller.open('Long.md');
    // Looking straight ahead to read is 35 degrees "up" from that neutral.
    // Start a few pages in so a stray page back would show.
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    await run('IMU 0 0 0 0');
    await run('TICK 15000');
    let view = await state();
    assert.ok(view.pageIndex >= 2, `paged back ${3 - view.pageIndex} times while reading straight ahead`);
    assert.equal(view.tiltZone, 0);
    const settled = view.pageIndex;

    // Straight ahead is now neutral: a real look down pages once.
    await run('IMU -20 0 0 0');
    await run('TICK 600');
    assert.equal((await state()).pageIndex, settled + 1);
    await run('IMU 0 0 0 0');
    await run('TICK 2000');
    assert.equal((await state()).pageIndex, settled + 1);
  } finally {
    sim.close();
  }
});

test('by default a held tilt turns one page, and coming back does not page back', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    await run('IMU -20 0 0 0');
    await run('TICK 5000');
    assert.equal((await state()).pageIndex, 1);
    await run('IMU 0 0 0 0');
    await run('TICK 2000');
    assert.equal((await state()).pageIndex, 1);
    // Next look down turns the next page.
    await run('IMU -20 0 0 0');
    await run('TICK 600');
    await run('IMU 0 0 0 0');
    await run('TICK 1500');
    assert.equal((await state()).pageIndex, 2);
    // And looking up goes back one.
    await run('IMU 20 0 0 0');
    await run('TICK 600');
    await run('IMU 0 0 0 0');
    await run('TICK 1500');
    assert.equal((await state()).pageIndex, 1);
  } finally {
    sim.close();
  }
});

test('phone settings reach the glasses and say so', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    assert.equal((await state()).pageIndex, 0);
    await controller.applySettings({ pitchThreshold: 25 });
    let view = await state();
    assert.equal(view.hint, 'Settings updated');
    // 20 degrees is now below the threshold.
    await run('IMU -20 0 0 0');
    await run('TICK 3000');
    view = await state();
    assert.equal(view.pageIndex, 0);
  } finally {
    sim.close();
  }
});

test('continuous mode keeps scrolling while the look is held, up to a 10 s pause', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    await run('TICK 2000'); // page turns wait 2 s after a note opens
    await controller.applySettings({ continuous: true, pauseMs: 10000 });
    // Confirm neutral the way a reader does: one look down and back.
    await run('IMU -20 0 0 0');
    await run('TICK 400');
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    assert.equal((await state()).pageIndex, 1);

    // Hold the look down for a minute: a page right away, then one per 10 s.
    await run('IMU -20 0 0 0');
    await run('TICK 400');
    assert.equal((await state()).pageIndex, 2);
    await run('TICK 9500');
    assert.equal((await state()).pageIndex, 2);
    await run('TICK 600');
    assert.equal((await state()).pageIndex, 3);
    await run('TICK 50000');
    assert.equal((await state()).pageIndex, 8);
  } finally {
    sim.close();
  }
});

test('auto-scroll pages on a timer wherever you look, and stops on a tap or at the end', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    await controller.applySettings({ pauseMs: 2000 });
    await controller.setAutoScroll(true);
    let view = await state();
    assert.equal(view.autoScroll, 1);
    assert.equal(view.hint, 'Auto-scroll on');
    assert.equal(view.guideHidden, 1);
    await run('TICK 2100');
    view = await state();
    assert.equal(view.pageIndex, 1);
    assert.equal(view.arrow, 1);
    assert.equal(view.hint, 'Auto-scroll  (tap to stop)');

    // Looking up or down does not change the pace.
    await run('IMU 25 0 0 0');
    await run('TICK 1000');
    assert.equal((await state()).pageIndex, 1);
    await run('IMU -25 0 0 0');
    await run('TICK 1000');
    assert.equal((await state()).pageIndex, 2);
    await run('IMU 0 0 0 0');

    // A new pause applies while it runs.
    await controller.applySettings({ pauseMs: 5000 });
    await run('TICK 4000');
    assert.equal((await state()).pageIndex, 2);
    await run('TICK 1200');
    assert.equal((await state()).pageIndex, 3);

    // A tap on the glasses stops it and the phone hears about it.
    await run(`BTN ${BUTTON.primary} ${ACTION.single}`);
    view = await state();
    assert.equal(view.autoScroll, 0);
    assert.equal(view.hint, 'Auto-scroll off');
    assert.equal(view.headEnabled, 1);
    assert.equal(controller.autoScroll, false);
    await run('TICK 12000');
    assert.equal((await state()).pageIndex, 3);

    // At the end of a note it stops by itself.
    await controller.open('Short.md');
    await controller.setAutoScroll(true);
    await run('TICK 5200');
    view = await state();
    assert.equal(view.autoScroll, 0);
    assert.equal(view.hint, 'End of note');
    assert.equal(controller.autoScroll, false);
  } finally {
    sim.close();
  }
});

test('brightness can be held, at the current level or a fixed one', async () => {
  const { sim, controller, state } = await harness();
  try {
    // The default holds the current level: auto-dimming blocked, level kept.
    let view = await state();
    assert.equal(view.brightnessBlocked, 1);
    assert.equal(view.brightness, 5);
    await controller.applySettings({ brightnessLevel: 8 });
    view = await state();
    assert.equal(view.brightnessBlocked, 1);
    assert.equal(view.brightness, 8);
    await controller.applySettings({ lockBrightness: false });
    assert.equal((await state()).brightnessBlocked, 0);
  } finally {
    sim.close();
  }
});

test('tilt guide ticks: wider than the box, crossed by the whole box exactly at the threshold', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    let view = await state();
    // A 12 px head circle; ticks 2 px wider on each side.
    assert.equal(view.markerWidth, 12);
    assert.equal(view.tickWidth, view.markerWidth + 4);
    const reach12 = view.ticks[1] - view.ticks[0];
    await controller.applySettings({ pitchThreshold: 6 });
    view = await state();
    assert.ok(view.ticks[1] - view.ticks[0] < reach12, 'ticks are closer at 6 than at 12 degrees');
    await run('TICK 2000');
    // One degree short of looking up 6 degrees: the box still touches the line.
    await run('IMU 5 0 0 0');
    await run('TICK 100');
    view = await state();
    assert.ok(view.markerBottom >= view.ticks[0], `box ${view.markerTop}-${view.markerBottom}, tick ${view.ticks[0]}`);
    // At 6 degrees up the whole box is above the upper tick...
    await run('IMU 6 0 0 0');
    await run('TICK 100');
    view = await state();
    assert.ok(view.markerBottom < view.ticks[0], `box ${view.markerTop}-${view.markerBottom}, tick ${view.ticks[0]}`);
    // ...and at 6 degrees down the whole box is below the lower one.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    await run('IMU -5 0 0 0');
    await run('TICK 100');
    view = await state();
    assert.ok(view.markerTop <= view.ticks[1]);
    await run('IMU -6 0 0 0');
    await run('TICK 100');
    view = await state();
    assert.ok(view.markerTop > view.ticks[1], `box ${view.markerTop}-${view.markerBottom}, tick ${view.ticks[1]}`);
  } finally {
    sim.close();
  }
});

test('three head shakes turn the display off; three nods turn it back on', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    assert.equal((await state()).imuMode, 3);
    // Shakes spread too far apart do nothing.
    await run(`GESTURE ${GESTURE.shake}`);
    await run('TICK 2500');
    await run(`GESTURE ${GESTURE.shake}`);
    await run('TICK 2500');
    await run(`GESTURE ${GESTURE.shake}`);
    assert.equal((await state()).screenOn, 1);
    // Three within a few seconds: off. Gestures and raw samples stay on so a
    // nod can wake it (IMU mode bits: 1 gestures, 2 raw).
    await run('TICK 600');
    await run(`GESTURE ${GESTURE.shake}`);
    await run('TICK 600');
    await run(`GESTURE ${GESTURE.shake}`);
    let view = await state();
    assert.equal(view.screenOn, 0);
    assert.equal(view.imuMode, 3);

    // While off, tilting and auto-scroll do not page.
    await controller.setAutoScroll(true);
    await run('IMU -25 0 0 0');
    await run('TICK 10000');
    assert.equal((await state()).pageIndex, 0);
    await controller.setAutoScroll(false);
    await run('IMU 0 0 0 0');

    // Two nods are not enough; the third wakes it and head tracking resumes.
    await run(`GESTURE ${GESTURE.nod}`);
    await run('TICK 500');
    await run(`GESTURE ${GESTURE.nod}`);
    assert.equal((await state()).screenOn, 0);
    await run('TICK 500');
    await run(`GESTURE ${GESTURE.nod}`);
    await run('TICK 100');
    view = await state();
    assert.equal(view.screenOn, 1);
    assert.equal(view.imuMode, 3);
    assert.equal(view.hint, 'Look ahead: recentering in 2');
    await run('TICK 2000');

    // Any button also wakes it, and that press does nothing else.
    for (let index = 0; index < 3; index += 1) {
      await run(`GESTURE ${GESTURE.shake}`);
      await run('TICK 300');
    }
    assert.equal((await state()).screenOn, 0);
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    view = await state();
    assert.equal(view.screenOn, 1);
    assert.equal(view.pageIndex, 0);

    // Turned off in settings, shakes are ignored and gestures are not enabled.
    await controller.applySettings({ gestureSleep: false });
    assert.equal((await state()).imuMode, 2);
    for (let index = 0; index < 3; index += 1) {
      await run(`GESTURE ${GESTURE.shake}`);
      await run('TICK 300');
    }
    assert.equal((await state()).screenOn, 1);
  } finally {
    sim.close();
  }
});

test('head shakes and nods are also read from the gyro, with a log on the phone', async () => {
  const { sim, controller, run, state, diagnostics } = await harness();
  try {
    await controller.open('Long.md');
    assert.ok(diagnostics.some((line) => /glasses plugin v\d+ started: caps=0x[0-9a-f]+ raw=1 gestures=1 display=1/u.test(line)),
      diagnostics.join('\n'));
    assert.ok(diagnostics.some((line) => line.startsWith('settings: head=1 tilt=12')));

    // A link flick and its return is not a shake.
    await run('IMU 0 200 0 0');
    await run('TICK 100');
    await run('IMU 0 -200 0 0');
    await run('TICK 100');
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    let view = await state();
    assert.equal(view.screenOn, 1);
    assert.notEqual(view.hint.slice(0, 5), 'Shake');

    // Shaking "no": left, right, left, right, left.
    const hints = [];
    for (let swing = 0; swing < 5; swing += 1) {
      await run(`IMU 0 ${swing % 2 ? -250 : 250} 0 0`);
      await run('TICK 120');
      hints.push((await state()).hint);
    }
    view = await state();
    assert.equal(view.screenOn, 0);
    assert.ok(hints.includes('Shake 3/5') && hints.includes('Shake 4/5'), hints.join(', '));
    assert.ok(diagnostics.includes('shake detected from gyro'));
    assert.ok(diagnostics.includes('screen_turn_on(0) -> 0'));

    // Nodding: down, up, down, up, down.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    for (let swing = 0; swing < 5; swing += 1) {
      await run(`IMU 0 0 0 ${swing % 2 ? 250 : -250}`);
      await run('TICK 120');
    }
    view = await state();
    assert.equal(view.screenOn, 1);
    assert.equal(view.hint, 'Look ahead: recentering in 2');
    assert.ok(diagnostics.includes('screen_turn_on(1) -> 0'));
    // Straight ahead is taken after the countdown, where the head then is
    // (here 5 degrees up), not mid-nod.
    await run('IMU 5 0 0 0');
    await run('TICK 2100');
    assert.equal((await state()).hint, 'Recentered');
    await run('TICK 2500');
    const page = (await state()).pageIndex;
    await run('IMU -15 0 0 0');
    await run('TICK 1300'); // a link is highlighted, so paging waits 1 s
    assert.equal((await state()).pageIndex, page + 1, 'pages from the new centre');
    await run('IMU 5 0 0 0');
    await run('TICK 1500');

    // Swings too far apart do not add up.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    for (let swing = 0; swing < 6; swing += 1) {
      await run(`IMU 0 ${swing % 2 ? -250 : 250} 0 0`);
      await run('TICK 80');
      await run('IMU 0 0 0 0');
      await run('TICK 900');
    }
    assert.equal((await state()).screenOn, 1);
    // Firmware gestures are logged too.
    await run('GESTURE 4');
    assert.ok(diagnostics.includes('firmware gesture 4 active=1'));
  } finally {
    sim.close();
  }
});

test('the highlighted link gets a drawn box (or inverted text) around each of its lines', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Short.md');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    let view = await state();
    assert.equal(view.selectedText, 'the other note');
    // "Go to " is 6 characters of 11 px on line 1 (29 px lines, 24 px font).
    // Boxes are placed on the screen: the text area starts at x 20, y 40.
    assert.deepEqual(view.boxes, [{ x: 20 + 66 - 3, y: 40 + 1 * 29 - 2, w: 14 * 11 + 6, h: 24 + 4, text: '' }]);

    await controller.applySettings({ linkHighlight: 'inverted' });
    view = await state();
    assert.deepEqual(view.boxes.map((box) => box.text), ['the other note']);

    // A link wrapped over two lines gets two boxes.
    await controller.open('Wrapped.md');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    view = await state();
    assert.equal(view.boxes.length, 2);
    assert.equal(view.boxes.map((box) => box.text).join(' '), view.selectedText.replace(/\s+/gu, ' ').trim());
    // Back to a one-line link: one box, and no leftover from the wrapped one.
    await controller.open('Short.md');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    assert.equal((await state()).boxes.length, 1);
  } finally {
    sim.close();
  }
});

test('one nod opens the highlighted link; a nod never turns the page', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Short.md');
    // Without a highlighted link, nodding does nothing.
    for (let swing = 0; swing < 4; swing += 1) {
      await run(`IMU 0 0 0 ${swing % 2 ? 250 : -250}`);
      await run('TICK 120');
    }
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    assert.equal((await state()).title, 'Short');

    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run('TICK 600');
    // Down is not enough on its own; down and back up opens it.
    await run('IMU 0 0 0 -250');
    await run('TICK 120');
    assert.equal((await state()).title, 'Short');
    await run('IMU 0 0 0 250');
    await run('TICK 120');
    let view = await state();
    assert.equal(view.title, 'Other');
    assert.equal(controller.history.length, 1);

    // A slow look down that is held turns the page instead of opening.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');

    // A slow nod with a real pitch dip, while a link is highlighted on a long
    // page: no page turn, and the link still opens.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    await controller.open('Long.md');
    await run('TICK 2000'); // page turns wait 2 s after a note opens
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    assert.equal((await state()).selectedText, 'Short');
    await run('TICK 600');
    await run('IMU -20 0 0 -250');
    await run('TICK 400');
    await run('IMU 0 0 0 250');
    await run('TICK 200');
    view = await state();
    assert.equal(view.title, 'Short');

    // A slower nod, up to 1 s from down to back up, still opens it...
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    await controller.open('Long.md');
    await run('TICK 2000'); // page turns wait 2 s after a note opens
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run('IMU 0 0 0 -250');
    await run('TICK 80');
    await run('IMU 0 0 0 0');
    await run('TICK 900');
    await run('IMU 0 0 0 250');
    await run('TICK 80');
    assert.equal((await state()).title, 'Short');
    // ...but not one that takes longer.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    await controller.open('Long.md');
    await run('TICK 2000'); // page turns wait 2 s after a note opens
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run('IMU 0 0 0 -250');
    await run('TICK 80');
    await run('IMU 0 0 0 0');
    await run('TICK 1200');
    await run('IMU 0 0 0 250');
    await run('TICK 80');
    assert.equal((await state()).title, 'Long');

    // With a link highlighted, looking down and holding still pages, after
    // the 1 s guard.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    await controller.open('Long.md');
    await run('TICK 2000'); // page turns wait 2 s after a note opens
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run('IMU -20 0 0 -250');
    await run('TICK 80');
    await run('IMU -20 0 0 0');
    await run('TICK 700');
    assert.equal((await state()).pageIndex, 0);
    await run('TICK 800');
    view = await state();
    assert.equal(view.title, 'Long');
    assert.equal(view.pageIndex, 1);

    // Turned off in settings, nods are ignored.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    await controller.applySettings({ nodOpen: false });
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    for (let swing = 0; swing < 4; swing += 1) {
      await run(`IMU 0 0 0 ${swing % 2 ? 250 : -250}`);
      await run('TICK 120');
    }
    assert.equal((await state()).title, 'Long');
  } finally {
    sim.close();
  }
});

test('Recenter tilt counts down, then takes the pose you hold as straight ahead', async () => {
  const { sim, controller, run, state, diagnostics } = await harness();
  try {
    await controller.open('Long.md');
    // Tap on the phone while looking down at it, then look up to read.
    await run('IMU -30 0 0 0');
    await run('TICK 200');
    await controller.recenter(2000);
    await run('TICK 300');
    assert.equal((await state()).hint, 'Look ahead: recentering in 2');
    await run('IMU 15 0 0 0');
    await run('TICK 1000');
    assert.equal((await state()).hint, 'Look ahead: recentering in 1');
    await run('TICK 800');
    let view = await state();
    assert.equal(view.hint, 'Recentered');
    assert.equal(view.pageIndex, 0, 'moving during the countdown must not page');
    assert.ok(diagnostics.includes('recentered'));

    // 15 degrees up is now straight ahead: holding it does nothing...
    await run('TICK 2500');
    assert.equal((await state()).pageIndex, 0);
    // ...and 20 degrees below it pages down.
    await run('IMU -5 0 0 0');
    await run('TICK 600');
    assert.equal((await state()).pageIndex, 1);

    // Recentering also resumes head control after a tap paused it.
    await run('IMU 0 0 0 0');
    await run('TICK 1000');
    await run(`BTN ${BUTTON.primary} ${ACTION.single}`);
    assert.equal((await state()).headEnabled, 0);
    await controller.recenter(500);
    await run('TICK 1000');
    view = await state();
    assert.equal(view.headEnabled, 1);
    assert.equal(view.hint, 'Recentered');
  } finally {
    sim.close();
  }
});

test('the tilt centre stays put while reading: no ratchet after page turns, no drift', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    await run('TICK 2000'); // page turns wait 2 s after a note opens
    // Page down five times, each time coming back up 5 degrees short.
    for (let page = 1; page <= 5; page += 1) {
      await run('IMU -20 0 0 0');
      await run('TICK 500');
      await run('IMU -5 0 0 0');
      await run('TICK 1500');
      assert.equal((await state()).pageIndex, page);
    }
    // Still the original centre: 14 degrees down pages, as on the first page.
    await run('IMU -14 0 0 0');
    await run('TICK 500');
    assert.equal((await state()).pageIndex, 6);
    await run('IMU 0 0 0 0');
    await run('TICK 1500');

    // Reading a little lower for a long time does not move the centre either.
    await run('IMU -8 0 0 0');
    await run('TICK 30000');
    assert.equal((await state()).pageIndex, 6);
    await run('IMU -14 0 0 0');
    await run('TICK 500');
    assert.equal((await state()).pageIndex, 7);
  } finally {
    sim.close();
  }
});

test('a gentle nod opens the link; too gentle a move is logged with its speed', async () => {
  const { sim, controller, run, state, diagnostics } = await harness();
  try {
    await controller.open('Short.md');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    // Speed 50 is below the default nod threshold of 70: logged, no open.
    await run('IMU 0 0 0 -50');
    await run('TICK 120');
    await run('IMU 0 0 0 0');
    await run('TICK 120');
    await run('IMU 0 0 0 50');
    await run('TICK 120');
    await run('IMU 0 0 0 0');
    await run('TICK 200');
    assert.equal((await state()).title, 'Short');
    assert.ok(diagnostics.includes('up/down move peaked at 50, nod needs 70'), diagnostics.join('\n'));
    // Speed 90 (below the 120 link-turn threshold) is enough for a nod.
    await run('IMU 0 0 0 -90');
    await run('TICK 120');
    await run('IMU 0 0 0 90');
    await run('TICK 120');
    assert.equal((await state()).title, 'Other');
    // The slider is honoured.
    await run('IMU 0 0 0 0');
    await run('TICK 500');
    await controller.applySettings({ nodThreshold: 120 });
    await controller.open('Short.md');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run('IMU 0 0 0 -90');
    await run('TICK 120');
    await run('IMU 0 0 0 90');
    await run('TICK 120');
    assert.equal((await state()).title, 'Short');
  } finally {
    sim.close();
  }
});

test('tapping the phone text jumps the glasses to that spot, keeping the layout', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    const text = controller.current.rendered.text;
    const target = Buffer.byteLength(text.slice(0, text.indexOf('Section 20\n')));
    await controller.jumpTo(target + 5);
    let view = await state();
    assert.match(view.page, /^Section 20$/mu);
    assert.ok(controller.page.pageStart <= target + 5 && controller.page.pageEnd > target + 5);
    assert.equal(controller.history.length, 0, 'a jump is not a link: no history entry');
    const jumped = view.pageIndex;
    // Paging continues from there.
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    assert.equal((await state()).pageIndex, jumped + 1);
    // Back near the top, and past the end clamps to the last page.
    await controller.jumpTo(3);
    assert.equal((await state()).pageIndex, 0);
    await controller.jumpTo(10 ** 9);
    view = await state();
    assert.equal(view.complete, 1);
    assert.equal(view.pageIndex, view.pageCount - 1);
  } finally {
    sim.close();
  }
});

test('a link on the first line keeps the top of its box above the text', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('TopLink.md');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    const view = await state();
    assert.equal(view.selectedText, 'Other');
    const [box] = view.boxes;
    // The text area starts at y 40; the box starts 2 px above it, below the
    // 30 px title line, instead of being cut off at the text area's edge.
    assert.equal(box.y, 38);
    assert.ok(box.y >= 30 && box.y < view.viewportTop);
  } finally {
    sim.close();
  }
});

test('the tutorial: page to the end of Start here, pick between its two links, open one, come back', async () => {
  const { sim, controller, run, state } = await harness({ vaultNotes: TUTORIAL_NOTES });
  try {
    await controller.open(TUTORIAL_START);
    let view = await state();
    assert.equal(view.title, 'Tutorial Doc 1');
    for (let guard = 0; guard < 20 && !view.complete || view.pageIndex + 1 < view.pageCount; guard += 1) {
      await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
      view = await state();
    }
    assert.equal(view.links, 2);
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    assert.equal((await state()).selectedText, 'Tutorial Doc 2: Links and going back');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    assert.equal((await state()).selectedText, 'Tutorial Doc 3: Continuous scrolling');
    await run(`BTN ${BUTTON.left} ${ACTION.trigger}`);
    await run('TICK 600');
    await run('IMU 0 0 0 -200');
    await run('TICK 120');
    await run('IMU 0 0 0 200');
    await run('TICK 120');
    view = await state();
    assert.equal(view.title, 'Tutorial Doc 2');
    assert.equal(view.links, 3);
    await run(`BTN ${BUTTON.primary} ${ACTION.long}`);
    await run(`BTN ${BUTTON.primary} ${ACTION.release}`);
    view = await state();
    assert.equal(view.title, 'Tutorial Doc 1');
    assert.equal(view.selectedText, 'Tutorial Doc 2: Links and going back');
  } finally {
    sim.close();
  }
});

test('a note opened mid-nod is not paged by the rest of the nod', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Short.md');
    await run('TICK 2000');
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    assert.equal((await state()).selectedText, 'Long > Section 33');
    await run('TICK 600');
    // Nod: up then down opens the link; the head carries on down and stays.
    await run('IMU 0 0 0 200');
    await run('TICK 120');
    await run('IMU -20 0 0 -200');
    await run('TICK 120');
    let view = await state();
    assert.equal(view.title, 'Long');
    const landed = view.pageIndex;
    await run('IMU -20 0 0 0');
    await run('TICK 1700');
    assert.equal((await state()).pageIndex, landed, 'no page turn in the first 2 s');
    // After the pause, the held look down pages as usual.
    await run('TICK 800');
    assert.equal((await state()).pageIndex, landed + 1);
  } finally {
    sim.close();
  }
});

test('a page break starts a new glasses page, keeping its links together', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Breaks.md');
    let view = await state();
    assert.equal(view.page, 'A\nOne.');
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    view = await state();
    assert.equal(view.page, 'B\nTwo Other and Short.');
    assert.deepEqual(view.bold, ['B']);
    assert.equal(view.links, 2);
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    view = await state();
    assert.equal(view.page, 'Three.');
    assert.equal(view.footer, '3 / 3');
    // Back up, and a jump into the second page lands there.
    await run(`BTN ${BUTTON.up} ${ACTION.trigger}`);
    assert.equal((await state()).page, 'B\nTwo Other and Short.');
    await controller.jumpTo(0);
    await controller.jumpTo(controller.current.rendered.text.indexOf('Two'));
    assert.equal((await state()).pageIndex, 1);
  } finally {
    sim.close();
  }
});

test('the document-position line: top at the middle on opening, bottom at the middle at the end', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    let view = await state();
    // Text area: y 40 to 301, middle 170.
    assert.deepEqual(view.docLine, [view.middle, view.viewportBottom]);
    const tops = [];
    const lines = [view.docLine];
    while (true) {
      await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
      view = await state();
      if (view.hint === 'End of note') break;
      tops.push(view.docLine[0]);
      lines[view.pageIndex] = view.docLine;
      // Always "page / pages", the total estimated until the end is known.
      const footer = /^(\d+) \/ (\d+)$/u.exec(view.footer);
      assert.ok(footer, `footer "${view.footer}"`);
      assert.equal(Number(footer[1]), view.pageIndex + 1);
      assert.ok(Number(footer[2]) > view.pageIndex);
    }
    // It only moves up as you read on (clipped at the top of the text area).
    assert.ok(tops.every((top, index) => index === 0 || top <= tops[index - 1]));
    assert.equal(view.complete, 1);
    assert.deepEqual(view.docLine, [view.viewportTop, view.middle]);
    // On the way down the page count was estimated; on the way back it is
    // known. The line should be in (nearly) the same place on every page.
    const lastPage = view.pageIndex;
    // Where the (possibly cut off) line's top really is, from its visible end.
    const length = view.viewportBottom - view.viewportTop;
    const topOf = (line) => (line[0] > view.viewportTop ? line[0] : line[1] - length);
    const steps = lines.slice(1).map((line, index) => topOf(lines[index]) - topOf(line));
    const even = length / lastPage;
    // Every page turn moves it up, by about one page's share, including the
    // last turn, when the estimated page count becomes exact.
    assert.ok(steps.every((step) => step >= 0 && step <= even * 2 + 1), steps.join(','));
    for (let index = lastPage - 1; index >= 1; index -= 1) {
      await run(`BTN ${BUTTON.up} ${ACTION.trigger}`);
    }
    // Back to the start: top at the middle again.
    await controller.jumpTo(0);
    view = await state();
    assert.deepEqual(view.docLine, [view.middle, view.viewportBottom]);
    // A note that fits one page counts as the start.
    await controller.open('Other.md');
    view = await state();
    assert.deepEqual(view.docLine, [view.middle, view.viewportBottom]);
  } finally {
    sim.close();
  }
});

test('the page count is exact soon after opening: the rest is laid out in the background', async () => {
  const { sim, controller, run, state, diagnostics } = await harness();
  try {
    await controller.open('Long.md');
    // One second, in short ticks so each window request is answered.
    for (let tick = 0; tick < 10; tick += 1) await run('TICK 100');
    let view = await state();
    assert.equal(view.complete, 1);
    assert.equal(view.footer, `1 / ${view.pageCount}`);
    assert.ok(view.pageCount > 20);
    assert.equal(controller.page.pageCount, view.pageCount, 'the phone hears the exact count');
    assert.ok(diagnostics.includes(`laid out all ${view.pageCount} pages`));
    // The page on screen keeps its link, and still does after reopening.
    assert.equal(view.links, 1);
    await controller.open('Long.md');
    await run('TICK 100');
    view = await state();
    assert.equal(view.links, 1);
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    assert.equal((await state()).selectedText, 'Short');
    // Paging still shows the right text after the scan moved the window.
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    view = await state();
    assert.equal(view.page, decoder.decode(controller.current.bytes.subarray(controller.page.pageStart, controller.page.pageEnd)).replace(/\n$/u, ''));
  } finally {
    sim.close();
  }
});

test('link turns: one movement moves one link; the swing back never steps', async () => {
  const { sim, controller, run, state, diagnostics } = await harness();
  const imu = async (h, z, ms) => {
    await run(`IMU 0 ${h} 0 ${z}`);
    await run(`TICK ${ms}`);
  };
  const flick = async (rate, back) => {
    await imu(rate, 0, 100);
    await imu(back, 0, 100);
    await imu(0, 0, 400);
  };
  const selected = async () => (await state()).selectedText;
  try {
    await controller.open('Short.md');
    // A look right with two bursts of speed 0.3 s apart: one link.
    await imu(200, 0, 100);
    await imu(0, 0, 200);
    await imu(200, 0, 100);
    assert.equal(await selected(), 'the other note');
    assert.ok(diagnostics.some((line) => /^turn right ignored: \d+ ms after the last step/u.test(line)),
      diagnostics.join('\n'));
    // Coming back to center fast does not step back.
    await imu(-150, 0, 160);
    await imu(0, 0, 300);
    assert.equal(await selected(), 'the other note');
    // The next look right steps once.
    await flick(200, -150);
    assert.equal(await selected(), 'Long > Section 33');
    // One slow, long turn right (1.2 s fast): still only one link, and the
    // fast swing back after holding it does not step left.
    await imu(800, 0, 1200);
    assert.equal(await selected(), 'Nowhere');
    await imu(0, 0, 800);
    await imu(-600, 0, 300);
    await imu(0, 0, 300);
    assert.equal(await selected(), 'Nowhere');
    // A gentle return (never past the threshold) still counts as back, so
    // a left flick straight after it steps back a link.
    await imu(200, 0, 160);
    assert.equal(await selected(), 'the other note', 'wrapped to the first link');
    await imu(0, 0, 100);
    await imu(-60, 0, 600);
    await imu(0, 0, 200);
    assert.ok(diagnostics.some((line) => line.startsWith('  back to center')), diagnostics.join('\n'));
    await flick(-200, 150);
    assert.equal(await selected(), 'Nowhere');
    // A quick right straight after a return is not held up by it.
    await imu(-200, 0, 100); // the head is centered: this left steps
    assert.equal(await selected(), 'Long > Section 33');
    await imu(200, 0, 120); // fast return
    await imu(0, 0, 120);
    await imu(0, 0, 300);
    await imu(200, 0, 100);
    assert.equal(await selected(), 'Nowhere');
    // An up/down swing during a turn is part of the turn, not a nod.
    await imu(0, 0, 600);
    await imu(-300, 100, 80);
    await imu(-300, -100, 80);
    await imu(0, 100, 80);
    await imu(0, -100, 80);
    await imu(0, 0, 400);
    const view = await state();
    assert.equal(view.title, 'Short', 'no link opened');
    // That left swing was the head coming back from the last right turn.
    assert.equal(view.selectedText, 'Nowhere');
    assert.ok(diagnostics.some((line) => line.startsWith('turn left is the return')), diagnostics.join('\n'));
  } finally {
    sim.close();
  }
});

test('a fixed square marks the middle of the position line', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    let view = await state();
    assert.deepEqual(view.docDot, [view.docLineX, view.middle, 10]);
    for (let page = 0; page < 5; page += 1) await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    view = await state();
    assert.deepEqual(view.docDot, [view.docLineX, view.middle, 10], 'the square does not move');
  } finally {
    sim.close();
  }
});

test('picking links with several flicks in a row does not count as shaking the display off', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Short.md');
    // Five right/left flicks (turn and come back), a short pause between each.
    for (let flick = 0; flick < 5; flick += 1) {
      await run(`IMU 0 ${flick % 2 ? -200 : 200} 0 0`);
      await run('TICK 100');
      await run(`IMU 0 ${flick % 2 ? 150 : -150} 0 0`);
      await run('TICK 100');
      await run('IMU 0 0 0 0');
      await run('TICK 400');
    }
    const view = await state();
    assert.equal(view.screenOn, 1);
    assert.notEqual(view.selectedText, '');
  } finally {
    sim.close();
  }
});

test('a ring: swipes page and pick links, a tap opens, a long press goes back', async () => {
  const { sim, controller, run, state, diagnostics } = await harness();
  try {
    assert.ok(diagnostics.some((line) => /ring input subscribe -> 0/u.test(line)));
    await controller.open('Long.md');
    await run(`RING ${RING.swipeDown} ${PHASE.down}`);
    assert.equal((await state()).pageIndex, 1);
    await run(`RING ${RING.swipeUp} ${PHASE.down}`);
    let view = await state();
    assert.equal(view.pageIndex, 0);
    // Swipe right picks the first link on the page; a tap opens it.
    await run(`RING ${RING.swipeRight} ${PHASE.down}`);
    assert.equal(selectedText(await state()), 'Short');
    await run('TICK 600');
    await run(`RING ${RING.tap} ${PHASE.down}`);
    view = await state();
    assert.equal(view.title, 'Short');
    assert.equal(controller.history.length, 1);
    // A long press comes back to where we were.
    await run(`RING ${RING.longPress} ${PHASE.down}`);
    view = await state();
    assert.equal(view.title, 'Long');
    assert.equal(controller.history.length, 0);
    assert.equal(selectedText(view), 'Short');
    // With nowhere to go back to, a long press counts down to exit, and any
    // ring gesture cancels it without acting.
    await run(`RING ${RING.longPress} ${PHASE.down}`);
    assert.equal((await state()).exitActive, 1);
    await run('TICK 1000');
    await run(`RING ${RING.swipeDown} ${PHASE.down}`);
    view = await state();
    assert.equal(view.exitActive, 0);
    assert.equal(view.pageIndex, 0);
    assert.equal(view.hint, 'Exit canceled');
    await run('TICK 4000');
    assert.equal((await state()).exited, 0);
    // A scroll wheel turns at most one page per notch burst.
    await run(`RING ${RING.wheel} ${PHASE.move} ${AXIS_WHEEL} -1`);
    await run(`RING ${RING.wheel} ${PHASE.move} ${AXIS_WHEEL} -1`);
    assert.equal((await state()).pageIndex, 1);
    await run('TICK 300');
    await run(`RING ${RING.wheel} ${PHASE.move} ${AXIS_WHEEL} 1`);
    assert.equal((await state()).pageIndex, 0);
    // Every ring event is logged for mapping a new ring.
    assert.ok(diagnostics.some((line) => /ring input key 49 phase 0 src 4/u.test(line)));
  } finally {
    sim.close();
  }
});

test('ring keys: a press opens on release, a held press goes back, swaps follow the phone', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Short.md');
    await run(`RING ${RING.right} ${PHASE.down}`);
    await run(`RING ${RING.right} ${PHASE.up}`);
    assert.equal(selectedText(await state()), 'the other note');
    // A short press opens the highlighted link when released.
    await run('TICK 600');
    await run(`RING ${RING.select} ${PHASE.down}`);
    assert.equal((await state()).title, 'Short');
    await run('TICK 100');
    await run(`RING ${RING.select} ${PHASE.up}`);
    assert.equal((await state()).title, 'Other');
    // Held: back once it has been down long enough; the release does nothing.
    await run(`RING ${RING.select} ${PHASE.down}`);
    await run('TICK 700');
    let view = await state();
    assert.equal(view.title, 'Short');
    await run(`RING ${RING.select} ${PHASE.up}`);
    view = await state();
    assert.equal(view.title, 'Short');
    assert.equal(controller.history.length, 0);
    assert.equal(selectedText(view), 'the other note');
    // The phone's "Ring: swap swipe left/right" flips the ring only.
    await controller.applySettings({ ringSwapLeftRight: true });
    await run(`RING ${RING.swipeLeft} ${PHASE.down}`);
    assert.equal(selectedText(await state()), 'Long > Section 33');
    await controller.applySettings({ ringSwapUpDown: true });
    await controller.open('Long.md');
    await run(`RING ${RING.swipeUp} ${PHASE.down}`);
    assert.equal((await state()).pageIndex, 1);
  } finally {
    sim.close();
  }
});

test('a ring that sends presses without releases still opens links, never goes back', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Short.md');
    await run(`RING ${RING.right} ${PHASE.down}`);
    await run('TICK 600');
    // The first lone press can't be told from a hold until the hold time is up.
    await run(`RING ${RING.select} ${PHASE.down}`);
    await run('TICK 700');
    let view = await state();
    assert.equal(view.title, 'Other');
    assert.equal(view.exitActive, 0);
    await run(`RING ${RING.back} ${PHASE.down}`);
    assert.equal((await state()).title, 'Short');
    // From then on a press acts at once.
    await run(`RING ${RING.select} ${PHASE.down}`);
    assert.equal((await state()).title, 'Other');
    await run('TICK 1000');
    view = await state();
    assert.equal(view.title, 'Other');
    assert.equal(controller.history.length, 1);
  } finally {
    sim.close();
  }
});

test('a first hold that repeats is a long press', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Short.md');
    await run(`RING ${RING.select} ${PHASE.down}`);
    await run('TICK 400');
    await run(`RING ${RING.select} ${PHASE.repeat}`);
    await run('TICK 300');
    assert.equal((await state()).exitActive, 1);
  } finally {
    sim.close();
  }
});

test('ring presets: touches mapped to plain keys work, one swipe is one page, home exits', async () => {
  const { sim, controller, run, state } = await harness();
  try {
    await controller.open('Long.md');
    // One swipe sent as a burst of scroll steps turns one page.
    for (let step = 0; step < 5; step++) {
      await run(`RING ${RING.scrollDown} ${PHASE.down} ${TOUCH_SOURCE}`);
      await run('TICK 60');
    }
    assert.equal((await state()).pageIndex, 1);
    await run('TICK 300');
    await run(`RING ${RING.scrollUp} ${PHASE.down} ${TOUCH_SOURCE}`);
    assert.equal((await state()).pageIndex, 0);
    await run(`RING ${RING.right} ${PHASE.down} ${TOUCH_SOURCE}`);
    await run('TICK 600');
    await run(`RING ${RING.select} ${PHASE.down} ${TOUCH_SOURCE}`);
    assert.equal((await state()).title, 'Short');
    await run('TICK 1000');
    assert.equal((await state()).title, 'Short');
    await run(`RING ${RING.back} ${PHASE.down} ${TOUCH_SOURCE}`);
    assert.equal((await state()).title, 'Long');
    await run(`RING ${RING.home} ${PHASE.down}`);
    assert.equal((await state()).exited, 1);
  } finally {
    sim.close();
  }
});

test('a tap that comes with the swipe does not open the link before it is seen', async () => {
  const { sim, controller, run, state, diagnostics } = await harness();
  try {
    await controller.open('Short.md');
    // Swipe and touch tap together: the link is highlighted, not opened.
    await run(`RING ${RING.swipeRight} ${PHASE.down}`);
    await run('TICK 100');
    await run(`RING ${RING.tap} ${PHASE.down}`);
    let view = await state();
    assert.equal(view.title, 'Short');
    assert.equal(selectedText(view), 'the other note');
    assert.equal(view.hint, 'Tap to open');
    assert.ok(diagnostics.some((line) => /ring select ignored: 100 ms after the swipe/u.test(line)));
    // The same with a key pressed at once and released later.
    await run(`RING ${RING.right} ${PHASE.down}`);
    await run(`RING ${RING.right} ${PHASE.up}`);
    await run(`RING ${RING.select} ${PHASE.down}`);
    await run('TICK 550');
    await run(`RING ${RING.select} ${PHASE.up}`);
    view = await state();
    assert.equal(view.title, 'Short');
    // Once the highlight has been up for a moment, a tap opens it.
    await run(`RING ${RING.tap} ${PHASE.down}`);
    assert.notEqual((await state()).title, 'Short');
  } finally {
    sim.close();
  }
});

test('a small nod made while swiping does not open the link', async () => {
  const { sim, controller, run, state, diagnostics } = await harness();
  const nod = async () => {
    for (const rate of [-250, 250, 0]) {
      await run(`IMU 0 0 0 ${rate}`);
      await run('TICK 120');
    }
  };
  try {
    await controller.open('Short.md');
    await run('TICK 1000');
    await run(`RING ${RING.swipeRight} ${PHASE.down}`);
    await nod();
    const view = await state();
    assert.equal(view.title, 'Short');
    assert.equal(selectedText(view), 'the other note');
    assert.ok(diagnostics.some((line) => /nod ignored: \d+ ms after the swipe/u.test(line)));
    await run('TICK 1500');
    await nod();
    assert.equal((await state()).title, 'Other');
  } finally {
    sim.close();
  }
});

test('without the input extension, ring keys still arrive as buttons; back counts down', async () => {
  const { sim, controller, run, state, diagnostics } = await harness({ env: { SIM_NO_INPUT: '1' } });
  try {
    assert.ok(diagnostics.some((line) => /ring input extension not on this firmware/u.test(line)));
    await controller.open('Short.md');
    // A press reported twice (two actions at once) moves one link.
    await run(`BTN ${BUTTON.right} ${ACTION.single}`);
    await run(`BTN ${BUTTON.right} ${ACTION.trigger}`);
    assert.equal(selectedText(await state()), 'the other note');
    await run(`BTN ${BUTTON.back} ${ACTION.trigger}`);
    assert.equal((await state()).exitActive, 1);
    await run(`BTN ${BUTTON.down} ${ACTION.trigger}`);
    const view = await state();
    assert.equal(view.exitActive, 0);
    assert.equal(view.exited, 0);
  } finally {
    sim.close();
  }
});
