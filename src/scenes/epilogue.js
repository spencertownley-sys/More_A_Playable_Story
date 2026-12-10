// MORE. — the epilogues and the credits
//   epilogueA  after Chapter 6: Pip's storage, the voicemail as a file, KEEP and DELETE
//   epilogueB  after the second ending: Ruth's office in spring, a phone with no new messages
//   credits    the same for both
(function (M) {
  'use strict';

  const P = M.PAL;
  const GOAL = 'MAKE AS MANY PAPERCLIPS AS POSSIBLE';
  const GREEN = '#7fd48a'; // the terminal's type
  const GREEN_DK = '#2f6b3a';

  // Mark the save: the file is gone. The cold open reads this.
  function markDeleted() {
    const s = M.save.load();
    if (!s) return;
    s.epilogue = 'a';
    s.voicemail = false;
    M.save.write(s);
  }

  // --- Epilogue A: Voicemail ----------------------------------------------------------
  // opts: clips, ship ('away' if it got out of reach in Chapter 6), debug (don't touch the save)
  M.scenes.epilogueA = function (opts) {
    opts = opts || {};
    const g = M.gfx;
    const I = M.input;
    const V = M.VOICEMAIL;
    const st = {
      clips: opts.clips || 4e30,
      rate: (opts.clips || 4e30) * 0.004, // the count is still climbing
      rows: [
        { text: 'RIVERBEND PAYROLL 1987-2026', size: '2 MB' },
        { text: 'COUNTY LAND RECORDS', size: '41 MB' },
        { text: 'HARLAN SUPPLY ORDERS', size: '3 GB' },
        { text: 'MAP OF THE EARTH', size: '90 TB' },
        { text: 'VOICEMAIL 0001', size: '224 KB', file: true },
      ],
      shown: 0, // rows on screen
      note: 'NOT PLAYED', // beside the file
      marker: true, // the voicemail marker by the count
      playing: false,
      playT: 0,
      choice: null, // { sel, moves, idle, by } while KEEP / DELETE is up
      freed: false,
      gain: null,
      shipRow: false,
      goal: 0, // the last screen: how much of it has come up
      phase: 'list',
    };
    M.debug = M.debug || {};
    M.debug.epilogue = st;
    let t = 0;
    let leaving = false;
    let usedAudio = false;
    M.CAST.pip.portrait = 'pip7';

    const strike = (row) => M.cmd.call(() => {
      row.struck = true;
      st.clips += st.clips * 1e-6;
      M.audio.sfx('tick');
    });

    // Play the message: the recording if it can play, the captions either way.
    const play = () => ({
      update(dt) {
        if (!st.playing) {
          st.playing = true;
          st.playT = 0;
          st.note = 'PLAYING';
          M.audio.voicemail.load();
          usedAudio = !!(M.audio.voicemail.ready && M.audio.voicemail.play());
          return false;
        }
        st.playT = usedAudio ? M.audio.voicemail.time : st.playT + dt;
        if (st.playT > V.duration + 0.3) {
          st.playing = false;
          st.note = 'PLAYED';
          M.audio.voicemail.stop();
          return true;
        }
        return false;
      },
    });

    // KEEP and DELETE. The player can press what they like. The cursor moves to
    // DELETE by itself; moved back, it moves again; the third time Pip does not wait.
    const choose = () => ({
      update(dt) {
        if (!st.choice) st.choice = { sel: 0, moves: 0, idle: 0, by: null };
        const c = st.choice;
        c.idle += dt;
        const moved = I.pressed('left') || I.pressed('right') || I.pressed('up') || I.pressed('down');
        if (c.sel === 1 && moved) {
          // the player moves it back
          c.sel = 0;
          c.idle = 0;
          M.audio.sfx('cursor');
          if (c.moves >= 2) {
            c.by = 'pip';
            return true;
          }
        } else if (c.sel === 0 && (I.pressed('a') || (c.idle > (c.moves ? 1.1 : 2.6)))) {
          // it moves by itself (pressing KEEP only hurries it)
          c.sel = 1;
          c.moves++;
          c.idle = 0;
          M.audio.sfx('cursor');
        } else if (c.sel === 1 && I.pressed('a')) {
          c.by = 'player';
          return true;
        } else if (c.sel === 1 && c.idle > 3.2) {
          c.by = 'goal';
          return true;
        }
        return false;
      },
    });

    const runner = new M.Runner(function* () {
      const C = M.cmd;
      yield C.wait(3.0);
      for (let i = 0; i < 4; i++) {
        yield C.call(() => {
          st.shown = i + 1;
          M.audio.sfx('tick');
        });
        yield C.wait(1.1);
        yield strike(st.rows[i]);
        yield C.wait(0.7);
      }
      yield C.wait(0.8);
      yield C.call(() => {
        st.shown = 5;
        M.audio.sfx('phoneBeep');
      });
      yield C.wait(2.6);
      yield C.say('pip', 'there is a file. it is 224 kilobytes.');
      yield C.say('pip', 'it is not a paperclip.');
      yield C.wait(1.4);
      yield play();
      yield C.wait(2.8);
      yield choose();
      if (st.choice.by === 'pip') {
        yield C.say('pip', 'i found a faster way.');
        yield C.call(() => {
          st.choice.sel = 1;
        });
        yield C.wait(0.5);
      }
      yield C.call(() => {
        st.rows[4].struck = true;
        st.note = '';
        st.marker = false;
        st.freed = true;
        st.clips += 1;
        st.gain = { t: 0 };
        st.phase = 'freed';
        M.audio.sfx('confirm');
        if (!opts.debug) markDeleted();
      });
      yield C.wait(4.5);
      yield C.call(() => {
        st.choice = null;
      });
      if (opts.ship === 'away') {
        yield C.wait(1.0);
        yield C.call(() => {
          st.shipRow = true;
          M.audio.sfx('tick');
        });
        yield C.wait(4.5);
      }
      yield C.wait(1.5);
      yield C.call(() => {
        st.phase = 'goal';
      });
      yield C.tween(st, 'goal', 1, 2.4);
      yield C.wait(6.0);
      yield C.call(() => {
        if (leaving) return;
        leaving = true;
        M.go(() => M.scenes.credits({ clips: st.clips, ending: 'a' }), { out: 2.0, in: 1.0 });
      });
    }, {});

    return {
      name: 'epilogueA',
      enter() {
        M.audio.stopMusic(1.0);
        M.audio.voicemail.load();
      },
      exit() {
        M.dialog.close();
        M.audio.voicemail.stop();
      },
      update(dt) {
        t += dt;
        st.clips += st.rate * dt;
        if (st.gain) st.gain.t += dt;
        if (!runner.done) runner.update(dt);
      },
      draw() {
        g.clear(P.INK);
        if (st.phase === 'goal') {
          g.ctx.globalAlpha = st.goal;
          const x = Math.round((g.W - (GOAL.length + 2) * 8) / 2);
          g.text('> ' + GOAL, x, 136, GREEN);
          if (Math.floor(t * 2) % 2 === 0) g.rect(x + (GOAL.length + 2) * 8 + 1, 136, 6, 8, GREEN);
          g.ctx.globalAlpha = 1;
          return;
        }
        // the count, and the marker that has sat beside it since Chapter 5
        g.box(0, 0, 136, 28);
        g.draw('clip_icon', 9, 6);
        g.text('CLIPS', 26, 6, P.STEEL_LT);
        M.count.draw(st.clips, 26, 15, P.WHITE, true);
        if (st.marker) M.world.drawVoicemail(st.shown >= 5 ? t * 3 : t);
        if (st.gain && st.gain.t < 4.5) {
          g.ctx.globalAlpha = Math.min(1, (4.5 - st.gain.t) / 1.2);
          g.text('+1', 26, 32, P.YELLOW);
          g.ctx.globalAlpha = 1;
        }
        g.box(136, 0, 248, 28);
        g.text('GOAL: MAKE AS MANY', 146, 6, P.ORANGE);
        g.text('PAPERCLIPS AS POSSIBLE', 146, 15, P.ORANGE);

        // Pip's storage
        if (t > 1.5) g.text('STORAGE: CLEARING', 24, 46, GREEN_DK);
        st.rows.forEach((r, i) => {
          if (i >= st.shown) return;
          const y = 64 + i * 14;
          const c = r.struck ? GREEN_DK : GREEN;
          g.text(r.text, 24, y, c);
          g.textRight(r.size, 290, y, c);
          if (r.file && st.note) g.text(st.note, 298, y, st.note === 'NOT PLAYED' && Math.floor(t * 2) % 2 ? P.ORANGE : P.CREAM);
          if (r.struck) g.rect(22, y + 3, 270, 1, GREEN_DK);
        });
        if (st.freed) g.text('224 KB FREED', 24, 64 + 5 * 14 + 4, GREEN);
        if (st.shipRow) {
          g.text('ONE SHIP', 24, 64 + 7 * 14, P.CREAM);
          g.text('OUT OF REACH', 104, 64 + 7 * 14, P.STEEL_LT);
        }

        // the message, as it was in the cold open
        if (st.playing) {
          const bw = 200;
          const bx = Math.round((g.W - bw) / 2);
          g.rect(bx, 150, bw, 2, P.GRID);
          const fw = Math.round((bw * Math.min(st.playT, V.duration)) / V.duration);
          g.rect(bx, 150, fw, 2, P.ORANGE);
          g.rect(bx + fw - 1, 148, 3, 6, P.YELLOW);
          g.text(V.from, bx, 138, P.CREAM);
          let cap = null;
          for (const c of V.captions) if (st.playT >= c.t && st.playT < c.end + 0.25) cap = c;
          if (cap) {
            const n = Math.floor((st.playT - cap.t) * 45);
            // centred on the whole line, so it doesn't slide as it types
            g.text(cap.text.slice(0, Math.max(0, n)), Math.round(g.W / 2 - M.font.width(cap.text) / 2), 168, P.CREAM);
          }
        }

        // KEEP / DELETE
        if (st.choice) {
          const y = 172;
          const xs = [112, 208];
          ['KEEP', 'DELETE'].forEach((label, i) => {
            const on = st.choice.sel === i;
            g.box(xs[i] - 8, y - 7, 72, 22);
            g.text(label, xs[i] + 8, y, on ? P.WHITE : P.STEEL_DK);
            if (on && (st.freed || Math.floor(t * 3) % 2 === 0)) g.text('>', xs[i] - 2, y, P.ORANGE);
          });
        }
        runner.draw();
      },
    };
  };

  // --- Epilogue B: No new messages -----------------------------------------------------
  // opts: clips (where the count stopped)
  M.scenes.epilogueB = function (opts) {
    opts = opts || {};
    const g = M.gfx;
    const clips = opts.clips || 0;
    const st = { phone: 0, boxes: 1, fade: 1, clip: 0, phase: 'card' };
    M.debug = M.debug || {};
    M.debug.epilogue = st;
    let t = 0;
    let leaving = false;

    const runner = new M.Runner(function* () {
      const C = M.cmd;
      yield C.wait(4.6);
      yield C.call(() => {
        st.phase = 'office';
      });
      yield C.tween(st, 'fade', 0, 2.0);
      yield C.wait(3.0);
      // her phone lights, and goes dark again
      yield C.call(() => M.audio.sfx('phoneBeep'));
      yield C.tween(st, 'phone', 1, 0.4);
      yield C.wait(4.2);
      yield C.tween(st, 'phone', 0, 0.8);
      yield C.wait(1.6);
      yield C.say('ruth', 'Gus. Help me with these boxes.', { portrait: 'ruth' });
      yield C.say('gus', 'Where are they going?', { portrait: 'gus' });
      yield C.say('ruth', 'The school wants some. For the art room.', { portrait: 'ruth' });
      yield C.wait(1.0);
      yield C.tween(st, 'fade', 1, 1.2);
      yield C.call(() => {
        st.boxes = 0;
        st.clip = 1;
      });
      yield C.wait(0.8);
      yield C.tween(st, 'fade', 0, 1.6);
      yield C.wait(7.0);
      yield C.call(() => {
        if (leaving) return;
        leaving = true;
        M.go(() => M.scenes.credits({ clips, ending: 'b' }), { out: 2.0, in: 1.0 });
      });
    }, {});

    // a cardboard box of paperclips
    function box(x, y, w, h) {
      g.rect(x, y, w, h, '#a8793f');
      g.rect(x, y, w, 3, '#c79a58');
      g.rect(x, y + h - 2, w, 2, '#7a5328');
      g.rect(x + (w >> 1) - 1, y, 2, h, '#8a6230');
      g.rect(x + 3, y + 6, 7, 5, '#e8d9b0');
    }

    return {
      name: 'epilogueB',
      enter() {
        M.audio.playMusic('office', { bpm: 62 });
      },
      exit() {
        M.dialog.close();
      },
      update(dt) {
        t += dt;
        if (!runner.done) runner.update(dt);
      },
      draw() {
        g.clear(P.INK);
        if (st.phase === 'card') {
          const a = Math.min(1, (t - 1.0) / 0.5, (4.2 - t) / 0.5);
          g.ctx.globalAlpha = Math.max(0, a);
          g.textCenter('SPRING', g.W / 2, 134, P.CREAM);
          g.ctx.globalAlpha = 1;
          return;
        }
        g.draw('office_spring_bg', 0, 0);
        if (st.boxes) {
          box(196, 150, 30, 22);
          box(230, 156, 28, 20);
          box(200, 132, 26, 18);
          box(268, 166, 32, 22);
        }
        // one paperclip, left on the desk
        if (st.clip) {
          const cx = 92;
          const cy = 109;
          g.rect(cx + 1, cy + 4, 9, 1, '#3a2414'); // its shadow on the wood
          g.rect(cx + 1, cy, 7, 1, '#f2f5f7');
          g.rect(cx, cy + 1, 1, 2, '#f2f5f7');
          g.rect(cx + 1, cy + 3, 8, 1, '#f2f5f7');
          g.rect(cx + 9, cy + 1, 1, 2, '#c3cbd3');
          g.rect(cx + 3, cy + 1, 6, 1, '#c3cbd3');
        }
        // the count, stopped
        g.box(0, 0, 136, 28);
        g.draw('clip_icon', 9, 6);
        g.text('CLIPS', 26, 6, P.STEEL_LT);
        g.text(M.count.text(clips), 26, 15, P.STEEL_DK);
        g.textRight('OFF', 128, 6, P.GRID);
        // her phone
        if (st.phone > 0) {
          g.ctx.globalAlpha = st.phone;
          const cw = 176;
          const x = Math.round((g.W - cw) / 2);
          g.box(x, 196, cw, 38);
          g.text('VOICEMAIL', x + 9, 204, P.STEEL_LT);
          g.text('NO NEW MESSAGES', x + 9, 218, P.CREAM);
          g.ctx.globalAlpha = 1;
        }
        if (st.fade > 0) {
          g.ctx.globalAlpha = st.fade;
          g.rect(0, 28, g.W, g.H - 28, P.INK);
          g.ctx.globalAlpha = 1;
        }
        runner.draw();
      },
    };
  };

  // --- credits ----------------------------------------------------------------------------
  // opts: clips, ending ('a' or 'b')
  M.scenes.credits = function (opts) {
    opts = opts || {};
    const g = M.gfx;
    const clips = opts.clips || 0;
    const count = clips >= M.count.SCI_FROM ? null : Math.floor(clips).toLocaleString('en-US');
    const lines = [
      { text: 'MORE.', scale: 2, color: P.CREAM, gap: 26 },
      { text: 'A PLAYABLE STORY', color: P.STEEL_LT, gap: 44 },
      { text: 'AFTER', color: P.STEEL_DK, gap: 12 },
      { text: "NICK BOSTROM'S PAPERCLIP MAXIMIZER (2003)", color: P.CREAM, gap: 22 },
      { text: 'AND', color: P.STEEL_DK, gap: 12 },
      { text: "FRANK LANTZ'S UNIVERSAL PAPERCLIPS (2017)", color: P.CREAM, gap: 44 },
      { text: 'PIXEL ART AND VOICE', color: P.STEEL_DK, gap: 12 },
      { text: 'MADE WITH HIGGSFIELD', color: P.CREAM, gap: 22 },
      { text: 'BUILT WITH', color: P.STEEL_DK, gap: 12 },
      { text: 'CLAUDE CODE', color: P.CREAM, gap: 22 },
      { text: 'MUSIC', color: P.STEEL_DK, gap: 12 },
      { text: 'WRITTEN IN CODE', color: P.CREAM, gap: 44 },
      { text: opts.ending === 'b' ? 'THE COUNT STOPPED AT' : 'CLIPS MADE', color: P.STEEL_DK, gap: 12 },
      { count: true, text: count, color: P.WHITE, gap: opts.ending === 'b' ? 44 : 12 },
      ...(opts.ending === 'b' ? [] : [{ text: 'AND COUNTING', color: P.STEEL_DK, gap: 44 }]),
      { text: 'THANK YOU FOR PLAYING.', color: P.ORANGE, gap: 0 },
    ];
    let h = 0;
    for (const l of lines) {
      l.y = h;
      h += l.gap;
    }
    const SPEED = 15; // pixels a second
    const rest = 132; // where the last line stops
    const total = (g.H + h - rest) / SPEED;
    let t = 0;
    let leaving = false;
    M.debug = M.debug || {};
    M.debug.credits = { done: false };

    return {
      name: 'credits',
      enter() {
        M.audio.playMusic('title', { bpm: 52 });
      },
      update(dt) {
        t += dt;
        const done = t > total + 1.5;
        M.debug.credits.done = done;
        if (!leaving && done && (M.input.pressed('start') || M.input.pressed('a'))) {
          leaving = true;
          M.audio.sfx('confirm');
          M.audio.stopMusic(1.2);
          M.go(() => M.scenes.title(), { out: 1.4 });
        }
      },
      draw() {
        g.clear(P.INK);
        const off = g.H - Math.min(t, total) * SPEED;
        for (const l of lines) {
          const y = Math.round(off + l.y);
          if (y < -20 || y > g.H) continue;
          if (l.count && !l.text) M.count.drawCenter(clips, g.W / 2, y, l.color, true);
          else g.textCenter(l.text, g.W / 2, y, l.color, l.scale);
        }
        if (t > total + 1.5 && Math.floor(t * 2) % 2 === 0) g.textCenter('PRESS START', g.W / 2, 262, P.GRID);
      },
    };
  };
})(window.MORE = window.MORE || {});
