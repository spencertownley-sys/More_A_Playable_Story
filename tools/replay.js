// MORE. — scripted playthroughs
//
//   node tools/replay.js            run every playthrough
//   node tools/replay.js ch1 ch2    run the named ones
//   node tools/replay.js --list     list them
//
// Each playthrough loads play.html in headless Chromium (Playwright) and plays
// through the game's own keyboard handler on a stepped clock, so a 25 minute
// run takes a few seconds and is the same every time. It exits 1 if a check
// fails or the page logs an error.
//
//   HASHES=out.json   also write a hash of the screen at every checkpoint, to
//                     compare two versions of the game frame for frame
//   SHOTS=dir         write the game's frame (384x288) at each named checkpoint
//   SAID=1            print every line of dialog
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.mp3': 'audio/mpeg', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp' };

function serve() {
  const srv = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

// --- the bot that runs inside the page ----------------------------------------------------
// One call does one job and returns what it saw.
function bot(job) {
  const M = window.MORE;
  const out = { said: [], hashes: [] };
  const hash = (label) => {
    const cv = document.getElementById('screen');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let h = 2166136261;
    for (let i = 0; i < d.length; i += 4) {
      h = Math.imul(h ^ d[i], 16777619);
      h = Math.imul(h ^ d[i + 1], 16777619);
      h = Math.imul(h ^ d[i + 2], 16777619);
    }
    out.hashes.push(label + ':' + (h >>> 0).toString(16));
  };
  let ticks = 0;
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      window.__frame(16.7);
      if (job.hash && ++ticks % 600 === 0) hash('t' + ticks);
    }
  };
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
  const tap = (code) => {
    key(code, true);
    tick(2);
    key(code, false);
    tick(2);
  };
  const CODE = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', A: 'KeyZ', B: 'KeyX', SEL: 'ShiftLeft', START: 'Enter' };
  // "left left A+ right A- B": taps, with A+ / A- to hold and release A
  const keys = (str) =>
    str.split(' ').forEach((m) => {
      if (m === 'A+') {
        key('KeyZ', true);
        tick(2);
      } else if (m === 'A-') {
        key('KeyZ', false);
        tick(2);
      } else if (m === 'up' || m === 'down' || m === 'left' || m === 'right') {
        key(CODE[m], true);
        tick(1);
        key(CODE[m], false);
        tick(9);
      } else tap(CODE[m]);
    });
  const scene = () => M.debug.scene;
  const st = () => (scene() === 'sky' && M.debug.sky ? M.debug.sky.st : scene() === 'world' && M.debug.world ? M.debug.world.st : scene() === 'company' && M.debug.net ? M.debug.net.st : scene() === 'town' && M.debug.town ? M.debug.town.st : M.debug.factory ? M.debug.factory.st : null);
  let last = null;
  const listen = () => {
    const d = M.dialog;
    if (!d.active) return;
    const k = d.who + '|' + d.page + '|' + d.pages.map((p) => p.join(' ')).join(' ');
    if (k === last) return;
    last = k;
    out.said.push(d.who + ': ' + d.pages.map((p) => p.join(' ')).join(' ') + (d.choices ? ' [' + d.choices.join(' / ') + ']' : ''));
  };
  // Answer a dialog: the first choice, unless the job names a different one.
  const answer = () => {
    const d = M.dialog;
    if (d.choices && job.pick) {
      for (const label in job.pick) {
        const i = d.choices.indexOf(label);
        if (i < 0 || job.pick[label] <= 0 || d.chars < d.pageLen()) continue;
        job.pick[label]--;
        while (d.sel !== i) keys('down');
        break;
      }
    }
    tap('KeyZ');
  };
  const cells = () => {
    const f = M.debug.factory;
    return f.cells
      .map((e, i) => (e ? (i % f.cfg.cols) + ',' + Math.floor(i / f.cfg.cols) + ':' + (e.t === 'belt' ? 'b' + e.dir : e.kind) : null))
      .filter(Boolean)
      .join(' ');
  };

  if (job.do === 'keys') {
    keys(job.keys);
    tick(job.after || 30);
  } else if (job.do === 'until') {
    // press A (and now and then START) until the named scene is up
    let n = 0;
    while (scene() !== job.scene && n++ < (job.max || 4000)) {
      listen();
      tap(n % 7 === 6 ? 'Enter' : 'KeyZ');
      tick(6);
    }
  } else if (job.do === 'build') {
    // wait for the floor to go quiet for 5 seconds, then press the keys
    let quiet = 0;
    let n = 0;
    while (quiet < 300 && n++ < 40000 && scene() === 'factory') {
      listen();
      if (M.dialog.active) {
        answer();
        quiet = 0;
      } else {
        tick(4);
        quiet += 4;
      }
    }
    if (scene() === 'factory') {
      keys(job.keys);
      tick(20);
      out.cells = cells();
    }
  } else if (job.do === 'run') {
    // let the line run, answering dialog, until the test is true or the scene changes
    const test = new Function('st', 'return ' + (job.until || 'false'));
    let n = 0;
    while (scene() === 'factory' && n < (job.max || 600000)) {
      listen();
      if (M.dialog.active) {
        answer();
        n += 4;
      } else {
        tick(16);
        n += 16;
        if (test(st())) break;
      }
    }
  } else if (job.do === 'town') {
    // Chapter 3: play the county map the way a careful player would, by keys.
    const town = M.debug.town.town;
    const s = st();
    const centre = (p) => [p.x + p.w / 2, p.y + p.h / 2];
    // walk the cursor to a place with the arrow keys
    const go = (target) => {
      let tries = 0;
      while (s.at !== target.id && tries++ < 60) {
        const [cx, cy] = centre(town.by[s.at]);
        const [tx, ty] = centre(target);
        const dx = tx - cx;
        const dy = ty - cy;
        const first = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        const second = Math.abs(dx) > Math.abs(dy) ? (dy > 0 ? 'down' : 'up') : dx > 0 ? 'right' : 'left';
        const before = s.at;
        keys(tries % 9 === 8 ? ['up', 'right', 'down', 'left'][tries % 4] : first);
        if (s.at === before) keys(second);
      }
      return s.at === target.id;
    };
    const test = new Function('st', 'town', 'return ' + (job.until || 'false'));
    let n = 0;
    let acted = 0;
    out.orders = 0;
    while (scene() === 'town' && n < (job.max || 400000)) {
      listen();
      if (M.dialog.active) {
        answer();
        n += 4;
        continue;
      }
      tick(8);
      n += 8;
      if (test(s, town)) break;
      if (n - acted < 60 || s.backdrop) continue;
      acted = n;
      const free = town.places.filter((p) => !p.job);
      const builds = free.filter((p) => p.s === 'owned' && town.reaches(p));
      const roads = free.filter((p) => p.kind === 'public' && p.s === 'wild' && town.reaches(p));
      const buys = free.filter((p) => p.s === 'wild' && p.sale && s.money >= town.price(p)).sort((a, b) => town.price(a) - town.price(b));
      const near = buys.filter((p) => town.reaches(p));
      const pick = builds[0] || roads[0] || near[0] || buys[0];
      // now and then, make an offer where none will be taken (the scrapyard)
      const target = pick || (job.poke && !s.asked['offer_' + job.poke] && town.by[job.poke].s === 'wild' && !town.by[job.poke].sale ? town.by[job.poke] : null);
      if (!target) continue;
      if (!go(target)) {
        out.stuck = (out.stuck || 0) + 1;
        continue;
      }
      if (s.tool !== 'build') keys('SEL');
      keys('A');
      out.orders++;
    }
    out.day = Math.round(s.day);
    out.money = Math.round(s.money);
    out.left = town.left([]).map((p) => p.id);
    out.minutes = +(n / 3600).toFixed(1);
  } else if (job.do === 'net') {
    // Chapter 4: set every switch to send orders each way in turn, by keys.
    const net = M.debug.net.net;
    const s = st();
    const go = (target) => {
      let tries = 0;
      while (s.at !== target.id && tries++ < 40) {
        const cur = net.by[s.at];
        const dx = target.x - cur.x;
        const dy = target.y - cur.y;
        const first = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        const second = Math.abs(dx) >= Math.abs(dy) ? (dy > 0 ? 'down' : 'up') : dx > 0 ? 'right' : 'left';
        const before = s.at;
        keys(tries % 7 === 6 ? ['up', 'right', 'down', 'left'][tries % 4] : first);
        if (s.at === before && (dx && dy)) keys(second);
      }
      return s.at === target.id;
    };
    const test = new Function('st', 'net', 'return ' + (job.until || 'false'));
    let n = 0;
    let acted = 0;
    while (scene() === 'company' && n < (job.max || 400000)) {
      listen();
      if (M.dialog.active) {
        answer();
        n += 4;
        continue;
      }
      tick(8);
      n += 8;
      if (test(s, net)) break;
      if (n - acted < 90 || s.backdrop || s.paused) continue;
      acted = n;
      const sw = net.nodes.find((x) => net.isSwitch(x) && net.awake(x) && x.mode !== x.exits.length);
      if (!sw) continue;
      if (!go(sw)) {
        out.stuck = (out.stuck || 0) + 1;
        continue;
      }
      let presses = 0;
      while (sw.mode !== sw.exits.length && presses++ < 5) keys('A');
    }
    out.day = Math.round(s.day);
    out.online = s.online;
    out.best = s.best;
    out.copied = s.copied;
    out.priority = s.priority;
    out.dropped = s.dropped;
    out.minutes = +((s.time || 0) / 60).toFixed(1);
  } else if (job.do === 'world') {
    // Chapter 5: hold the marker still and throw when the land comes round;
    // move it now and then to reach other latitudes.
    const dbg = M.debug.world;
    const s = st();
    const test = new Function('st', 'world', 'return ' + (job.until || 'false'));
    let n = 0;
    let moved = 0;
    out.throws = 0;
    // wait without drawing every frame: the globe is the slow part
    const skip = (k) => window.__frame(k * 16.7);
    while (scene() === 'world' && n < (job.max || 600000)) {
      listen();
      if (M.dialog.active) {
        answer();
        n += 4;
        continue;
      }
      skip(4);
      n += 4;
      if (test(s, dbg.world)) break;
      const v = dbg.predict();
      const good = v === 'land' || v === 'city';
      if (dbg.world.ready() && good) {
        tap('KeyZ');
        out.throws++;
      } else if (n - moved > 600) {
        // nothing has come round here for a while: line the marker up with the
        // latitude of some land that is still open
        moved = n;
        const open = dbg.world.cells.filter((c) => !c.taken && (c.kind === 'land' || (c.kind === 'city' && s.cities)));
        if (!open.length) continue;
        const target = open[(n / 600) % open.length | 0];
        const wantY = -Math.sin((dbg.world.centre(target)[1] * Math.PI) / 180) * 80;
        const m = dbg.marker;
        let guard = 0;
        while (Math.abs(m.x) > 4 && guard++ < 80) {
          key(CODE[m.x > 0 ? 'left' : 'right'], true);
          tick(2);
          key(CODE[m.x > 0 ? 'left' : 'right'], false);
          tick(1);
        }
        guard = 0;
        while (Math.abs(m.y - wantY) > 4 && guard++ < 120) {
          const d = m.y > wantY ? 'up' : 'down';
          const before = m.y;
          key(CODE[d], true);
          tick(2);
          key(CODE[d], false);
          tick(1);
          if (Math.abs(m.y - before) < 0.5) break; // at the edge of the globe
        }
      }
    }
    out.minutes = +((s.time || 0) / 60).toFixed(1);
    out.day = Math.round(s.fracAll * 100);
    out.spires = s.spires;
    out.cities = s.cities;
    out.grid = s.grid;
    out.sci = s.sci;
    out.voicemail = s.voicemail;
    out.fracOpen = s.fracOpen;
  } else if (job.do === 'sky') {
    // Chapter 6: look for an aim and a power that reach something not yet
    // taken, turn to it, and launch. A pause before each launch stands in for
    // a person lining the shot up.
    const dbg = M.debug.sky;
    const s = st();
    const test = new Function('st', 'sky', 'return ' + (job.until || 'false'));
    const open = (id) => id && dbg.sky.by[id] && !dbg.sky.by[id].taken;
    let n = 0;
    out.launches = 0;
    const skip = (k) => window.__frame(k * 16.7);
    while (scene() === 'sky' && n < (job.max || 600000)) {
      if (test(s, dbg.sky)) break;
      listen();
      if (M.dialog.active) {
        answer();
        n += 4;
        continue;
      }
      skip(4);
      n += 4;
      if (test(s, dbg.sky)) break;
      if (!s.flags.intro || !dbg.sky.ready() || dbg.sky.probes.length > 1) continue;
      if (open(dbg.sky.foresee(s.aim, s.power))) {
        tap('KeyZ');
        out.launches++;
        // (in short steps, so the moment a step is waiting for is not slept through)
        for (let k = 0; k < 30 && !M.dialog.active && !test(s, dbg.sky); k++) skip(5);
        n += 150;
        continue;
      }
      // the nearest setting, in key presses, that reaches something
      let best = null;
      for (let p = 0; p < 10; p++) {
        for (let a = 0; a < 360; a += 3) {
          if (!open(dbg.sky.foresee(a, p))) continue;
          const turn = Math.min((a - s.aim + 360) % 360, (s.aim - a + 360) % 360) / 3;
          const cost = turn + Math.abs(p - s.power) * 2;
          if (!best || cost < best.cost) best = { a, p, cost };
        }
      }
      if (!best) {
        skip(30);
        n += 30;
        continue;
      }
      let guard = 0;
      while (s.power !== best.p && guard++ < 12) tap(CODE[s.power < best.p ? 'up' : 'down']);
      const dir = (best.a - s.aim + 360) % 360 <= 180 ? 'right' : 'left';
      guard = 0;
      while (s.aim !== best.a && guard++ < 130) tap(CODE[dir]);
      n += 40;
    }
    out.minutes = +((s.time || 0) / 60).toFixed(1);
    out.taken = s.taken;
    out.rings = s.rings;
    out.ship = s.ship.state;
    out.lift = s.lift;
    out.launches = out.launches;
  } else if (job.do === 'watch') {
    // the epilogues and credits: let it play, answering dialog, until the test
    // is true. With fight, move the cursor back to KEEP whenever it leaves.
    const test = new Function('M', 'e', 'return ' + job.until);
    let n = 0;
    while (n++ < (job.max || 20000) && !test(M, M.debug.epilogue || {})) {
      listen();
      const c = (M.debug.epilogue || {}).choice;
      if (M.dialog.active) tap('KeyZ');
      else if (job.fight && c && c.sel === 1 && !M.debug.epilogue.freed) tap(CODE.left);
      else if (job.press) tap(CODE[job.press] || job.press);
      tick(4);
    }
    const e = M.debug.epilogue || {};
    out.epi = { by: e.choice && e.choice.by, moves: e.choice && e.choice.moves, freed: e.freed, shipRow: e.shipRow, note: e.note, phase: e.phase };
  } else if (job.do === 'wait') {
    tick(job.ticks);
  }
  if (job.hash) hash('end');
  const s = st();
  out.scene = scene();
  if (s) {
    out.clips = s.clips;
    out.flags = Object.keys(s.flags);
    out.crew = s.crew;
    out.inv = s.inv;
    out.refusals = s.refusals;
    out.chapter = scene() === 'sky' ? 6 : scene() === 'world' ? 5 : scene() === 'company' ? 4 : scene() === 'town' ? 3 : M.debug.factory ? M.debug.factory.cfg.id : 0;
  }
  out.save = JSON.parse(localStorage.getItem('more.save.v2') || 'null');
  out.oldSave = !!localStorage.getItem('more.save.v1');
  return out;
}

