/* ============================================================
   FOG AND FIRE — FX2D (1202, render-only): hand-drawn-style game effects, baked once.
   Joe 1202: "better fire effects ... without pushing FPS up with particles ... good-looking game effects similar to
   old 2D games". The look: chunky few-frame animated drawings with hard-edged 2-4 tone cel bands and a dark outline
   (no soft gradients, no blur). Flames = white-yellow core, orange, deep red edge; smoke = hard-edged puffs that billow,
   darken and break apart; water = spouts and jets with a bright core, a foam cap, curling crests and droplet arcs, a
   splash crown on impact; explosions = flash frame, fireball, rising smoke; muzzle flashes = 2-3 frame stars; hit
   sparks = sharp starbursts.
   PERF: every frame of every set is drawn ONCE into an offscreen canvas (procedural polygons, flat fills); play-time
   cost = one drawImage per live effect. No shadowBlur, no gradients, its own PRNG (never Math.random), a capped pool.
   The sim never sees any of it. ?fx=old in index.html = the old circles/gradients.
   API: FX2D.bake() · FX2D.get(kind,col) -> set name (STAR/RING/MUZ/BOLT, baked once per colour) · FX2D.draw(g,name,i,
   x,y,sc,rot,flip,alpha) · FX2D.frame(name,age) · FX2D.spawn(name,x,y,o) / kill(e) / tick() / drawAll(g,layer) / clear() · FX2D.sheet()
   ============================================================ */
