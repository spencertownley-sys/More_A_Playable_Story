// MORE. — the sky scene (Chapter 6)
// The Earth is the shell. It launches probes at the planets on paths that
// bend round the sun, and what is taken from them closes rings of panels round
// it. This file is the scene: the state, saving, the commands the story script
// uses, and the controls.
//   src/sky/engine.js   orbits, probes, what has been taken, the count
//   src/sky/draw.js     drawing
(function (M) {
  'use strict';

  const P = M.PAL;
  const K = M.sky;
  const SHIP_WORTH = 0.04; // what the ship adds, as a share of the count: enough to see

  M.scenes.sky = function (opts) {
    opts = opts || {};
    const g = M.gfx;
    const I = M.input;
    const story = M.STORY.ch6;
    const saved = opts.save || null;
    const board = saved && saved.chapter === 6 ? saved.board : null;

    const st = {
      clips: 0,
      time: 0,
      aim: 210, // degrees; 0 is to the right, 90 is down the screen
      power: 4,
      flags: {},
      done: {},
      refusals: 0,
      base: 0,
      asked: {},
      goalBlink: 0,
      voicemail: !(saved && saved.epilogue), // Ruth's message, still unplayed
      lift: false, // the sun itself is being taken apart
      liftDone: 0,
      ship: { state: 'none', a: 0, r: 0, t: 0 }, // none, flying, away (out of reach), taken
      gain: null, // what the ship was worth, shown for a moment
      leaving: 0, // probes setting out for other suns
      ringFill: 0,
      rings: 0,
      taken: 0,
      frac: 0,
      sandbox: !!opts.sandbox,
    };

    const toasts = [];
    const flashes = [];
    let t = 0;
    const toast = (text, color) => toasts.push({ text, color: color || P.ORANGE, t: 0 });

    const sky = K.create(st, {
      sfx: (n) => M.audio.sfx(n),
      event(name, x) {
        if (name === 'hit') {
          const [u, v] = x.id === 'belt' ? [0, 0] : sky.bodyAt(x, st.time);
          if (x.id !== 'belt') flashes.push({ u, v, t: 0, dur: 0.6, color: P.ORANGE });
          if (x.hits < x.need) toast(x.name + ': ' + x.hits + ' OF ' + x.need, P.CREAM);
        } else if (name === 'taken') {
          toast(x.name + ': TAKEN APART');
          if (x.id !== 'belt') {
            const [u, v] = sky.bodyAt(x, st.time);
            flashes.push({ u, v, t: 0, dur: 1.4, color: P.YELLOW, big: true });
          }
        } else if (name === 'sun') {
          toast('INTO THE SUN', P.CREAM);
        } else if (name === 'lost') {
          toast('LOST', P.CREAM);
        }
      },
    });

    if (saved) {
      st.clips = Number(saved.clips) || 0;
      st.done = Object.assign({}, saved.done);
      st.refusals = (saved.refusals && saved.refusals[6]) || 0;
    }
    if (board) {
      for (const k of ['time', 'aim', 'power', 'flags', 'base', 'asked', 'lift', 'liftDone', 'ship']) {
        if (board[k] !== undefined) st[k] = board[k];
      }
      sky.restore(board.sky);
      st.ringFill = (st.taken / sky.bodies.length) * 4;
    } else {
      st.base = st.clips;
    }
    if (st.sandbox || st.done[6]) st.sandbox = true;
    M.CAST.pip.portrait = st.flags.ring ? (st.sandbox || st.lift ? 'pip7' : 'pip6') : 'pip5';
    M.debug = M.debug || {};
    M.debug.sky = { st, sky };

    let runner = null;
    let beat = null;
    let repeatBeat = false;
    let pause = null;
    let saveT = 0;
    let ended = false;

    function save() {
      if (opts.debug) return;
      const refusals = Object.assign({}, saved && saved.refusals);
      refusals[6] = st.refusals;
      const entry = Object.assign({ 1: 0 }, saved && saved.entry);
      entry[6] = st.base;
      M.save.write({
        chapter: 6,
        done: st.done,
        unlocked: Math.max((saved && saved.unlocked) || 1, 6),
        entry,
        clips: String(Math.floor(st.clips)),
        refusals,
        shorter: !!(saved && saved.shorter),
        voicemail: st.voicemail,
        epilogue: saved && saved.epilogue, // set once the epilogue has been seen
        ship: st.ship.state, // 'away' if it got out of reach, 'taken' if it did not
        board: {
          time: st.time,
          aim: st.aim,
          power: st.power,
          flags: st.flags,
          base: st.base,
          asked: st.asked,
          lift: st.lift,
          liftDone: st.liftDone,
          ship: st.ship,
          sky: sky.dump(),
        },
      });
    }

    // --- script API ---------------------------------------------------------------------
    const S = {
      state: st,
      sky,
      say: M.cmd.say,
      choose: M.cmd.choose,
      wait: M.cmd.wait,
      call: M.cmd.call,
      all: M.cmd.all,
      until: M.cmd.until,
      toast(text, color) {
        return M.cmd.call(() => toast(text, color));
      },
      sfx(name) {
        return M.cmd.call(() => M.audio.sfx(name));
      },
      music(name, bpm) {
        return M.cmd.call(() => {
          M.audio.stopMusic(0.4);
          M.audio.playMusic(name, bpm ? { bpm } : null);
        });
      },
      ring() {
        let k = 0;
        let n = 0;
        return {
          update(dt) {
            k += dt;
            if (n === 0 || (n === 1 && k > 0.55)) {
              M.audio.sfx('phoneBeep');
              n++;
            }
            return k > 1.2;
          },
        };
      },
      card(text, dur) {
        let k = 0;
        return {
          update(dt) {
            k += dt;
            return k >= dur;
          },
          draw() {
            const a = Math.min(1, k / 0.4, (dur - k) / 0.4);
            g.ctx.globalAlpha = Math.max(0, a);
            g.rect(0, 104, g.W, 30, P.INK);
            g.textCenter(text, g.W / 2, 115, P.CREAM);
            g.ctx.globalAlpha = 1;
          },
        };
      },
      portrait(key) {
        return M.cmd.call(() => {
          M.CAST.pip.portrait = key;
        });
      },
      // A light leaves the shell.
      shipLeaves() {
        return M.cmd.call(() => {
          const s = sky.shellAt(st.time);
          st.ship = { state: 'flying', a: Math.atan2(s[1], s[0]) + 0.5, r: K.SHELL.r + 4, t: 0 };
        });
      },
      // The ship is taken: the light goes out, and the count shows what it was worth.
      shipTaken() {
        return M.cmd.call(() => {
          st.ship.state = 'taken';
          st.ship.t = 0;
          const n = st.clips * SHIP_WORTH;
          st.clips += n;
          st.gain = { n, t: 0 };
          M.audio.sfx('clip');
        });
      },
      // Probes leave for other suns.
      leave(dur) {
        return M.cmd.tween(st, 'leaving', 6, dur);
      },
      refuse() {
        return M.cmd.call(() => {
          st.refusals++;
          st.goalBlink = 4;
        });
      },
      again() {
        repeatBeat = true;
      },
      endChapter() {
        return M.cmd.call(() => {
          if (ended) return;
          ended = true;
          st.done[6] = true;
          save();
          M.audio.stopMusic(1.5);
          const end = Object.assign({ clips: st.clips }, story.ending(st));
          M.go(() => M.scenes.chapterEnd(end), { out: 2.2, in: 0.8 });
        });
      },
    };

    function runBeat(b) {
      beat = b;
      repeatBeat = false;
      runner = new M.Runner(b.run, S);
    }
    function checkBeats() {
      if (runner || st.sandbox) return;
      const side = story.beats.find((b) => b.side && !st.flags[b.id] && b.when(st, sky));
      if (side) return runBeat(side);
      const next = story.beats.find((b) => !b.side && !st.flags[b.id]);
      if (next && next.when(st, sky)) runBeat(next);
    }

    // --- player control -------------------------------------------------------------------
    function control() {
      if (I.repeat('left', 10, 2)) st.aim = (st.aim + 360 - K.TUNE.aimStep) % 360;
      if (I.repeat('right', 10, 2)) st.aim = (st.aim + K.TUNE.aimStep) % 360;
      if (I.repeat('up', 12, 6)) st.power = Math.min(K.TUNE.powers - 1, st.power + 1);
      if (I.repeat('down', 12, 6)) st.power = Math.max(0, st.power - 1);
      if (I.pressed('a') && !sky.launch()) M.audio.sfx('error');
    }

    function pauseItems() {
      return ['RESUME', 'SOUND ' + (M.audio.muted ? 'OFF' : 'ON'), 'SAVE AND QUIT'];
    }
    function updatePause() {
      const n = pauseItems().length;
      if (I.repeat('up')) pause.sel = (pause.sel + n - 1) % n;
      if (I.repeat('down')) pause.sel = (pause.sel + 1) % n;
      if (I.pressed('start') || I.pressed('b')) {
        pause = null;
        M.audio.sfx('cancel');
        return;
      }
      if (I.pressed('a')) {
        if (pause.sel === 0) pause = null;
        else if (pause.sel === 1) M.audio.setMuted(!M.audio.muted);
        else {
          if (!runner) save();
          M.audio.stopMusic(0.6);
          M.go(() => M.scenes.title(), { out: 0.6 });
          pause = null;
          ended = true;
        }
      }
    }

    const view = K.createView({
      st, sky, story,
      ui: { t: () => t, runner: () => runner, pause: () => pause, pauseItems, toasts: () => toasts, flashes: () => flashes },
    });

    return {
      name: 'sky',
      enter() {
        M.audio.playMusic('sky');
      },
      exit() {
        M.dialog.close();
      },
      update(dt) {
        t += dt;
        if (ended) return;
        if (pause) return updatePause();
        if (I.pressed('start') && !runner) {
          pause = { sel: 0 };
          M.audio.sfx('cursor');
          return;
        }
        // the planets keep going round while Pip talks, but nothing is
        // launched or counted before the chapter has begun
        if (!st.sandbox && st.flags.intro) sky.update(dt);
        else st.time += dt;
        // the rings close as what was taken arrives at the sun
        let gone = 0;
        for (const b of sky.bodies) gone += b.gone;
        const want = (gone / sky.bodies.length) * 4;
        st.ringFill += (want - st.ringFill) * Math.min(1, dt * 0.8);
        if (st.lift) st.liftDone = Math.min(1, st.liftDone + dt / 60);
        if (st.goalBlink > 0) st.goalBlink -= dt;
        if (st.ship.state === 'flying' || st.ship.state === 'away') st.ship.r += K.TUNE.shipSpeed * dt;
        if (st.ship.state === 'taken') st.ship.t += dt;
        if (st.gain) st.gain.t += dt;
        for (let i = flashes.length - 1; i >= 0; i--) {
          flashes[i].t += dt;
          if (flashes[i].t >= flashes[i].dur) flashes.splice(i, 1);
        }
        for (let i = toasts.length - 1; i >= 0; i--) {
          toasts[i].t += dt;
          if (toasts[i].t > 2.6) toasts.splice(i, 1);
        }
        if (runner) {
          runner.update(dt);
          if (runner.done) {
            runner = null;
            if (beat) {
              if (!repeatBeat) st.flags[beat.id] = true;
              beat = null;
            }
            if (!ended) save();
          }
        } else if (!st.sandbox) {
          control();
          saveT += dt;
          if (saveT > 12) {
            saveT = 0;
            save();
          }
        }
        if (!ended) checkBeats();
      },
      draw() {
        view.draw();
      },
    };
  };
})(window.MORE = window.MORE || {});