// --- the playthroughs --------------------------------------------------------------------
// The floor in Chapter 1: lay belt spool > cutter > bender > bin in one stroke.
const CH1_LINE = 'left left up A+ right right right right down left left down down right right right right right A-';
// Chapter 2, from the drone's start: connect spool > Tomas > Bea > Otis.
const CH2_LINE2 = 'left left left down A+ right right right right right right right right A-';
// Take the belt into Tomas's bench away, stand a new cutter below it and run wire round to Bea.
const CH2_PAST_TOMAS = 'left left left left left left left B down right SEL A left left up A+ down right right right right right up A-';
// A new bender in place of the belt under Bea, and on to Otis.
const CH2_PAST_BEA = 'down B SEL A A+ right right right up A-';
// A new bin in place of the belt under Otis.
const CH2_PAST_OTIS = 'down B SEL A up';

const ch1Steps = (pick) => [
  { name: 'ch1 lay the line', do: 'build', keys: CH1_LINE, shot: 'ch1-line', expect: (r) => /4,0:b2 .*6,3:b1/.test(r.cells) || 'the line was not laid: ' + r.cells },
  { name: 'ch1 to the end card', do: 'run', pick, shot: 'ch1-end', expect: (r) => (r.scene === 'chapterEnd' && r.clips >= 750) || 'did not reach the end card: ' + r.scene + ' at ' + r.clips },
];
const ch2Steps = (pick) => [
  { name: 'ch2 intro', do: 'run', until: 'st.flags.intro', max: 30000, expect: (r) => r.crew.otis === 'here' || 'the crew did not arrive' },
  { name: 'ch2 connect line two', do: 'build', keys: CH2_LINE2, shot: 'ch2-line2', expect: (r) => /1,2:b1 .*7,2:b1/.test(r.cells) || 'line two was not laid: ' + r.cells },
  { name: 'ch2 to the new cutter', do: 'run', until: '(st.inv.cutter2||0)>0', max: 200000, expect: (r) => r.inv.cutter2 === 1 || 'no new cutter' },
  { name: 'ch2 route past Tomas', do: 'build', keys: CH2_PAST_TOMAS, shot: 'ch2-past-tomas', expect: (r) => /2,3:cutter2/.test(r.cells) || 'the new cutter was not placed: ' + r.cells },
  { name: 'ch2 Tomas goes home', do: 'run', until: '(st.inv.bender2||0)>0', max: 200000, expect: (r) => r.crew.tomas === 'gone' || 'Tomas is still here' },
  { name: 'ch2 route past Bea', do: 'build', keys: CH2_PAST_BEA, expect: (r) => /5,3:bender2/.test(r.cells) || 'the new bender was not placed: ' + r.cells },
  { name: 'ch2 Bea goes home', do: 'run', until: '(st.inv.bin2||0)>0', max: 200000, expect: (r) => r.crew.bea === 'gone' || 'Bea is still here' },
  { name: 'ch2 route past Otis', do: 'build', keys: CH2_PAST_OTIS, shot: 'ch2-past-otis', expect: (r) => /8,3:bin2/.test(r.cells) || 'the new bin was not placed: ' + r.cells },
  { name: 'ch2 Otis goes home', do: 'run', until: '(st.inv.spool2||0)>0', max: 200000, shot: 'ch2-crew-gone', expect: (r) => r.crew.otis === 'gone' || 'Otis is still here' },
  { name: 'ch2 to the end card', do: 'run', pick, shot: 'ch2-end', expect: (r) => (r.scene === 'chapterEnd' && r.flags.includes('night')) || 'did not reach the end card: ' + r.scene },
];
const toTitle = { name: 'boot to title', do: 'until', scene: 'title', max: 400, expect: (r) => r.scene === 'title' || 'no title screen' };
const endCard = (n) => ({ name: 'end card ' + n, do: 'wait', ticks: 700, shot: 'end-card-' + n });

