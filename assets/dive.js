/* «Погружение»: одна светящаяся линия, семь чертежей и медуза с 58 огнями. Без библиотек: WebGL 1 и немного тригонометрии.
   Точки считаются в JS, проецируются на экран и рисуются лентами со свечением. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const { PI, sin, cos, sqrt, min, max, abs, floor, pow, exp } = Math, TAU = PI * 2;
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const fmt = (x, n = 2) => { const v = +x.toFixed(n); return (v < 0 ? '−' : '') + abs(v).toFixed(n).replace('.', ','); };
  const COURSE = window.COURSE, reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = reduce.matches;                                 // спокойный режим: кадр стоит, пока человек сам не включит движение
  try { const m = localStorage.getItem('dive.motion'); if (m) calm = m === 'off'; } catch (e) { /* по настройке системы */ }

  // ---------- отметки: читаем с сайта и не меняем (своё храним только в ключах dive.*) ----------
  const ORDER = COURSE.flatMap((s, k) => s.topics.flatMap((t) => t.qs.map((q) => ({ q, sec: k, topic: t }))));
  const readMarks = () => {
    const out = {};
    try { const e = (JSON.parse(localStorage.getItem('vyshmat.progress') || '{}') || {}).exam || {}; for (const { q } of ORDER) if (e[q] && ['know', 'repeat', 'no'].includes(e[q].s)) out[q] = e[q].s; } catch (e) { /* нет отметок */ }
    return out;
  };
  let real = readMarks();
  const touch = matchMedia('(hover: none)').matches;
  let marks = { ...real };
  const litNow = new Float32Array(59);                       // плавное зажигание, индекс — номер вопроса
  const litCount = () => ORDER.filter(({ q }) => marks[q] === 'know').length;
  const plural = (n, a, b, c) => { const m = n % 100, d = n % 10; return m > 10 && m < 20 ? c : d === 1 ? a : d > 1 && d < 5 ? b : c; };
  function paintMarks() {
    const n = litCount();
    $$('[data-lit]').forEach((e) => { e.textContent = n; });
    $$('[data-q]').forEach((e) => { e.className = marks[e.dataset.q] || ''; });
    $$('[data-chip]').forEach((e) => { const q = e.dataset.chip, m = marks[q]; e.className = m || ''; e.setAttribute('aria-label', `Вопрос ${q}. ${window.WORDS[q]} ${{ know: 'Знаю', repeat: 'Повторить', no: 'Не знаю' }[m] || 'Без отметки'}`); });
    COURSE.forEach((s) => { const qs = s.topics.flatMap((t) => t.qs); $(`[data-count="${s.id}"]`).textContent = `${qs.filter((q) => marks[q] === 'know').length} из ${qs.length}`; });
    $('[data-end-say]').textContent = n === 0 ? 'Пока темно. Отметь на сайте первый вопрос «знаю», и загорится первый огонёк.' : n === 58 ? 'Горят все. Можно идти за билетом.' : `Осталось зажечь ${58 - n}. ${touch ? 'Коснись бусины' : 'Наведи на бусину'}, чтобы увидеть вопрос.`;
  }
  const tellPlan = () => document.dispatchEvent(new CustomEvent('marks', { detail: real })); tellPlan();
  function greet() {                                         // кнопка «Продолжить» и отсчёт дней, обновляются и при возвращении на страницу
    const next = COURSE.flatMap((s) => s.topics).find((t) => t.qs.some((q) => real[q] !== 'know'));
    if (!next) { const a = $('[data-next]'); a.href = `${window.SITE}povtor.html`; a.textContent = 'Повторить за 5 минут'; } else if (Object.keys(real).length) { const a = $('[data-next]'); a.href = `${window.SITE}t-${next.id}.html`; a.textContent = `Продолжить: ${next.short}`; }
    const d = Math.round((new Date(2027, 0, 14) - new Date(new Date().setHours(0, 0, 0, 0))) / 864e5); $('[data-days]').textContent = d > 0 ? `До экзамена ${d} ${plural(d, 'день', 'дня', 'дней')}.` : d === 0 ? 'Экзамен сегодня. Удачи!' : '';
  }
  greet();

  // ---------- WebGL ----------
  const cv = $('#sea'), gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  paintMarks();
  if (!gl) { document.documentElement.classList.add('no-gl'); $('.pause').hidden = true; }
  const mk = (vs, fs, attrs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, 'precision highp float;' + fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p);
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const x = gl.getActiveUniform(p, i).name; u[x] = gl.getUniformLocation(p, x); }
    return { p, u };
  };
  let P = {}, B = {};
  function setup() {
    P.bg = mk('attribute vec2 p;varying vec2 q;void main(){q=p*.5+.5;gl_Position=vec4(p,0.,1.);}', `
      varying vec2 q;uniform vec2 res,c;uniform float t,d,lit;uniform mat3 hue;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(vec2(i,1.)),h(vec2(i+1.,1.)),f);}
      void main(){
        float asp=res.x/res.y;vec2 p=vec2(q.x*asp,q.y);
        vec3 top=mix(vec3(.035,.13,.30),vec3(.012,.024,.062),smoothstep(0.,.55,d)),low=mix(vec3(.010,.026,.075),vec3(.007,.010,.024),smoothstep(0.,.7,d));
        vec3 col=mix(low,top,pow(q.y,1.6));
        vec2 s=p-vec2(asp*.62,1.35);float a=atan(s.x,-s.y);
        float ray=n1(a*9.+t*.07)*n1(a*21.-t*.05);
        col+=vec3(.10,.26,.52)*ray*smoothstep(1.55,.1,length(s))*(1.-smoothstep(0.,.32,d))*1.15;
        float g=exp(-dot(p-c,p-c)*3.2);col+=vec3(.018,.050,.125)*g;
        float fl=exp(-q.y*3.2)*lit;col+=vec3(.02,.17,.16)*fl*(.8+.2*n1(p.x*3.+t*.12))+vec3(.012,.055,.06)*lit*g;
        gl_FragColor=vec4(hue*col+(h(gl_FragCoord.xy+t)-.5)/255.*1.6,1.);}`, ['p']);
    P.line = mk('attribute vec3 a;attribute vec4 k;uniform vec2 res;varying float v;varying vec4 c;void main(){v=a.z;c=k;gl_Position=vec4(a.x/res.x*2.-1.,1.-a.y/res.y*2.,0.,1.);}',
      'varying float v;varying vec4 c;uniform float core;void main(){float d=abs(v),g=1.-d;float i=smoothstep(core+.12,core*.35,d)+g*g*g*.30;gl_FragColor=vec4(c.rgb*c.a*i,1.);}', ['a', 'k']);
    P.dot = mk('attribute vec3 a;attribute vec4 k;uniform vec2 res;varying vec4 c;void main(){c=k;gl_PointSize=a.z;gl_Position=vec4(a.x/res.x*2.-1.,1.-a.y/res.y*2.,0.,1.);}',
      'varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float g=1.-d;gl_FragColor=vec4(c.rgb*c.a*(smoothstep(.34,.22,d)+g*g*.42),1.);}', ['a', 'k']);
    P.skin = mk('attribute vec3 a;attribute vec4 k;uniform vec2 res;varying vec4 c;void main(){c=k;gl_Position=vec4(a.x/res.x*2.-1.,1.-a.y/res.y*2.,0.,1.);}', 'varying vec4 c;void main(){gl_FragColor=vec4(c.rgb*c.a,1.);}', ['a', 'k']);
    B.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, B.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    B.dyn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, B.dyn); gl.bufferData(gl.ARRAY_BUFFER, L.byteLength, gl.DYNAMIC_DRAW);
    gl.disable(gl.DEPTH_TEST);
  }
  const VERTS = 60000, L = new Float32Array(VERTS * 7), D = new Float32Array(2400 * 7), S = new Float32Array(9000 * 7);
  let ln = 0, dn = 0, sn = 0;                                        // сколько вершин лент и точек набрано в кадре

  // ---------- экран, камера ----------
  let W = 1, H = 1, dpr = 1, mob = false, quality = 1, NP = 5200;
  let cx = 0, cy = 0, sc = 1, yaw = 0, pitch = 0, cyw = 1, syw = 0, cpt = 1, spt = 0, T = 1.2;
  const CAM = 5.2;
  let px = 0, py = 0, pk = 1, pz = 0;                        // результат проекции
  function proj(x, y, z) {
    const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw, y1 = y * cpt - z1 * spt; pz = y * spt + z1 * cpt;
    pk = CAM / (CAM - pz); px = cx + x1 * sc * pk; py = cy - y1 * sc * pk;
  }
  function resize() {
    W = innerWidth; H = cv.clientHeight || innerHeight; mob = W <= 820; NP = mob ? 3000 : 5200;
    dpr = min(devicePixelRatio || 1, mob ? 1.75 : 2) * quality;
    const w = max(1, Math.round(W * dpr)), h = max(1, Math.round(H * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } measure();
  }

  // ---------- ленты и точки ----------
  const bx = new Float32Array(6000), by = new Float32Array(6000), ba = new Float32Array(6000); let bn = 0;
  const LOOK = {                                             // цвета линий и перекраска воды (матрица по столбцам) для трёх оформлений
    depth: { sky: [.50, .66, 1], teal: [.32, .92, .84], coral: [1, .52, .36], lime: [.70, .95, .45], ink: [.80, .87, 1], soft: [.36, .44, .62], deep: [.16, .42, .95], far: [.20, .44, .95], amber: [1, .72, .30], hue: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
    museum: { sky: [.92, .76, .46], teal: [1, .84, .50], coral: [1, .46, .32], lime: [.55, .76, 1], ink: [1, .95, .84], soft: [.52, .47, .38], deep: [.55, .38, .14], far: [.58, .43, .20], amber: [.50, .70, .92], hue: [0, 0, 0, .5, .38, .2, .15, .1, .05] },
    fog: { sky: [.58, .92, .78], teal: [.62, 1, .82], coral: [1, .60, .44], lime: [.94, .90, .48], ink: [.88, .98, .93], soft: [.38, .50, .45], deep: [.10, .48, .36], far: [.16, .52, .42], amber: [1, .80, .42], hue: [0, 0, 0, .3, .55, .3, 0, .25, .2] },
  };
  const look = document.documentElement.dataset.theme, C = LOOK[look] || LOOK.depth;
  const begin = () => { bn = 0; };
  function pt(x, y, z, a) { if (bn >= 6000) return; proj(x, y, z); bx[bn] = px; by[bn] = py; ba[bn++] = a * clamp(.62 + pz * .42, .16, 1.25); }
  function stroke(w, col, col2) {                            // w — половина ширины со свечением, в пикселях CSS
    if (bn < 2 || ln + bn * 2 + 2 > VERTS) return;
    let nx = 0, ny = 0, first = ln > 0;
    for (let i = 0; i < bn; i++) {
      const a = i ? i - 1 : 0, b = i < bn - 1 ? i + 1 : i, dx = bx[b] - bx[a], dy = by[b] - by[a], l = Math.hypot(dx, dy);
      if (l > 1e-4) { nx = -dy / l * w; ny = dx / l * w; }
      const t = col2 ? i / bn : 0, r = col2 ? lerp(col[0], col2[0], t) : col[0], g = col2 ? lerp(col[1], col2[1], t) : col[1], bl = col2 ? lerp(col[2], col2[2], t) : col[2];
      for (let s = -1; s < 2; s += 2) {
        let o = ln++ * 7; L[o] = bx[i] + nx * s; L[o + 1] = by[i] + ny * s; L[o + 2] = s; L[o + 3] = r; L[o + 4] = g; L[o + 5] = bl; L[o + 6] = ba[i];
        if (first) { first = false; L.copyWithin(ln * 7, o, o + 7); ln++; }        // склейка с прошлой лентой
      }
    }
    const e = (ln - 1) * 7; L.copyWithin(ln * 7, e, e + 7); ln++;
  }
  function dot(x, y, size, col, a) { if (dn >= 2400) return; const o = dn++ * 7; D[o] = x; D[o + 1] = y; D[o + 2] = size * dpr; D[o + 3] = col[0]; D[o + 4] = col[1]; D[o + 5] = col[2]; D[o + 6] = a; }
  const dot3 = (x, y, z, s, col, a) => { proj(x, y, z); dot(px, py, s, col, a); };
  function seg(x0, y0, z0, x1, y1, z1, col, a, w = 5, dash = 0) {
    if (!dash) { begin(); for (let i = 0; i < 9; i++) pt(lerp(x0, x1, i / 8), lerp(y0, y1, i / 8), lerp(z0, z1, i / 8), a); stroke(w, col); return; }
    for (let i = 0; i < dash; i++) { begin(); for (const t of [i / dash, (i + .55) / dash]) pt(lerp(x0, x1, t), lerp(y0, y1, t), lerp(z0, z1, t), a); stroke(w, col); }
  }
  function arrow(x1, y1, z1, col, a, x0 = 0, y0 = 0, z0 = 0, w = 6) {
    proj(x0, y0, z0); const ax = px, ay = py; proj(x1, y1, z1); const ex = px, ey = py, l = Math.hypot(ex - ax, ey - ay); if (l < 3) return;
    const ux = (ex - ax) / l, uy = (ey - ay) / l, h = min(13, l * .4);
    begin(); for (const t of [0, .5, 1]) { bx[bn] = lerp(ax, ex, t); by[bn] = lerp(ay, ey, t); ba[bn++] = a; } stroke(w, col);
    for (const s of [-1, 1]) { begin(); for (const q of [0, 1]) { bx[bn] = ex - ux * h * q + s * uy * h * .45 * q; by[bn] = ey - uy * h * q - s * ux * h * .45 * q; ba[bn++] = a; } stroke(w, col); }
  }

  // ---------- подписи на чертеже ----------
  const labBox = $('#labels'), labs = Array.from({ length: 6 }, () => labBox.appendChild(document.createElement('span'))); let li = 0;
  function label(html, x, y, z, a, dx = 12, dy = -24) {
    const e = labs[li++]; if (!e) return; proj(x, y, z); if (e._h !== html) { e.innerHTML = html; e._h = html; }
    e.style.opacity = a.toFixed(2); e.style.transform = `translate(${(px + dx).toFixed(1)}px,${(py + dy).toFixed(1)}px)`;
  }
  const V = (s) => `<i class="v">${s}</i>`;

  // ---------- семь чертежей: линия (u от 0 до 1) и то, что рисуется поверх ----------
  let X = 0, Y = 0, Z = 0, A = 1;                            // точка линии
  const val = [0, 80, 60, 60, 40, 8, 90, 40], auto = [0, 1, 1, 1, 1, 1, 1, 1];
  const e = Math.E, seqY = (v) => (v - 1.92) / .84 * 1.75 - .9, fx = (x) => x * x * x / 3 - x, surf = (x, y) => .55 * sin(1.7 * x) * cos(1.5 * y);
  const snake = (u, n) => { const s = min(u * n, n - 1e-6), i = floor(s); let f = s - i; if (i & 1) f = 1 - f; return [i, f]; };
  // волна света по куполу и щупальцам после касания: r от 0 (макушка) до 1 (край), дальше вниз по щупальцу
  let hit = 9, born = 9;                                     // секунды после касания и после открытия страницы
  const glow = (r) => (hit < 3 ? 1.1 * exp(-pow((r - hit * 1.25) * 4.2, 2)) * (1 - hit / 3) : 0);
  const grow = (a, b) => smooth(a, b, born);
  function dome(r, th, k = 1) {
    const s = sin(T * 1.55 - r * 1.2), r8 = pow(r, 8), c16 = cos(16 * th), R = 1.12 * (1 - .15 * s * r * r) * (1 + .03 * c16 * r8) * k;
    X = R * r * cos(th); Z = R * r * sin(th); Y = ((.95 + .09 * s) * sqrt(max(0, 1 - r * r * .985)) - .05 * c16 * r8) * k;
  }
  function jelly(u) { const r = pow(u, .92), r8 = pow(r, 8); dome(r, TAU * 34 * u); A = .20 + .16 * (1 - r) + .55 * r8 + glow(r); }
  // полупрозрачная кожа: по краям силуэта светлее, как у настоящей медузы
  function skin(a, k, col, rings, segs) {
    const row = (segs + 1) * 7, put = (o, r, j) => {
      const th = j / segs * TAU; dome(r, th, k); const nx = X / 1.25, ny = Y / .92 + .12, nz = Z / 1.25, nl = Math.hypot(nx, ny, nz) || 1, z1 = -nx * syw + nz * cyw, face = abs((ny * spt + z1 * cpt) / nl);
      proj(X, Y, Z); S[o] = px; S[o + 1] = py; S[o + 2] = 0; S[o + 3] = col[0]; S[o + 4] = col[1]; S[o + 5] = col[2]; S[o + 6] = a * ((.035 + .42 * pow(1 - face, 2.4)) * (.78 + .22 * cos(16 * th)) * (.55 + .45 * r) + .3 * glow(r));
    };
    if (sn + rings * (segs * 2 + 4) > 9000) return;
    for (let i = 0; i < rings; i++) {
      const r0 = i / rings, r1 = (i + 1) / rings; let first = true;
      for (let j = 0; j <= segs; j++) for (const r of [r0, r1]) { const o = sn++ * 7; put(o, r, j); if (first) { first = false; S.copyWithin(sn * 7, o, o + 7); sn++; } }
      const e = (sn - 1) * 7; S.copyWithin(sn * 7, e, e + 7); sn++;
    }
  }
  // дальние медузы: мягкие, медленные, уплывают вверх при погружении
  const FAR = [[.13, .20, .30, 1.7, .55], [.44, .13, .17, 4.1, .35], [.88, .88, .22, 2.9, .8], [.60, .93, .13, 5.6, .45]];
  function far(a) {
    if (a < .01) return; const keep = [cx, cy, sc, cyw, syw, cpt, spt, T, hit], base = min(H * .3, W * .3); hit = 9;
    for (const [fx0, fy0, k, ph, dep] of FAR) {
      T = keep[7] * .8 + ph; sc = base * k; cx = fx0 * W - msx * 40 * dep; cy = fy0 * H - (ps < 4 ? ps : ps - 8) * H * .9 * dep + sin(T * .5) * 9;
      if (cy < -sc * 3 || cy > H + sc * 2) continue;
      const seen = a * (mob ? clamp((H * .42 - cy) / (H * .12)) : 1); if (seen < .01) continue;   // на телефоне снизу текст, туда не заплывают
      const tilt = .35 * sin(ph * 7); cyw = cos(ph); syw = sin(ph); cpt = cos(tilt); spt = sin(tilt);
      skin(seen, 1, C.far, 7, 22);
      for (let m = 0; m < 7; m++) { const [x, y, z] = rim(m / 7 * TAU); begin(); for (let i = 0; i <= 14; i++) { const v = i / 14; pt(x * (1 - .2 * v) + .13 * v * sin(v * 5 - T * 1.5 + m), y - (1.1 + .5 * sin(m * 2.1)) * v, z, seen * .24 * (1 - v)); } stroke(6, C.far); }
    }
    [cx, cy, sc, cyw, syw, cpt, spt, T, hit] = keep;
  }
  const LINE = [
    jelly,
    (u) => {                                                 // решётка, которую двигает матрица (1 k; 0,5 1)
      const k = val[1] / 100, s = .40, [i, f] = snake(u, 14), m = i < 7 ? f * 6 - 3 : i - 7 - 3, n = i < 7 ? i - 3 : f * 6 - 3;
      X = s * (m + k * n - (1 + k) / 2); Y = s * (.5 * m + n - .75); Z = 0; A = .95 * exp(-pow((X * X + Y * Y) / 1.9, 1.6));
    },
    (u) => {                                                 // параллелограмм на векторах a и b
      const f = val[2] / 180 * PI, ax = 1.24, bx1 = .93 * cos(f), bz = -.93 * sin(f); let p, q;
      if (u < .2) { const s = u * 20; p = s < 1 ? s : s < 2 ? 1 : s < 3 ? 3 - s : 0; q = s < 1 ? 0 : s < 2 ? s - 1 : s < 3 ? 1 : 4 - s; A = .9; }
      else { const [i, g] = snake((u - .2) / .8, 22); q = i / 21; p = g; A = .3; }
      X = ax * (p - .5) + bx1 * (q - .5); Z = bz * (q - .5); Y = -.75;
    },
    (u) => {                                                 // эллипс и семейство с теми же фокусами
      const a = 1.35, c = a * val[3] / 100, main = u < .25, g = main ? 0 : (u - .25) / .75, k = main ? a : c + .015 + (a * 1.28 - c) * g, th = main ? u * 4 * TAU : g * TAU * 15;
      X = k * cos(th); Y = sqrt(max(0, k * k - c * c)) * sin(th); Z = 0; A = main ? (u > .2495 ? 0 : 1) : g < .001 ? 0 : .15;
    },
    (u) => { const [i, f] = snake(u, 26), t = f * 2.5 - 1.25; if (i < 13) { X = t; Z = i / 12 * 2.5 - 1.25; } else { Z = t; X = (i - 13) / 12 * 2.5 - 1.25; } Y = -.1; A = .36; },
    (u) => {                                                 // (1 + 1/n)^n: сверху кривая, вниз столбики
      Z = 0; let n;
      if (u < .3) { n = 1 + u / .3 * 39; Y = seqY(pow(1 + 1 / n, n)); A = .95; }
      else { const [i, f] = snake((u - .3) / .7, 40); n = 40 - i; Y = lerp(seqY(pow(1 + 1 / n, n)), -.95, f); A = n === round5() ? .9 : .24; }
      X = (n - 1) / 39 * 2.7 - 1.35;
    },
    (u) => {                                                 // график и веер его касательных
      Z = 0; if (u < .3) { const x = u / .3 * 4.3 - 2.15; X = x * .64; Y = fx(x) * .82; A = u > .2994 ? 0 : 1; return; }
      const [i, f] = snake((u - .3) / .7, 34), x = 2 - i / 33 * 4, k = (x * x - 1) * .82 / .64, l = (f - .5) * 1.9 / sqrt(1 + k * k); X = x * .64 + l; Y = fx(x) * .82 + k * l; A = u < .3006 ? 0 : .15 * (1 - abs(f - .5) * 1.4);
    },
    (u) => { const r = 1.42 * pow(u, .75), th = TAU * 30 * u; X = r * cos(th); const y = r * sin(th); Z = -y; Y = surf(X, y); A = .34 + .5 * abs(Y); },
    jelly,
  ];
  const round5 = () => Math.round(val[5]);
  const say = (k, outs, text) => { const c = chap[k]; outs.forEach((s, i) => { if (c.outs[i].textContent !== s) c.outs[i].textContent = s; }); if (c.say.textContent !== text) c.say.textContent = text; };
  const OVER = [null,
    (a) => {
      const k = val[1] / 100, s = .40, ox = -s * (1 + k) / 2, oy = -s * .75, d = 1 - .5 * k;
      for (let i = 0; i <= 12; i++) { const q = i / 12; seg(ox + s * k * q, oy + s * q, 0, ox + s * (k * q + 1), oy + s * (q + .5), 0, d < 0 ? C.coral : C.teal, a * .3, 5); }
      arrow(ox + s, oy + s * .5, 0, C.coral, a, ox, oy, 0, 7); arrow(ox + s * k, oy + s, 0, C.lime, a, ox, oy, 0, 7);
      label(V('a'), ox + s, oy + s * .5, 0, a, 10, -8); label(V('b'), ox + s * k, oy + s, 0, a, -6, -30);
      say(1, [fmt(d)], abs(d) < .005 ? 'Плоскость схлопнулась в прямую: обратной матрицы нет.' : d < 0 ? `Площадь клетки ${fmt(-d)}, а минус значит, что плоскость перевернулась.` : `Клетка была 1, стала ${fmt(d)}.`);
    },
    (a) => {
      const f = val[2] / 180 * PI, bx1 = .93 * cos(f), bz = -.93 * sin(f), x0 = -.62 - bx1 / 2, z0 = -bz / 2, y0 = -.75, S = 3 * sin(f);
      arrow(x0 + 1.24, y0, z0, C.coral, a, x0, y0, z0, 7); arrow(x0 + bx1, y0, z0 + bz, C.lime, a, x0, y0, z0, 7); arrow(x0, y0 + S * .62, z0, C.teal, a, x0, y0, z0, 9);
      label(V('a'), x0 + 1.24, y0, z0, a, 12, -10); label(V('b'), x0 + bx1, y0, z0 + bz, a, 10, -26); if (S > .12) label(`[${V('a')}, ${V('b')}]`, x0, y0 + S * .62, z0, a, 14, -12);
      say(2, [fmt(S), fmt(3 * cos(f))], S < .005 ? 'Векторы на одной прямой, площади нет.' : abs(3 * cos(f)) < .005 ? 'Прямой угол: площадь наибольшая, скалярное равно нулю.' : `Угол ${Math.round(val[2])}°, площадь параллелограмма ${fmt(S)}.`);
    },
    (a) => {
      const A0 = 1.35, ec = val[3] / 100, c = A0 * ec, b = sqrt(A0 * A0 - c * c), th = T * .55 + .7, x = A0 * cos(th), y = b * sin(th), u = 5 / A0, d1 = Math.hypot(x + c, y) * u;
      seg(-c, 0, 0, x, y, 0, C.teal, a, 6); seg(c, 0, 0, x, y, 0, C.coral, a, 6);
      dot3(-c, 0, 0, 20, C.teal, a); dot3(c, 0, 0, 20, C.coral, a); dot3(x, y, 0, 26, C.ink, a);
      label('M', x, y, 0, a, 14, -26); if (ec > .06) { label('F<sub>1</sub>', -c, 0, 0, a, -10, 14); label('F<sub>2</sub>', c, 0, 0, a, -6, 14); }
      const s1 = +d1.toFixed(2); say(3, [fmt(s1), fmt(10 - s1), '10'], ec < .02 ? 'Фокусы слились, получилась окружность.' : `Эксцентриситет ${fmt(ec)}: ${ec > .75 ? 'эллипс вытянут' : 'эллипс ещё похож на круг'}.`);
    },
    (a) => {
      const f = val[4] / 180 * PI, l = 1.5, y0 = -.1;
      seg(-l * cos(f), y0 - l * sin(f), 0, 0, y0, 0, C.sky, a * .45, 6); seg(0, y0, 0, l * cos(f), y0 + l * sin(f), 0, C.ink, a, 8); seg(0, y0, 0, 1.25, y0, 0, C.teal, a * .9, 4, 9);
      arrow(0, y0 + 1.05, 0, C.lime, a, 0, y0, 0, 7); dot3(0, y0, 0, 24, C.teal, a);
      begin(); for (let i = 0; i <= 24; i++) pt(.42 * cos(f * i / 24), y0 + .42 * sin(f * i / 24), 0, a); stroke(5, C.coral);
      label(V('N'), 0, y0 + 1.05, 0, a, -30, -20); label('L', l * cos(f), y0 + l * sin(f), 0, a, 12, -10); if (val[4] > 9) label('φ', .54 * cos(f / 2), y0 + .54 * sin(f / 2), 0, a, 0, -10);
      say(4, [fmt(sin(f))], val[4] < 1 ? 'Прямая лежит в плоскости.' : val[4] > 89 ? 'Прямая перпендикулярна плоскости.' : `Угол ${Math.round(val[4])}°.`);
    },
    (a) => {
      const n = round5(), v = pow(1 + 1 / n, n), x = (n - 1) / 39 * 2.7 - 1.35, ye = seqY(e);
      seg(-1.45, ye, 0, 1.45, ye, 0, C.coral, a * .9, 4, 26); seg(-1.45, -.95, 0, 1.45, -.95, 0, C.soft, a * .8, 3); dot3(x, seqY(v), 0, 30, C.teal, a);
      label('e', 1.45, ye, 0, a, 8, -10); label(`n = ${n}`, x, -.95, 0, a, -18, 12);
      say(5, [fmt(v, 4)], `До числа e осталось ${fmt(e - v, 4)}.`);
    },
    (a) => {
      const x = val[6] / 100, d = x * x - 1, k = d * .82 / .64, l = 1.05 / sqrt(1 + k * k), X0 = x * .64, Y0 = fx(x) * .82;
      seg(-1.5, 0, 0, 1.5, 0, 0, C.soft, a * .6, 3); seg(X0 - l, Y0 - k * l, 0, X0 + l, Y0 + k * l, 0, C.coral, a, 8); seg(X0, Y0, 0, X0, 0, 0, C.soft, a, 3, 6); dot3(X0, Y0, 0, 28, C.ink, a);
      label('x<sub>0</sub>', X0, 0, 0, a, -6, Y0 > 0 ? 10 : -28);
      say(6, [fmt(d)], abs(d) < .005 ? `Касательная горизонтальна: здесь ${x < 0 ? 'максимум' : 'минимум'}.` : d > 0 ? 'Производная больше нуля, график растёт.' : 'Производная меньше нуля, график падает.');
    },
    (a) => {
      const x = val[7] / 100, y = .35, z = surf(x, y), gx = .935 * cos(1.7 * x) * cos(1.5 * y), gy = -.825 * sin(1.7 * x) * sin(1.5 * y), s = .62;
      begin(); for (let i = 0; i <= 60; i++) { const q = i / 60 * 2.6 - 1.3; pt(q, surf(q, y), -y, a * .9); } stroke(5, C.teal);
      arrow(x + gx * s, z + (gx * gx + gy * gy) * s, -(y + gy * s), C.coral, a, x, z, -y, 8); dot3(x, z, -y, 28, C.ink, a);
      label(`grad f`, x + gx * s, z + (gx * gx + gy * gy) * s, -(y + gy * s), a, 10, -22);
      const g = Math.hypot(gx, gy); say(7, [fmt(gx), fmt(gy)], `Крутизна подъёма ${fmt(g)}.`);
    }];

  // ---------- медуза: рёбра купола, бахрома, семь щупалец с бусинами ----------
  const SECS = COURSE.map((s) => s.topics.flatMap((t) => t.qs)), beads = Array.from({ length: 59 }, () => [0, 0]);
  let swayX = 0, swayV = 0;
  function rim(th) { const s = sin(T * 1.55 - 1.2), R = 1.12 * (1 - .15 * s) * (1 + .03 * cos(16 * th)); return [R * cos(th), (.95 + .09 * s) * .122 - .05 * cos(16 * th), R * sin(th)]; }
  function medusa(a, fan, fanW) {
    if (a < .01) return;
    const gr = grow(.6, 1.9), gt = grow(1.2, 2.7);           // на входе сначала купол, потом щупальца
    skin(a * gr, 1, C.sky, mob ? 14 : 20, mob ? 48 : 96); skin(a * gr * .8, .66, C.deep, 10, 40);
    for (let m = 0; m < 16; m++) {                           // меридианы
      const th = m / 16 * TAU; begin();
      for (let i = 0; i <= 26; i++) { const r = i / 26; dome(r, th); pt(X, Y, Z, r > gr ? 0 : a * (.16 + .5 * r * r + .6 * glow(r))); }
      stroke(4.5, C.sky);
    }
    const fr = mob ? 20 : 36;
    for (let m = 0; m < fr; m++) {                           // короткая бахрома
      const th = (m + .5) / fr * TAU, [x, y, z] = rim(th), l = .34 + .2 * sin(m * 2.4); begin();
      for (let i = 0; i <= 12; i++) { const v = i / 12; pt(x * (1 - .06 * v) + (.05 * sin(v * 5 - T * 2.2 + m) + swayX * .25 * v) * v, y - l * v, z + .04 * cos(v * 5 - T * 2 + m) * v, a * gt * .5 * (1 - v)); }
      stroke(4, C.sky);
    }
    for (let m = 0; m < 4; m++) {                            // четыре пышные ленты в середине
      const th = m / 4 * TAU + .4; for (const o of [-1, 1]) { begin(); for (let i = 0; i <= 70; i++) { const v = i / 70, w = .13 * sin(v * PI) + .02; pt(.2 * cos(th) * (1 - v * .4) + o * w * sin(v * 26 + m) + (.12 * sin(v * 4 - T * 1.3 + m) + swayX * v) * v, .5 - 1.55 * v, .2 * sin(th) + o * w * cos(v * 26 + m), a * gt * .30 * (1 - v)); } stroke(4.5, C.sky, C.teal); }
    }
    const step = mob ? .108 : .145;                          // на телефоне бусины чаще, чтобы щупальца не лезли на текст
    SECS.forEach((qs, s) => {                                // щупальца: y = A·sin(kx − ωt), длина по числу вопросов
      const th = lerp((s + .5) / 7 * TAU + .22, PI * (1 - (s + .5) / 7), fan),   // в финале щупальца встают в ряд по порядку разделов
        [rx, ry, rz] = rim(th), n = qs.length, len = .42 + step * n, fxp = (s - 3) / 3 * fanW;
      const at = (v) => { const y = len * v, w = (.05 + .11 * v) * sin(y * 4.2 - T * 1.9 + s * 1.7); return [lerp(rx, lerp(rx, fxp, smooth(0, .3, v)), fan) + w * lerp(1, .45, fan) + swayX * y * .55, ry - y, lerp(rz, rz * .25, fan) + w * .5 * (1 - fan)]; };
      begin(); for (let i = 0; i <= 64; i++) { const [x, y, z] = at(i / 64); pt(x, y, z, i / 64 > gt ? 0 : a * (lerp(.75, .35, i / 64) + .7 * glow(1 + i / 64 * 1.4))); } stroke(5.5, C.sky, C.teal);
      qs.forEach((q, j) => {
        const v = (.3 + step * (j + .6)) / len, [x, y, z] = at(v); proj(x, y, z); beads[q][0] = px; beads[q][1] = py; if (v > gt) return;
        const l = litNow[q], m = marks[q], g = glow(1 + v * 1.4), pulse = .86 + .14 * sin(T * 1.7 + q) + (allLit ? .22 * sin(T * 2.6 - v * 7) : 0) + g * .8, k = pk * clamp(sc / 210, .62, 1.15);
        dot(px, py, (12 + 34 * l + 10 * g) * k, l > .02 ? C.teal : m === 'repeat' ? C.amber : m === 'no' ? C.coral : C.sky, a * (m && m !== 'know' ? .95 : lerp(.55 + g, 1.25 * pulse, l)));
        if (l > .02) dot(px, py, 92 * k * l * pulse, C.teal, a * .26 * l * pulse);
      });
    });
  }

  // ---------- прокрутка → место в истории ----------
  const els = $$('[data-ch]'), chap = els.map((el) => ({ el, text: $('.ch-text', el) || $('.hero-in', el), outs: $$('[data-o]', el), say: $('[data-say]', el) })); let anchors = [];
  const svh = $('#svh');
  let roof = [];                                             // где на телефоне начинается текст: чертёж встаёт над ним
  function measure() { const vh = svh.offsetHeight || innerHeight; roof = [$('.hero h1'), ...$$('.ch-text')].map((e) => e.offsetTop); anchors = els.map((el, i) => { const r = el.getBoundingClientRect(), top = r.top + scrollY; return i ? top + (r.height - vh) / 2 : (r.height - vh) * .25; }); }
  function progress() { const y = scrollY; if (y <= anchors[0]) return 0; for (let i = 1; i < anchors.length; i++) if (y < anchors[i]) return i - 1 + (y - anchors[i - 1]) / (anchors[i] - anchors[i - 1]); return anchors.length - 1; }
  function place(k) {                                        // где стоит чертёж: [x, y, размер, поворот, наклон]
    if (mob) {
      const room = max(120, roof[k] - 60), y = 60 + room * (k === 5 ? .44 : .5), s = min(W * .30, room * (k === 3 ? .29 : .345));
      if (k === 0) { const r = clamp(room * .46, W * .27, W * .33); return [W * .56, 62 + r * 1.15, r, .3, .28]; }
      return k === 8 ? [W * .5, H * .205, min(H * .15, 140), 0, .12] : [W * .5, y, s, [0, 0, -.5, 0, -.5, 0, 0, -.55][k], [0, 0, .42, 0, .3, 0, 0, .6][k]];
    }
    const s = min(H * .30, W * .19); if (k === 0) return [W * .69, H * .37, min(H * .30, W * .20), .3, .3]; if (k === 8) return [W * .68, H * .315, min(H * .225, W * .155), 0, .12];
    return [k % 2 ? W * .70 : W * .29, H * .5, s, [0, .12, -.5, -.1, -.5, .1, -.1, -.55][k], [0, .06, .42, .06, .3, .04, .04, .6][k]];
  }
  let ps = 0, mx = 0, my = 0, uy = 0, up = 0, vu = 0, drag = null, kick = 0, vk = 0, allLit = false, msx = 0, msy = 0, live = true, covered = false, cur = -1, last = 0, slow = 0, frames = 0;
  const snow = Array.from({ length: 260 }, (_, i) => { const r = (k) => { const s = sin((i + 1) * k) * 43758.5453; return s - floor(s); }; return [r(12.9), r(78.2), .25 + r(37.7) * .9, r(9.1)]; });

  const sparks = [];
  const burst = (x, y, n, col = C.teal) => { for (let i = 0; i < n && sparks.length < 260; i++) { const a = Math.random() * TAU, v = 20 + Math.random() * 120; sparks.push({ x, y, vx: cos(a) * v, vy: sin(a) * v - 20, t: 0, l: .7 + Math.random() * .9, s: 3 + Math.random() * 6, col }); } };
  const lightAt = new Float32Array(59), fresh = new Set();
  function lights(dt, still) {                               // огни загораются по очереди, новые со вспышкой
    allLit = litCount() === 58;
    for (const { q } of ORDER) {
      const on = marks[q] === 'know' && (still || born >= lightAt[q]) ? 1 : 0;
      if (on && fresh.has(q)) { fresh.delete(q); if (!still && beads[q][0]) { burst(beads[q][0], beads[q][1], 26); hit = min(hit, .7); } }
      litNow[q] = still ? on : lerp(litNow[q], on, 1 - exp(-5 * dt));
    }
  }

  function draw(dt, still) {
    const raw = progress(), target = still ? Math.round(raw) : raw; ps = still ? target : lerp(ps, target, 1 - exp(-7 * dt)); if (abs(ps - target) < .0004) ps = target;
    const k0 = min(floor(ps), 7), f = ps - k0, w = smooth(.24, .76, f), near = Math.round(ps);
    msx = lerp(msx, mx, 1 - exp(-4 * dt)); msy = lerp(msy, my, 1 - exp(-4 * dt)); swayV += ((mx - msx) * .5 - swayX * 9 - swayV * 3.2) * dt; swayX += swayV * dt;
    const p0 = place(k0), p1 = place(k0 + 1); cx = lerp(p0[0], p1[0], w); cy = lerp(p0[1], p1[1], w); sc = lerp(p0[2], p1[2], w);
    const flat = [0, 1, 0, 1, 0, 1, 1, 0, 0], fl = lerp(flat[k0], flat[k0 + 1], w);
    yaw = lerp(p0[3], p1[3], w) + sin(T * .23) * lerp(.16, .06, fl) + msx * lerp(.42, .22, fl) + uy; pitch = lerp(p0[4], p1[4], w) + msy * lerp(.24, .14, fl) + sin(PI * clamp(f)) * .15 + up;
    if (!still) {                                            // чертёж докручивается по инерции и сам возвращается
      hit += dt; born += dt; vk += (-kick * 14 - vk * 3) * dt; kick += vk * dt;
      if (!drag) { uy += vu * dt; vu *= exp(-2.4 * dt); const home = 1 - exp(-.7 * dt); uy = lerp(uy, Math.round(uy / TAU) * TAU, home); up = lerp(up, 0, home); }
    }
    if (k0 === 0 || near === 8) cy += sin(T * 1.55 - 1) * sc * .05 - kick * sc;
    cyw = cos(yaw); syw = sin(yaw); cpt = cos(pitch); spt = sin(pitch);
    lights(dt, still);
    // ползунки сами ходят, пока их не тронули
    if (!still) for (let k = max(1, k0); k <= min(7, k0 + 1); k++) if (auto[k]) { const i = sliders[k], lo = +i.min, hi = +i.max; val[k] = lerp(lo, hi, 0.5 + .42 * sin(T * .32 + k * 1.3)); i.value = val[k]; }

    ln = dn = li = sn = 0;
    const depth = clamp(ps / 7), jw = clamp(1 - smooth(.05, .5, abs(ps - (ps < 4 ? 0 : 8)))), flakes = mob ? 110 : 260;
    for (let i = 0; i < flakes; i++) { const s = snow[i], y = (((s[1] - T * .008 * s[2] - ps * .42 * s[2]) % 1) + 1) % 1; const x = ((s[0] + .01 * sin(T * .3 + i)) % 1) * W - msx * 26 * s[2], g = hover ? exp(-(pow(x - mpx, 2) + pow(y * H - mpy, 2)) / 13000) : 0; dot(x, y * H, 2.5 + s[2] * 5.5 + 7 * g, g > .25 ? C.teal : C.sky, .10 + .22 * s[3] + g); }   // планктон светится рядом с курсором
    far(clamp(1 - smooth(.3, .9, ps < 4 ? ps : 8 - ps)) * grow(.2, 1.6));
    // главная линия: перетекает из чертежа в чертёж, начало раньше конца
    const gu = pow(clamp(born / 1.7), .8);                   // вход: линия рисует купол от макушки к краю
    const S0 = LINE[k0], S1 = LINE[k0 + 1], moving = w > 0 && w < 1; begin();
    for (let i = 0; i < NP; i++) {
      const u = i / (NP - 1);
      if (!moving) { (w ? S1 : S0)(u); if (gu < 1) A = u > gu ? 0 : A * (1 + 4 * exp((u - gu) * 70)); pt(X, Y, Z, A); if (gu < 1 && u <= gu && (i + 1) / (NP - 1) > gu) dot(px, py, 60, C.ink, .9); continue; }
      const t = smooth(0, 1, clamp(w * 1.55 - u * .55)); S0(u); const x = X, y = Y, z = Z, a = A; S1(u); const sw = sin(PI * t) * .38;
      pt(lerp(x, X, t) + sw * sin(u * 9 + T * .5), lerp(y, Y, t) + sw * cos(u * 7 + T * .4), lerp(z, Z, t) + sw * sin(u * 11), lerp(a, A, t) * (1 - .86 * sin(PI * t)));
      if (i % (mob ? 5 : 4) === 0 && t > 0 && t < 1) { const q = sin(PI * t); dot(px + 16 * q * sin(i * 3.7 + T), py + 16 * q * cos(i * 2.3 + T), 2.5 + 4 * abs(sin(i * 1.3)), i % 3 ? C.teal : C.sky, .75 * q); }   // в пути линия рассыпается планктоном
    }
    stroke(mob ? 4.5 : 5.5, C.sky, C.teal);
    medusa(jw, smooth(6.8, 7.8, ps), mob ? W * .40 / sc : min(1.75, W * .235 / sc));
    if (near >= 1 && near <= 7) { const a = 1 - smooth(.12, .3, abs(ps - near)); if (a > .01) OVER[near](a); }
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.t += dt; if (s.t > s.l || still) { sparks.splice(i, 1); continue; } const f1 = exp(-2.2 * dt); s.vx *= f1; s.vy = s.vy * f1 - 6 * dt; s.x += s.vx * dt; s.y += s.vy * dt; const q = 1 - s.t / s.l; dot(s.x, s.y, s.s * (1 + q), s.col, q * .9); }
    while (li < 6) labs[li++].style.opacity = 0;

    gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.BLEND);
    gl.useProgram(P.bg.p); gl.bindBuffer(gl.ARRAY_BUFFER, B.quad); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    let lit = 0; for (const { q } of ORDER) lit += litNow[q]; lit /= 58;
    gl.uniform2f(P.bg.u.res, W, H); gl.uniformMatrix3fv(P.bg.u.hue, false, C.hue); gl.uniform2f(P.bg.u.c, cx / H, 1 - cy / H); gl.uniform1f(P.bg.u.t, T % 600); gl.uniform1f(P.bg.u.d, depth); gl.uniform1f(P.bg.u.lit, lit * smooth(4, 8, ps) + lit * .35 * (1 - smooth(0, 1, ps)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); gl.bindBuffer(gl.ARRAY_BUFFER, B.dyn); gl.enableVertexAttribArray(1);
    const put = (pr, arr, n, mode) => { gl.useProgram(pr.p); gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr.subarray(0, n * 7)); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12); gl.uniform2f(pr.u.res, W, H); if (pr.u.core) gl.uniform1f(pr.u.core, .16); gl.drawArrays(mode, 0, n); };
    if (sn) put(P.skin, S, sn, gl.TRIANGLE_STRIP); put(P.line, L, ln, gl.TRIANGLE_STRIP); put(P.dot, D, dn, gl.POINTS);

    chap.forEach((c, i) => { const o = still ? 1 : 1 - smooth(.3, .52, abs(ps - i)); if (c.o !== o) { c.o = o; c.text.style.opacity = o; c.text.style.pointerEvents = o < .4 ? 'none' : ''; } });
    hint.style.opacity = chap[1].o; if (trying && ps < 7) ownMarks();
    if (near !== cur) { cur = near; $$('.rail a').forEach((a, i) => (i + 1 === near ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); }
    const on = ps > 7.75 && scrollY < anchors[8] + innerHeight * .75; beadBox.classList.toggle('on', on);
    if (on) for (const { q } of ORDER) beadEl[q].style.transform = `translate(${beads[q][0].toFixed(1)}px,${beads[q][1].toFixed(1)}px)`;
    else if (tipQ) hideTip();
  }

  // ---------- управление ----------
  let raf = 0; const wake = () => { if (gl && !raf) raf = requestAnimationFrame(tick); };
  const sliders = []; $$('[data-slider]').forEach((i) => { const k = +i.dataset.slider; sliders[k] = i; if (calm) val[k] = +i.value; else i.value = val[k]; i.addEventListener('input', () => { auto[k] = 0; val[k] = +i.value; wake(); requestAnimationFrame(() => requestAnimationFrame(() => i.setAttribute('aria-valuetext', `${chap[k].outs.map((o) => o.textContent).join(', ')}. ${chap[k].say.textContent}`))); }); });
  let trying = false; $('[data-try]').value = litCount();
  const ownMarks = () => { trying = false; marks = { ...real }; $('[data-try]').value = litCount(); paintMarks(); };   // ушёл от примерки, вернулись свои отметки
  $('[data-try]').addEventListener('input', (ev) => { const n = +ev.target.value; if (n === 58 && litCount() < 58) hit = 0; trying = true; marks = {}; lightAt.fill(0); fresh.clear(); ORDER.slice(0, n).forEach(({ q }) => { marks[q] = 'know'; }); paintMarks(); wake(); });
  const beadBox = $('#beads'), beadEl = {}, tip = $('#tip'); let tipQ = 0;
  const hideTip = () => { tipQ = 0; tip.classList.remove('on'); };
  for (const { q, topic } of ORDER) {
    const a = document.createElement('a'); a.href = `${window.SITE}t-${topic.id}.html#q${q}`; a.tabIndex = -1; beadEl[q] = a; beadBox.append(a);
    const show = () => { tipQ = q; tip.textContent = `${q}. ${window.WORDS[q]}${touch ? ' Коснись ещё раз, чтобы открыть.' : ''}`; const r = tip.getBoundingClientRect(), b = beads[q]; tip.style.transform = `translate(${clamp(b[0] + 22, 8, W - r.width - 8)}px,${clamp(b[1] - r.height / 2, 70, innerHeight - r.height - 8)}px)`; tip.classList.add('on'); };
    if (touch) a.addEventListener('click', (ev) => { if (tipQ !== q) { ev.preventDefault(); show(); } });   // первое касание показывает вопрос, второе открывает
    else { a.addEventListener('pointerenter', show); a.addEventListener('pointerleave', hideTip); }
  }
  // касание медузы пускает волну света, протягивание крутит чертёж; вертикальный жест на телефоне остаётся прокруткой
  let mpx = -999, mpy = -999, lsx = 0, lsy = 0; const hover = !touch, hint = $('#hint');
  addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'touch') {
      mpx = ev.clientX; mpy = ev.clientY; mx = mpx / W * 2 - 1; my = mpy / innerHeight * 2 - 1;
      if (!calm && !covered && Math.hypot(mpx - lsx, mpy - lsy) > 16 && sparks.length < 200) { lsx = mpx; lsy = mpy; sparks.push({ x: mpx, y: mpy, vx: Math.random() * 24 - 12, vy: Math.random() * 24 - 12, t: 0, l: .6 + Math.random() * .7, s: 2 + Math.random() * 4, col: C.teal }); }
    }
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y, dt = max(8, ev.timeStamp - drag.at) / 1000; drag.x = ev.clientX; drag.y = ev.clientY; drag.at = ev.timeStamp; drag.way += abs(dx) + abs(dy);
    if (drag.way < 6) return;
    const turn = dx / sc * 1.1; uy += turn; vu = clamp(turn / dt, -6, 6); up = clamp(up + dy / sc * .8, -.9, .9); document.documentElement.classList.add('drag');
    if (!hint.hidden && ps > .6) { hint.hidden = true; try { localStorage.setItem('dive.hint', '1'); } catch (e) { /* покажем ещё раз */ } }
    wake();
  }, { passive: true });
  $('main').addEventListener('pointerdown', (ev) => {
    if (ev.button || covered || ev.target.closest('a, button, input, label, .ch-text, .all, h1, p')) return;
    if (Math.hypot(ev.clientX - cx, ev.clientY - cy) < sc * 2) { drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, at: ev.timeStamp, way: 0 }; vu = 0; }
  });
  const drop = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return; const tap = ev.type === 'pointerup' && drag.way < 6; if (ev.timeStamp - drag.at > 90) vu = 0; drag = null; document.documentElement.classList.remove('drag');
    if (tap && !calm && (ps < .4 || ps > 7.6)) { hit = 0; vk += .55; burst(ev.clientX, ev.clientY, 34); }
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  try { hint.hidden = !!localStorage.getItem('dive.hint'); } catch (e) { /* подсказка просто видна */ }

  // новые огни: сравниваем с тем, что уже горело в прошлый раз
  const news = $('#news'); let newsOff = 0;
  function kindle(delay) {
    let seen = null; try { const s = JSON.parse(localStorage.getItem('dive.seen')); if (Array.isArray(s)) seen = new Set(s); } catch (e) { /* первый раз */ }
    const know = ORDER.filter(({ q }) => real[q] === 'know').map(({ q }) => q), add = seen ? know.filter((q) => !seen.has(q)) : []; let i = 0, j = 0;
    for (const q of know) { if (add.includes(q)) { lightAt[q] = born + delay + .9 + .4 * j++; fresh.add(q); } else lightAt[q] = litNow[q] > .5 ? 0 : born + delay + .03 * i++; }
    try { localStorage.setItem('dive.seen', JSON.stringify(know)); } catch (e) { /* без сохранения */ }
    if (add.length) { const text = add.length === 1 ? `Загорелся новый огонёк: вопрос ${add[0]}` : `${plural(add.length, 'Загорелся', 'Загорелись', 'Загорелись')} ${add.length} ${plural(add.length, 'новый огонёк', 'новых огонька', 'новых огоньков')}`; clearTimeout(newsOff); setTimeout(() => { news.classList.add('on'); news.textContent = text; }, calm ? 0 : delay * 1000); newsOff = setTimeout(() => news.classList.remove('on'), delay * 1000 + 6500); }
  }
  const again = () => { greet(); const now = readMarks(); if (JSON.stringify(now) === JSON.stringify(real)) return; real = now; ownMarks(); greet(); tellPlan(); kindle(.3); wake(); window.Finale.check(); };
  addEventListener('pageshow', (ev) => { if (ev.persisted) { again(); wake(); } }); addEventListener('storage', () => { if (!document.hidden) again(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });
  $$('.btn').forEach((b) => b.addEventListener('pointermove', (ev) => { const r = b.getBoundingClientRect(); b.style.setProperty('--mx', ev.clientX - r.left + 'px'); b.style.setProperty('--my', ev.clientY - r.top + 'px'); }));
  $$('[data-look]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.look === look); b.addEventListener('click', () => { try { localStorage.setItem('vyshmat.theme', b.dataset.look); } catch (e) { /* без сохранения */ } location.href = location.pathname; }); });
  const pb = $('.pause'), motionUi = () => { document.documentElement.classList.toggle('calm', calm); document.documentElement.classList.toggle('moving', !calm); pb.textContent = calm ? 'Включить движение' : 'Остановить движение'; };
  const setCalm = (on) => { calm = on; born = max(born, 9); lightAt.fill(0); motionUi(); wake(); };   // вход не замирает на полпути
  pb.addEventListener('click', () => { setCalm(!calm); try { localStorage.setItem('dive.motion', calm ? 'off' : 'on'); } catch (e) { /* без сохранения */ } }); motionUi();

  if (!gl) { kindle(0); hint.hidden = true; const solid = () => $('.top').classList.toggle('solid', $('.all').getBoundingClientRect().top < 0); addEventListener('scroll', solid, { passive: true }); solid(); return; }
  let tried = 0, locked = false, resharp = false;
  const MIN_GAP = 10.5;                                      // мс: на экранах 120 Гц и быстрее рисуем через кадр, бережём батарею
  function tick(now) {
    raf = 0; if (document.hidden || !live || covered) { last = 0; return; }
    if (last && now - last < MIN_GAP) { wake(); return; }
    if (resharp) { resharp = false; resize(); }
    const dt = last ? min((now - last) / 1000, 1 / 30) : 1 / 60, still = calm; const gap = last ? now - last : 16; last = now;
    if (!still) T += dt; draw(dt, still);
    // если кадры тяжёлые, снижаем чёткость холста
    if (!still && gap < 200) {
      slow = lerp(slow, gap, .05);
      if (++frames > 90 && slow > 24 && !locked) {
        if (tried && slow > tried * .88) { quality = min(1, quality / .8); locked = true; }      // не помогло: телефон сам держит 30 кадров, вернём чёткость
        else if (quality > .55) { tried = slow; quality *= .8; }
        else tried = 0;
        frames = 0; resharp = true;
      }
    }
    if (still) { last = 0; return; }
    wake();
  }
  setup(); resize();
  addEventListener('resize', () => { resize(); wake(); }); addEventListener('scroll', () => cover(), { passive: true }); document.addEventListener('visibilitychange', wake); reduce.addEventListener('change', () => setCalm(reduce.matches));
  document.fonts?.ready.then(() => { measure(); wake(); });
  const list = $('.all'), cover = () => {                     // список вопросов закрыл сцену: останавливаем её
    const top = list.getBoundingClientRect().top; $('.top').classList.toggle('solid', top < 0); covered = top < -50; pb.classList.toggle('off', covered); labBox.style.visibility = covered ? 'hidden' : '';
    if (covered) { beadBox.classList.remove('on'); hideTip(); if (trying) ownMarks(); } else wake();
  };
  cover();
  cv.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); live = false; }); cv.addEventListener('webglcontextrestored', () => { setup(); live = true; wake(); });
  ps = progress();
  let been = false; try { been = !!sessionStorage.getItem('dive.in'); sessionStorage.setItem('dive.in', '1'); } catch (e) { /* каждый раз полный вход */ }
  born = calm || ps > .3 ? 9 : been ? 1.5 : 0;               // при возвращении вход короче
  kindle(born > 5 ? 0 : been ? .8 : 2.1); wake();
  window.__dive = { get ps() { return ps; }, get uy() { return uy; }, get born() { return born; }, get hit() { return hit; }, get lit() { return Array.from(litNow).filter((x) => x > .5).length; }, place: () => [cx, cy, sc], get slow() { return slow; }, get quality() { return quality; }, anchors: () => anchors, stats: () => ({ ln, dn, bytes: performance.getEntriesByType('resource').reduce((s, r) => s + (r.transferSize || 0), 0) }) };
})();
