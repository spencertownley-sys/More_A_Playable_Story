// MORE. — the orbit engine (Chapter 6)
// The solar system from above, in its own flat units with the sun at 0,0. The
// planets go round on circles. A probe launched from the shell is pulled toward
// the sun the whole way, so it flies a curve. A probe that meets a body counts
// against it; enough of them and the body is taken apart. Nothing in here
// draws or reads input.
//
//   const sky = M.sky.create(st, { sfx, event });
//
// st is the scene's state. The engine reads aim, power and lift (is the sun
// itself being taken?) from it and writes clips, taken and the ring count.
(function (M) {
  'use strict';

  // The numbers that set the chapter's pace.
  const TUNE = {
    pull: 24000, // how hard the sun pulls a probe
    speed: [26, 74], // a probe's launch speed, least and most power
    powers: 10, // settings of power
    aimStep: 3, // degrees per press
    reload: 1.1, // seconds between launches
    life: 9, // seconds before a probe that has hit nothing is given up
    preview: 1.1, // seconds of flight the dotted line shows
    undo: 7, // seconds for a body to come apart once it has been hit enough
    base: 6e17, // clips a second at the start
    pow: 11, // tenfold steps in the rate by the time everything is taken
    shipSpeed: 0.55, // how fast the ship leaves, units a second
  };
  // [id, name, orbit radius, seconds per orbit, where it starts (turns), probes needed, how near counts as a hit]
  const BODIES = [
    ['moon', 'THE MOON', 5, 11, 0.1, 2, 3.2],
    ['mercury', 'MERCURY', 14, 34, 0.62, 3, 3.4],
    ['venus', 'VENUS', 22, 52, 0.3, 3, 3.8],
    ['mars', 'MARS', 40, 110, 0.82, 3, 3.8],
    ['belt', 'THE ASTEROID BELT', 49, 0, 0, 4, 2.4],
    ['jupiter', 'JUPITER', 58, 210, 0.45, 6, 5.2],
    ['saturn', 'SATURN', 67, 300, 0.05, 5, 4.8],
    ['uranus', 'URANUS', 75, 420, 0.7, 3, 4.2],
    ['neptune', 'NEPTUNE', 82, 520, 0.22, 3, 4.2],
  ];
  const SHELL = { r: 31, period: 80, start: 0.55 };
  const TAU = Math.PI * 2;

  M.sky = { TUNE, SHELL };

  M.sky.create = function (st, hooks) {
    const sfx = (hooks && hooks.sfx) || (() => {});
    const event = (hooks && hooks.event) || (() => {});
    const bodies = BODIES.map(([id, name, r, period, start, need, near]) => ({ id, name, r, period, start, need, near, hits: 0, taken: false, gone: 0 }));
    const by = {};
    for (const b of bodies) by[b.id] = b;
    const probes = [];
    const sky = { bodies, by, probes };
    let reload = 0;

    // Where things are at a time t.
    const shellAt = (t) => {
      const a = (SHELL.start + t / SHELL.period) * TAU;
      return [Math.cos(a) * SHELL.r, Math.sin(a) * SHELL.r];
    };
    function bodyAt(b, t) {
      if (b.id === 'moon') {
        const s = shellAt(t);
        const a = (b.start + t / b.period) * TAU;
        return [s[0] + Math.cos(a) * b.r, s[1] + Math.sin(a) * b.r];
      }
      const a = (b.start + (b.period ? t / b.period : 0)) * TAU;
      return [Math.cos(a) * b.r, Math.sin(a) * b.r];
    }
    sky.shellAt = shellAt;
    sky.bodyAt = bodyAt;

    // A probe leaving the shell at time t with this aim (degrees) and power (0..powers-1).
    function start(t, aim, power) {
      const s = shellAt(t);
      const s2 = shellAt(t + 0.01);
      const v = TUNE.speed[0] + ((TUNE.speed[1] - TUNE.speed[0]) * power) / (TUNE.powers - 1);
      const a = (aim * Math.PI) / 180;
      return { x: s[0], y: s[1], vx: (s2[0] - s[0]) / 0.01 + Math.cos(a) * v, vy: (s2[1] - s[1]) / 0.01 + Math.sin(a) * v, t: 0 };
    }
    // Move a probe on by dt. Returns 'sun', 'lost', a body, or null if it is still flying.
    function step(p, now, dt) {
      const r2 = p.x * p.x + p.y * p.y;
      const r = Math.sqrt(r2);
      if (r < 5) return 'sun';
      const k = -TUNE.pull / (r2 * r);
      p.vx += p.x * k * dt;
      p.vy += p.y * k * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.t += dt;
      if (p.t > TUNE.life || r > 130) return 'lost';
      if (p.t < 0.25) return null; // clear of the shell first
      for (const b of bodies) {
        if (b.taken) continue;
        if (b.id === 'belt') {
          if (Math.abs(Math.sqrt(p.x * p.x + p.y * p.y) - b.r) < b.near && p.t > 0.5) return b;
          continue;
        }
        const q = bodyAt(b, now);
        if (Math.abs(p.x - q[0]) < b.near && Math.abs(p.y - q[1]) < b.near) return b;
      }
      return null;
    }

    // What a launch right now would end up doing: a body's id, 'sun' or 'lost'.
    sky.foresee = function (aim, power) {
      const p = start(st.time, aim, power);
      let now = st.time;
      for (let i = 0; i < TUNE.life * 60 + 2; i++) {
        const r = step(p, now, 1 / 60);
        now += 1 / 60;
        if (r) return typeof r === 'string' ? r : r.id;
      }
      return 'lost';
    };
    // The first part of that flight, as points, for the dotted line.
    sky.preview = function () {
      const p = start(st.time, st.aim, st.power);
      const pts = [];
      let now = st.time;
      for (let i = 0; i < TUNE.preview * 60; i++) {
        if (step(p, now, 1 / 60)) break;
        now += 1 / 60;
        if (i % 4 === 3) pts.push([p.x, p.y]);
      }
      return pts;
    };

    sky.ready = () => reload <= 0;
    sky.launch = function () {
      if (reload > 0) return false;
      reload = TUNE.reload;
      probes.push(start(st.time, st.aim, st.power));
      sfx('belt');
      return true;
    };

    function tally() {
      st.taken = bodies.filter((b) => b.taken).length;
      // a ring of panels closes for every two bodies, and one more for the last
      st.rings = Math.min(4, Math.floor(st.taken / 2) + (st.taken >= bodies.length ? 1 : 0));
      st.frac = st.taken / bodies.length;
    }

    sky.update = function (dt) {
      st.time += dt;
      if (reload > 0) reload -= dt;
      for (let i = probes.length - 1; i >= 0; i--) {
        const p = probes[i];
        const r = step(p, st.time, dt);
        if (!r) continue;
        probes.splice(i, 1);
        if (typeof r === 'string') {
          event(r, p);
          continue;
        }
        r.hits++;
        sfx('place');
        event('hit', r);
        if (r.hits >= r.need) {
          r.taken = true;
          sfx('unlock');
          event('taken', r);
        }
      }
      for (const b of bodies) if (b.taken && b.gone < 1) b.gone = Math.min(1, b.gone + dt / TUNE.undo);
      tally();
      st.clips += TUNE.base * Math.pow(10, TUNE.pow * st.frac) * (st.lift ? 3 : 1) * dt;
    };

    sky.dump = () => ({ bodies: bodies.map((b) => ({ id: b.id, hits: b.hits, taken: b.taken })) });
    sky.restore = function (d) {
      for (const e of (d && d.bodies) || []) {
        const b = by[e.id];
        if (!b) continue;
        b.hits = e.hits || 0;
        b.taken = !!e.taken;
        b.gone = b.taken ? 1 : 0;
      }
      tally();
    };

    tally();
    return sky;
  };
})(window.MORE = window.MORE || {});