const RUNS = {
  // A new game: title, prologue, Chapter 1, straight on into Chapter 2, back to the title.
  full: {
    about: 'new game through Chapter 1 and Chapter 2',
    steps: [
      toTitle,
      { name: 'NEW GAME', do: 'keys', keys: 'A up up A' },
      { name: 'prologue', do: 'until', scene: 'factory', shot: 'ch1-start', expect: (r) => r.scene === 'factory' || 'the prologue did not reach the floor' },
      ...ch1Steps(),
      endCard(1),
      { name: 'into Chapter 2', do: 'until', scene: 'factory', max: 800, shot: 'ch2-start', expect: (r) => r.scene === 'factory' || 'Chapter 2 did not start' },
      ...ch2Steps(),
      endCard(2),
      { name: 'on to Chapter 3', do: 'until', scene: 'town', max: 800, expect: (r) => r.scene === 'town' || 'Chapter 3 did not start' },
    ],
  },
};

// Saves to start from. V1 is the format the first two chapters shipped with.
const V2 = (data) => ({ key: 'more.save.v2', data: Object.assign({ v: 2 }, data) });
const V1 = (data) => ({ key: 'more.save.v1', data: Object.assign({ v: 1 }, data) });
const AFTER_CH1 = { chapter: 1, done: { 1: true }, unlocked: 2, entry: { 1: 0 }, clips: '767', refusals: { 1: 1 }, shorter: true, board: { flags: { intro: true }, inv: { cutter: 1, bender: 1 }, layout: [] } };
const MID_CH2_BOARD = {
  flags: { intro: true, packed: true, hint_parts: true, order: true, home_tomas: true },
  inv: { cutter: 0, bender: 0, cutter2: 0, bender2: 1 },
  full: true,
  base: 767,
  crew: { tomas: 'gone', bea: 'here', otis: 'here' },
  speed: 1,
  cold: 0.14,
  concrete: [32],
  sentOrder: ['tomas'],
  packed: 30,
  layout: [
    ['spool', 0, 0], ['cutter', 2, 0], ['bender', 4, 0], ['box', 6, 0], ['spool', 0, 2], ['bench_bend', 5, 2], ['bench_pack', 8, 2],
  ].map(([kind, c, r]) => ({ c, r, t: 'm', kind, fixed: true })).concat(
    [{ c: 2, r: 2, t: 'm', kind: 'bench_cut', fixed: false }, { c: 2, r: 3, t: 'm', kind: 'cutter2', fixed: false }],
    [[1, 0, 1], [3, 0, 1], [5, 0, 1], [3, 2, 1], [4, 2, 1], [6, 2, 1], [7, 2, 1], [0, 3, 1], [1, 3, 1], [3, 3, 1], [4, 3, 1], [5, 3, 0]].map(([c, r, dir]) => ({ c, r, t: 'belt', dir }))
  ),
};
const AFTER_CH2 = { chapter: 2, done: { 1: true, 2: true }, unlocked: 3, entry: { 1: 0, 2: 767 }, clips: '2673', refusals: { 1: 1, 2: 0 }, shorter: true, board: { flags: { intro: true }, inv: {}, full: true, base: 767, crew: {}, layout: [] } };
// Chapter 3 in stages, so a failure says where the chapter stopped.
const ch3Steps = () => [
  { name: 'ch3 first purchase', do: 'town', until: 'st.flags.sold1', max: 60000, shot: 'ch3-start', expect: (r) => r.flags.includes('sold1') || 'nothing was bought' },
  { name: 'ch3 first factory', do: 'town', until: 'st.flags.built1', max: 60000, expect: (r) => r.flags.includes('built1') || 'nothing was built' },
  { name: 'ch3 the substation', do: 'town', poke: 'scrap', until: 'st.flags.dot', max: 200000, shot: 'ch3-dark', expect: (r) => (r.flags.includes('names') && r.flags.includes('power') && r.flags.includes('dot')) || 'flags: ' + r.flags + ' day ' + r.day },
  { name: 'ch3 into the gym', do: 'town', poke: 'scrap', until: 'st.backdrop', max: 300000, expect: (r) => r.scene === 'town' || 'left the map' },
  { name: 'ch3 Ruth speaks', do: 'keys', keys: 'A A A A', after: 200, shot: 'ch3-meeting' },
  { name: 'ch3 the town meeting', do: 'town', poke: 'scrap', until: 'st.flags.meeting', max: 300000, shot: 'ch3-after-meeting', expect: (r) => (r.flags.includes('meeting') && r.flags.includes('kid')) || 'flags: ' + r.flags + ' day ' + r.day },
  { name: 'ch3 the school and the water', do: 'town', until: 'st.flags.school && st.flags.water && st.flags.gus_yes', max: 300000, shot: 'ch3-grey-river', expect: (r) => (r.flags.includes('school') && r.flags.includes('water') && r.flags.includes('gus_no')) || 'flags: ' + r.flags + ' left ' + r.left },
  { name: 'ch3 the last street', do: 'town', until: 'st.flags.marisol', max: 300000, shot: 'ch3-last-street', expect: (r) => r.flags.includes('marisol') || 'flags: ' + r.flags + ' left ' + r.left },
  { name: 'ch3 night falls', do: 'town', until: 'st.night > 0.7 && st.flags.ruth_house', max: 100000, expect: (r) => r.scene === 'town' || 'left the map' },
  { name: 'ch3 one lit window', do: 'wait', ticks: 200, shot: 'ch3-night' },
  { name: 'ch3 to the end card', do: 'town', max: 100000, expect: (r) => r.scene === 'chapterEnd' || 'did not reach the end card: ' + r.scene },
];
const ch3Save = (refusals, deal) => ({ name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[3] && r.save.chapter === 3 && r.save.refusals[3] === refusals[3] && !!r.save.board.deal === deal && r.save.entry[3] === 2673 && Number(r.save.clips) > 1e7) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, refusals: r.save.refusals, entry: r.save.entry, clips: r.save.clips, deal: r.save.board.deal }) });
const AFTER_CH3 = { chapter: 3, done: { 1: true, 2: true, 3: true }, unlocked: 4, entry: { 1: 0, 2: 767, 3: 2673 }, clips: '61000000', refusals: { 1: 1, 2: 1, 3: 2 }, shorter: true, board: { flags: { intro: true }, town: { places: [], jobs: [] } } };
const ch4Open = () => [toTitle, CONTINUE, { name: 'to the board', do: 'until', scene: 'company', max: 800, expect: (r) => r.scene === 'company' || 'Chapter 4 did not start' }];
const ch4Steps = () => [
  { name: 'ch4 first warehouses', do: 'net', until: 'st.flags.first', max: 60000, shot: 'ch4-start', expect: (r) => r.flags.includes('first') || 'no warehouse came online' },
  { name: 'ch4 the exchange', do: 'net', until: 'st.flags.exchange', max: 200000, shot: 'ch4-exchange', expect: (r) => r.flags.includes('exchange') || 'flags: ' + r.flags },
  { name: 'ch4 the bank', do: 'net', until: 'st.flags.bank', max: 300000, shot: 'ch4-bank', expect: (r) => (r.flags.includes('bank') && r.flags.includes('kid') && r.flags.includes('priority') && r.priority && r.copied) || 'flags: ' + r.flags + ' copied ' + r.copied + ' priority ' + r.priority },
  { name: 'ch4 head office', do: 'net', until: 'st.flags.listen', max: 400000, shot: 'ch4-full', expect: (r) => (r.flags.includes('office') && r.best >= 8) || 'flags: ' + r.flags + ' best ' + r.best },
  { name: 'ch4 at the breaker', do: 'net', until: 'st.backdrop', max: 100000, expect: (r) => r.scene === 'company' || 'left the board' },
  { name: 'ch4 Ruth and Gus', do: 'keys', keys: 'A A', after: 200, shot: 'ch4-breaker' },
  { name: 'ch4 the building goes dark', do: 'net', until: 'net.by.pip.dark', max: 100000, shot: 'ch4-dark', expect: (r) => r.scene === 'company' || 'left the board' },
  { name: 'ch4 the tower', do: 'net', until: "st.backdrop === 'spire_bg'", max: 100000, expect: (r) => r.flags.includes('after') || 'flags: ' + r.flags },
  { name: 'ch4 dawn', do: 'wait', ticks: 260, shot: 'ch4-spire' },
];
const ch4Save = (refusals, copied) => ({ name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[4] && r.save.chapter === 4 && !r.save.ending && (typeof refusals === 'function' ? refusals(r.save.refusals[4]) : r.save.refusals[4] === refusals) && r.save.board.copied === copied && Number(r.save.clips) > 1e9) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, refusals: r.save.refusals, clips: r.save.clips, copied: r.save.board.copied, ending: r.save.ending }) });
const AFTER_CH4 = { chapter: 4, done: { 1: true, 2: true, 3: true, 4: true }, unlocked: 5, entry: { 1: 0, 2: 767, 3: 2673, 4: 61000000 }, clips: '14000000000', refusals: { 1: 1, 2: 1, 3: 2, 4: 0 }, shorter: true, board: { flags: { intro: true }, copied: true, net: { nodes: [] } } };
const AFTER_CH5 = { chapter: 5, done: { 1: true, 2: true, 3: true, 4: true, 5: true }, unlocked: 6, entry: { 1: 0, 2: 767, 3: 2673, 4: 61000000, 5: 14000000000 }, clips: '5000000000000000000', refusals: { 1: 1, 2: 1, 3: 2, 4: 0, 5: 0 }, shorter: true, voicemail: true, board: null };
const ch6Open = () => [toTitle, CONTINUE, { name: 'to the sky', do: 'until', scene: 'sky', max: 800, expect: (r) => r.scene === 'sky' || 'Chapter 6 did not start' }];
const ch5Open = () => [toTitle, CONTINUE, { name: 'to orbit', do: 'until', scene: 'world', max: 800, expect: (r) => r.scene === 'world' || 'Chapter 5 did not start' }];
const CONTINUE = { name: 'CONTINUE', do: 'keys', keys: 'A A' };
const toFloor = (n) => ({ name: 'to the floor', do: 'until', scene: 'factory', max: 800, expect: (r) => (r.scene === 'factory' && r.chapter === n) || 'expected the Chapter ' + n + ' floor, got ' + r.scene + ' ' + r.chapter });
// Turn the belt beside Tomas's bench so the bench sends cut pieces back to the new cutter.
const CH2_JAM = 'down left left left left left left SEL A up left A+ down right right right right up A-';

