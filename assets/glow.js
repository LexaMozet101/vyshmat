/* Светящиеся чертежи: по одному на каждую тему и медуза с 58 огнями для билетов.
   Рисуются на холсте. Поле чертежа от −1 до 1 по обеим осям, y вверх. t — секунды.
   Спокойный режим: один готовый кадр, без движения. */
(function (g) {
  'use strict';
  const { sin, cos, tan, PI, abs, min, max, sqrt, exp, hypot, floor } = Math, TAU = 2 * PI;
  const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * (3 - 2 * k);
  const wave = (t, period, a = 0, b = 1) => mix(a, b, .5 - .5 * cos(TAU * t / period));      // плавно от a к b и обратно
  const Glow = (g.Glow = {});

  // Кисть: рисует линии со свечением в поле [−1, 1]
  function brush(ctx, w, h, pal, p, t) {
    const k = min(w, h) / 2.24, ox = w / 2, oy = h / 2, X = (x) => ox + x * k, Y = (y) => oy - y * k, u = min(w, h) / 420;
    const color = (c) => pal[c] || c;
    const path = (pts, close) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)))); if (close) ctx.closePath(); };
    const B = { p, t, pal, yaw: 0, tilt: .42 };
    B.line = (pts, c = 'a', { w: lw = 1.7, al = 1, dash = 0, close = false, all = false } = {}) => {
      const cut = all || p >= 1 ? pts : pts.slice(0, max(2, Math.ceil(pts.length * p)));
      if (cut.length === 2 && p < 1 && !all) cut[1] = [mix(pts[0][0], pts[1][0], p), mix(pts[0][1], pts[1][1], p)];
      path(cut, close && cut === pts); ctx.strokeStyle = color(c); ctx.lineCap = ctx.lineJoin = 'round'; ctx.setLineDash(dash ? [dash * u, dash * u] : []);
      if (!dash) for (const [m, a] of [[7, .07], [3, .16]]) { ctx.lineWidth = lw * m * u; ctx.globalAlpha = al * a; ctx.stroke(); }
      ctx.lineWidth = lw * u; ctx.globalAlpha = al; ctx.stroke(); ctx.globalAlpha = 1; ctx.setLineDash([]);
    };
    B.seg = (x1, y1, x2, y2, c, o) => B.line([[x1, y1], [x2, y2]], c, o);
    B.plot = (f, a, b, c, o = {}) => { const n = o.n || 90, pts = []; for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n, y = f(x); if (abs(y) < 1.15) pts.push([x, y]); } if (pts.length > 1) B.line(pts, c, o); };
    B.curve = (f, a, b, c, o = {}) => { const n = o.n || 120, pts = []; for (let i = 0; i <= n; i++) pts.push(f(a + (b - a) * i / n)); B.line(pts, c, o); };
    B.fill = (pts, c, al = .16) => { path(pts, true); ctx.fillStyle = color(c); ctx.globalAlpha = al * p; ctx.fill(); ctx.globalAlpha = 1; };
    B.dot = (x, y, c = 'ink', r = 4, al = 1) => { ctx.fillStyle = color(c); for (const [m, a] of [[3.6, .1], [2, .22], [1, 1]]) { ctx.globalAlpha = a * al * clamp(p * 3 - 1.6); ctx.beginPath(); ctx.arc(X(x), Y(y), r * m * u, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; };
    B.arr = (x1, y1, x2, y2, c, o = {}) => {
      const L = hypot(x2 - x1, y2 - y1); if (L < .02) return;
      const dx = (x2 - x1) / L, dy = (y2 - y1) / L, q = min(.085, L / 2); B.seg(x1, y1, x2 - dx * q * .7, y2 - dy * q * .7, c, { w: 2.2, ...o });
      if (p < 1) return; path([[x2, y2], [x2 - dx * q - dy * q * .42, y2 - dy * q + dx * q * .42], [x2 - dx * q + dy * q * .42, y2 - dy * q - dx * q * .42]], true); ctx.fillStyle = color(c); ctx.globalAlpha = o.al ?? 1; ctx.fill(); ctx.globalAlpha = 1;
    };
    B.axes = (x = 0, y = 0) => { B.seg(-1, y, 1, y, 'soft', { w: 1, al: .5 }); B.seg(x, -1, x, 1, 'soft', { w: 1, al: .5 }); };
    // пространство: поворот вокруг вертикали и наклон к зрителю
    B.p3 = (x, y, z) => { const c = cos(B.yaw), s = sin(B.yaw), x1 = x * c - y * s, y1 = x * s + y * c; return [x1, z * cos(B.tilt) + y1 * sin(B.tilt)]; };
    B.line3 = (pts, c, o) => B.line(pts.map((q) => B.p3(...q)), c, o);
    B.arr3 = (a, b, c, o) => B.arr(...B.p3(...a), ...B.p3(...b), c, o);
    B.dot3 = (a, c, r) => B.dot(...B.p3(...a), c, r);
    B.surf = (f, R = .8, c = 'a', { n = 12, al = .5, w: lw = 1.1 } = {}) => { for (let i = 0; i <= n; i++) { const q = -R + 2 * R * i / n, one = [], two = []; for (let j = 0; j <= 26; j++) { const r = -R + 2 * R * j / 26; one.push([q, r, f(q, r)]); two.push([r, q, f(r, q)]); } B.line3(one, c, { al, w: lw }); B.line3(two, c, { al, w: lw }); } };
    return B;
  }

  const F = (Glow.figures = {});
  const zero = (f, a, b) => { for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(a) * f(m) <= 0) b = m; else a = m; } return (a + b) / 2; };

  // ---------- линейная алгебра ----------
  F['la-matrices'] = (b, t) => {
    const k = floor(t / 1.5) % 9, i = floor(k / 3), j = k % 3, at = (q) => (q - 1) * .24;
    const frame = (cx, cy) => { for (const s of [-1, 1]) b.line([[cx + s * .32, cy + .4], [cx + s * .4, cy + .4], [cx + s * .4, cy - .4], [cx + s * .32, cy - .4]], 'soft', { w: 1.4 }); };
    frame(-.52, .42); frame(.52, .42); frame(0, -.55);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      b.dot(-.52 + at(c), .42 - at(r), r === i ? 'b' : 'a', r === i ? 6 : 3.4, r === i ? 1 : .6);
      b.dot(.52 + at(c), .42 - at(r), c === j ? 'c' : 'a', c === j ? 6 : 3.4, c === j ? 1 : .6);
      const n = r * 3 + c; b.dot(at(c), -.55 - at(r), 'ink', n === k ? 8 : 4, n < k ? .95 : n === k ? 1 : .18);
    }
    b.seg(-.84, .42 - at(i), -.2, .42 - at(i), 'b', { al: .7 }); b.seg(.52 + at(j), .74, .52 + at(j), .1, 'c', { al: .7 });
  };
  F['la-determinants'] = (b, t) => {
    const O = [-.5, -.45], u = [.82, .1], a = wave(t, 11, 1.75, -.35), v = [cos(a) * .55 + .08, sin(a) * .85], S = u[0] * v[1] - u[1] * v[0], c = S > 0 ? 'b' : 'c';
    b.axes(-.5, -.45); const q = [O, [O[0] + u[0], O[1] + u[1]], [O[0] + u[0] + v[0], O[1] + u[1] + v[1]], [O[0] + v[0], O[1] + v[1]]];
    b.fill(q, c, .2); b.line([q[1], q[2], q[3]], c, { al: .7 }); b.arr(...O, ...q[1], 'a'); b.arr(...O, ...q[3], c); b.dot(...O);
  };
  F['la-cramer'] = (b, t) => {
    const a = wave(t, 13, .35, .95), c = wave(t, 9, -.45, -1.2), y1 = .15, x2 = .15, k1 = tan(a), k2 = tan(c); b.axes();
    b.plot((x) => k1 * (x + .2) + y1, -1, 1, 'a', { n: 200 }); b.plot((x) => k2 * (x - x2) + .1, -1, 1, 'b', { n: 200 });
    const x = (.1 - k2 * x2 - y1 - .2 * k1) / (k1 - k2), y = k1 * (x + .2) + y1; b.seg(x, y, x, 0, 'soft', { dash: 4, w: 1.2 }); b.seg(x, y, 0, y, 'soft', { dash: 4, w: 1.2 }); b.dot(x, y, 'ink', 6);
  };
  F['la-inverse'] = (b, t) => {
    const s = ease(wave(t, 9)), A = [mix(1, .82, s), mix(0, .55, s), mix(0, .3, s), mix(1, .72, s)], T = (x, y) => [A[0] * x + A[1] * y, A[2] * x + A[3] * y];
    for (let i = -4; i <= 4; i++) { const q = i * .22; b.line([T(q, -.88), T(q, .88)], 'soft', { w: 1, al: .55 }); b.line([T(-.88, q), T(.88, q)], 'soft', { w: 1, al: .55 }); }
    const S = [[0, 0], [.44, 0], [.44, .44], [0, .44]].map((q) => T(...q)); b.fill(S, 'a', .22); b.line([...S, S[0]], 'a', { al: .6 }); b.arr(0, 0, ...S[1], 'b'); b.arr(0, 0, ...S[3], 'c'); b.dot(0, 0);
  };
  F['la-gauss'] = (b, t) => {
    const q = (t % 9) / 1.3; let n = 0;
    for (let c = 0; c < 3; c++) for (let r = c + 1; r < 4; r++) n++;
    let k = 0; const gone = {}; for (let c = 0; c < 3; c++) for (let r = c + 1; r < 4; r++) gone[r + '' + c] = clamp(q - k++ * .7);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) { const d = gone[r + '' + c] || 0, x = -.76 + c * .38, y = .62 - r * .4; b.dot(x, y, c === 4 ? 'c' : r === c ? 'b' : 'a', mix(7, 2, d), mix(1, .22, d)); }
    b.line([[-.95, .42], [-.57, .42], [-.57, .02], [-.19, .02], [-.19, -.38], [.19, -.38], [.19, -.78], [.95, -.78]], 'ink', { al: .75 }); b.seg(.57, .82, .57, -.82, 'soft', { dash: 5, w: 1.2 });
  };
  // ---------- векторы ----------
  F['vec-basics'] = (b, t) => {
    const a = .15 + .25 * sin(t * .5), c = 1.25 + .5 * sin(t * .37 + 1), P = [-.75, -.55], A = [P[0] + 1.05 * cos(a), P[1] + 1.05 * sin(a)], C = [A[0] + .95 * cos(c), A[1] + .95 * sin(c)];
    b.line([[P[0], P[1]], [P[0] + C[0] - A[0], P[1] + C[1] - A[1]], C], 'soft', { dash: 4, w: 1.2 }); b.fill([P, A, C], 'a', .1); b.arr(...P, ...A, 'a'); b.arr(...A, ...C, 'b'); b.arr(...P, ...C, 'ink', { w: 2.8 }); b.dot(...P);
  };
  F['vec-basis'] = (b, t) => {
    const O = [-.3, -.4], e = [.5, .08], f = [.18, .46], x = 1.35 * cos(t * .45), y = .55 + .85 * sin(t * .6), at = (i, j) => [O[0] + e[0] * i + f[0] * j, O[1] + e[1] * i + f[1] * j];
    for (let i = -2; i <= 3; i++) { b.line([at(i, -1.4), at(i, 3)], 'soft', { w: 1, al: .35 }); b.line([at(-2, i), at(3, i)], 'soft', { w: 1, al: .35 }); }
    const M = at(x, y); b.line([at(x, 0), M, at(0, y)], 'soft', { dash: 4, w: 1.3 }); b.arr(...O, ...at(x, 0), 'a', { al: .55 }); b.arr(...O, ...at(0, y), 'b', { al: .55 }); b.arr(...O, ...at(1, 0), 'a'); b.arr(...O, ...at(0, 1), 'b'); b.arr(...O, ...M, 'ink'); b.dot(...O);
  };
  F['vec-dot'] = (b, t) => {
    const O = [-.6, -.45], d = .16, a = d + wave(t, 10, .15, 2.1), P = [O[0] + 1.1 * cos(a), O[1] + 1.1 * sin(a)], k = 1.1 * cos(a - d), H = [O[0] + k * cos(d), O[1] + k * sin(d)];
    b.curve((s) => [O[0] + .24 * cos(s), O[1] + .24 * sin(s)], d, a, 'soft', { w: 1.3, n: 30 }); b.arr(...O, O[0] + 1.45 * cos(d), O[1] + 1.45 * sin(d), 'a'); b.seg(...P, ...H, 'soft', { dash: 4 }); b.seg(...O, ...H, k > 0 ? 'c' : 'd', { w: 5 }); b.arr(...O, ...P, 'b'); b.dot(...O);
  };
  const space = (b, t, z = -.2) => { b.yaw = t * .22 + .5; for (let i = -3; i <= 3; i++) { b.line3([[i * .28, -.84, z], [i * .28, .84, z]], 'soft', { w: 1, al: .28 }); b.line3([[-.84, i * .28, z], [.84, i * .28, z]], 'soft', { w: 1, al: .28 }); } };
  F['vec-cross'] = (b, t) => {
    const z = -.45, q = wave(t, 9, .5, 2.2), O = [0, 0, z], A = [.78, 0, z], B = [.7 * cos(q), .7 * sin(q), z], S = .78 * .7 * sin(q); space(b, t, z);
    const Q = [O, A, [A[0] + B[0], A[1] + B[1], z], B].map((v) => b.p3(...v)); b.fill(Q, 'c', .22); b.line([Q[1], Q[2], Q[3]], 'c', { al: .55 }); b.arr3(O, A, 'a'); b.arr3(O, B, 'b'); b.arr3(O, [0, 0, z + S * 2.3], 'c', { w: 3 }); b.dot3(O);
  };
  F['vec-triple'] = (b, t) => {
    const z = -.5, h = wave(t, 11, 1.05, .15), a = [.85, .1, 0], c = [.1, .8, 0], d = [.18, .2, h], O = [-.5, -.5, z], P = (i, j, k) => [0, 1, 2].map((m) => O[m] + a[m] * i + c[m] * j + d[m] * k); space(b, t, z);
    for (const [u, v] of [[[0, 1], [1, 1]], [[1, 0], [1, 1]]]) for (const k of [0, 1]) b.line3([P(...u, k), P(...v, k)], 'ink', { w: 1.3, al: .7 }); for (const [i, j] of [[1, 0], [0, 1], [1, 1]]) b.line3([P(i, j, 0), P(i, j, 1)], 'ink', { w: 1.3, al: .7 }); b.line3([P(0, 0, 1), P(1, 0, 1)], 'ink', { w: 1.3, al: .7 }); b.line3([P(0, 0, 1), P(0, 1, 1)], 'ink', { w: 1.3, al: .7 });
    b.fill([P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0)].map((q) => b.p3(...q)), 'a', .2); b.arr3(O, P(1, 0, 0), 'a'); b.arr3(O, P(0, 1, 0), 'b'); b.arr3(O, P(0, 0, 1), 'c');
  };
  // ---------- плоскость ----------
  F['pl-line'] = (b, t) => {
    const a = .75 + .55 * sin(t * .4), p = .52, n = [cos(a), sin(a)], N = [n[0] * p, n[1] * p], d = [-n[1], n[0]], s = .75 * sin(t * .7), M = [N[0] + d[0] * s, N[1] + d[1] * s]; b.axes();
    b.curve((q) => [p * cos(q), p * sin(q)], 0, TAU, 'soft', { w: 1, al: .5 }); b.seg(N[0] - d[0] * 1.3, N[1] - d[1] * 1.3, N[0] + d[0] * 1.3, N[1] + d[1] * 1.3, 'a', { w: 2.2 }); b.arr(0, 0, ...N, 'c'); b.arr(0, 0, ...M, 'b', { al: .7 }); b.dot(...M);
  };
  F['pl-ellipse'] = (b, t) => {
    const A = .95, C = .62, c = sqrt(A * A - C * C), q = t * .55 + .9, M = [A * cos(q), C * sin(q)]; b.axes();
    b.curve((s) => [A * cos(s), C * sin(s)], 0, TAU, 'a', { w: 2.2 }); b.seg(-c, 0, ...M, 'b'); b.seg(c, 0, ...M, 'c'); b.dot(-c, 0, 'b'); b.dot(c, 0, 'c'); b.dot(...M, 'ink', 6);
  };
  F['pl-hyperbola'] = (b, t) => {
    const A = .38, C = .34, c = hypot(A, C), q = 1.5 * sin(t * .5), sh = (x) => (exp(x) - exp(-x)) / 2, ch = (x) => (exp(x) + exp(-x)) / 2, M = [A * ch(q), C * sh(q)]; b.axes();
    for (const s of [-1, 1]) { b.seg(-1, -s * C / A, 1, s * C / A, 'soft', { dash: 5, w: 1.2 }); b.curve((v) => [s * A * ch(v), C * sh(v)], -1.62, 1.62, 'a', { w: 2.2 }); } b.seg(-c, 0, ...M, 'b'); b.seg(c, 0, ...M, 'c'); b.dot(-c, 0, 'b'); b.dot(c, 0, 'c'); b.dot(...M, 'ink', 6);
  };
  F['pl-parabola'] = (b, t) => {
    const f = (y) => 1.05 * y * y - .72, fx = -.72 + 1 / 4.2; b.seg(-1, 0, 1, 0, 'soft', { w: 1, al: .5 }); b.seg(-.72 - 1 / 4.2, -1, -.72 - 1 / 4.2, 1, 'soft', { dash: 5, w: 1.3 }); b.curve((y) => [f(y), y], -1, 1, 'a', { w: 2.4 });
    for (let i = -4; i <= 4; i++) if (i) { const y = i * .19, k = (t * .4 + 8 + i * .05) % 1, x = f(y), L1 = 1 - x, L = L1 + hypot(x - fx, y), s = k * L; b.line([[1, y], [x, y], [fx, 0]], 'b', { w: 1.1, al: .5, all: b.p >= 1 }); if (s < L1) b.dot(1 - s, y, 'b', 2.6); else { const r = (s - L1) / (L - L1); b.dot(mix(x, fx, r), mix(y, 0, r), 'b', 2.6); } } b.dot(fx, 0, 'c', 7);
  };
  F['pl-polar'] = (b, t) => {
    const r = (q) => .95 * cos(3 * q), q = t * .5; for (const R of [.33, .66, .97]) b.curve((s) => [R * cos(s), R * sin(s)], 0, TAU, 'soft', { w: 1, al: .35 }); for (let i = 0; i < 6; i++) b.seg(-cos(i * PI / 6), -sin(i * PI / 6), cos(i * PI / 6), sin(i * PI / 6), 'soft', { w: 1, al: .25 });
    b.curve((s) => [r(s) * cos(s), r(s) * sin(s)], 0, PI, 'a', { w: 2.2, n: 220 }); b.arr(0, 0, r(q) * cos(q), r(q) * sin(q), 'b'); b.dot(r(q) * cos(q), r(q) * sin(q), 'ink', 6);
  };
  // ---------- пространство ----------
  F['sp-plane'] = (b, t) => {
    b.yaw = t * .25 + .4; const n = [.3 * sin(t * .4), .25, .92], z = (x, y) => -(n[0] * x + n[1] * y) / n[2] - .1; b.surf(z, .78, 'a', { n: 8, al: .6 }); b.fill([[-.78, -.78], [.78, -.78], [.78, .78], [-.78, .78]].map(([x, y]) => b.p3(x, y, z(x, y))), 'a', .1);
    const P = [0, 0, z(0, 0)]; b.arr3(P, [n[0] * .85, n[1] * .85, P[2] + n[2] * .85], 'c', { w: 3 }); const Q = [.55 * cos(t * .7), .55 * sin(t * .7)]; b.arr3(P, [Q[0], Q[1], z(...Q)], 'b'); b.dot3(P);
  };
  F['sp-line'] = (b, t) => {
    space(b, t, -.2); b.fill([[-.84, -.84], [.84, -.84], [.84, .84], [-.84, .84]].map(([x, y]) => b.p3(x, y, -.2)), 'a', .1); const d = [.5, .25, .8], P = (s) => [d[0] * s, d[1] * s, -.2 + d[2] * s], s = 1.05 * sin(t * .6);
    b.line3([P(-1.1), P(0)], 'b', { al: .4 }); b.line3([P(0), P(1.25)], 'b', { w: 2.6 }); b.line3([P(s), [P(s)[0], P(s)[1], -.2]], 'soft', { dash: 4 }); b.line3([P(0), [d[0], d[1], -.2]], 'c', { al: .6 }); b.dot3(P(0), 'c', 6); b.dot3(P(s), 'ink', 5);
  };
  // ---------- пределы ----------
  F['lim-function'] = (b, t) => {
    const f = (x) => .5 * sin(2.6 * x) + .28 * x + .12, x = .85 * sin(t * .5); b.axes(-.0, 0); b.plot(f, -1, 1, 'a', { w: 2.4 }); b.arr(x, 0, x, f(x), 'b', { w: 1.6 }); b.arr(x, f(x), 0, f(x), 'c', { w: 1.6 }); b.dot(x, 0, 'b'); b.dot(0, f(x), 'c'); b.dot(x, f(x), 'ink', 6);
  };
  F['lim-sequence'] = (b, t) => {
    const L = .08, e = wave(t, 10, .5, .12), n0 = floor(.95 / e) + 1; b.seg(-1, -.95, 1, -.95, 'soft', { w: 1.1 }); b.fill([[-1, L - e], [1, L - e], [1, L + e], [-1, L + e]], 'b', .13); for (const s of [-1, 1]) b.seg(-1, L + s * e, 1, L + s * e, 'b', { w: 1.2, al: .8 }); b.seg(-1, L, 1, L, 'soft', { dash: 5, w: 1.2 });
    for (let n = 1; n <= 18; n++) { const x = -1 + n * .108, y = L + (n % 2 ? -1 : 1) * .95 / n; b.dot(x, clamp(y, -1, 1), n >= n0 ? 'ink' : 'c', n >= n0 ? 4.5 : 4, 1); }
  };
  F['lim-function-limit'] = (b, t) => {
    const f = (x) => .75 * x + .28 * sin(3 * x) + .05, x0 = .22, A = f(x0), d = wave(t, 9, .55, .1), e = max(abs(f(x0 + d) - A), abs(f(x0 - d) - A)); b.axes(-.85, -.8);
    b.fill([[-.85, A - e], [1, A - e], [1, A + e], [-.85, A + e]], 'b', .12); b.fill([[x0 - d, -.8], [x0 + d, -.8], [x0 + d, 1], [x0 - d, 1]], 'c', .12); for (const s of [-1, 1]) { b.seg(-.85, A + s * e, 1, A + s * e, 'b', { w: 1.2 }); b.seg(x0 + s * d, -.8, x0 + s * d, 1, 'c', { w: 1.2 }); }
    b.plot(f, -.85, .98, 'a', { w: 2.4 }); b.dot(x0, A, 'ink', 6);
  };
  F['lim-remarkable'] = (b, t) => {
    const O = [-.75, -.62], R = 1.25, q = wave(t, 10, .82, .1), P = [O[0] + R * cos(q), O[1] + R * sin(q)], T = [O[0] + R, O[1] + R * tan(q)]; b.seg(-1, O[1], 1, O[1], 'soft', { w: 1.1 }); b.curve((s) => [O[0] + R * cos(s), O[1] + R * sin(s)], 0, 1.25, 'soft', { w: 1.4 });
    b.fill([O, [O[0] + R, O[1]], T], 'a', .1); b.seg(...O, ...T, 'a'); b.seg(O[0] + R, O[1], ...T, 'c', { w: 2.6 }); b.seg(P[0], O[1], ...P, 'b', { w: 2.6 }); b.curve((s) => [O[0] + R * cos(s), O[1] + R * sin(s)], 0, q, 'ink', { w: 3, n: 40 }); b.dot(...P); b.dot(...O);
  };
  F['lim-equivalent'] = (b, t) => { const z = wave(t, 10, 1.45, .28); b.axes(); b.plot((x) => x, -1, 1, 'soft', { dash: 5 }); b.plot((x) => sin(x * z) / z, -1, 1, 'a', { w: 2.4 }); b.plot((x) => (abs(x * z) < 1.5 ? tan(x * z) / z : 9), -1, 1, 'b', { w: 2.4, n: 200 }); b.plot((x) => (exp(x * z) - 1) / z, -1, 1, 'c', { w: 1.6, n: 200 }); b.dot(0, 0, 'ink', 6); };
  F['lim-continuity'] = (b, t) => {
    const j = ease(clamp(wave(t, 8, -.3, 1.2))) * .55, f = (x) => .4 * sin(2.4 * x) - .05, x0 = .1; b.axes(); b.plot((x) => f(x) - j / 2, -1, x0, 'a', { w: 2.6 }); b.plot((x) => f(x) + j / 2, x0, 1, 'b', { w: 2.6 }); b.seg(x0, f(x0) - j / 2, x0, f(x0) + j / 2, 'soft', { dash: 4 }); b.dot(x0, f(x0) - j / 2, 'a', 6); b.dot(x0, f(x0) + j / 2, 'b', 6);
  };
  F['lim-asymptotes'] = (b, t) => {
    const f = (x) => .55 * x + .1 / x, s = wave(t, 9, .1, .98); b.axes(); b.plot((x) => .55 * x, -1, 1, 'soft', { dash: 5, w: 1.5 }); b.plot(f, .07, 1, 'a', { w: 2.4, n: 200 }); b.plot(f, -1, -.07, 'a', { w: 2.4, n: 200 }); b.seg(s, clamp(f(s), -1, 1), s, .55 * s, 'c', { w: 2.2 }); b.seg(-s, -clamp(f(s), -1, 1), -s, -.55 * s, 'c', { w: 2.2 }); b.dot(s, clamp(f(s), -1, 1), 'ink', 5); b.dot(-s, -clamp(f(s), -1, 1), 'ink', 5);
  };
  // ---------- производная ----------
  const hill = (x) => .55 * sin(2 * x) + .35 * x * x - .15, hillD = (x) => 1.1 * cos(2 * x) + .7 * x;
  const slope = (b, x, y, k, L, c, o) => { const d = 1 / hypot(1, k); b.seg(x - L * d, y - L * k * d, x + L * d, y + L * k * d, c, o); };
  F['der-definition'] = (b, t) => {
    const x = -.45, y = hill(x), h = wave(t, 9, 1.1, .03), X = x + h, Yy = hill(X); b.axes(-.92, -.85); b.plot(hill, -1, 1, 'a', { w: 2.4 }); slope(b, x, y, hillD(x), 1.2, 'soft', { dash: 5 }); slope(b, x, y, (Yy - y) / h, 1.35, 'b'); b.line([[x, y], [X, y], [X, Yy]], 'c', { w: 1.8 }); b.dot(x, y, 'ink', 6); b.dot(X, Yy, 'b', 6);
  };
  F['der-tangent'] = (b, t) => { const x = .8 * sin(t * .5), y = hill(x), k = hillD(x), n = hypot(1, k); b.axes(-.92, -.85); b.plot(hill, -1, 1, 'a', { w: 2.4 }); slope(b, x, y, k, .8, 'b', { w: 2.4 }); b.seg(x, y, x - k / n * .42, y + .42 / n, 'c'); b.dot(x, y, 'ink', 6); };
  F['der-mean-value'] = (b, t) => {
    const A = -.88, C = wave(t, 11, .95, .35), f = (x) => .8 * sin(1.7 * (x + .85)) - .3, d = (x) => 1.36 * cos(1.7 * (x + .85)), k = (f(C) - f(A)) / (C - A), c = zero((x) => d(x) - k, A, C); b.axes(-.95, -.85); b.plot(f, -1, 1, 'a', { w: 2.4 }); b.seg(A, f(A), C, f(C), 'b'); slope(b, c, f(c), k, .6, 'c', { w: 2.4 }); b.seg(c, f(c), c, -.85, 'soft', { dash: 4 }); b.dot(A, f(A), 'b'); b.dot(C, f(C), 'b'); b.dot(c, f(c), 'ink', 6);
  };
  F['der-lhopital'] = (b, t) => {
    const f = (x) => .95 * sin(1.3 * x), h = (x) => .42 * (exp(x) - 1), x = wave(t, 9, .85, .06); b.axes(); b.plot((v) => 1.235 * v, -1, 1, 'a', { dash: 5, w: 1.3 }); b.plot((v) => .42 * v, -1, 1, 'b', { dash: 5, w: 1.3 }); b.plot(f, -1, 1, 'a', { w: 2.4 }); b.plot(h, -1, 1, 'b', { w: 2.4 }); b.seg(x, 0, x, f(x), 'c', { w: 2 }); b.dot(x, f(x), 'a', 5); b.dot(x, h(x), 'b', 5); b.dot(0, 0, 'ink', 6);
  };
  F['der-taylor'] = (b, t) => {
    const s = 5.6, a = .62, n = 1 + 2 * (floor(t / 2.4) % 5), T = (x, m) => { let z = x * s, q = z, r = z; for (let i = 3; i <= m; i += 2) { q *= -z * z / (i * (i - 1)); r += q; } return a * r; }; b.axes(); b.plot((x) => a * sin(s * x), -1, 1, 'a', { w: 2.4, n: 140 }); for (let m = 1; m < n; m += 2) b.plot((x) => T(x, m), -1, 1, 'soft', { w: 1.1, al: .55, n: 220 }); b.plot((x) => T(x, n), -1, 1, 'c', { w: 2.6, n: 220 }); b.dot(0, 0, 'ink', 6);
  };
  F['der-extremum'] = (b, t) => { const f = (x) => 1.9 * x * x * x - 1.55 * x, m = sqrt(1.55 / 5.7), x = .82 * sin(t * .5), k = 5.7 * x * x - 1.55; b.axes(); b.plot(f, -1, 1, 'a', { w: 2.4 }); b.seg(-m - .28, f(-m), -m + .28, f(-m), 'c', { al: .8 }); b.seg(m - .28, f(m), m + .28, f(m), 'c', { al: .8 }); slope(b, x, f(x), k, .42, 'b', { w: 2.4 }); b.dot(-m, f(-m), 'c', 6); b.dot(m, f(m), 'c', 6); b.dot(x, f(x), 'ink', 5); };
  F['der-convexity'] = (b, t) => {
    const f = (x) => 1.05 * x * x * x - .35 * x, d = (x) => 3.15 * x * x - .35, s = 1.02 * sin(t * .45); for (let i = -9; i <= 9; i++) { const x = i * .1, near = clamp(1 - abs(x - s) * 2.4); slope(b, x, f(x), d(x), .5, x < 0 ? 'c' : 'b', { w: 1.1, al: .16 + .7 * near }); } b.plot(f, -1, 1, 'a', { w: 2.8 }); b.dot(0, 0, 'ink', 6);
  };
  // ---------- две переменные ----------
  const bump = (x, y) => .62 * exp(-2.2 * ((x - .15) ** 2 + (y + .1) ** 2)) - .28 + .12 * sin(2.5 * x);
  F['fnp-partial'] = (b, t) => { b.yaw = .6 + .25 * sin(t * .2); const y = .68 * sin(t * .5); b.surf(bump, .85, 'a', { n: 11, al: .32 }); const cut = [], low = []; for (let i = 0; i <= 40; i++) { const x = -.85 + 1.7 * i / 40; cut.push([x, y, bump(x, y)]); low.push([x, y, -.62]); } b.fill([...cut, ...low.reverse()].map((q) => b.p3(...q)), 'b', .15); b.line3(cut, 'b', { w: 2.8 }); const x = .1 + .4 * sin(t * .7), k = (bump(x + .001, y) - bump(x - .001, y)) / .002; b.line3([[x - .3, y, bump(x, y) - .3 * k], [x + .3, y, bump(x, y) + .3 * k]], 'c', { w: 2.2 }); b.dot3([x, y, bump(x, y)], 'ink', 5); };
  F['fnp-differential'] = (b, t) => {
    b.yaw = .5 + t * .12; const x = .1, y = -.05, f = (u, v) => .5 - .75 * (u * u + v * v) - .25, kx = -1.5 * x, ky = -1.5 * y, z = f(x, y), h = wave(t, 8, .62, .08); b.surf(f, .8, 'a', { n: 10, al: .36 }); const T = (u, v) => [x + u, y + v, z + kx * u + ky * v]; const q = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, j]) => T(i * .55, j * .55)); b.fill(q.slice(0, 4).map((v) => b.p3(...v)), 'b', .16); b.line3(q, 'b'); const E = T(h * .8, h * .6); b.arr3([x, y, z], E, 'b'); b.line3([E, [E[0], E[1], f(E[0], E[1])]], 'c', { w: 3 }); b.dot3([x, y, z], 'ink', 6);
  };
  F['fnp-gradient'] = (b, t) => {
    const A = 1, C = 1.9, q = t * .4 + .5; for (let i = 1; i <= 6; i++) { const r = i * .165; b.curve((s) => [r * cos(s) / A, r * sin(s) * 1.35 / sqrt(C)], 0, TAU, i === 4 ? 'a' : 'soft', { w: i === 4 ? 2.6 : 1.2, al: i === 4 ? 1 : .55 }); }
    for (let i = 0; i < 9; i++) { const s = q + i * TAU / 9, r = .66, M = [r * cos(s), r * sin(s) * 1.35 / sqrt(C)], G = [-M[0], -M[1] * C / 1.82], L = hypot(...G) || 1; b.arr(...M, M[0] + G[0] / L * .24, M[1] + G[1] / L * .24, 'c', { al: i ? .4 : 1 }); if (!i) { b.seg(M[0] - G[1] / L * .35, M[1] + G[0] / L * .35, M[0] + G[1] / L * .35, M[1] - G[0] / L * .35, 'b'); b.dot(...M, 'ink', 6); } } b.dot(0, 0, 'c', 5);
  };
  F['fnp-taylor'] = (b, t) => { b.yaw = t * .25; b.surf((x, y) => .6 * (x * x - y * y), .82, 'a', { n: 12, al: .42 }); b.line3(Array.from({ length: 31 }, (_, i) => { const x = -.82 + i * .0547; return [x, 0, .6 * x * x]; }), 'b', { w: 2.8 }); b.line3(Array.from({ length: 31 }, (_, i) => { const y = -.82 + i * .0547; return [0, y, -.6 * y * y]; }), 'c', { w: 2.8 }); b.dot3([0, 0, 0], 'ink', 6); };
  F['fnp-extremum'] = (b, t) => { b.yaw = .5 + t * .12; const f = (x, y) => .42 - .7 * (x * x + y * y) + .22 * x, r = .62, q = t * .6; b.surf(f, .84, 'a', { n: 11, al: .34 }); const ring = Array.from({ length: 61 }, (_, i) => [r * cos(i * TAU / 60), r * sin(i * TAU / 60)]); b.line3(ring.map(([x, y]) => [x, y, -.62]), 'soft', { w: 1.4 }); b.line3(ring.map(([x, y]) => [x, y, f(x, y)]), 'b', { w: 2.6 }); b.dot3([r, 0, f(r, 0)], 'c', 6); b.dot3([-r, 0, f(-r, 0)], 'd', 6); b.dot3([.157, 0, f(.157, 0)], 'c', 6); b.dot3([r * cos(q), r * sin(q), f(r * cos(q), r * sin(q))], 'ink', 5); };

  // ---------- медуза: семь щупалец-разделов, огонёк на каждый вопрос ----------
  // sections: [[true, false, …], …] — выучен ли вопрос. full — насколько сильно она сияет.
  Glow.jelly = (ctx, w, h, pal, sections, t, p = 1) => {
    const b = brush(ctx, w, h, pal, p, t), beat = sin(t * 1.5), R = .66 + .035 * beat, H = .5 - .03 * beat, top = .36, all = sections.flat(), full = all.filter(Boolean).length / (all.length || 1);
    const haze = ctx.createRadialGradient(w / 2, h * .33, 0, w / 2, h * .33, min(w, h) * .55); haze.addColorStop(0, pal.a); haze.addColorStop(1, 'transparent'); ctx.globalAlpha = (.12 + .2 * full) * p; ctx.fillStyle = haze; ctx.fillRect(-w, -h, 3 * w, 3 * h); ctx.globalAlpha = 1;
    for (let i = -6; i <= 6; i++) { const k = i / 6; b.curve((q) => [k * R * sin(q), top + H * cos(q) - .05 * k * k * sin(q)], 0, PI / 2, 'a', { w: abs(i) === 6 ? 2.2 : 1.1, al: abs(i) === 6 ? 1 : .5, n: 26 }); }
    for (let i = 1; i <= 6; i++) { const q = i * PI / 12, r = R * sin(q); b.curve((s) => [r * cos(s), top + H * cos(q) - .05 * sin(q) * cos(s) ** 2 - .09 * r * sin(s)], 0, PI, i === 6 ? 'b' : 'a', { w: i === 6 ? 2.4 : 1, al: i === 6 ? 1 : .4, n: 40 }); }
    sections.forEach((list, i) => {
      const x0 = (i - (sections.length - 1) / 2) / sections.length * 2 * R * .92, L = 1.1 + .16 * cos(i * 2.1), at = (s) => [x0 * (1 + .25 * s) + .055 * s * sin(5.5 * s - t * 1.3 + i), top - .06 - L * s];
      b.curve(at, 0, 1, 'a', { w: 1.2, al: .5, n: 44 }); list.forEach((on, j) => { const s = (j + 1) / (list.length + .6); b.dot(...at(s), on ? 'b' : 'soft', on ? 4.6 : 2.4, on ? 1 : .55); });
    });
  };

  Glow.draw = (id, ctx, w, h, pal, t, p = 1) => F[id](brush(ctx, w, h, pal, p, t), t);

  // ---------- показ на странице ----------
  Glow.palette = (el) => { const s = getComputedStyle(el), v = (...names) => names.map((n) => s.getPropertyValue(n).trim()).find(Boolean); return { a: v('--fig-a', '--sky'), b: v('--fig-b', '--teal'), c: v('--fig-c', '--coral'), d: v('--fig-d', '--amber'), ink: v('--text', '--ink'), soft: v('--fig-soft', '--soft') }; };
  const INTRO = 1.5, STILL = 2.2;
  Glow.mount = (canvas, draw) => {
    const ctx = canvas.getContext('2d'); let pal = Glow.palette(canvas), t = 0, last = 0, raf = 0, seen = true;
    const paint = (time, p) => { const r = canvas.getBoundingClientRect(), d = min(2, g.devicePixelRatio || 1), W = Math.round(r.width * d), H = Math.round(r.height * d); if (!W) return; if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } ctx.clearRect(0, 0, W, H); draw(ctx, W, H, pal, time, p); };
    const tick = (now) => { raf = 0; if (!g.Shell.moving() || !seen) return; t += min(.05, (now - (last || now)) / 1000); last = now; paint(STILL + t, ease(clamp(t / INTRO))); raf = requestAnimationFrame(tick); };
    const wake = () => { if (g.Shell.moving() && seen) { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } } else paint(STILL + t, 1); };
    new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; wake(); }).observe(canvas);
    addEventListener('resize', () => { if (!raf) paint(STILL + t, 1); });
    g.Shell.onMotion(wake); g.document.addEventListener('themechange', () => { pal = Glow.palette(canvas); wake(); });
    wake(); return wake;
  };
  Glow.start = () => g.document.querySelectorAll('canvas[data-glow]').forEach((c) => {
    const id = c.dataset.glow, P = g.Progress; if (id !== 'jelly') { if (F[id]) Glow.mount(c, (...a) => Glow.draw(id, ...a)); return; }
    const know = () => g.COURSE.sections.map((s) => Object.entries(g.COURSE.questions).filter(([, q]) => q.section === s.id).map(([n]) => P.examState(n) === 'know')); let list = know();
    const wake = Glow.mount(c, (ctx, w, h, pal, t, p) => Glow.jelly(ctx, w, h, pal, list, t, p)); P.onChange(() => { list = know(); wake(); });
  });
})(window);
