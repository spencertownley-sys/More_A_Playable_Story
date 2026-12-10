// MORE. — drawing the sky (Chapter 6)
// The solar system from above and a little to one side, so circles are drawn
// as wide ellipses: the sun, the planets, the shell where the Earth was, the
// probes, and the rings of panels that close round the sun as planets are
// taken apart. All of it is drawn in code.
//
//   const view = M.sky.createView({ st, sky, story, ui });
//   view.draw();
(function (M) {
  'use strict';

  const P = M.PAL;
  const K = M.sky;
  const CX = 192;
  const CY = 120;
  const SX = 2.1;
  const SY = 0.98;
  const COLOR = { moon: '#b8bcc4', mercury: '#a08868', venus: '#e0c070', mars: '#c85838', belt: '#8a8478', jupiter: '#d8a878', saturn: '#e0cc90', uranus: '#88c8d0', neptune: '#4868d0' };
  const SIZE = { moon: 1, mercury: 2, venus: 3, mars: 2, jupiter: 5, saturn: 4, uranus: 3, neptune: 3 };
  // The sun, ring by ring: bright, then yellow, orange, ember, and nearly out.
  const SUN = [['#fff8d8', '#ffe070', '#f8b030'], ['#fff0b0', '#ffc848', '#e89020'], ['#ffd070', '#f09028', '#c05818'], ['#f0a040', '#c86018', '#8a3410'], ['#b05820', '#7a3010', '#481808']];

  K.screen = (u, v) => [CX + u * SX, CY + v * SY];

  K.createView = function (env) {
    const g = M.gfx;
    const { st, sky, story, ui } = env;
    const stars = [];
    const rnd = M.rng(63);
    for (let k = 0; k < 110; k++) stars.push([Math.floor(rnd() * 384), 30 + Math.floor(rnd() * 180), rnd()]);
    const dust = [];
    for (let k = 0; k < 90; k++) dust.push([rnd() * Math.PI * 2, 49 + (rnd() - 0.5) * 3.4]);

    const dot = (u, v, w, col) => {
      const [x, y] = K.screen(u, v);
      g.rect(Math.round(x - w / 2), Math.round(y - w / 2), w, w, col);
    };

    function drawOrbits() {
      for (const b of sky.bodies) {
        if (b.id === 'moon' || b.id === 'belt' || b.taken) continue;
        for (let a = 0; a < 360; a += 4) dot(Math.cos((a * Math.PI) / 180) * b.r, Math.sin((a * Math.PI) / 180) * b.r, 1, '#161a2a');
      }
      for (let a = 0; a < 360; a += 4) dot(Math.cos((a * Math.PI) / 180) * K.SHELL.r, Math.sin((a * Math.PI) / 180) * K.SHELL.r, 1, '#2a2418');
    }

    function drawSun() {
      const rings = st.rings;
      const cols = SUN[Math.min(4, rings)];
      // taken apart, the sun shrinks with every body after
      const shrink = st.lift ? 1 - 0.55 * st.liftDone : 1;
      const R = Math.max(2, Math.round(9 * shrink));
      for (let y = -R; y <= R; y++) {
        for (let x = -R; x <= R; x++) {
          const d = Math.sqrt(x * x + y * y);
          if (d > R + 0.3) continue;
          g.rect(CX + x, CY + y, 1, 1, d < R * 0.45 ? cols[0] : d < R * 0.8 ? cols[1] : cols[2]);
        }
      }
      if (rings < 3) {
        // glare
        g.ctx.globalAlpha = 0.18 - rings * 0.05;
        g.rect(CX - R - 4, CY - 1, R * 2 + 9, 3, cols[1]);
        g.rect(CX - 1, CY - R - 4, 3, R * 2 + 9, cols[1]);
        g.ctx.globalAlpha = 1;
      }
    }

    // Panels round the sun. Each ring fills as the bodies that feed it come apart.
    function drawRings(front) {
      const fill = st.ringFill;
      for (let k = 0; k < 4; k++) {
        const f = Math.max(0, Math.min(1, fill - k));
        if (f <= 0) continue;
        const r = 6.2 + k * 1.5;
        const n = 40 + k * 10;
        for (let i = 0; i < Math.floor(n * f); i++) {
          const a = (i / n) * Math.PI * 2 + ui.t() * (0.05 + k * 0.02) * (k % 2 ? -1 : 1);
          const behind = Math.sin(a) < 0;
          if (behind === front) continue;
          const [x, y] = K.screen(Math.cos(a) * r, Math.sin(a) * r * 2.6);
          g.rect(Math.round(x) - 1, Math.round(y), 2, 2, i % 5 === 0 ? '#3a4050' : '#20242e');
        }
      }
    }

    function drawBodies() {
      const belt = sky.by.belt;
      if (belt.gone < 1) {
        const keep = 1 - belt.gone;
        dust.forEach(([a, r], i) => {
          if (i / dust.length > keep) return;
          const aa = a + ui.t() * 0.02;
          dot(Math.cos(aa) * r, Math.sin(aa) * r, 1, i % 3 ? COLOR.belt : '#5a564e');
        });
      }
      for (const b of sky.bodies) {
        if (b.id === 'belt' || b.gone >= 1) continue;
        const [u, v] = sky.bodyAt(b, st.time);
        const [x, y] = K.screen(u, v);
        const s = SIZE[b.id];
        if (b.taken) {
          // coming apart: a thinning cloud drawn in toward the sun
          const k = b.gone;
          for (let i = 0; i < 10; i++) {
            const f = Math.min(1, k * 1.2 + i * 0.03);
            const px = x + (CX - x) * f * (i / 10) + Math.sin(i * 7 + ui.t() * 3) * 2;
            const py = y + (CY - y) * f * (i / 10) + Math.cos(i * 5 + ui.t() * 3) * 2;
            g.rect(Math.round(px), Math.round(py), 1, 1, i % 2 ? COLOR[b.id] : '#6a707c');
          }
          continue;
        }
        for (let yy = -s; yy <= s; yy++) {
          for (let xx = -s; xx <= s; xx++) {
            if (xx * xx + yy * yy > s * s + 0.6) continue;
            g.rect(Math.round(x) + xx, Math.round(y) + yy, 1, 1, xx + yy < -s * 0.4 ? '#ffffff' : COLOR[b.id]);
          }
        }
        if (b.id === 'saturn') g.rect(Math.round(x) - 7, Math.round(y), 15, 1, '#b0a070');
        // probes that have already landed here
        for (let i = 0; i < b.hits; i++) g.rect(Math.round(x) - s + i * 2, Math.round(y) + s + 2, 1, 1, P.ORANGE);
      }
    }

    function drawShell() {
      const [u, v] = sky.shellAt(st.time);
      const [x, y] = K.screen(u, v);
      const X = Math.round(x);
      const Y = Math.round(y);
      for (let yy = -3; yy <= 3; yy++) {
        for (let xx = -3; xx <= 3; xx++) {
          if (xx * xx + yy * yy > 10) continue;
          g.rect(X + xx, Y + yy, 1, 1, (xx + yy) % 2 ? '#6a707c' : '#8a909c');
        }
      }
      g.rect(X + 1, Y - 1, 1, 1, Math.floor(ui.t() * 2) % 2 ? P.ORANGE : P.YELLOW);
      return [X, Y];
    }

    function drawAim(sx, sy) {
      const a = (st.aim * Math.PI) / 180;
      const len = 7 + st.power;
      for (let i = 5; i < len; i += 2) g.rect(Math.round(sx + Math.cos(a) * i * SX * 0.5), Math.round(sy + Math.sin(a) * i * SY), 1, 1, sky.ready() ? P.ORANGE : P.STEEL_DK);
      const col = sky.ready() ? (Math.floor(ui.t() * 6) % 2 ? P.YELLOW : P.CREAM) : P.STEEL_DK;
      sky.preview().forEach(([u, v], i) => {
        if (i % 2) return;
        const [x, y] = K.screen(u, v);
        g.rect(Math.round(x), Math.round(y), 1, 1, col);
      });
    }

    function drawProbes() {
      for (const p of sky.probes) {
        const [x, y] = K.screen(p.x, p.y);
        g.rect(Math.round(x) - 1, Math.round(y) - 1, 3, 3, P.INK);
        g.rect(Math.round(x), Math.round(y), 1, 1, P.WHITE);
        const [tx, ty] = K.screen(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
        g.rect(Math.round(tx), Math.round(ty), 1, 1, P.ORANGE);
      }
      for (const f of ui.flashes()) {
        const [x, y] = K.screen(f.u, f.v);
        const k = f.t / f.dur;
        g.ctx.globalAlpha = Math.max(0, 1 - k);
        const rr = Math.round(1 + k * (f.big ? 12 : 5));
        g.rect(Math.round(x) - rr, Math.round(y), rr * 2 + 1, 1, f.color);
        g.rect(Math.round(x), Math.round(y) - rr, 1, rr * 2 + 1, f.color);
        g.ctx.globalAlpha = 1;
      }
    }

    // The ship: one light, going out from the shell.
    function drawShip() {
      const s = st.ship;
      if (!s || s.state === 'none' || s.state === 'gone') return;
      const [x, y] = K.screen(Math.cos(s.a) * s.r, Math.sin(s.a) * s.r);
      if (s.state === 'taken') {
        const k = s.t / 2.2;
        if (k < 1) {
          g.ctx.globalAlpha = 1 - k;
          g.rect(Math.round(x), Math.round(y), 1, 1, '#ffe9a8');
          g.ctx.globalAlpha = 1;
        }
        return;
      }
      // a warm light with a short tail, so it does not pass for a star
      const X = Math.round(x);
      const Y = Math.round(y);
      for (let i = 1; i <= 4; i++) {
        const [bx, by] = K.screen(Math.cos(s.a) * (s.r - i * 1.3), Math.sin(s.a) * (s.r - i * 1.3));
        g.ctx.globalAlpha = 0.6 - i * 0.12;
        g.rect(Math.round(bx), Math.round(by), 1, 1, '#ffb347');
      }
      g.ctx.globalAlpha = 1;
      g.rect(X, Y, 2, 2, '#ffe9a8');
      if (Math.floor(ui.t() * 2) % 2 === 0) {
        g.rect(X - 1, Y, 4, 1, '#ffe9a8');
        g.rect(X, Y - 1, 1, 4, '#ffe9a8');
      }
    }

    // Probes leaving for other suns, in every direction.
    function drawLeaving() {
      if (!(st.leaving > 0)) return;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2 + (i % 3) * 0.04;
        const r = 12 + st.leaving * (26 + (i % 5) * 7);
        const [x, y] = K.screen(Math.cos(a) * r, Math.sin(a) * r);
        if (x < 0 || x > 384 || y < 28 || y > 212) continue;
        g.rect(Math.round(x), Math.round(y), 1, 1, P.YELLOW);
        const [tx, ty] = K.screen(Math.cos(a) * (r - 2), Math.sin(a) * (r - 2));
        g.rect(Math.round(tx), Math.round(ty), 1, 1, P.ORANGE);
      }
    }

    function drawHUD() {
      g.box(0, 0, 136, 28);
      g.draw('clip_icon', 9, 6);
      g.text('CLIPS', 26, 6, P.STEEL_LT);
      M.count.draw(st.clips, 26, 15, P.WHITE, true);
      g.box(136, 0, 248, 28);
      g.text('GOAL: MAKE AS MANY', 146, 6, P.ORANGE);
      const hide = st.goalBlink > 0 && Math.floor(ui.t() * 5) % 2 === 0;
      g.text(hide ? 'PAPERCLIPS AS' : 'PAPERCLIPS AS POSSIBLE', 146, 15, P.ORANGE);
      if (st.voicemail) M.world.drawVoicemail(ui.t());
      // what the ship was worth, beside a count it does not move
      if (st.gain && st.gain.t < 5) {
        g.ctx.globalAlpha = Math.min(1, (5 - st.gain.t) / 1.2);
        g.rect(22, 26, M.count.width(st.gain.n, true) + 16, 16, P.SHADOW); // tall enough for the exponent
        g.text('+', 26, 32, P.YELLOW);
        M.count.draw(st.gain.n, 34, 32, P.YELLOW, true);
        g.ctx.globalAlpha = 1;
      }
    }

    function drawPanel() {
      const L = M.dialogLayout();
      M.drawDialogFrame();
      M.drawPortrait(M.CAST.pip.portrait);
      g.text('AIM ' + st.aim + '   POWER ' + (st.power + 1) + '/' + K.TUNE.powers, L.tx, L.ty, P.ORANGE);
      g.text(sky.ready() ? M.input.label('a') + ': LAUNCH A PROBE' : 'THE NEXT PROBE IS LOADING', L.tx, L.ty + L.lh, sky.ready() ? P.CREAM : P.STEEL_DK);
      g.text(story.objective(st, sky), L.tx, L.ty + L.lh * 2, P.STEEL_LT);
      if (!st.sandbox) g.textRight('TAKEN ' + st.taken + '/' + sky.bodies.length, L.W - 14, L.ty + L.lh * 2, P.STEEL_DK);
    }

    function drawToasts() {
      ui.toasts().forEach((to, i) => {
        const a = Math.min(1, (2.6 - to.t) / 0.4);
        g.ctx.globalAlpha = Math.max(0, a);
        const y = M.dialog.toastY() - Math.min(3, to.t * 12) - i * 12;
        const w = to.text.length * 8 + 10;
        g.rect(g.W - 6 - w, y - 3, w, 13, P.SHADOW);
        g.textRight(to.text, g.W - 11, y, to.color);
        g.ctx.globalAlpha = 1;
      });
    }

    function drawPause() {
      const items = ui.pauseItems();
      const w = 150;
      const x = Math.round((g.W - w) / 2);
      g.box(x, 92, w, 74);
      g.textCenter('PAUSED', g.W / 2, 102, P.STEEL_LT);
      items.forEach((l, i) => {
        const y = 120 + i * 13;
        if (i === ui.pause().sel) g.text('▶', x + 12, y, P.ORANGE);
        g.text(l, x + 24, y, i === ui.pause().sel ? P.ORANGE : P.CREAM);
      });
    }

    return {
      draw() {
        const runner = ui.runner();
        g.clear('#03040a');
        // more stars show as the sun dims
        const seen = 0.35 + st.rings * 0.16;
        for (const [x, y, b] of stars) if (b < seen) g.rect(x, y, 1, 1, b < 0.08 ? P.WHITE : b < 0.3 ? P.STEEL_DK : '#2a2e3c');
        drawOrbits();
        drawRings(false);
        drawSun();
        drawRings(true);
        drawBodies();
        drawShip();
        const [sx, sy] = drawShell();
        if (!runner && !st.sandbox) drawAim(sx, sy);
        drawProbes();
        drawLeaving();
        drawHUD();
        if (runner && M.dialog.active) runner.draw();
        else {
          drawPanel();
          if (runner) runner.draw();
        }
        drawToasts();
        if (ui.pause()) drawPause();
      },
    };
  };
})(window.MORE = window.MORE || {});