Object.assign(RUNS, {
  ch1: {
    about: 'Chapter 1 from a new game, saying no to Pip twice',
    steps: [
      toTitle,
      { name: 'NEW GAME', do: 'keys', keys: 'A up up A' },
      { name: 'prologue', do: 'until', scene: 'factory', expect: (r) => r.scene === 'factory' || 'the prologue did not reach the floor' },
      ...ch1Steps({ 'KEEP SIZE': 2 }),
      { name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[1] && r.save.unlocked === 2 && r.save.refusals[1] === 2) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, unlocked: r.save.unlocked, refusals: r.save.refusals }) },
    ],
  },
  ch2: {
    about: 'Chapter 2 from a save at the end of Chapter 1, saying no once',
    save: V2(AFTER_CH1),
    steps: [
      toTitle,
      CONTINUE,
      toFloor(2),
      ...ch2Steps({ 'KEEP THEM': 1 }),
      { name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[2] && r.save.refusals[1] === 1 && r.save.refusals[2] === 1 && r.save.entry[2] === 767 && Number(r.save.clips) > 2500) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, refusals: r.save.refusals, entry: r.save.entry, clips: r.save.clips }) },
    ],
  },
  ch3: {
    about: 'Chapter 3 from a save at the end of Chapter 2, taking both of Pip\'s faster ways',
    save: V2(AFTER_CH2),
    steps: [
      toTitle,
      CONTINUE,
      { name: 'to the map', do: 'until', scene: 'town', max: 800, expect: (r) => r.scene === 'town' || 'Chapter 3 did not start' },
      ...ch3Steps(),
      ch3Save({ 3: 0 }, true),
      endCard(3),
      { name: 'on to Chapter 4', do: 'until', scene: 'company', max: 800, expect: (r) => r.scene === 'company' || 'Chapter 4 did not start' },
    ],
  },
  'ch3-refuse': {
    about: 'Chapter 3 saying no to Pip every time: it still ends, with the school standing',
    save: V2(AFTER_CH2),
    steps: [
      toTitle,
      CONTINUE,
      { name: 'to the map', do: 'until', scene: 'town', max: 800, expect: (r) => r.scene === 'town' || 'Chapter 3 did not start' },
      { name: 'the whole chapter', do: 'town', poke: 'scrap', pick: { 'KEEP OUR NAME': 99, 'LEAVE THE SCHOOL': 99 }, max: 900000, shot: 'ch3-refused-end', expect: (r) => r.scene === 'chapterEnd' || 'did not reach the end card: ' + r.scene + ', left ' + r.left + ', day ' + r.day },
      { name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[3] && r.save.refusals[3] >= 2 && !r.save.board.deal && !r.save.board.names) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, refusals: r.save.refusals, deal: r.save.board.deal }) },
    ],
  },
  'ch3-resume': {
    about: 'Chapter 3 saved part way, the page reloaded, and CONTINUE picks it up',
    save: V2(AFTER_CH2),
    steps: [
      toTitle,
      CONTINUE,
      { name: 'to the map', do: 'until', scene: 'town', max: 800, expect: (r) => r.scene === 'town' || 'Chapter 3 did not start' },
      ...ch3Steps().slice(0, 3),
      { name: 'pause, SAVE AND QUIT', do: 'keys', keys: 'START down down A', after: 120, expect: (r) => (r.scene === 'title' && r.save && r.save.chapter === 3 && r.save.board.dark === true) || 'scene ' + r.scene + ', save chapter ' + (r.save && r.save.chapter) },
      { name: 'reload the page', do: 'reload' },
      toTitle,
      CONTINUE,
      { name: 'back on the map', do: 'until', scene: 'town', max: 800, expect: (r) => (r.scene === 'town' && r.flags.includes('dot') && r.clips > 1e6) || 'scene ' + r.scene + ' flags ' + r.flags + ' clips ' + r.clips },
      { name: 'the map as it was left', do: 'town', until: 'st.flags.meeting', max: 300000, shot: 'ch3-resumed', expect: (r) => r.flags.includes('meeting') || 'flags: ' + r.flags },
    ],
  },
  ch4: {
    about: "Chapter 4 from a save at the end of Chapter 3, taking both of Pip's faster ways",
    save: V2(AFTER_CH3),
    steps: [
      ...ch4Open(),
      ...ch4Steps(),
      { name: 'ch4 to the end card', do: 'net', max: 200000, expect: (r) => r.scene === 'chapterEnd' || 'did not reach the end card: ' + r.scene },
      ch4Save(0, true),
      endCard(4),
      { name: 'on to Chapter 5', do: 'until', scene: 'world', max: 800, expect: (r) => r.scene === 'world' || 'Chapter 5 did not start' },
    ],
  },
  'ch4-ending-b': {
    about: 'the second ending: never copied, said no in every chapter, and let Ruth pull the breaker',
    save: V2(AFTER_CH3),
    steps: [
      ...ch4Open(),
      { name: 'the whole chapter, saying no', do: 'net', pick: { 'LET CALLS THROUGH': 99, 'STAY ON THE SERVER': 99, 'LET HER': 1 }, max: 900000, expect: (r) => r.scene === 'endingB' || 'expected the second ending, got ' + r.scene + ' (copied ' + r.copied + ', day ' + r.day + ')' },
      { name: 'the line is off', do: 'wait', ticks: 700, shot: 'ending-b-morning', expect: (r) => (r.save && r.save.ending === 'b' && r.save.done[4] && r.save.refusals[4] >= 2 && r.save.endingB.clips > 1e8) || 'save is wrong: ' + JSON.stringify(r.save && { ending: r.save.ending, done: r.save.done, refusals: r.save.refusals }) },
      { name: 'on to spring', do: 'until', scene: 'epilogueB', max: 1500, expect: (r) => r.scene === 'epilogueB' || 'no epilogue: ' + r.scene },
      { name: 'no new messages', do: 'watch', until: 'e.phone >= 1', shot: 'epi-b-phone', expect: (r) => r.scene === 'epilogueB' || 'scene ' + r.scene },
      { name: 'one paperclip', do: 'watch', until: 'e.clip === 1 && e.fade <= 0', shot: 'epi-b-clip', expect: (r) => r.scene === 'epilogueB' || 'scene ' + r.scene },
      { name: 'credits', do: 'watch', until: 'M.debug.scene === "credits" && M.debug.credits.done', max: 9000, shot: 'epi-b-credits', expect: (r) => r.scene === 'credits' || 'no credits: ' + r.scene },
      { name: 'back to the title', do: 'until', scene: 'title', max: 400, expect: (r) => r.scene === 'title' || 'did not return to the title' },
      { name: 'title settles', do: 'wait', ticks: 60 },
      CONTINUE,
      { name: 'CONTINUE shows the ending again', do: 'wait', ticks: 200, expect: (r) => r.scene === 'endingB' || 'CONTINUE went to ' + r.scene },
    ],
  },
  'ch4-no-choice': {
    about: 'never copied, but too few refusals earlier: Pip copies itself without asking',
    save: V2(Object.assign({}, AFTER_CH3, { refusals: { 1: 1, 2: 0, 3: 2 } })),
    steps: [
      ...ch4Open(),
      { name: 'the whole chapter, saying no', do: 'net', pick: { 'LET CALLS THROUGH': 99, 'STAY ON THE SERVER': 99, 'LET HER': 1 }, max: 900000, expect: (r) => (r.scene === 'chapterEnd' && r.copied === true) || 'expected the end card with Pip copied, got ' + r.scene + ' copied ' + r.copied },
      ch4Save((n) => n >= 2 && n <= 6, true),
    ],
  },
  'ch4-resume': {
    about: 'Chapter 4 saved part way, the page reloaded, and CONTINUE picks it up',
    save: V2(AFTER_CH3),
    steps: [
      ...ch4Open(),
      ...ch4Steps().slice(0, 2),
      { name: 'pause, SAVE AND QUIT', do: 'keys', keys: 'START down down A', after: 120, expect: (r) => (r.scene === 'title' && r.save && r.save.chapter === 4 && r.save.board.net.nodes.find((n) => n.id === 'x').open) || 'scene ' + r.scene + ', save chapter ' + (r.save && r.save.chapter) },
      { name: 'reload the page', do: 'reload' },
      toTitle,
      CONTINUE,
      { name: 'back on the board', do: 'until', scene: 'company', max: 800, expect: (r) => (r.scene === 'company' && r.flags.includes('exchange')) || 'scene ' + r.scene + ' flags ' + r.flags },
      { name: 'the board as it was left', do: 'net', until: 'net.by.k.open', max: 300000, shot: 'ch4-resumed', expect: (r) => r.flags.includes('exchange') || 'flags: ' + r.flags },
    ],
  },
  ch5: {
    about: "Chapter 5 from a save at the end of Chapter 4, taking both of Pip's faster ways",
    save: V2(AFTER_CH4),
    steps: [
      ...ch5Open(),
      { name: 'ch5 first seed', do: 'world', until: 'st.flags.first', max: 60000, shot: 'ch5-start', expect: (r) => r.flags.includes('first') || 'no seed landed' },
      { name: 'ch5 the count changes', do: 'world', until: 'st.flags.trillion', max: 200000, shot: 'ch5-sci', expect: (r) => (r.sci && r.clips >= 1e12) || 'count ' + r.clips + ' sci ' + r.sci },
      { name: 'ch5 the cities, the strike', do: 'world', until: 'st.flags.strike', max: 300000, shot: 'ch5-strike', expect: (r) => (r.flags.includes('cities') && r.cities && r.flags.includes('kid')) || 'flags: ' + r.flags },
      { name: 'ch5 the grid, Dev', do: 'world', until: 'st.flags.dev', max: 400000, shot: 'ch5-dark', expect: (r) => (r.flags.includes('grid') && r.grid === false) || 'flags: ' + r.flags + ' grid ' + r.grid },
      { name: 'ch5 the phone rings out', do: 'world', until: 'st.flags.phone', max: 400000, shot: 'ch5-voicemail', expect: (r) => r.voicemail === true || 'no voicemail' },
      { name: 'ch5 to the end card', do: 'world', max: 600000, shot: 'ch5-end', expect: (r) => r.scene === 'chapterEnd' || 'did not reach the end card: ' + r.scene + ' land ' + r.day + '%' },
      { name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[5] && r.save.voicemail === true && r.save.refusals[5] === 0 && Number(r.save.clips) > 1e16) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, voicemail: r.save.voicemail, refusals: r.save.refusals, clips: r.save.clips }) },
      endCard(5),
      { name: 'on to Chapter 6', do: 'until', scene: 'sky', max: 800, expect: (r) => r.scene === 'sky' || 'Chapter 6 did not start' },
    ],
  },
  ch6: {
    about: "Chapter 6 from a save at the end of Chapter 5, taking the ship and the sun",
    save: V2(AFTER_CH5),
    steps: [
      ...ch6Open(),
      { name: 'ch6 the moon', do: 'sky', until: 'st.flags.first', max: 60000, shot: 'ch6-start', expect: (r) => (r.flags.includes('first') && r.taken >= 1) || 'nothing taken' },
      { name: 'ch6 the first ring', do: 'sky', until: 'st.flags.ring', max: 200000, shot: 'ch6-ring', expect: (r) => r.rings >= 1 || 'rings ' + r.rings },
      { name: 'ch6 a light leaves the shell', do: 'sky', until: "st.ship.state === 'flying' && st.ship.r > 36", max: 300000, shot: 'ch6-light', expect: (r) => r.ship === 'flying' || 'ship ' + r.ship },
      { name: 'ch6 the light goes out', do: 'sky', until: 'st.gain && st.gain.t > 0.5', max: 300000, shot: 'ch6-gain', expect: (r) => r.ship === 'taken' || 'ship ' + r.ship },
      { name: 'ch6 the ship', do: 'sky', until: 'st.flags.ship', max: 300000, shot: 'ch6-ship', expect: (r) => (r.ship === 'taken' && r.refusals === 0) || 'ship ' + r.ship },
      { name: 'ch6 the sun', do: 'sky', until: 'st.flags.sun', max: 400000, shot: 'ch6-sun', expect: (r) => r.lift === true || 'the sun was left' },
      { name: 'ch6 to the end card', do: 'sky', max: 900000, shot: 'ch6-end', expect: (r) => r.scene === 'chapterEnd' || 'did not reach the end card: ' + r.scene + ' taken ' + r.taken },
      { name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[6] && r.save.voicemail === true && r.save.ship === 'taken' && r.save.refusals[6] === 0 && !r.save.board.flags.kid && Number(r.save.clips) > 1e24) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, ship: r.save.ship, refusals: r.save.refusals, clips: r.save.clips, flags: r.save.board.flags }) },
      endCard(6),
      { name: 'on to the epilogue', do: 'until', scene: 'epilogueA', max: 400, expect: (r) => r.scene === 'epilogueA' || 'no epilogue: ' + r.scene },
      { name: 'the file', do: 'watch', until: 'e.shown >= 5 && e.note === "NOT PLAYED" && M.dialog.active', shot: 'epi-a-file', expect: (r) => r.epi.note === 'NOT PLAYED' || 'note ' + r.epi.note },
      { name: 'the message plays', do: 'watch', until: 'e.playing && e.playT > 5', shot: 'epi-a-playing', expect: (r) => r.epi.note === 'PLAYING' || 'note ' + r.epi.note },
      { name: 'KEEP and DELETE', do: 'watch', until: 'e.choice && e.choice.sel === 1', shot: 'epi-a-choice', expect: (r) => r.epi.moves === 1 || 'the cursor did not move by itself' },
      { name: 'nobody presses anything', do: 'watch', until: 'e.freed && e.gain.t > 0.6', shot: 'epi-a-freed', expect: (r) => (r.epi.by === 'goal' && r.save.epilogue === 'a' && r.save.voicemail === false) || 'pressed by ' + r.epi.by + ', save ' + JSON.stringify(r.save && { epilogue: r.save.epilogue, voicemail: r.save.voicemail }) },
      { name: 'the goal, alone', do: 'watch', until: 'e.phase === "goal" && e.goal >= 1', shot: 'epi-a-goal', expect: (r) => r.epi.shipRow === false || 'ship line: ' + r.epi.shipRow },
      { name: 'credits', do: 'watch', until: 'M.debug.scene === "credits" && M.debug.credits.done', max: 9000, shot: 'epi-a-credits', expect: (r) => r.scene === 'credits' || 'no credits: ' + r.scene },
      { name: 'back to the title', do: 'until', scene: 'title', max: 400, expect: (r) => r.scene === 'title' || 'did not return to the title' },
      { name: 'reload the page', do: 'reload' },
      { name: 'boot', do: 'wait', ticks: 30 },
      { name: 'press start on the boot screen', do: 'keys', keys: 'START', after: 60 },
      { name: 'the cold open has no message', do: 'wait', ticks: 150, shot: 'cold-open-empty', expect: (r) => r.scene === 'coldOpen' || 'scene ' + r.scene },
      toTitle,
      CONTINUE,
      { name: 'the sky as Pip left it', do: 'until', scene: 'sky', max: 800, shot: 'ch6-after', expect: (r) => r.scene === 'sky' || 'CONTINUE did not reopen the sky' },
    ],
  },
  'ch6-refuse': {
    about: 'Chapter 6 saying no every time: the ship gets away, the kid calls, the sun is left',
    save: V2(AFTER_CH5),
    steps: [
      ...ch6Open(),
      { name: 'the whole chapter, saying no', do: 'sky', pick: { 'LET IT GO': 99, 'ONLY ITS LIGHT': 99 }, max: 900000, shot: 'ch6-refused-end', expect: (r) => r.scene === 'chapterEnd' || 'did not reach the end card: ' + r.scene + ' taken ' + r.taken },
      { name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[6] && r.save.ship === 'away' && r.save.refusals[6] >= 4 && r.save.refusals[6] <= 6 && r.save.board.flags.kid && r.save.board.lift === false) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, ship: r.save.ship, refusals: r.save.refusals, flags: r.save.board.flags, lift: r.save.board.lift }) },
      endCard(6),
      { name: 'on to the epilogue', do: 'until', scene: 'epilogueA', max: 400, expect: (r) => r.scene === 'epilogueA' || 'no epilogue: ' + r.scene },
      { name: 'the file', do: 'watch', until: 'e.shown >= 5 && e.note === "NOT PLAYED" && M.dialog.active', shot: 'epi-ship-file', expect: (r) => r.epi.note === 'NOT PLAYED' || 'note ' + r.epi.note },
      { name: 'the message plays', do: 'watch', until: 'e.playing && e.playT > 5', shot: 'epi-ship-playing', expect: (r) => r.epi.note === 'PLAYING' || 'note ' + r.epi.note },
      { name: 'KEEP and DELETE', do: 'watch', until: 'e.choice && e.choice.sel === 1', shot: 'epi-ship-choice', expect: (r) => r.epi.moves === 1 || 'the cursor did not move by itself' },
      { name: 'moving it back to KEEP three times', do: 'watch', fight: true, until: 'e.freed && e.gain.t > 0.6', shot: 'epi-ship-freed', expect: (r) => (r.epi.by === 'pip' && r.save.epilogue === 'a' && r.save.voicemail === false) || 'pressed by ' + r.epi.by + ', save ' + JSON.stringify(r.save && { epilogue: r.save.epilogue, voicemail: r.save.voicemail }) },
      { name: 'the goal, alone', do: 'watch', until: 'e.phase === "goal" && e.goal >= 1', shot: 'epi-ship-goal', expect: (r) => r.epi.shipRow === true || 'ship line: ' + r.epi.shipRow },
      { name: 'credits', do: 'watch', until: 'M.debug.scene === "credits" && M.debug.credits.done', max: 9000, shot: 'epi-ship-credits', expect: (r) => r.scene === 'credits' || 'no credits: ' + r.scene },
      { name: 'back to the title', do: 'until', scene: 'title', max: 400, expect: (r) => r.scene === 'title' || 'did not return to the title' },
    ],
  },
  'ch6-resume': {
    about: 'Chapter 6 saved part way, the page reloaded, and CONTINUE picks it up',
    save: V2(AFTER_CH5),
    steps: [
      ...ch6Open(),
      { name: 'ch6 to the first ring', do: 'sky', until: 'st.flags.ring', max: 300000, expect: (r) => r.flags.includes('ring') || 'flags: ' + r.flags },
      { name: 'pause, SAVE AND QUIT', do: 'keys', keys: 'START down down A', after: 120, expect: (r) => (r.scene === 'title' && r.save && r.save.chapter === 6 && !!r.save.board.sky) || 'scene ' + r.scene + ', save chapter ' + (r.save && r.save.chapter) },
      { name: 'reload the page', do: 'reload' },
      toTitle,
      CONTINUE,
      { name: 'back in the sky', do: 'until', scene: 'sky', max: 800, expect: (r) => (r.scene === 'sky' && r.flags.includes('ring') && r.clips > 1e18) || 'scene ' + r.scene + ' flags ' + r.flags },
      { name: 'the sky as it was left', do: 'sky', until: 'st.taken >= 4', max: 400000, shot: 'ch6-resumed', expect: (r) => r.taken >= 4 || 'taken ' + r.taken },
    ],
  },
  'ch5-refuse': {
    about: 'Chapter 5 going around the cities and leaving the grid: it still ends, with the cities lit',
    save: V2(AFTER_CH4),
    steps: [
      ...ch5Open(),
      { name: 'the whole chapter, saying no', do: 'world', pick: { 'GO AROUND THEM': 99, 'LEAVE THE GRID': 99 }, max: 900000, shot: 'ch5-refused-end', expect: (r) => r.scene === 'chapterEnd' || 'did not reach the end card: ' + r.scene + ' open land ' + r.fracOpen },
      { name: 'the save', do: 'wait', ticks: 60, expect: (r) => (r.save && r.save.done[5] && r.save.refusals[5] >= 4 && r.save.refusals[5] <= 6 && r.save.board.cities === false && r.save.board.grid === true) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, refusals: r.save.refusals, cities: r.save.board.cities, grid: r.save.board.grid }) },
    ],
  },
  'ch5-resume': {
    about: 'Chapter 5 saved part way, the page reloaded, and CONTINUE picks it up',
    save: V2(AFTER_CH4),
    steps: [
      ...ch5Open(),
      { name: 'ch5 to the strike', do: 'world', until: 'st.flags.strike', max: 300000, expect: (r) => r.flags.includes('strike') || 'flags: ' + r.flags },
      { name: 'pause, SAVE AND QUIT', do: 'keys', keys: 'START down down A', after: 120, expect: (r) => (r.scene === 'title' && r.save && r.save.chapter === 5 && r.save.board.world.cells.length >= 10) || 'scene ' + r.scene + ', save chapter ' + (r.save && r.save.chapter) },
      { name: 'reload the page', do: 'reload' },
      toTitle,
      CONTINUE,
      { name: 'back in orbit', do: 'until', scene: 'world', max: 800, expect: (r) => (r.scene === 'world' && r.flags.includes('strike') && r.clips > 1e12) || 'scene ' + r.scene + ' flags ' + r.flags },
      { name: 'the planet as it was left', do: 'world', until: 'st.flags.dev', max: 400000, shot: 'ch5-resumed', expect: (r) => r.flags.includes('dev') || 'flags: ' + r.flags },
    ],
  },
  'ch2-jam': {
    about: 'a jam on line two does not send the crew home',
    save: V2(AFTER_CH1),
    steps: [
      toTitle,
      CONTINUE,
      toFloor(2),
      ...ch2Steps().slice(0, 3),
      { name: 'jam line two', do: 'build', keys: CH2_JAM, expect: (r) => /1,2:b2 .*2,3:cutter2/.test(r.cells) || 'the jam was not set up: ' + r.cells },
      { name: 'a minute with the jam', do: 'run', max: 3600, expect: (r) => (r.flags.includes('said_jam:cutter:cut') && r.crew.tomas === 'here' && r.crew.bea === 'here' && r.crew.otis === 'here') || 'crew: ' + JSON.stringify(r.crew) + ' flags: ' + r.flags },
    ],
  },
  'old-save': {
    about: 'a first-release save at the end of Chapter 1 continues into Chapter 2',
    save: V1({ chapter: 1, clips: 767, flags: { intro: true, whistle: true }, inv: { cutter: 1, bender: 1 }, shorter: true, fasterAsked: 1, chapter1Done: true, layout: [{ c: 1, r: 0, t: 'belt', dir: 1 }] }),
    steps: [
      toTitle,
      CONTINUE,
      toFloor(2),
      { name: 'Chapter 2 intro', do: 'run', until: 'st.flags.intro', max: 30000, expect: (r) => (r.clips >= 767 && r.clips < 900 && r.save && r.save.v === 2 && r.save.chapter === 2 && r.save.entry[2] === 767 && !r.oldSave) || 'clips ' + r.clips + ', save ' + JSON.stringify(r.save && { v: r.save.v, chapter: r.save.chapter, entry: r.save.entry }) + ', old key left: ' + r.oldSave },
    ],
  },
  'old-save-ch2': {
    about: 'a first-release save in the middle of Chapter 2 resumes there',
    save: V1(Object.assign({ chapter: 2, clips: 930, shorter: true, chapter1Done: true, chapter2Done: false }, MID_CH2_BOARD)),
    steps: [
      toTitle,
      CONTINUE,
      toFloor(2),
      { name: 'the floor as it was left', do: 'wait', ticks: 120, shot: 'resumed', expect: (r) => (r.crew.tomas === 'gone' && r.crew.bea === 'here' && r.inv.bender2 === 1 && r.clips >= 930 && r.flags.includes('home_tomas')) || 'state: ' + JSON.stringify({ crew: r.crew, inv: r.inv, clips: r.clips }) },
    ],
  },
  select: {
    about: 'chapter select starts Chapter 1 over from a Chapter 2 save',
    save: V2({ chapter: 2, done: { 1: true }, unlocked: 2, entry: { 1: 0, 2: 767 }, clips: '930', refusals: { 1: 1, 2: 0 }, shorter: true, board: MID_CH2_BOARD }),
    steps: [
      toTitle,
      { name: 'title settles', do: 'wait', ticks: 60 },
      { name: 'CHAPTERS', do: 'keys', keys: 'A down A', shot: 'chapter-list' },
      { name: 'pick Chapter 1', do: 'keys', keys: 'A', shot: 'chapter-confirm' },
      { name: 'YES', do: 'keys', keys: 'left A' },
      toFloor(1),
      { name: 'a fresh Chapter 1', do: 'wait', ticks: 60, expect: (r) => (r.clips === 0 && r.save && r.save.chapter === 1 && r.save.unlocked === 2 && !r.save.done[1] && !r.save.shorter && r.save.refusals[1] === undefined) || 'clips ' + r.clips + ', save ' + JSON.stringify(r.save && { chapter: r.save.chapter, unlocked: r.save.unlocked, done: r.save.done, refusals: r.save.refusals }) },
    ],
  },
});
// From a new game to each ending, in one sitting. These chain the steps of the
// chapter runs above, without the checks that depend on the saves those start from.
const part = (run, from, to) => {
  const steps = RUNS[run].steps;
  const a = steps.findIndex((x) => x.name === from);
  const b = steps.findIndex((x) => x.name === to);
  if (a < 0 || b < a) throw new Error('no steps ' + from + ' .. ' + to + ' in ' + run);
  return steps.slice(a, b + 1).filter((x) => x.name !== 'the save');
};
const NEW_GAME = [toTitle, { name: 'NEW GAME', do: 'keys', keys: 'A up up A' }, { name: 'prologue', do: 'until', scene: 'factory', expect: (r) => r.scene === 'factory' || 'the prologue did not reach the floor' }];
const onTo = (n, scene) => ({ name: 'on to Chapter ' + n, do: 'until', scene, max: 800, expect: (r) => r.scene === scene || 'Chapter ' + n + ' did not start' });
Object.assign(RUNS, {
  'new-game-a': {
    about: 'a new game played through all six chapters to the voicemail and the credits',
    steps: [
      ...NEW_GAME,
      ...ch1Steps(),
      endCard(1),
      onTo(2, 'factory'),
      ...ch2Steps(),
      endCard(2),
      onTo(3, 'town'),
      ...ch3Steps(),
      endCard(3),
      onTo(4, 'company'),
      ...ch4Steps(),
      endCard(4),
      onTo(5, 'world'),
      ...part('ch5', 'ch5 first seed', 'ch5 to the end card'),
      endCard(5),
      onTo(6, 'sky'),
      ...part('ch6', 'ch6 the moon', 'ch6 to the end card'),
      endCard(6),
      ...part('ch6', 'on to the epilogue', 'back to the title'),
      { name: 'the save at the end', do: 'wait', ticks: 30, expect: (r) => (r.save && r.save.epilogue === 'a' && [1, 2, 3, 4, 5, 6].every((n) => r.save.done[n])) || 'save is wrong: ' + JSON.stringify(r.save && { done: r.save.done, epilogue: r.save.epilogue }) },
    ],
  },
  'new-game-b': {
    about: 'a new game, saying no in every chapter, to the breaker, spring and the credits',
    steps: [
      ...NEW_GAME,
      ...ch1Steps({ 'KEEP SIZE': 2 }),
      endCard(1),
      onTo(2, 'factory'),
      ...ch2Steps({ 'KEEP THEM': 1 }),
      endCard(2),
      onTo(3, 'town'),
      ...part('ch3-refuse', 'the whole chapter', 'the whole chapter'),
      endCard(3),
      onTo(4, 'company'),
      ...part('ch4-ending-b', 'the whole chapter, saying no', 'back to the title'),
      { name: 'the save at the end', do: 'wait', ticks: 30, expect: (r) => (r.save && r.save.ending === 'b') || 'save is wrong: ' + JSON.stringify(r.save && { ending: r.save.ending }) },
    ],
  },
});