(function () {
  'use strict';
  const TAU = Math.PI * 2, PI = Math.PI, sin = Math.sin, cos = Math.cos;
  let seed = 0x0f2d;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const SETS = {};
  function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); const g = c.getContext('2d'); g.lineJoin = 'round'; g.lineCap = 'round'; return [c, g]; }
  function hex(c) { c = String(c).replace('#', ''); if (c.length === 3) c = c.split('').map(x => x + x).join(''); const n = parseInt(c, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const rgb = a => 'rgb(' + (a[0] | 0) + ',' + (a[1] | 0) + ',' + (a[2] | 0) + ')';
  const mixA = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // a 4-tone cel palette from one colour: [outline, edge, mid, core]
  function palOf(col) { const c = hex(col); return [rgb(mixA(c, [0, 0, 0], 0.66)), rgb(c), rgb(mixA(c, [255, 255, 255], 0.5)), '#ffffff']; }
  function path(g, P) { g.beginPath(); g.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) g.lineTo(P[i][0], P[i][1]); g.closePath(); }
  function fillP(g, P, col) { path(g, P); g.fillStyle = col; g.fill(); }
  function lineP(g, P, col, w) { path(g, P); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
  const scl = (P, ox, oy, s, dx, dy) => P.map(p => [ox + (p[0] - ox) * s + (dx || 0), oy + (p[1] - oy) * s + (dy || 0)]);
  // a flame tongue / teardrop (polar about its base circle; the point toward ang), wobbled
  function tongue(cx, cy, r, len, ang, wob, ph, n, ex) {
    n = n || 28; ex = ex || 5; const P = [];
    for (let i = 0; i < n; i++) { const t = i / n * TAU; let rr = r * (1 + len * Math.pow((1 + cos(t)) / 2, ex)); rr *= 1 + wob * (0.6 * sin(3 * t + ph) + 0.4 * sin(5 * t + ph * 1.7));
      P.push([cx + cos(t + ang) * rr, cy + sin(t + ang) * rr]); }
    return P;
  }
  // a bumpy fireball (spikes + an upward lean)
  function blob(cx, cy, r, spk, amt, up, ph, n) {
    n = n || 40; const P = [];
    for (let i = 0; i < n; i++) { const t = i / n * TAU; let rr = r * (1 + amt * Math.pow(Math.abs(sin(spk * t / 2 + ph)), 3)); rr *= 1 + up * Math.max(0, -sin(t)) * (0.6 + 0.4 * Math.abs(sin(spk * t / 2 + ph * 1.3)));
      P.push([cx + cos(t) * rr, cy + sin(t) * rr]); }
    return P;
  }
  // shapes drawn as nested cel bands about an origin: an outline, then each band smaller toward the origin
  function bands(g, shapes, ox, oy, lv, outline, ow) {
    if (outline) for (const S of shapes) lineP(g, S, outline, ow || 3);
    for (const b of lv) for (const S of shapes) fillP(g, scl(S, ox, oy, b[0], b[2] || 0, b[3] || 0), b[1]);
  }
  // hard-edged puffs, 3 cel tones + outline: pal = [outline, shadow, mid, hi]
  function puffs(g, C, pal, ow) {
    ow = ow == null ? 2.5 : ow;
    const disc = (x, y, r, col) => { if (r <= 0.3) return; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = col; g.fill(); };
    if (ow > 0) for (const c of C) disc(c[0], c[1], c[2] + ow, pal[0]);
    for (const c of C) disc(c[0], c[1], c[2], pal[1]);
    for (const c of C) disc(c[0] - c[2] * 0.14, c[1] - c[2] * 0.16, c[2] * 0.78, pal[2]);
    for (const c of C) disc(c[0] - c[2] * 0.3, c[1] - c[2] * 0.34, c[2] * 0.42, pal[3]);
  }
  function set(name, frames, hold, ax, ay, loop, tag) { SETS[name] = { f: frames, hold, ax, ay, loop: !!loop, tag: tag || name, w: frames[0].width, h: frames[0].height }; return name; }

  const FIRE = { out: '#3a0804', red: '#b8240c', org: '#ff6a10', yel: '#ffc21a', core: '#fff6c8', dark: '#6a1408' };
  const SMOKEPAL = {
    SMOKE: [['#141216', '#3a3438', '#565054', '#7a7276'], ['#121014', '#2e2a2e', '#4a4448', '#6a6266']],
    DUST: [['#2a2620', '#7a6e5c', '#a89878', '#d2c4a4'], ['#221e1a', '#5e5444', '#857860', '#ab9c80']],
    TOXIC: [['#0e2208', '#3c7a18', '#6cc030', '#c4ff7a'], ['#0a1a06', '#2c5c12', '#559a24', '#98e050']],
    STEAM: [['#6f8698', '#c0d0dc', '#e2edf4', '#ffffff'], ['#7d93a6', '#b4c6d4', '#d4e2ec', '#f4f8fb']] };
  const WATER = {
    blue: { b: ['#06213d', '#1660b0', '#3aa0e8', '#a6e4ff', '#ffffff'], foam: ['#1d5f93', '#9fd6f5', '#dff4ff', '#ffffff'] },
    teal: { b: ['#03201e', '#0d5c5e', '#1f9e96', '#86ecd8', '#ffffff'], foam: ['#0d5c5e', '#8ee0cf', '#d6fff4', '#ffffff'] } };

  /* ---- FIRE: a looping flame (8 drawings) ---- */
  function bakeFire() {
    const fr = [], N = 8;
    for (let k = 0; k < N; k++) { const [c, g] = mk(96, 160), p = TAU * k / N;
      const main = tongue(48, 126, 20, 3.6 + 0.5 * sin(p), -PI / 2 + 0.16 * sin(p), 0.1, p * 2, 36, 12),
        left = tongue(33, 132, 13, 3.0 + 0.8 * sin(p + 2.1), -PI / 2 - 0.36 + 0.14 * sin(p + 1), 0.12, p * 3, 30, 11),
        right = tongue(63, 132, 12, 2.8 + 0.8 * sin(p + 4.2), -PI / 2 + 0.34 + 0.14 * sin(p + 3), 0.12, -p * 2, 30, 11),
        back = tongue(52 - 6 * sin(p), 118, 10, 4 + 1.0 * sin(p + 1.3), -PI / 2 + 0.25 * sin(p + 2), 0.1, p, 28, 12);
      bands(g, [back, left, right, main], 48, 142, [[1, FIRE.red], [0.76, FIRE.org], [0.52, FIRE.yel], [0.28, FIRE.core]], FIRE.out, 3);
      const u = k / N, lr = 7 * (1 - u) + 1.5;   // the lick that breaks off the top and rises away
      if (lr > 2) { const L = tongue(48 + 9 * sin(p), 50 - u * 40, lr, 1.6, -PI / 2, 0.08, p); bands(g, [L], 48 + 9 * sin(p), 50 - u * 40 + lr, [[1, FIRE.red], [0.6, FIRE.yel]], FIRE.out, 2.5); }
      fr.push(c); }
    set('FIRE', fr, 3, 48, 140, true, 'FIRE LOOP');
  }
  /* ---- FIRE BURST: a one-shot flare that burns to smoke (7) ---- */
  function bakeBurst() {
    const fr = [], T = [[16, 8, 0.7, 0, 0], [28, 9, 0.5, 0.3, 1], [36, 9, 0.5, 0.6, 1], [40, 10, 0.45, 0.9, 2], [38, 10, 0.4, 1.0, 3], [0, 0, 0, 0, 4], [0, 0, 0, 0, 5]];
    for (let k = 0; k < T.length; k++) { const [c, g] = mk(128, 128), t = T[k], ph = k * 0.9;
      if (t[4] === 0) bands(g, [blob(64, 76, t[0], t[1], t[2], 0, ph)], 64, 76, [[1, FIRE.yel], [0.6, FIRE.core]], FIRE.out, 2.5);
      else if (t[4] < 4) { const lv = t[4] === 3 ? [[1, FIRE.red], [0.72, FIRE.org], [0.42, FIRE.yel]] : [[1, FIRE.red], [0.78, FIRE.org], [0.55, FIRE.yel], [0.3, FIRE.core]];
        bands(g, [blob(64, 80, t[0], t[1], t[2], t[3], ph)], 64, 88, lv, FIRE.out, 3); }
      else { const u = t[4] - 4, P = SMOKEPAL.SMOKE[u];   // the burn-out: a dark cap over the last embers, splitting as it climbs
        if (!u) bands(g, [blob(64, 84, 26, 7, 0.4, 0.4, ph)], 64, 92, [[1, FIRE.dark], [0.6, FIRE.red]], FIRE.out, 2.5);
        const s = 1 - u * 0.3, sp = 1 + u * 0.5;
        puffs(g, [[64 - 14 * sp, 56 - u * 10, 14 * s], [64 + 12 * sp, 58 - u * 12, 13 * s], [64, 44 - u * 14, 15 * s], [64 - 2 * sp, 66 - u * 6, 11 * s]], P); }
      fr.push(c); }
    set('FIREBURST', fr, 3, 64, 80, false, 'FIRE BURST');
  }
  /* ---- SMOKE / DUST / TOXIC / STEAM puffs: billow, darken, break apart (8) ---- */
  function bakePuff(name) {
    const fr = [], N = 8, base = [[0, 0, 16], [-14, 4, 11], [13, 5, 12], [-6, -12, 11], [8, -11, 10]], dr = base.map(() => [rnd() - 0.5, rnd() - 0.5]);
    for (let k = 0; k < N; k++) { const [c, g] = mk(96, 96), u = k / (N - 1), spread = 1 + 0.8 * u, lift = -u * 14;
      let s = 0.55 + 0.6 * Math.min(1, u * 1.7); if (k >= 5) s *= [0.9, 0.76, 0.6][k - 5];
      const C = [], sp2 = k >= 5 ? spread + (k - 4) * 0.25 : spread;   // the break-up: the puffs pull apart as they thin
      base.forEach((b, i) => { if (k >= 7 && b[2] <= 11 && i % 2) return; C.push([48 + b[0] * sp2 + dr[i][0] * 10 * u, 56 + b[1] * sp2 + lift + dr[i][1] * 8 * u, b[2] * s]); });
      puffs(g, C, SMOKEPAL[name][k < 3 ? 0 : 1], k < 6 ? 2.5 : 2);
      fr.push(c); }
    set(name, fr, 4, 48, 56, false, name + ' PUFF');
  }
  /* ---- EXPLOSION: flash, fireball, smoke rising off a ground ring (10) ---- */
  function bakeExplosion() {
    const fr = [], N = 10;
    for (let k = 0; k < N; k++) { const [c, g] = mk(176, 176), cx = 88, cy = 104, ph = k * 0.7;
      if (k === 0) { const S = starPts(cx, cy, 70, 12, 0.24, Array.from({ length: 12 }, () => 0.75 + rnd() * 0.25)); bands(g, [S], cx, cy, [[1, FIRE.yel], [0.62, FIRE.core]], FIRE.org, 3); }
      else if (k <= 4) { const r = [0, 30, 42, 50, 54][k], up = [0, 0, 0.2, 0.45, 0.7][k];
        const lv = k === 1 ? [[1, FIRE.yel], [0.6, FIRE.core]] : [[1, FIRE.red], [0.8, FIRE.org], [0.58, FIRE.yel], [k < 4 ? 0.34 : 0.22, FIRE.core]];
        bands(g, [blob(cx, cy, r, 11, 0.45, up, ph)], cx, cy + r * 0.3, lv, FIRE.out, 3); }
      else { const u = k - 5, P = SMOKEPAL.SMOKE[u < 2 ? 0 : 1];
        if (u < 3) { const rr = 30 + u * 22; g.beginPath(); g.ellipse(cx, cy + 40, rr, rr * 0.18, 0, 0, TAU); g.strokeStyle = '#3a2a20'; g.lineWidth = 7 - u * 1.5; g.stroke(); g.strokeStyle = '#c8a070'; g.lineWidth = 3 - u * 0.6; g.stroke(); }
        if (u < 2) bands(g, [blob(cx, cy + 6 - u * 6, 40 - u * 12, 9, 0.35, 0.3, ph)], cx, cy + 20, [[1, FIRE.dark], [0.66, FIRE.red], [0.36, FIRE.org]], FIRE.out, 3);
        const s = 1.25 * (1 - Math.max(0, u - 2) * 0.18), sp = 1 + u * 0.4, y0 = cy - 30 - u * 12;
        puffs(g, [[cx - 22 * sp, y0 + 8, 17 * s], [cx + 20 * sp, y0 + 10, 16 * s], [cx, y0 - 8 - u * 3, 20 * s], [cx - 6 * sp, y0 + 22, 13 * s], [cx + 10 * sp, y0 - 20 - u * 4, 11 * s]], P); }
      fr.push(c); }
    set('EXPLOSION', fr, 3, 88, 104, false, 'EXPLOSION');
  }
  // a star polygon: n spikes, outer radius R x rs[i], inner R x inn
  function starPts(cx, cy, R, n, inn, rs, rot) {
    const P = []; rot = rot || 0;
    for (let i = 0; i < n; i++) { const a = rot + i / n * TAU, b = a + PI / n; P.push([cx + cos(a) * R * rs[i], cy + sin(a) * R * rs[i]]); P.push([cx + cos(b) * R * inn, cy + sin(b) * R * inn]); }
    return P;
  }
  /* ---- STAR (hit sparks): sharp starburst that shatters (4); HIT1..HIT4 by level; STAR:<col> per colour ---- */
  function bakeStar(name, R, n, pal) {
    const fr = [], S = Math.ceil(R * 3.4 + 8), cx = S / 2, cy = S / 2, rs = Array.from({ length: n }, (_, i) => (i % 2 ? 0.62 : 0.88) + rnd() * 0.24);
    for (let k = 0; k < 4; k++) { const [c, g] = mk(S, S);
      if (k === 0) bands(g, [starPts(cx, cy, R, n, 0.4, rs)], cx, cy, [[1, pal[1]], [0.72, pal[2]], [0.46, pal[3]]], pal[0], 3);
      else if (k === 1) bands(g, [starPts(cx, cy, R * 1.25, n, 0.24, rs, 0.08)], cx, cy, [[1, pal[1]], [0.66, pal[2]], [0.34, pal[3]]], pal[0], 2.5);
      else { const r0 = k === 2 ? 0.5 : 1.0, r1 = k === 2 ? 1.4 : 1.55, w = k === 2 ? 0.13 : 0.08;   // the spikes break off and fly out
        for (let i = 0; i < n; i++) { const a = 0.08 + i / n * TAU, o = R * r0 * (0.9 + 0.2 * rs[i]), e = R * r1 * rs[i] + (k === 3 ? 4 : 0);
          const T = [[cx + cos(a) * e, cy + sin(a) * e], [cx + cos(a + w) * o, cy + sin(a + w) * o], [cx + cos(a - w) * o, cy + sin(a - w) * o]];
          lineP(g, T, pal[0], 2.5); fillP(g, T, k === 2 ? pal[2] : pal[1]); }
        if (k === 2) fillP(g, starPts(cx, cy, R * 0.3, 4, 0.35, [1, 1, 1, 1], 0.4), pal[3]); }
      fr.push(c); }
    return set(name, fr, 2, cx, cy, false, name);
  }
  /* ---- RING: a hard shock ring that breaks into arcs as it opens (5) ---- */
  function bakeRing(name, col) {
    const fr = [], S = 132, cx = S / 2, pal = palOf(col);
    for (let k = 0; k < 5; k++) { const [c, g] = mk(S, S), u = k / 4, r = 12 + 50 * Math.pow(u, 0.7), t = 9 * (1 - u) + 2, segs = 12, span = TAU / segs * (0.92 - 0.42 * u);
      for (const [w, cl] of [[t + 3, pal[0]], [t, pal[1]], [Math.max(1.5, t * 0.35), pal[3]]]) { g.strokeStyle = cl; g.lineWidth = w; g.lineCap = 'butt';
        for (let i = 0; i < segs; i++) { const a = i / segs * TAU + k * 0.06; g.beginPath(); g.arc(cx, cx, cl === pal[3] ? r - t * 0.25 : r, a, a + span); g.stroke(); } }
      fr.push(c); }
    return set(name, fr, 3, cx, cx, false, name);
  }
  /* ---- MUZZLE: a 3-drawing star flash, long spike forward (+x) ---- */
  function bakeMuzzle(name, col) {
    const fr = [], pal = palOf(col), ox = 18, oy = 34;
    for (let k = 0; k < 3; k++) { const [c, g] = mk(104, 68);
      if (k < 2) { const n = k ? 8 : 6, P = [];
        for (let i = 0; i < n; i++) { const a = i / n * TAU, fwd = Math.max(0, cos(a)), R = (k ? 16 : 14) + (k ? 70 : 54) * Math.pow(fwd, 4) + (k ? 6 : 8) * (i % 2); P.push([ox + cos(a) * R, oy + sin(a) * R * 0.85]); const b = a + PI / n, ri = k ? 7 : 10; P.push([ox + cos(b) * ri, oy + sin(b) * ri]); }
        bands(g, [P], ox, oy, [[1, pal[1]], [0.66, pal[2]], [0.36, pal[3]]], pal[0], 2.5); }
      else for (let i = -1; i <= 1; i++) { const y = oy + i * 10, T = [[ox + 34, y - 2.5], [ox + 86 - Math.abs(i) * 18, y + i * 3], [ox + 34, y + 2.5]]; lineP(g, T, pal[0], 2); fillP(g, T, pal[2]); }
      fr.push(c); }
    return set(name, fr, 2, ox, oy, false, name);
  }
  /* ---- BOLT: an energy bolt / blade / pin, a hard spindle (2, loop), pointing +x ---- */
  function bakeBolt(name, col) {
    const fr = [], pal = palOf(col);
    for (let k = 0; k < 2; k++) { const [c, g] = mk(100, 30), P = [];
      for (let i = 0; i <= 12; i++) { const x = 4 + i * 7.5, u = i / 12, hh = 11 * Math.pow(Math.sin(u * PI * 0.92 + 0.08), 0.9) * (0.4 + 0.6 * u) + (k && i % 3 === 1 ? 2 : 0); P.push([x, 15 - hh]); }
      for (let i = 12; i >= 0; i--) { const x = 4 + i * 7.5, u = i / 12, hh = 11 * Math.pow(Math.sin(u * PI * 0.92 + 0.08), 0.9) * (0.4 + 0.6 * u) + (!k && i % 3 === 2 ? 2 : 0); P.push([x, 15 + hh]); }
      bands(g, [P], 70, 15, [[1, pal[1]], [0.62, pal[2]]], pal[0], 2.5);
      g.strokeStyle = pal[3]; g.lineWidth = 3; g.beginPath(); g.moveTo(30, 15); g.lineTo(90, 15); g.stroke();
      fr.push(c); }
    return set(name, fr, 2, 70, 15, true, name);
  }
  /* ---- SHELL: a steel round with a flame tail (2, loop), pointing +x ---- */
  function bakeShell() {
    const fr = [];
    for (let k = 0; k < 2; k++) { const [c, g] = mk(92, 36), cy = 18;
      const tail = tongue(40, cy, 8, 3.4 + k * 0.8, PI, 0.12, k * 2.3);
      bands(g, [tail], 44, cy, [[1, FIRE.red], [0.74, FIRE.org], [0.48, FIRE.yel], [0.26, FIRE.core]], FIRE.out, 2.5);
      const B = [[38, cy - 9], [66, cy - 9], [76, cy - 6], [84, cy], [76, cy + 6], [66, cy + 9], [38, cy + 9]];
      lineP(g, B, '#14171d', 3); fillP(g, B, '#5e6878'); fillP(g, scl(B, 60, cy, 0.8, 0, -1.5), '#9aa8ba'); g.fillStyle = '#e8f0ff'; g.fillRect(44, cy - 6, 30, 2.5);
      g.fillStyle = '#c89a3a'; g.fillRect(40, cy - 9, 4, 18);
      fr.push(c); }
    set('SHELL', fr, 2, 62, 18, true, 'SHELL');
  }
  /* ---- DIE: a corrosive cube, tumbling (4 lightings; rotation at draw) ---- */
  function bakeDie() {
    const fr = [], top = ['#b6fff2', '#3affe0', '#1f9e96', '#3affe0'], lf = ['#1f9e96', '#b6fff2', '#3affe0', '#0d5c5e'], rt = ['#0d5c5e', '#1f9e96', '#b6fff2', '#1f9e96'];
    for (let k = 0; k < 4; k++) { const [c, g] = mk(52, 52), cx = 26, cy = 27, s = 15;
      const T = [[cx, cy - s], [cx + s * 0.87, cy - s * 0.5], [cx, cy], [cx - s * 0.87, cy - s * 0.5]], L = [[cx - s * 0.87, cy - s * 0.5], [cx, cy], [cx, cy + s], [cx - s * 0.87, cy + s * 0.5]], Rr = [[cx, cy], [cx + s * 0.87, cy - s * 0.5], [cx + s * 0.87, cy + s * 0.5], [cx, cy + s]];
      const O = [[cx, cy - s], [cx + s * 0.87, cy - s * 0.5], [cx + s * 0.87, cy + s * 0.5], [cx, cy + s], [cx - s * 0.87, cy + s * 0.5], [cx - s * 0.87, cy - s * 0.5]];
      lineP(g, O, '#03201e', 4); fillP(g, T, top[k]); fillP(g, L, lf[k]); fillP(g, Rr, rt[k]);
      g.fillStyle = '#03201e'; for (const p of [[cx, cy - s * 0.5], [cx - s * 0.45, cy + s * 0.25], [cx + s * 0.45, cy + s * 0.1], [cx + s * 0.45, cy + s * 0.55]]) g.fillRect(p[0] - 2, p[1] - 2, 4, 4);
      fr.push(c); }
    set('DIE', fr, 3, 26, 27, true, 'DIE');
  }
  /* ---- CANISTER: a toxin can (1; tumbles at draw) ---- */
  function bakeCanister() {
    const [c, g] = mk(52, 52), B = [[14, 10], [38, 10], [42, 14], [42, 38], [38, 42], [14, 42], [10, 38], [10, 14]];
    lineP(g, B, '#1a1406', 4); fillP(g, B, '#8a6a0c'); fillP(g, scl(B, 22, 22, 0.8, -2, -2), '#caa01a'); g.fillStyle = '#f4d86a'; g.fillRect(14, 14, 5, 22);
    g.fillStyle = '#1a1406'; for (let i = 0; i < 3; i++) g.fillRect(16 + i * 8, 22, 4, 8); g.fillStyle = '#9bff5b'; g.fillRect(20, 10, 12, 4);
    set('CANISTER', [c], 4, 26, 26, true, 'CANISTER');
  }
  /* ---- WATER JET: a travelling slug of water, head at the right, foam cap, crests curling back, drops shed (6, loop) ---- */
  function bakeJet(pn) {
    const fr = [], N = 6, P = WATER[pn].b, FO = WATER[pn].foam, cy = 44, x0 = 8, xh = 158;
    for (let k = 0; k < N; k++) { const [c, g] = mk(204, 88), p = TAU * k / N;
      const th = x => 4 + 22 * Math.pow((x - x0) / (xh - x0), 0.8), crest = x => 5 * sin(x * 0.11 - p) * ((x - x0) / (xh - x0));
      const top = [], bot = [];
      for (let i = 0; i <= 20; i++) { const x = x0 + (xh - x0) * i / 20; top.push([x, cy - th(x) - crest(x)]); bot.push([x, cy + th(x) * 0.85 + 2 * sin(x * 0.13 - p + 1)]); }
      const head = []; for (let i = 1; i < 12; i++) { const a = -PI / 2 + PI * i / 12; head.push([xh + cos(a) * 26 * 1.05, cy - 1 + sin(a) * 25]); }
      const body = top.concat(head, bot.reverse());
      bands(g, [body], xh, cy, [[1, P[1]], [0.68, P[2], -6, -3], [0.38, P[3], -4, -5]], P[0], 3);
      g.strokeStyle = P[4]; g.lineWidth = 3; g.setLineDash([16, 10]); g.lineDashOffset = -k * 26 / N * 2; g.beginPath(); for (let x = 60; x <= 172; x += 8) { const y = cy - 9 + 2 * sin(x * 0.12 - p); x === 60 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); g.setLineDash([]);
      for (let j = 0; j < 3; j++) { const x = xh - 20 - ((j * 42 + k * 7) % 120), y = cy - th(x) - crest(x) + 1; bands(g, [tongue(x, y, 3.5, 2.2, -PI * 0.82, 0.05, 0)], x, y, [[1, FO[2]]], FO[0], 2); }   // crests curling back off the top
      puffs(g, [[xh + 4 + 2 * sin(p), cy - 20, 10], [xh + 15, cy - 12 + 2 * sin(p + 1), 9], [xh - 8, cy - 24, 8], [xh + 21, cy, 7]], FO, 2);   // the foam cap on the head
      for (let i = 0; i < 5; i++) { const x = xh - 24 - ((k * 13 + i * 29) % 128), y = cy - 28 + ((i * 17) % 22) + ((k * 13 + i * 29) % 128) * 0.12, d = tongue(x, y, 2.6 + (i % 2), 1.6, PI, 0, 0, 14);   // drops shed behind
        lineP(g, d, P[0], 2); fillP(g, d, i % 2 ? P[3] : P[4]); }
      for (let i = 0; i < 3; i++) { g.fillStyle = P[3]; g.fillRect(((k * 9 + i * 11) % 22), cy - 8 + i * 7, 14, 2.5); }
      fr.push(c); }
    set('WJET:' + pn, fr, 3, xh, cy, true, 'WATER JET ' + pn);
  }
  /* ---- WATER SPOUT: a tall column, banded, white streaks running up, a foam crown + spray on top, a base splash (6, loop) ---- */
  function bakeSpout(pn) {
    const fr = [], N = 6, P = WATER[pn].b, FO = WATER[pn].foam, yb = 430, yt = 64;
    for (let k = 0; k < N; k++) { const [c, g] = mk(144, 444), p = TAU * k / N;
      const cxA = y => 72 + 7 * sin(y * 0.025 + p), hwA = y => { const u = (yb - y) / (yb - yt); return 24 + 5 * sin(y * 0.05 - 2 * p) + 18 * Math.pow(Math.max(0, 1 - u * 6), 2) + 12 * u * u * u; };
      const L = [], R = []; for (let i = 0; i <= 30; i++) { const y = yb - (yb - yt) * i / 30; L.push([cxA(y) - hwA(y), y]); R.push([cxA(y) + hwA(y), y]); }
      const col = L.concat(R.reverse());
      lineP(g, col, P[0], 3); fillP(g, col, P[1]);
      for (const [f, cl, dx] of [[0.64, P[2], -3], [0.32, P[3], -6]]) { const Q = []; for (let i = 0; i <= 30; i++) { const y = yb - (yb - yt) * i / 30; Q.push([cxA(y) + dx - hwA(y) * f, y]); } for (let i = 30; i >= 0; i--) { const y = yb - (yb - yt) * i / 30; Q.push([cxA(y) + dx + hwA(y) * f, y]); } fillP(g, Q, cl); }
      g.strokeStyle = P[4]; g.lineWidth = 3; g.setLineDash([22, 26]);
      for (const [o, ofs] of [[-0.55, 0], [0.05, 17], [0.5, 31]]) { g.lineDashOffset = ofs + k * 48 / N; g.beginPath(); for (let i = 0; i <= 30; i++) { const y = yb - (yb - yt) * i / 30, x = cxA(y) + hwA(y) * o + 2 * sin(y * 0.08 + p); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
      g.setLineDash([]);
      const cx = cxA(yt), C = [];   // the foam crown
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; C.push([cx + cos(a) * 34, yt + 6 + sin(a) * 10 + 3 * sin(p + i), 11 + 2 * sin(p * 2 + i)]); }
      C.push([cx - 8, yt - 10 + 2 * sin(p), 13], [cx + 10, yt - 14 + 2 * sin(p + 2), 12], [cx, yt - 24 + 3 * sin(p + 1), 10]);
      puffs(g, C, FO, 2.5);
      for (let i = 0; i < 6; i++) { const a = -PI / 2 + (i - 2.5) * 0.5, d = 20 + ((k * 8 + i * 13) % 34), x = cx + cos(a) * d * 1.3, y = yt - 18 + sin(a) * d + d * d * 0.02, t = tongue(x, y, 2.8, 1.5, a + PI, 0, 0, 14);   // spray off the crown
        lineP(g, t, P[0], 2); fillP(g, t, P[3]); }
      g.beginPath(); g.ellipse(72, yb, 52, 9, 0, 0, TAU); g.fillStyle = P[0]; g.fill(); g.beginPath(); g.ellipse(72, yb - 1, 48, 7, 0, 0, TAU); g.fillStyle = P[2]; g.fill();   // the base splash
      for (let i = 0; i < 7; i++) { const x = 30 + i * 14, h = 10 + ((i * 7 + k * 5) % 12), t = tongue(x, yb, 3.6, h / 3.6 - 1, -PI / 2 + (x - 72) * 0.012, 0.05, i); lineP(g, t, FO[0], 2); fillP(g, t, FO[2]); }
      fr.push(c); }
    set('SPOUT:' + pn, fr, 3, 72, yb, true, 'WATER SPOUT ' + pn);
  }
  /* ---- SPLASH: the crown that rises off an impact, tips break into drops (7) ---- */
  function bakeSplash(pn) {
    const fr = [], P = WATER[pn].b, FO = WATER[pn].foam, M = 9, hv = Array.from({ length: M }, () => 0.75 + rnd() * 0.5), H = [14, 30, 44, 50, 38, 22, 10];
    for (let k = 0; k < 7; k++) { const [c, g] = mk(176, 132), cx = 88, cy = 112, rx = 24 + k * 6, ry = 6 + k;
      g.beginPath(); g.ellipse(cx, cy, rx + 3, ry + 2.5, 0, 0, TAU); g.fillStyle = P[0]; g.fill(); g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.fillStyle = P[1]; g.fill(); g.beginPath(); g.ellipse(cx - 3, cy - 1, rx * 0.6, ry * 0.5, 0, 0, TAU); g.fillStyle = P[3]; g.fill();
      for (const front of [false, true]) for (let i = 0; i < M; i++) { const f = i / M * TAU + 0.2, sn = sin(f); if ((sn > 0) !== front) continue;
        const x = cx + cos(f) * rx, y = cy + sn * ry * 0.8, a = -PI / 2 + cos(f) * 0.75, h = H[k] * hv[i];
        if (h > 5) { const t = tongue(x, y, 3.6, h / 3.6 - 1, a, 0.04, i, 24, 14); lineP(g, t, P[0], 2); fillP(g, t, front ? FO[2] : P[2]); fillP(g, scl(t, x, y, 0.5), front ? FO[3] : P[3]); }
        if (k >= 3) { const d = (k - 2) * 8, tx = x + cos(a) * (H[3] * hv[i] + d), ty = y + sin(a) * (H[3] * hv[i] + d) + (k - 3) * (k - 3) * 3, t = tongue(tx, ty, 3, 1.3, a + PI, 0, 0, 14); lineP(g, t, P[0], 2); fillP(g, t, FO[2]); } }
      fr.push(c); }
    set('SPLASH:' + pn, fr, 3, 88, 112, false, 'SPLASH ' + pn);
  }
  /* ---- DROPLETS: a fan of drops on arcs (8) ---- */
  function bakeDrops(pn) {
    const fr = [], P = WATER[pn].b, D = Array.from({ length: 7 }, (_, i) => { const a = -PI * 0.85 + PI * 0.7 * i / 6 + (rnd() - 0.5) * 0.15, s = 4.5 + rnd() * 3; return [cos(a) * s, sin(a) * s, 4.5 + rnd() * 2.5]; });
    for (let k = 0; k < 8; k++) { const [c, g] = mk(184, 144), t = (k + 1) * 2.6;
      for (const d of D) { const x = 92 + d[0] * t, y = 124 + d[1] * t + 0.16 * t * t, vx = d[0], vy = d[1] + 0.32 * t, r = d[2] * (1 - k * 0.07), dr = tongue(x, y, r, 1.6, Math.atan2(-vy, -vx), 0, 0, 14);
        lineP(g, dr, P[0], 2); fillP(g, dr, P[2]); fillP(g, scl(dr, x, y, 0.5, -0.8, -0.8), P[4]); }
      fr.push(c); }
    set('DROPS:' + pn, fr, 3, 92, 124, false, 'DROPLETS ' + pn);
  }

  const COLS = ['#fff', '#7fd0ff', '#ffd24a', '#e8c878', '#cfe6ff', '#9fd8ff', '#5a86bd', '#9fb7d8', '#5aff7a', '#c2a47a', '#ff5b6b', '#9bff5b', '#3affe0', '#ff3b3b', '#d68bff', '#9fe8ff', '#caa01a', '#ffb04a', '#fff2c8'];
  const HITPAL = ['#5a1a04', '#ff7a1a', '#ffd24a', '#fffbe8'];
  let baked = false, bakeMs = 0;
  function get(kind, col) {
    col = String(col || '#fff').toLowerCase(); const n = kind + ':' + col; if (SETS[n]) return n;
    if (kind === 'STAR') return bakeStar(n, 26, 10, palOf(col));
    if (kind === 'RING') return bakeRing(n, col);
    if (kind === 'MUZ') return bakeMuzzle(n, col);
    if (kind === 'BOLT') return bakeBolt(n, col);
    return null;
  }
  function bake() {
    if (baked) return; baked = true; const t0 = performance.now();
    bakeFire(); bakeBurst(); bakeExplosion(); for (const n in SMOKEPAL) bakePuff(n);
    for (const pn in WATER) { bakeJet(pn); bakeSpout(pn); bakeSplash(pn); bakeDrops(pn); }
    [[18, 8], [24, 9], [31, 10], [40, 12]].forEach((v, i) => bakeStar('HIT' + (i + 1), v[0], v[1], HITPAL));
    bakeShell(); bakeDie(); bakeCanister();
    for (const c of COLS) { get('STAR', c); get('RING', c); get('MUZ', c); }
    for (const c of ['#ff3b3b', '#d68bff', '#ff5b6b', '#9bff5b', '#9fe8ff', '#cfe6ff']) get('BOLT', c);
    bakeMs = performance.now() - t0;
  }
  function frame(name, age) { const S = SETS[name]; if (!S) return -1; const i = (age / S.hold) | 0; return S.loop ? i % S.f.length : (i < S.f.length ? i : -1); }
  function draw(g, name, i, x, y, sc, rot, flip, a, sy) {
    const S = SETS[name]; if (!S || i < 0 || !(sc > 0)) return; const fr = S.f[i % S.f.length];
    g.save(); g.globalAlpha = a == null ? 1 : a; g.translate(x, y); if (rot) g.rotate(rot); g.scale(flip ? -sc : sc, sy == null ? sc : sy); g.drawImage(fr, -S.ax, -S.ay); g.restore();
  }
  /* ---- the pool: one-shot effects alive at once, capped (the oldest goes first) ---- */
  /* 1202 FX FIX (PC 197): TWO LAYERS. Big ground / environment effects (splash crowns, drops, fire bursts, smoke / dust /
     toxin / steam puffs, explosions) go UNDER: index.html draws that layer before the suits, so a fighter is never hidden
     behind them. Hit stars, rings and muzzle flashes stay OVER (drawn after the suits, short). o.under overrides the
     default. o.sy = a vertical scale of its own (a flat ground ring). */
  const UNDER = /^(SPLASH|DROPS|FIREBURST|FIRE|SMOKE|DUST|TOXIC|STEAM|EXPLOSION)(:|$)/;
  const P = []; const pool = { cap: 64 };
  function spawn(name, x, y, o) {
    if (!SETS[name]) return null; o = o || {};
    while (P.length >= pool.cap) P.shift();
    const e = { n: name, x, y, t: 0, sc: o.sc || 1, sy: o.sy, rot: o.rot || 0, fl: !!o.fl, a: o.a == null ? 1 : o.a, vx: o.vx || 0, vy: o.vy || 0, d: o.delay || 0, life: o.life || 0, comp: o.comp || 'source-over',
      u: o.under == null ? UNDER.test(name) : !!o.under };
    P.push(e); return e;
  }
  function kill(e) { const i = P.indexOf(e); if (i >= 0) P.splice(i, 1); }
  function tick() {
    for (const e of P) { if (e.d > 0) { e.d--; continue; } e.t++; e.x += e.vx; e.y += e.vy; }
    for (let i = P.length - 1; i >= 0; i--) { const e = P[i], S = SETS[e.n]; if (e.d > 0) continue; if (S.loop ? e.t >= (e.life || S.f.length * S.hold) : e.t >= S.f.length * S.hold) P.splice(i, 1); }
  }
  // layer: 'under' / 'over' = that layer only; none = both (the old single pass)
  function drawAll(g, layer) {
    if (!P.length) return; const only = layer === 'under' ? 1 : layer === 'over' ? 0 : -1; g.save();
    for (const e of P) { if (e.d > 0 || (only >= 0 && +e.u !== only)) continue; const i = frame(e.n, e.t); if (i < 0) continue; g.globalCompositeOperation = e.comp; draw(g, e.n, i, e.x, e.y, e.sc, e.rot, e.fl, e.a, e.sy); }
    g.restore();
  }
  /* ---- ?fxsheet=1: every baked set on screen, page by page (each frame in a row + the set playing at the right) ---- */
  const PAGES = [['FIRE, SMOKE, EXPLOSION', ['FIRE', 'FIREBURST', 'EXPLOSION', 'SMOKE', 'DUST', 'TOXIC', 'STEAM']],
    ['WATER', ['WJET:blue', 'WJET:teal', 'SPOUT:blue', 'SPLASH:blue', 'SPLASH:teal', 'DROPS:blue']],
    ['HITS, RINGS, MUZZLES, SHOTS', ['HIT1', 'HIT2', 'HIT3', 'HIT4', 'STAR:#7fd0ff', 'RING:#fff', 'MUZ:#7fd0ff', 'BOLT:#ff3b3b', 'SHELL', 'DIE', 'CANISTER']]];
  function sheet(g, W, H, page, t, one) {
    bake(); let pg = PAGES[((page % PAGES.length) + PAGES.length) % PAGES.length]; if (one && SETS[one]) pg = ['ONE SET (' + one + ')', [one]]; const rows = pg[1];
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#2a3242'; g.fillRect(0, 0, W, H); g.fillStyle = '#4a5468'; for (let x = 0; x < W; x += 24) for (let y = 40 + ((x / 24) & 1) * 12; y < H; y += 24) g.fillRect(x, y, 12, 12);
    g.fillStyle = '#05070d'; g.fillRect(0, 0, W, 34); g.font = 'bold 15px "Courier New",monospace'; g.fillStyle = '#ffd24a'; g.textAlign = 'left';
    g.fillText('FX SHEET ' + (PAGES.indexOf(pg) + 1) + '/' + PAGES.length + ' · ' + pg[0] + '   (← → page · baked once in ' + bakeMs.toFixed(0) + ' ms)', 12, 22);
    const rh = (H - 44) / rows.length;
    rows.forEach((nm, r) => { const S = SETS[nm]; if (!S) return; const y0 = 40 + r * rh, ch = rh - 6, s = Math.min(ch / S.h, rows.length === 1 ? 4 : 1.6, (W - 170) / ((S.f.length + 1) * S.w + 4 * S.f.length)), cw = S.w * s;
      g.font = 'bold 11px "Courier New",monospace'; g.fillStyle = '#fff'; g.fillText(S.tag + ' ×' + S.f.length + ' @' + S.hold, 8, y0 + 12);
      let x = 150; const playW = cw + 12, step = cw + 4;
      for (let i = 0; i < S.f.length; i++) g.drawImage(S.f[i], x + i * step, y0, cw, S.h * s);
      const i = ((t / S.hold) | 0) % S.f.length; g.fillStyle = 'rgba(5,7,13,.5)'; g.fillRect(W - playW - 6, y0 - 2, playW, ch + 4); g.drawImage(S.f[i], W - playW, y0, cw, S.h * s); });
    g.restore();
  }
  window.FX2D = { bake, get, draw, frame, spawn, kill, tick, drawAll, clear: () => { P.length = 0; }, sheet, pool, P, SETS, pages: PAGES.length, get bakeMs() { return bakeMs; } };
})();