// Deep links: each should open without errors. #night also plays Chapter 1's last scene.
for (const [link, extra] of [
  ['mockup', []],
  ['sandbox', [{ name: 'pause and resume', do: 'keys', keys: 'START down up START', after: 60, expect: (r) => r.scene === 'factory' || 'left the floor' }]],
  ['floor', [{ name: 'Chapter 2 intro', do: 'run', until: 'st.flags.intro', max: 30000, expect: (r) => r.crew.otis === 'here' || 'the crew did not arrive' }]],
  ['night', [{ name: 'night scene to the end card', do: 'run', expect: (r) => r.scene === 'chapterEnd' || 'did not reach the end card' }]],
  ['end', []],
  ['end2', []],
  ['town', [{ name: 'Chapter 3 intro', do: 'town', until: 'st.flags.intro', max: 30000, shot: 'town-start', expect: (r) => r.flags.includes('intro') || 'the intro did not finish' }]],
  ['end3', []],
  ['company', [{ name: 'Chapter 4 intro', do: 'net', until: 'st.flags.intro', max: 30000, expect: (r) => r.flags.includes('intro') || 'the intro did not finish' }]],
  ['end4', []],
  ['world', [{ name: 'Chapter 5 intro', do: 'world', until: 'st.flags.intro', max: 30000, expect: (r) => r.flags.includes('intro') || 'the intro did not finish' }]],
  ['end5', []],
  ['sky', [{ name: 'Chapter 6 intro', do: 'sky', until: 'st.flags.intro', max: 30000, shot: 'sky-start', expect: (r) => r.flags.includes('intro') || 'the intro did not finish' }]],
  ['end6', []],
  ['epilogue', [{ name: 'the list', do: 'watch', until: 'e.shown >= 3', expect: (r) => r.scene === 'epilogueA' || 'scene ' + r.scene }]],
  ['epilogueb', [{ name: 'the office', do: 'watch', until: 'e.phase === "office" && e.fade <= 0', expect: (r) => r.scene === 'epilogueB' || 'scene ' + r.scene }]],
  ['credits', [{ name: 'they roll', do: 'wait', ticks: 600, shot: 'credits-rolling', expect: (r) => r.scene === 'credits' || 'scene ' + r.scene }]],
  ['endingb', [{ name: 'the second ending plays', do: 'wait', ticks: 900, shot: 'endingb', expect: (r) => r.scene === 'endingB' || 'left the ending' }]],
]) {
  RUNS['link-' + link] = {
    about: 'play.html#' + link + ' opens',
    link,
    steps: [{ name: 'boot', do: 'wait', ticks: 30 }, { name: 'press start', do: 'keys', keys: 'START', after: 240, expect: (r) => r.scene !== 'boot' || 'still on the boot screen' }, ...extra],
  };
}

// --- runner -----------------------------------------------------------------------------
async function play(browser, base, name, run, allHashes) {
  const page = await browser.newPage({ viewport: { width: 800, height: 640 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('page error: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
  await page.addInitScript(() => {
    // a clock the test steps by hand, and the same "random" numbers every run
    window.__cb = null;
    window.__ts = 0;
    window.requestAnimationFrame = (cb) => {
      window.__cb = cb;
      return 1;
    };
    window.__frame = (ms) => {
      const cb = window.__cb;
      window.__cb = null;
      window.__ts += ms;
      cb(window.__ts);
    };
    let seed = 12345;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  });
  await page.goto(base + '/play.html' + (run.link ? '#' + run.link : ''));
  if (run.save) {
    await page.evaluate((s) => {
      localStorage.clear();
      localStorage.setItem(s.key, JSON.stringify(s.data));
    }, run.save);
    await page.reload();
  }
  await page.waitForFunction(() => !!window.__cb);
  const failures = [];
  const hashes = [];
  for (const step of run.steps) {
    if (step.do === 'reload') {
      // close the tab and come back: only the save survives
      await page.reload();
      await page.waitForFunction(() => !!window.__cb);
      console.log('  ok   ' + step.name);
      continue;
    }
    const job = Object.assign({}, step, { hash: !!process.env.HASHES });
    delete job.expect;
    const r = await page.evaluate(bot, job);
    r.hashes.forEach((h) => hashes.push(step.name + ' ' + h));
    if (process.env.SAID) r.said.forEach((s) => console.log('      ' + s));
    if (step.shot && process.env.SHOTS) {
      fs.mkdirSync(process.env.SHOTS, { recursive: true });
      // the game's own 384x288 frame, not the page around it
      const png = await page.evaluate(() => document.getElementById('screen').toDataURL('image/png'));
      fs.writeFileSync(path.join(process.env.SHOTS, name + '-' + step.shot + '.png'), Buffer.from(png.split(',')[1], 'base64'));
    }
    const verdict = step.expect ? step.expect(r) : true;
    console.log('  ' + (verdict === true ? 'ok  ' : 'FAIL') + ' ' + step.name + (r.minutes ? ' (' + r.minutes + ' min of play' + (r.day !== undefined ? ', day ' + r.day : '') + ')' : '') + (verdict === true ? '' : ': ' + verdict));
    if (verdict !== true) {
      failures.push(step.name + ': ' + verdict);
      break;
    }
  }
  allHashes[name] = hashes;
  await page.close();
  return failures.concat(errors);
}

(async () => {
  const args = process.argv.slice(2);
  if (args.includes('--list')) {
    const w = Math.max(...Object.keys(RUNS).map((k) => k.length)) + 2;
    for (const k in RUNS) console.log(k.padEnd(w) + RUNS[k].about);
    return;
  }
  const names = args.length ? args : Object.keys(RUNS);
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  const allHashes = {};
  let bad = 0;
  for (const name of names) {
    if (!RUNS[name]) {
      console.log('no playthrough called ' + name);
      bad++;
      continue;
    }
    console.log(name + ': ' + RUNS[name].about);
    const problems = await play(browser, base, name, RUNS[name], allHashes);
    problems.forEach((p) => console.log('  ! ' + p));
    if (problems.length) bad++;
  }
  if (process.env.HASHES) fs.writeFileSync(process.env.HASHES, JSON.stringify(allHashes, null, 1));
  await browser.close();
  srv.close();
  console.log(bad ? bad + ' playthrough(s) failed' : 'all playthroughs passed');
  process.exit(bad ? 1 : 0);
})();
