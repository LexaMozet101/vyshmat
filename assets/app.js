/* core.js */
// Общие помощники. Работают и в браузере, и в сборке (node), поэтому без DOM.
(function (g) {
  'use strict';

  // tex`...` сохраняет обратные слэши: tex`\frac{a}{b}`.
  const tex = String.raw;

  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

  // Разложить число на мантиссу и порядок, если оно очень большое или маленькое.
  function split(x, sig) {
    if (!isFinite(x)) return { m: String(x), e: 0 };
    if (x === 0) return { m: '0', e: 0 };
    const ax = Math.abs(x);
    if (ax >= 1e5 || ax < 1e-3) {
      let e = Math.floor(Math.log10(ax));
      let m = Number((x / Math.pow(10, e)).toPrecision(sig));
      if (Math.abs(m) >= 10) { e += 1; m = Number((m / 10).toPrecision(sig)); }
      return { m: String(m), e };
    }
    // Number(...) убирает лишние нули: 2.50 → 2.5, 1534 при sig=3 → 1530.
    const m = Number(x.toPrecision(sig));
    if (Math.abs(m) >= 1e5) return split(m, sig);
    return { m: String(m), e: 0 };
  }

  // Число для формулы KaTeX: 9{,}8 или 1{,}6\cdot10^{-19}.
  function num(x, sig = 3) {
    const { m, e } = split(x, sig);
    const body = m.replace('.', '{,}');
    return e === 0 ? body : `${body}\\cdot10^{${e}}`;
  }

  // Число для обычного текста: 9,8 или 1,6·10⁻¹⁹.
  function fmt(x, sig = 3) {
    const { m, e } = split(x, sig);
    const body = m.replace('-', '−').replace('.', ',');
    if (e === 0) return body;
    const pow = String(e).split('').map((c) => SUP[c] || c).join('');
    return `${body}·10${pow}`;
  }

  // Разобрать ответ ученика: «9,8», «1.6e-19», «1,6·10^-19», «1,6*10^(-19)», «1,6х10⁻¹⁹», «2,5 м/с».
  // После числа можно написать единицы, но не другое число: «5*100», «1,2,3», «3+4» не принимаем (NaN),
  // чтобы ответ не прочитался молча как первое число.
  function parseAnswer(raw) {
    if (raw == null) return NaN;
    // Обыкновенная дробь: «-3/4», «7 / 2», «−1/3».
    const fr = String(raw).trim().replace(/\s+/g, '').replace(/−|–|—/g, '-').replace(/,/g, '.')
      .match(/^([+-]?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
    if (fr) return Number(fr[2]) === 0 ? NaN : Number(fr[1]) / Number(fr[2]);
    const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
    const s = String(raw).trim().toLowerCase()
      // надстрочная степень «10⁻¹⁹» → «10^-19»
      .replace(/([⁻⁺]?)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, sign, d) =>
        '^' + (sign === '⁻' ? '-' : '') + d.split('').map((c) => SUPS.indexOf(c)).join(''))
      .replace(/\s+/g, '')
      .replace(/−|–|—/g, '-')
      .replace(/,/g, '.')
      .replace(/е(?=[+-]?\d)/g, 'e')            // русская «е» в записи 1,6е-19
      .replace(/[×·∙⋅x*х]/g, '*');               // латинская x и русская х — знак умножения
    const re = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:\*10(?:\^\(?([+-]?\d+)\)?)?|e([+-]?\d+))?/;
    const m = s.match(re);
    if (!m) return NaN;
    const rest = s.slice(m[0].length);
    if (rest && !/^(?:[a-zа-яё°%]|\/[a-zа-яё])/.test(rest)) return NaN;
    const base = parseFloat(m[1]);
    const times10 = m[0].indexOf('*10') >= 0;
    const exp = m[2] != null ? parseInt(m[2], 10) : m[3] != null ? parseInt(m[3], 10) : times10 ? 1 : 0;
    return base * Math.pow(10, exp);
  }

  // Совпадает ли ответ с точным значением с относительным допуском tol.
  function close(answer, exact, tol = 0.02) {
    if (!isFinite(answer) || !isFinite(exact)) return false;
    if (exact === 0) return Math.abs(answer) < 1e-9;
    return Math.abs(answer - exact) <= Math.abs(exact) * tol;
  }

  const MAX_ROUND_ERROR = 0.02;   // грубее двух процентов округлять нельзя: 0,1 вместо 1/12 — уже ошибка

  // Точный ответ, правильно округлённый учеником: 0,33 или 0,333 вместо 1/3, 14,3 вместо 43/3.
  // Нужны хотя бы два знака после запятой или три значащие цифры, последняя цифра — по правилам округления.
  function roundedOk(raw, exact) {
    const m = String(raw).replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(',', '.').match(/^[+-]?(\d+)\.(\d+)$/);
    if (!m || !isFinite(exact) || exact === 0) return false;
    const decimals = m[2].length;
    const digits = (m[1] + m[2]).replace(/^0+/, '').length;
    if (decimals < 2 && digits < 3) return false;
    const err = Math.abs(parseAnswer(raw) - exact);
    return err <= 0.5 * Math.pow(10, -decimals) + 1e-9 && err <= Math.abs(exact) * MAX_ROUND_ERROR + 1e-9;
  }

  // Случайное значение параметра задачи с шагом step.
  function pick(spec, random = Math.random) {
    const n = Math.floor((spec.max - spec.min) / spec.step + 1e-9);
    const k = Math.floor(random() * (n + 1));
    const v = spec.min + k * spec.step;
    return Number(v.toFixed(6));
  }

  // Набор параметров по умолчанию или случайный (с проверкой условия valid).
  function params(problem, randomize, random = Math.random) {
    const out = {};
    const specs = problem.params || {};
    for (let attempt = 0; attempt < 60; attempt++) {
      for (const k of Object.keys(specs)) out[k] = randomize ? pick(specs[k], random) : specs[k].value;
      if (!problem.valid || problem.valid(out)) return out;
      if (!randomize) break;
    }
    for (const k of Object.keys(specs)) out[k] = specs[k].value;
    return out;
  }

  const deg = (a) => (a * Math.PI) / 180;
  const sq = (x) => x * x;

  // ---------- для задач по математике ----------

  // Определители 2×2 и 3×3 (матрица — массив строк).
  const det2 = (m) => m[0][0] * m[1][1] - m[0][1] * m[1][0];
  const det3 = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
    - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
    + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

  // Дробь p/q для числа (знаменатель до maxDen): 0.75 → [3, 4].
  function ratio(x, maxDen = 1000) {
    if (!isFinite(x)) return null;
    for (let q = 1; q <= maxDen; q++) {
      const p = Math.round(x * q);
      if (Math.abs(p / q - x) < 1e-9) return [p, q];
    }
    return null;
  }

  // Число как дробь для KaTeX: -\frac{3}{4}; целое — как есть; иначе десятичное.
  function frac(x) {
    const r = ratio(x);
    if (!r) return num(x, 4);
    const [p, q] = r;
    if (q === 1) return String(p).replace('-', '-');
    return `${p < 0 ? '-' : ''}\\frac{${Math.abs(p)}}{${q}}`;
  }

  // Матрица для KaTeX: \begin{pmatrix}1&2\\3&4\end{pmatrix}; kind — 'pmatrix' или 'vmatrix'.
  function mat(m, kind = 'pmatrix') {
    return `\\begin{${kind}}${m.map((row) => row.map((v) => (typeof v === 'number' ? frac(v) : v)).join('&')).join('\\\\')}\\end{${kind}}`;
  }

  // Слагаемое со знаком для записи вида «a − (−3)»: отрицательные числа в скобках.
  const par = (x) => (x < 0 ? `(${frac(x)})` : frac(x));

  // Произведение матриц (строка на столбец) и транспонирование; матрица — массив строк.
  const mmul = (A, B) => A.map((row) => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0)));
  const transp = (A) => A[0].map((_, j) => A.map((row) => row[j]));

  // Алгебраическое дополнение A_ij матрицы 3×3 (i, j с нуля) и союзная матрица: дополнения, транспонированные.
  function cof3(m, i, j) {
    const r = [0, 1, 2].filter((x) => x !== i), c = [0, 1, 2].filter((x) => x !== j);
    const minor = m[r[0]][c[0]] * m[r[1]][c[1]] - m[r[0]][c[1]] * m[r[1]][c[0]];
    return (i + j) % 2 ? -minor : minor;
  }
  const adj3 = (m) => [0, 1, 2].map((j) => [0, 1, 2].map((i) => cof3(m, i, j)));

  const F = { tex, num, fmt, parseAnswer, close, roundedOk, pick, params, deg, sq, det2, det3, ratio, frac, mat, par, mmul, transp, cof3, adj3, g: 9.81 };
  g.F = F;
  g.tex = tex;
  g.num = num;
  g.fmt = fmt;
  g.deg = deg;
  g.sq = sq;
})(typeof globalThis !== 'undefined' ? globalThis : window);

/* texrender.js */
// Набор формул: $…$ — в строке, $$…$$ — отдельной строкой, \$ — просто знак доллара.
// Используется и сборкой (node, строгий режим), и браузером (для задач с новыми числами).
(function (g) {
  'use strict';

  const PATTERN = /\\\$|\$\$([\s\S]+?)\$\$|\$((?:[^$\\]|\\[\s\S])+?)\$/g;

  // Русские обозначения функций (tg, ctg, arctg) и частые знаки курса.
  const MACROS = {
    '\\dd': '\\mathrm{d}',
    '\\R': '\\mathbb{R}',
    '\\tg': '\\operatorname{tg}',
    '\\ctg': '\\operatorname{ctg}',
    '\\arctg': '\\operatorname{arctg}',
    '\\arcctg': '\\operatorname{arcctg}',
    '\\sh': '\\operatorname{sh}',
    '\\ch': '\\operatorname{ch}',
    '\\rang': '\\operatorname{rang}',
    '\\pr': '\\mathop{\\text{пр}}\\nolimits',
    '\\grad': '\\operatorname{grad}',
    '\\sign': '\\operatorname{sign}',
    '\\ed': '\\,\\text{#1}',
  };

  function renderTex(html, katex, opts) {
    const o = opts || {};
    return String(html).replace(PATTERN, (match, display, inline) => {
      if (match === '\\$') return '$';
      const src = display != null ? display : inline;
      try {
        return katex.renderToString(src.trim(), {
          displayMode: display != null,
          throwOnError: true,
          strict: o.strict ? 'error' : 'ignore',
          macros: Object.assign({}, MACROS),
          output: o.output || 'htmlAndMathml',
        });
      } catch (e) {
        if (o.strict) {
          const where = o.where ? ` (${o.where})` : '';
          throw new Error(`Формула не набирается${where}: ${src.trim().slice(0, 120)}\n  ${e.message}`);
        }
        const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        return `<code class="tex-error" title="${esc(e.message)}">${esc(src)}</code>`;
      }
    });
  }

  g.renderTex = renderTex;
})(typeof globalThis !== 'undefined' ? globalThis : window);

/* progress.js */
// Прогресс ученика. Хранит только факты (что прочитано, что решено, лучший балл).
// Очки, ранг, медали и серию дней считает из фактов, поэтому правила можно менять.
(function (g) {
  'use strict';

  const KEY = 'vyshmat.progress';
  const BACKUP_KEY = 'vyshmat.progress.backup';
  const VERSION = 1;

  // Сколько очков за что.
  const XP = {
    mastered: 120, grade5: 60, grade4: 40, grade3: 15,
    probClean: 25, probHint: 15, probShown: 5, qual: 15,
    check: 3, explain: 15,
  };

  // Ранги: чем больше очков, тем богаче карточка.
  const RANKS = [
    { id: 'galileo', name: 'Галилей', xp: 0, motto: 'Сначала смотри, как движется' },
    { id: 'hooke', name: 'Гук', xp: 400, motto: 'Каждая сила оставляет след' },
    { id: 'newton', name: 'Ньютон', xp: 1200, motto: 'Причина движения найдена' },
    { id: 'bernoulli', name: 'Бернулли', xp: 2500, motto: 'Энергия течёт, но не исчезает' },
    { id: 'carnot', name: 'Карно', xp: 4200, motto: 'Тепло работает по правилам' },
    { id: 'faraday', name: 'Фарадей', xp: 6500, motto: 'Поле можно увидеть' },
    { id: 'maxwell', name: 'Максвелл', xp: 9200, motto: 'Свет — это волна поля' },
    { id: 'rutherford', name: 'Резерфорд', xp: 12500, motto: 'Внутри атома пусто и тесно' },
    { id: 'bohr', name: 'Бор', xp: 16000, motto: 'Энергия бывает порциями' },
    { id: 'einstein', name: 'Эйнштейн', xp: 20000, motto: 'Время тоже относительно' },
  ];

  const PASS_PCT = 75; // тест на 4 или 5

  function dayKey(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function blank() {
    return { v: VERSION, topics: {}, days: {}, exam: {}, cards: {}, tickets: [], created: Date.now() };
  }

  // ---------- проверка данных ----------
  // Всё, что читаем из хранилища или из кода прогресса, собираем заново по белому списку:
  // только известные поля, только конечные числа, только безопасные ключи (без __proto__).
  const KEY_RE = /^[A-Za-z0-9][\w.-]{0,79}$/;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const MAX_CODE = 300000;

  const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  function num(x, lo, hi) { return typeof x === 'number' && isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null; }
  function stamp(x) { const n = num(x, 0, 1e15); return n === null ? undefined : n; }

  function cleanMap(src, fn, keyRe = KEY_RE) {
    const out = {};
    if (!isObj(src)) return out;
    for (const k of Object.keys(src)) {
      if (!keyRe.test(k)) continue;
      const v = fn(src[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  function cleanQuiz(q) {
    if (!isObj(q) || num(q.best, 0, 100) === null) return null;
    const out = { best: num(q.best, 0, 100), attempts: Math.round(num(q.attempts, 0, 1e6) || 0) };
    if (num(q.last, 0, 100) !== null) out.last = num(q.last, 0, 100);
    if (stamp(q.lastAt) !== undefined) out.lastAt = stamp(q.lastAt);
    return out;
  }

  function cleanProb(p) {
    if (!isObj(p)) return undefined;
    return { shown: p.shown === true, hints: Math.round(num(p.hints, 0, 99) || 0), kind: p.kind === 'qual' ? 'qual' : 'calc', at: stamp(p.at) || 0 };
  }

  function cleanCheck(c) { return isObj(c) ? { ok: c.ok === true, at: stamp(c.at) || 0 } : undefined; }

  // Отметка вопроса билета: know — знаю, repeat — повторить, no — не знаю.
  const EXAM_STATES = ['know', 'repeat', 'no'];
  const Q_RE = /^([1-9]|[1-4]\d|5[0-8])$/;
  function cleanExam(e) {
    if (!isObj(e) || EXAM_STATES.indexOf(e.s) < 0) return undefined;
    return { s: e.s, at: stamp(e.at) || 0 };
  }

  // Карточка повторения: b — сколько раз подряд вспомнил (0…4), due — в какой день показать снова.
  function cleanCard(c) {
    if (!isObj(c) || !DAY_RE.test(c.due)) return undefined;
    return { b: Math.round(num(c.b, 0, 4) || 0), due: c.due, at: stamp(c.at) || 0 };
  }

  // Билет из тренажёра: q — вопросы и оценка себе, t — задачи (раздел и решена ли), sec — сколько секунд заняло.
  const SEC_RE = /^[a-z]{2,4}$/;
  const MAX_TICKETS = 60;
  function cleanTicket(t) {
    if (!isObj(t) || !stamp(t.at)) return undefined;
    return {
      at: stamp(t.at), sec: Math.round(num(t.sec, 0, 86400) || 0),
      q: cleanMap(t.q, (m) => (EXAM_STATES.indexOf(m) >= 0 ? m : ''), Q_RE),
      t: (Array.isArray(t.t) ? t.t : []).slice(0, 5).filter((x) => isObj(x) && SEC_RE.test(x.s)).map((x) => ({ s: x.s, ok: x.ok === true ? true : x.ok === false ? false : null })),
    };
  }
  const cleanTickets = (list) => (Array.isArray(list) ? list : []).map(cleanTicket).filter(Boolean).sort((a, b) => a.at - b.at).slice(-MAX_TICKETS);

  function cleanTopic(t) {
    if (!isObj(t)) return undefined;
    return {
      chunks: cleanMap(t.chunks, stamp), checks: cleanMap(t.checks, cleanCheck), quiz: cleanQuiz(t.quiz),
      probs: cleanMap(t.probs, cleanProb), explain: cleanMap(t.explain, stamp),
    };
  }

  function sanitize(s) {
    if (!isObj(s) || !isObj(s.topics)) throw new Error('неверный формат прогресса');
    return {
      v: VERSION,
      topics: cleanMap(s.topics, cleanTopic),
      days: cleanMap(s.days, (n) => { const x = num(n, 0, 1e6); return x === null ? undefined : Math.round(x); }, DAY_RE),
      exam: cleanMap(s.exam, cleanExam, Q_RE),
      cards: cleanMap(s.cards, cleanCard, Q_RE),
      tickets: cleanTickets(s.tickets),
      created: stamp(s.created) || Date.now(),
    };
  }

  function storage() {
    try { return g.localStorage; } catch (e) { return null; }
  }

  function load() {
    const ls = storage();
    if (!ls) return blank();
    let raw = null;
    try {
      raw = ls.getItem(KEY);
      return raw ? sanitize(JSON.parse(raw)) : blank();
    } catch (e) {
      // Не стираем: кладём сломанную запись в резерв и начинаем с чистого листа.
      try { if (raw && !ls.getItem(BACKUP_KEY)) ls.setItem(BACKUP_KEY, raw); } catch (e2) { /* хранилище недоступно */ }
      console.warn('Прогресс не прочитан, копия сохранена в', BACKUP_KEY, e);
      return blank();
    }
  }

  let state = load();
  const listeners = [];

  function save() {
    const ls = storage();
    if (ls) {
      try { ls.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('Прогресс не сохранён', e); }
    }
    listeners.slice().forEach((fn) => fn(state));
  }

  // Возвращает функцию, которая снимает подписку.
  function onChange(fn) {
    listeners.push(fn);
    return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
  }

  // Открыто две вкладки: когда другая вкладка сохранила прогресс, перечитываем его,
  // иначе эта вкладка при следующем сохранении затёрла бы чужие результаты.
  g.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    state = load();
    listeners.forEach((fn) => fn(state));
  });

  function topic(id) {
    if (!state.topics[id]) state.topics[id] = { chunks: {}, checks: {}, quiz: null, probs: {}, explain: {} };
    return state.topics[id];
  }

  function peek(id) { return state.topics[id] || null; }

  function activity() {
    const d = dayKey();
    state.days[d] = (state.days[d] || 0) + 1;
  }

  // ---------- запись фактов ----------

  function readChunk(id, chunk) {
    const t = topic(id);
    if (t.chunks[chunk]) return;
    t.chunks[chunk] = Date.now();
    activity();
    save();
  }

  // Засчитываем только первую попытку: так «проверь себя» честнее.
  function answerCheck(id, check, ok) {
    const t = topic(id);
    if (t.checks[check]) return;
    t.checks[check] = { ok: !!ok, at: Date.now() };
    activity();
    save();
  }

  function grade(pct) {
    if (pct >= 90) return 5;
    if (pct >= 75) return 4;
    if (pct >= 50) return 3;
    return 2;
  }

  function quizResult(id, pct) {
    const t = topic(id);
    const q = t.quiz || { best: 0, attempts: 0 };
    q.attempts += 1;
    q.last = pct;
    q.lastAt = Date.now();
    if (pct > q.best) q.best = pct;
    t.quiz = q;
    activity();
    save();
    return grade(pct);
  }

  // Лучший результат: без показа решения лучше, чем с ним; меньше подсказок лучше.
  function better(a, b) {
    if (!a) return b;
    if (a.shown !== b.shown) return a.shown ? b : a;
    return (b.hints || 0) < (a.hints || 0) ? b : a;
  }

  function problemSolved(id, prob, result) {
    const t = topic(id);
    const r = { shown: !!result.shown, hints: result.hints || 0, kind: result.kind || 'calc', at: Date.now() };
    t.probs[prob] = better(t.probs[prob], r);
    activity();
    save();
  }

  function explainDone(id, eid) {
    const t = topic(id);
    if (t.explain[eid]) return;
    t.explain[eid] = Date.now();
    activity();
    save();
  }

  function setExam(n, st) {
    if (EXAM_STATES.indexOf(st) < 0 || !Q_RE.test(String(n))) return;
    state.exam[n] = { s: st, at: Date.now() };
    activity();
    save();
  }

  function clearExam(n) {
    if (!state.exam[n]) return;
    delete state.exam[n];
    save();
  }

  // ---------- повторение ----------
  // Вспомнил — вопрос вернётся через 2, 4, 7, потом 10 дней; забыл — завтра. Позже кануна экзамена не откладываем.
  const GAPS = [1, 2, 4, 7, 10];

  function dayAfter(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const k = dayKey(d), exam = g.COURSE && g.COURSE.exam;
    if (!exam) return k;
    const eve = new Date(exam + 'T12:00:00');
    eve.setDate(eve.getDate() - 1);
    const last = dayKey(eve), today = dayKey();
    return k > last && today < last ? last : k;
  }

  function review(n, ok) {
    if (!Q_RE.test(String(n))) return null;
    const at = Date.now(), old = state.cards[n];
    // Повторил раньше срока и вспомнил: срок и ступень не двигаем, иначе «знаю» набиралось бы за один вечер.
    if (ok && old && old.due > dayKey()) { activity(); save(); return old; }
    const b = ok ? Math.min(4, (state.cards[n] ? state.cards[n].b : 0) + 1) : 0;
    state.cards[n] = { b, due: dayAfter(GAPS[b]), at };
    const mark = examState(n);
    if (ok && b >= 2 && mark !== 'know') state.exam[n] = { s: 'know', at };       // вспомнил дважды подряд
    if (!ok && (mark === 'know' || !mark)) state.exam[n] = { s: 'repeat', at };
    activity();
    save();
    return state.cards[n];
  }

  // ---------- история билетов ----------

  function saveTicket(rec) {
    const t = cleanTicket(rec);
    if (!t) return;
    state.tickets = cleanTickets(state.tickets.filter((x) => x.at !== t.at).concat(t));
    save();
  }

  function examState(n) { return state.exam[n] ? state.exam[n].s : null; }

  function examCounts() {
    const out = { know: 0, repeat: 0, no: 0 };
    for (const e of Object.values(state.exam)) out[e.s]++;
    return out;
  }

  // ---------- выводы из фактов ----------

  function courseTopic(id) {
    const c = g.COURSE;
    if (!c) return null;
    for (const s of c.sections) for (const t of s.topics) if (t.id === id) return t;
    return null;
  }

  function isMastered(id) {
    const t = peek(id);
    const meta = courseTopic(id);
    if (!t || !meta || !meta.ready) return false;
    if (!t.quiz || t.quiz.best < PASS_PCT) return false;
    return (meta.required || []).every((p) => t.probs[p] && !t.probs[p].shown);
  }

  function topicXp(id) {
    const t = peek(id);
    if (!t) return 0;
    let xp = 0;
    for (const c of Object.values(t.checks)) if (c.ok) xp += XP.check;
    if (t.quiz) {
      const gr = grade(t.quiz.best);
      xp += gr === 5 ? XP.grade5 : gr === 4 ? XP.grade4 : gr === 3 ? XP.grade3 : 0;
    }
    for (const p of Object.values(t.probs)) {
      if (p.kind === 'qual') xp += XP.qual;
      else xp += p.shown ? XP.probShown : p.hints ? XP.probHint : XP.probClean;
    }
    xp += Object.keys(t.explain).length * XP.explain;
    if (isMastered(id)) xp += XP.mastered;
    return xp;
  }

  function totalXp() {
    return Object.keys(state.topics).reduce((sum, id) => sum + topicXp(id), 0);
  }

  function rank(xp = totalXp()) {
    let i = 0;
    while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
    const cur = RANKS[i];
    const next = RANKS[i + 1] || null;
    const progress = next ? (xp - cur.xp) / (next.xp - cur.xp) : 1;
    return { index: i, current: cur, next, progress, xp };
  }

  // Серия дней подряд: считаем от сегодня (или от вчера, если сегодня ещё не занимался).
  function streak() {
    const d = new Date();
    if (!state.days[dayKey(d)]) d.setDate(d.getDate() - 1);
    let n = 0;
    while (state.days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  function bestStreak() {
    const keys = Object.keys(state.days).sort();
    let best = 0, run = 0, prev = null;
    for (const k of keys) {
      const d = new Date(k + 'T12:00:00');
      if (prev && (d - prev) / 864e5 < 1.5) run++; else run = 1;
      best = Math.max(best, run);
      prev = d;
    }
    return best;
  }

  // Календарь занятий за weeks недель: массив недель по 7 дней (пн…вс).
  function heat(weeks = 18) {
    const end = new Date();
    const start = new Date(end);
    const shift = (end.getDay() + 6) % 7; // понедельник = 0
    start.setDate(end.getDate() - shift - (weeks - 1) * 7);
    const out = [];
    for (let w = 0; w < weeks; w++) {
      const col = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + w * 7 + i);
        const k = dayKey(d);
        col.push({ date: k, n: state.days[k] || 0, future: d > end });
      }
      out.push(col);
    }
    return out;
  }

  function sectionStats(section) {
    const ready = section.topics.filter((t) => t.ready);
    const mastered = ready.filter((t) => isMastered(t.id));
    const grades = ready.map((t) => (peek(t.id) && peek(t.id).quiz ? grade(peek(t.id).quiz.best) : 0));
    const avg = grades.length ? grades.reduce((a, b) => a + b, 0) / grades.length : 0;
    let medal = null;
    if (ready.length && ready.length === section.topics.length && mastered.length === ready.length) {
      medal = 'bronze';
      if (avg >= 4.5) medal = 'silver';
      const allClean = ready.every((t) => Object.values((peek(t.id) || {}).probs || {}).every((p) => !p.shown && !p.hints));
      if (grades.every((x) => x === 5) && allClean) medal = 'gold';
    }
    return { total: section.topics.length, ready: ready.length, mastered: mastered.length, avg, medal };
  }

  // ---------- перенос на другое устройство ----------

  function checksum(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return h.toString(36).slice(-4).padStart(4, '0');
  }

  function toBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  function fromBase64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function exportCode() {
    const body = toBase64(JSON.stringify(state));
    return `VM1-${body}-${checksum(body)}`;
  }

  function mergeTopic(a, b) {
    const out = JSON.parse(JSON.stringify(a || { chunks: {}, checks: {}, quiz: null, probs: {}, explain: {} }));
    Object.assign(out.chunks, Object.assign({}, b.chunks, out.chunks));
    Object.assign(out.checks, Object.assign({}, b.checks, out.checks));
    Object.assign(out.explain, Object.assign({}, b.explain, out.explain));
    for (const [k, p] of Object.entries(b.probs || {})) out.probs[k] = better(out.probs[k], p);
    if (b.quiz) {
      if (!out.quiz) out.quiz = b.quiz;
      else {
        out.quiz.best = Math.max(out.quiz.best, b.quiz.best);
        out.quiz.attempts = Math.max(out.quiz.attempts, b.quiz.attempts);
      }
    }
    return out;
  }

  // Код с другого устройства не заменяет, а дополняет текущий прогресс.
  // Пробелы и переносы строк (мессенджеры их добавляют) убираем перед проверкой.
  function importCode(code) {
    const clean = String(code).replace(/\s+/g, '');
    if (clean.length > MAX_CODE) throw new Error('Код слишком длинный: это не код прогресса.');
    const m = clean.match(/^VM1-([A-Za-z0-9+/=]+)-([0-9a-z]{4})$/);
    if (!m) throw new Error('Это не код прогресса. Код начинается с VM1-.');
    if (checksum(m[1]) !== m[2]) throw new Error('Код повреждён: скопируй его целиком ещё раз.');
    let other;
    try { other = sanitize(JSON.parse(fromBase64(m[1]))); } catch (e) { throw new Error('Код не читается: скопируй его целиком ещё раз.'); }
    // Сливаем в копию и подменяем состояние только целиком, чтобы сбой не оставил полу-слияние.
    const next = JSON.parse(JSON.stringify(state));
    for (const [id, t] of Object.entries(other.topics)) next.topics[id] = mergeTopic(next.topics[id], t);
    for (const [d, n] of Object.entries(other.days)) next.days[d] = Math.max(next.days[d] || 0, n);
    // Отметка вопроса: берём более свежую.
    for (const [q, e] of Object.entries(other.exam || {})) if (!next.exam[q] || e.at > next.exam[q].at) next.exam[q] = e;
    for (const [q, c] of Object.entries(other.cards)) if (!next.cards[q] || c.at > next.cards[q].at) next.cards[q] = c;
    next.tickets = cleanTickets(next.tickets.concat(other.tickets.filter((t) => !next.tickets.some((x) => x.at === t.at))));
    state = next;
    save();
  }

  function requestPersist() {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* не важно */ }
  }

  g.Progress = {
    XP, RANKS, PASS_PCT, dayKey, grade,
    readChunk, answerCheck, quizResult, problemSolved, explainDone,
    EXAM_STATES, setExam, clearExam, examState, examCounts, review, saveTicket,
    peek, isMastered, topicXp, totalXp, rank, streak, bestStreak, heat, sectionStats,
    exportCode, importCode, onChange, requestPersist,
    get state() { return state; },
  };
})(window);

/* ui.js */
// Общие элементы интерфейса: тема, код прогресса, счётчик «знаю» в шапке, карточка вопроса.
(function (g) {
  'use strict';
  const App = (g.App = g.App || {});

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // Создать элемент: h('div', {class: 'x'}, 'текст', child)
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }

  // Строка с формулами из функций задач набирается здесь, в браузере.
  const tx = (s) => (g.katex ? g.renderTex(s, g.katex) : s);

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const prefersReducedMotion = () => g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- оформление ----------

  function setTheme(id, persist = true) {
    document.documentElement.setAttribute('data-theme', id);
    if (persist) { try { localStorage.setItem('vyshmat.theme', id); } catch (e) { /* без сохранения */ } }
    document.dispatchEvent(new CustomEvent('themechange', { detail: id }));
  }

  function initThemeMenu() {
    const btn = $('[data-theme-open]');
    const menu = $('[data-theme-menu]');
    if (!btn || !menu) return;
    const markCurrent = () => {
      const cur = document.documentElement.getAttribute('data-theme');
      $$('[data-set-theme]', menu).forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-set-theme') === cur)));
    };
    const close = (refocus) => {
      if (menu.hidden) return;
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      if (refocus) btn.focus();
    };
    btn.setAttribute('aria-expanded', 'false');
    markCurrent();
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
      btn.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) { markCurrent(); const first = $('[data-set-theme]', menu); if (first) first.focus(); }
    });
    document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) close(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(menu.contains(document.activeElement)); });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-set-theme]');
      if (!b) return;
      setTheme(b.getAttribute('data-set-theme'));
      markCurrent();
      close(true);
      if (b.dataset.go) location.href = b.dataset.go;
    });
  }

  // ---------- код прогресса ----------

  function initCodeDialog() {
    const dlg = $('[data-code-dialog]');
    const open = $('[data-progress-code]');
    if (!dlg || !open || !g.Progress) return;
    const out = $('[data-code-out]', dlg);
    const inp = $('[data-code-in]', dlg);
    const msg = $('[data-code-msg]', dlg);
    open.addEventListener('click', () => {
      out.value = g.Progress.exportCode();
      msg.textContent = '';
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    });
    $('[data-code-copy]', dlg).addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(out.value); msg.textContent = 'Код скопирован.'; }
      catch (e) { out.select(); msg.textContent = 'Выдели код и скопируй его вручную (Ctrl+C).'; }
    });
    $('[data-code-import]', dlg).addEventListener('click', () => {
      try {
        g.Progress.importCode(inp.value);
        msg.textContent = 'Прогресс добавлен. Страница обновится.';
        setTimeout(() => location.reload(), 900);
      } catch (e) { msg.textContent = e.message; }
    });
  }

  // ---------- «знаю N из 58» в шапке ----------

  function updateKnowMini() {
    const el = $('[data-know-mini]');
    if (!el || !g.Progress) return;
    const c = g.Progress.examCounts();
    el.innerHTML = '';
    el.append(h('span', { class: 'km-num' }, `${c.know} из 58`), h('span', { class: 'km-label' }, ' знаю'));
  }

  // Дословные формулировки вопросов билета подставляются из COURSE.questions.
  function fillWording(root = document) {
    const Q = g.COURSE && g.COURSE.questions;
    if (!Q) return;
    $$('[data-wording]', root).forEach((el) => { const q = Q[el.getAttribute('data-wording')]; if (q) el.textContent = q.w; });
  }

  // ---------- карточка вопроса (для «проверь себя» и теста) ----------
  // q: {text, type:'one'|'many'|'num', options:[{t, ok, why}], value, tol, unit, why}
  // opts.instant — ответ сразу по нажатию (для «проверь себя»); иначе кнопка «Проверить».
  let qSeq = 0;
  function question(q, opts) {
    const o = opts || {};
    const type = q.type || 'one';
    const qid = `q-text-${++qSeq}`;
    const card = h('div', { class: 'qcard' + (o.className ? ' ' + o.className : '') });
    if (o.label) card.append(h('p', { class: 'q-label' }, o.label));
    card.append(h('div', { class: 'q-text', id: qid, html: q.text }));
    const feedback = h('div', { class: 'q-feedback', role: 'status', 'aria-live': 'polite', tabindex: '-1' });
    let done = false;
    const finish = (ok, parts) => {
      done = true;
      card.classList.add(ok ? 'is-right' : 'is-wrong');
      feedback.innerHTML = '';
      feedback.append(h('p', { class: 'q-verdict' }, ok ? 'Верно.' : 'Не совсем.'));
      parts.forEach((p) => feedback.append(p));
      if (o.onAnswer) o.onAnswer(ok);
      // Кнопка, на которой стоял фокус, стала неактивной: переносим фокус на разбор,
      // если onAnswer не перенёс его сам (в тесте он ставит фокус на «Следующий вопрос»).
      const a = document.activeElement;
      if (!a || a === document.body || a.disabled || a.hidden) feedback.focus({ preventScroll: true });
    };

    if (type === 'num') {
      const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-labelledby': qid });
      const check = h('button', { type: 'button', class: 'btn' }, 'Проверить');
      const go = () => {
        if (done) return;
        const val = g.F.parseAnswer(input.value);
        if (!isFinite(val)) { input.setAttribute('aria-invalid', 'true'); feedback.textContent = 'Введи одно число: целое, с запятой или дробью. Например, −3, 2,5 или 7/4.'; return; }
        input.removeAttribute('aria-invalid');
        const ok = g.F.close(val, q.value, q.tol || 0.02) || g.F.roundedOk(input.value, q.value);
        input.disabled = true; check.disabled = true;
        finish(ok, [h('div', { html: `Ответ: ${g.F.fmt(q.value)}${q.unit ? ' ' + q.unit : ''}. ${q.why}` })]);
      };
      check.addEventListener('click', go);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      card.append(h('div', { class: 'q-num' }, input, q.unit ? h('span', { class: 'q-unit' }, q.unit) : null, check));
      card.append(feedback);
      return card;
    }

    // Варианты — кнопки-переключатели (aria-pressed): один щелчок выбирает вариант.
    const list = h('ul', { class: 'q-opts', role: 'group', 'aria-labelledby': qid });
    const options = o.keepOrder ? q.options.map((x, i) => ({ ...x, i })) : shuffle(q.options.map((x, i) => ({ ...x, i })));
    const chosen = new Set();
    const buttons = options.map((opt) => {
      const b = h('button', { type: 'button', class: 'q-opt', 'aria-pressed': 'false', html: opt.t });
      b.addEventListener('click', () => {
        if (done) return;
        const was = chosen.has(opt.i);
        if (type === 'one') { chosen.clear(); buttons.forEach((x) => x.setAttribute('aria-pressed', 'false')); }
        if (was) { chosen.delete(opt.i); b.setAttribute('aria-pressed', 'false'); }
        else { chosen.add(opt.i); b.setAttribute('aria-pressed', 'true'); }
        if (o.instant && type === 'one') grade();
        else check.disabled = chosen.size === 0;
      });
      list.append(h('li', {}, b));
      return b;
    });

    function grade() {
      const right = new Set(q.options.map((x, i) => (x.ok ? i : -1)).filter((i) => i >= 0));
      const ok = chosen.size === right.size && [...chosen].every((i) => right.has(i));
      const parts = [];
      options.forEach((opt, k) => {
        const b = buttons[k];
        b.disabled = true;
        const picked = chosen.has(opt.i);
        // Верно или нет — не только цветом, но и словами (их видно и слышно).
        if (opt.ok) { b.classList.add('opt-right'); b.prepend(h('span', { class: 'opt-mark' }, picked ? 'Твой ответ, верно: ' : 'Верный ответ: ')); }
        if (picked && !opt.ok) { b.classList.add('opt-wrong'); b.prepend(h('span', { class: 'opt-mark' }, 'Твой ответ, неверно: ')); }
        // Объясняем выбранное и то, что нужно было выбрать.
        if (picked || opt.ok) parts.push(h('div', { class: 'q-why ' + (opt.ok ? 'why-right' : 'why-wrong') },
          h('span', { class: 'opt-mark' }, opt.ok ? 'Верно: ' : 'Неверно: '), h('span', { class: 'q-why-opt', html: opt.t }), h('span', { html: opt.why })));
      });
      check.hidden = true;
      finish(ok, parts);
    }

    const check = h('button', { type: 'button', class: 'btn', disabled: true }, 'Проверить');
    check.addEventListener('click', grade);
    card.append(list);
    if (!(o.instant && type === 'one')) card.append(check);
    if (type === 'many') card.insertBefore(h('p', { class: 'q-hint' }, 'Верных вариантов может быть несколько.'), list);
    card.append(feedback);
    return card;
  }

  App.ui = { $, $$, h, tx, shuffle, setTheme, question, updateKnowMini, fillWording, prefersReducedMotion };

  // Общая подготовка любой страницы.
  initThemeMenu();
  initCodeDialog();
  updateKnowMini();
  fillWording();
  if (g.Progress) {
    g.Progress.onChange(updateKnowMini);
    g.Progress.requestPersist();
  }
})(window);

/* checks.js */
// «Проверь себя»: короткие вопросы внутри теории. Ответ сразу, с объяснением.
(function (g) {
  'use strict';
  const App = g.App;

  App.renderChecks = function (topicId, checks) {
    const { $$, h, question } = App.ui;
    $$('[data-check]').forEach((slot) => {
      const cid = slot.getAttribute('data-check');
      const q = checks[cid];
      if (!q) return;
      const rec = g.Progress.peek(topicId);
      const prev = rec && rec.checks[cid];
      const card = question(q, {
        instant: true,
        label: 'Проверь себя',
        className: 'check',
        onAnswer: (ok) => g.Progress.answerCheck(topicId, cid, ok),
      });
      if (prev) {
        card.append(h('p', { class: 'q-prev' }, prev.ok
          ? 'Раньше ты уже ответил здесь верно с первого раза.'
          : 'В первый раз здесь была ошибка. Ответь ещё раз и прочитай объяснение.'));
      }
      slot.classList.add('check-slot');
      slot.append(card);
    });
  };
})(window);

/* quiz.js */
// Тест по теме: из банка вопросов каждый раз берутся случайные 10.
(function (g) {
  'use strict';
  const App = g.App;
  const SIZE = 10;

  App.renderQuiz = function (topicId, bank, root) {
    const { h, shuffle, question } = App.ui;
    const P = g.Progress;

    function bestLine() {
      const rec = P.peek(topicId);
      if (!rec || !rec.quiz) return 'Ты ещё не проходил этот тест.';
      return `Лучший результат: ${rec.quiz.best}% (оценка ${P.grade(rec.quiz.best)}), попыток: ${rec.quiz.attempts}.`;
    }

    function start() {
      root.innerHTML = '';
      root.append(
        h('div', { class: 'quiz-start' },
          h('p', {}, `В банке ${bank.length} вопросов, тебе попадутся случайные ${Math.min(SIZE, bank.length)}. Больше половины — на понимание: что изменится, какой график верный, где ошибка в рассуждении.`),
          h('ul', { class: 'grade-scale' },
            h('li', {}, h('b', {}, '5'), ' от 90%'),
            h('li', {}, h('b', {}, '4'), ' от 75%'),
            h('li', {}, h('b', {}, '3'), ' от 50%'),
            h('li', {}, h('b', {}, '2'), ' меньше 50%')),
          h('p', { class: 'quiz-best' }, bestLine()),
          h('p', {}, 'Тема считается освоенной, когда тест сдан на 4 или 5 и решены обязательные задачи.'),
          h('button', { type: 'button', class: 'btn-primary', onclick: run }, 'Начать тест')));
    }

    function run() {
      if (!bank.length) { root.textContent = 'Вопросы теста ещё не готовы.'; return; }
      const picked = shuffle(bank).slice(0, SIZE);
      const results = [];
      let i = 0;

      function show() {
        root.innerHTML = '';
        const q = picked[i];
        const bar = h('div', { class: 'quiz-progress', role: 'progressbar', 'aria-label': 'Пройдено вопросов', 'aria-valuemin': '0', 'aria-valuemax': String(picked.length), 'aria-valuenow': String(i) },
          h('span', { style: `width:${(i / picked.length) * 100}%` }));
        const next = h('button', { type: 'button', class: 'btn-primary', hidden: true }, i + 1 < picked.length ? 'Следующий вопрос' : 'Узнать оценку');
        const card = question(q, {
          label: `Вопрос ${i + 1} из ${picked.length}`,
          onAnswer: (ok) => {
            results.push({ q, ok });
            next.hidden = false;
            next.focus();
          },
        });
        next.addEventListener('click', () => { i++; if (i < picked.length) show(); else finish(); });
        root.append(bar, card, next);
        const first = card.querySelector('button, input');
        if (first) first.focus({ preventScroll: true });
      }

      function finish() {
        const right = results.filter((r) => r.ok).length;
        const pct = Math.round((right / results.length) * 100);
        const before = P.totalXp();
        const grade = P.quizResult(topicId, pct);
        const gained = P.totalXp() - before;
        root.innerHTML = '';
        const wrong = results.filter((r) => !r.ok);
        root.append(h('div', { class: 'quiz-result' },
          h('div', { class: `stamp stamp-${grade}`, 'aria-hidden': 'true' }, String(grade)),
          h('div', {},
            h('p', { class: 'qr-score', tabindex: '-1' }, `Оценка ${grade}: ${right} из ${results.length} верно, ${pct}%`),
            h('p', {}, gained > 0
              ? `+${gained} очков`
              : grade <= 2
                ? 'За оценку 2 очков нет. Разбери ошибки ниже и пройди тест снова: вопросы будут другие.'
                : 'Очки за этот тест уже были начислены раньше: засчитывается лучший результат.'),
            h('p', { class: 'quiz-best' }, bestLine()))));
        if (wrong.length) {
          root.append(h('h3', {}, 'Разбор ошибок'));
          const list = h('ol', { class: 'quiz-review' });
          wrong.forEach(({ q }) => {
            const right = (q.options || []).filter((o) => o.ok);
            list.append(h('li', {},
              h('div', { class: 'q-text', html: q.text }),
              q.type === 'num'
                ? h('div', { class: 'q-why why-right', html: `Ответ: ${g.F.fmt(q.value)} ${q.unit || ''}. ${q.why}` })
                : right.map((o) => h('div', { class: 'q-why why-right' }, h('span', { class: 'q-why-opt', html: o.t }), h('span', { html: o.why })))));
          });
          root.append(list);
        }
        root.append(h('button', { type: 'button', class: 'btn', onclick: run }, 'Пройти ещё раз с другими вопросами'));
        root.scrollIntoView({ behavior: App.ui.prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        root.querySelector('.qr-score').focus({ preventScroll: true });   // кнопка «Узнать оценку» исчезла
      }

      show();
    }

    start();
  };
})(window);

/* problems.js */
// Задачи: качественные (рассуждение) и расчётные (с проверкой числа, подсказками и новыми числами).
(function (g) {
  'use strict';
  const App = g.App;

  const KIND = { qual: 'Качественная', calc: 'Расчётная', combo: 'Комбинированная', estimate: 'Оценка по жизни' };

  function noteKey(topicId, id) { return `vyshmat.note.${topicId}.${id}`; }
  function loadNote(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function saveNote(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* не важно */ } }

  // Поле «твой ответ» + сравнение с образцом. Используется в качественных задачах и «Объясни сам».
  App.selfCheck = function ({ topicId, id, model, points, onAccept, acceptLabel, labelledBy }) {
    const { h } = App.ui;
    const box = h('div', { class: 'selfcheck' });
    // Поле подписано заголовком своей задачи, чтобы диктор не читал везде одинаковое «Твой ответ».
    const area = h('textarea', { rows: '4', placeholder: 'Напиши ответ своими словами. Он сохранится только у тебя в браузере.',
      'aria-labelledby': labelledBy || null, 'aria-label': labelledBy ? null : 'Твой ответ' });
    area.value = loadNote(noteKey(topicId, id));
    area.addEventListener('input', () => saveNote(noteKey(topicId, id), area.value));
    const reveal = h('button', { type: 'button', class: 'btn' }, 'Сравнить с образцом');
    const out = h('div', { class: 'sc-model', hidden: true });
    reveal.addEventListener('click', () => {
      out.hidden = false;
      reveal.hidden = true;
      out.innerHTML = '';
      const title = h('h4', { tabindex: '-1' }, 'Образцовый ответ');
      out.append(title, h('div', { html: model }));
      out.append(h('p', { class: 'sc-points-title' }, 'Отметь, что из этого есть в твоём ответе:'));
      const list = h('ul', { class: 'sc-points' });
      const boxes = points.map((p) => {
        const cb = h('input', { type: 'checkbox' });
        list.append(h('li', {}, h('label', {}, cb, h('span', { html: p }))));
        return cb;
      });
      const accept = h('button', { type: 'button', class: 'btn-primary', disabled: true }, acceptLabel || 'Засчитать');
      const msg = h('p', { class: 'sc-msg', role: 'status' });
      const sync = () => {
        const n = boxes.filter((b) => b.checked).length;
        accept.disabled = n < Math.ceil(points.length * 0.75);
        msg.textContent = accept.disabled ? `Чтобы засчитать, нужно хотя бы ${Math.ceil(points.length * 0.75)} из ${points.length} мыслей. Допиши ответ и отметь снова.` : '';
      };
      boxes.forEach((b) => b.addEventListener('change', sync));
      sync();
      accept.addEventListener('click', () => { onAccept(); accept.disabled = true; accept.textContent = 'Засчитано'; msg.textContent = ''; });
      out.append(list, msg, accept);
      title.focus();   // кнопка «Сравнить» спряталась — фокус переходит к образцу
    });
    box.append(area, reveal, out);
    return box;
  };

  function header(p, i, topicId) {
    const { h } = App.ui;
    const rec = g.Progress.peek(topicId);
    const done = rec && rec.probs[p.id];
    const level = '●'.repeat(p.level || 1) + '○'.repeat(3 - (p.level || 1));
    return h('header', { class: 'prob-head' },
      h('h3', { id: `p-${topicId}-${p.id}-title` }, `Задача ${i + 1}. ${p.title}`),
      h('p', { class: 'prob-tags' },
        h('span', { class: 'tag' }, KIND[p.kind] || 'Задача'),
        h('span', { class: 'tag level', title: 'Сложность', role: 'img', 'aria-label': `Сложность ${p.level || 1} из 3` }, level),
        h('span', { class: 'tag' }, p.required === false ? 'по желанию' : 'обязательная'),
        h('span', { class: 'tag tag-done', 'data-prob-done': '', hidden: !done }, done && done.shown ? 'разобрана с решением' : 'решена')));
  }

  function qualCard(topicId, p, i) {
    const { h, tx } = App.ui;
    const card = h('article', { class: 'prob prob-qual', id: `p-${p.id}` });
    card.append(header(p, i, topicId));
    card.append(h('div', { class: 'prob-text', html: tx(p.text) }));
    if (p.figure) card.append(h('div', { class: 'prob-fig', html: p.figure }));
    card.append(App.selfCheck({
      topicId, id: p.id, model: p.answer, points: p.points, labelledBy: `p-${topicId}-${p.id}-title`,
      acceptLabel: 'Засчитать: я рассуждал так же',
      onAccept: () => { g.Progress.problemSolved(topicId, p.id, { kind: 'qual' }); markDone(card, false); },
    }));
    return card;
  }

  function markDone(card, shown) {
    const tag = card.querySelector('[data-prob-done]');
    if (tag) { tag.hidden = false; tag.textContent = shown ? 'разобрана с решением' : 'решена'; }
    card.classList.add('is-solved');
  }

  function calcCard(topicId, p, i, fresh, onDone) {
    const { h, tx } = App.ui;
    const card = h('article', { class: `prob prob-${p.kind}`, id: `p-${p.id}` });
    card.append(header(p, i, topicId));
    const body = h('div', { class: 'prob-body' });
    card.append(body);
    const pick = (x, params) => (typeof x === 'function' ? x(params) : x);

    function render(params) {
      let hints = 0;
      let shown = false;
      let solved = false;
      const r = p.solve(params);
      body.innerHTML = '';
      body.append(h('div', { class: 'prob-text', html: tx(pick(p.text, params)) }));
      if (p.figure) body.append(h('div', { class: 'prob-fig', html: tx(pick(p.figure, params)) }));
      const given = h('ul', {}, (pick(p.given, params) || []).map((x) => h('li', { html: tx(x) })));
      const find = h('ul', {}, (pick(p.find, params) || []).map((x) => h('li', { html: tx(x) })));
      body.append(h('div', { class: 'given-find' },
        h('div', { class: 'gf-given' }, h('h4', {}, 'Дано'), given),
        h('div', { class: 'gf-find' }, h('h4', {}, 'Найти'), find)));

      const inputs = r.answers.map((a, k) => {
        const inp = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', id: `in-${topicId}-${p.id}-${k}` });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
        return { a, inp, row: h('div', { class: 'ans-row' }, h('label', { for: `in-${topicId}-${p.id}-${k}`, html: tx(a.label || 'Ответ') }), inp, h('span', { class: 'ans-unit' }, a.unit || '')) };
      });
      body.append(h('div', { class: 'answers' }, inputs.map((x) => x.row)));

      const msg = h('p', { class: 'prob-msg', role: 'status', 'aria-live': 'polite' });
      const hintBox = h('ol', { class: 'hints', 'aria-live': 'polite' });
      const sol = h('div', { class: 'solution', hidden: true });
      const bCheck = h('button', { type: 'button', class: 'btn-primary' }, 'Проверить');
      const bHint = h('button', { type: 'button', class: 'btn' }, `Подсказка (0 из ${p.hints.length})`);
      const bShow = h('button', { type: 'button', class: 'btn btn-quiet' }, 'Показать решение');
      const bNew = h('button', { type: 'button', class: 'btn btn-quiet' }, 'Новые числа');

      function showSolution(title) {
        sol.hidden = false;
        sol.innerHTML = '';
        const head = h('h4', { tabindex: '-1' }, title);
        sol.append(head);
        sol.append(h('ol', { class: 'steps' }, (r.steps || []).map((s) => h('li', { html: tx(s) }))));
        if (r.checks && r.checks.length) {
          sol.append(h('h4', {}, 'Проверка ответа'));
          sol.append(h('ul', { class: 'answer-checks' }, r.checks.map((s) => h('li', { html: tx(s) }))));
        }
        head.focus();   // кнопка, на которой был фокус, спряталась — переходим к решению
      }

      function check() {
        if (solved) return;
        let allOk = true;
        let rounded = false;
        const empty = [];
        const wrong = [];
        inputs.forEach(({ a, inp }, k) => {
          const v = g.F.parseAnswer(inp.value);
          if (!isFinite(v)) { empty.push(k + 1); allOk = false; inp.classList.remove('ok', 'bad'); inp.setAttribute('aria-invalid', 'true'); return; }
          const exactOk = g.F.close(v, a.value, p.tol || 0.02);
          const ok = exactOk || g.F.roundedOk(inp.value, a.value);
          if (ok && !exactOk) rounded = true;
          inp.classList.toggle('ok', ok);
          inp.classList.toggle('bad', !ok);
          if (ok) inp.removeAttribute('aria-invalid'); else { inp.setAttribute('aria-invalid', 'true'); wrong.push(k + 1); allOk = false; }
        });
        // Если полей несколько, говорим, в каком именно беда (по порядку сверху).
        const which = (list) => (inputs.length > 1 ? ` (${list.length > 1 ? 'поля' : 'поле'} ${list.join(', ')})` : '');
        if (empty.length) { msg.textContent = `Впиши одно число${which(empty)}. Можно целое, с запятой или дробью: −3, 2,5 или 7/4.`; return; }
        if (!allOk) {
          msg.textContent = hints < p.hints.length
            ? `Пока не сходится${which(wrong)}. Проверь знаки и вычисления, а если застрял, возьми подсказку.`
            : `Пока не сходится${which(wrong)}. Подсказки кончились: сверься с решением.`;
          return;
        }
        solved = true;
        inputs.forEach(({ inp }) => { inp.disabled = true; });
        msg.textContent = shown ? 'Верно. Решение ты уже видел, поэтому очков меньше.' : hints ? `Верно, с подсказками: ${hints}.` : 'Верно и без подсказок.';
        if (rounded) msg.textContent += ' Округлённое число засчитано, но на экзамене пиши точную дробь: она есть в решении.';
        g.Progress.problemSolved(topicId, p.id, { hints, shown, kind: p.kind });
        markDone(card, shown);
        showSolution('Полное решение, сверь ход мысли');
        if (onDone && !shown) onDone(true);
        bCheck.disabled = true; bHint.disabled = true; bShow.hidden = true;
      }

      bCheck.addEventListener('click', check);
      bHint.addEventListener('click', () => {
        if (hints >= p.hints.length) return;
        hintBox.append(h('li', { html: tx(pick(p.hints[hints], params)) }));
        hints++;
        bHint.textContent = `Подсказка (${hints} из ${p.hints.length})`;
        if (hints >= p.hints.length) bHint.disabled = true;
      });
      bShow.addEventListener('click', () => {
        shown = true;
        if (onDone) onDone(false);
        showSolution('Решение');
        bShow.hidden = true;
        msg.textContent = 'Разбери решение, потом нажми «Новые числа» и реши такую же задачу сам: тогда она засчитается полностью.';
      });
      bNew.addEventListener('click', () => {
        render(g.F.params(p, true));
        const first = body.querySelector('input');   // старая кнопка исчезла — фокус на первое поле
        if (first) first.focus();
      });

      body.append(h('div', { class: 'prob-actions' }, bCheck, bHint, bShow, bNew), msg, hintBox, sol);
    }

    render(g.F.params(p, !!fresh));
    const rec = g.Progress.peek(topicId);
    if (rec && rec.probs[p.id]) card.classList.add('is-solved');
    return card;
  }

  // Одна карточка задачи (её же берёт тренажёр билета). Новые числа сразу — опция fresh.
  App.problemCard = function (topicId, p, i, fresh, onDone) {
    return p.kind === 'qual' ? qualCard(topicId, p, i) : calcCard(topicId, p, i, fresh, onDone);
  };

  App.renderProblems = function (topicId, problems, root) {
    root.innerHTML = '';
    root.append(App.ui.h('p', { class: 'prob-intro' }, 'Задачи идут от простой к трудной. Подсказки открываются по одной: первая подсказывает идею, следующие ближе к формулам. Кнопка «Новые числа» даёт ту же задачу с другими данными. В ответ можно писать дробь: −3/4.'));
    problems.forEach((p, i) => root.append(App.problemCard(topicId, p, i)));
  };
})(window);

/* explain.js */
// «Объясни сам»: ответ своими словами и сверка с образцом.
(function (g) {
  'use strict';
  const App = g.App;

  App.renderExplain = function (topicId, items, root) {
    const { h } = App.ui;
    root.innerHTML = '';
    root.append(h('p', {}, 'Если можешь объяснить другу своими словами, значит понял. Напиши ответ, потом сравни с образцом и честно отметь, какие мысли у тебя есть.'));
    items.forEach((e, i) => {
      const rec = g.Progress.peek(topicId);
      const done = rec && rec.explain[e.id];
      const card = h('article', { class: 'explain-card' + (done ? ' is-solved' : '') },
        h('h3', { id: `ex-${e.id}`, html: `${i + 1}. ${e.q}` }));
      card.append(App.selfCheck({
        topicId, id: e.id, model: e.model, points: e.points, labelledBy: `ex-${e.id}`,
        onAccept: () => { g.Progress.explainDone(topicId, e.id); card.classList.add('is-solved'); },
      }));
      root.append(card);
    });
  };
})(window);

/* exam.js */
// Отметки вопросов билета: «знаю», «повторить», «не знаю». Кнопки ставятся под каждым ответом
// на странице темы, в списке билетов и в тренажёре.
(function (g) {
  'use strict';
  const App = g.App;

  const LABELS = { know: 'Знаю', repeat: 'Повторить', no: 'Не знаю' };
  const SAID = { know: 'знаю', repeat: 'нужно повторить', no: 'не знаю' };

  // Три кнопки-переключателя. Повторное нажатие на выбранную снимает отметку.
  App.statusButtons = function (n, opts) {
    const { h } = App.ui;
    const o = opts || {};
    const P = g.Progress;
    const box = h('div', { class: 'qs-buttons', role: 'group', 'aria-label': `Отметка вопроса ${n}` });
    const buttons = P.EXAM_STATES.map((st) => {
      const b = h('button', { type: 'button', class: `qs-btn qs-${st}`, 'data-st': st, 'aria-pressed': 'false' }, LABELS[st]);
      b.addEventListener('click', () => {
        // rate — оценка за этот ответ (тренажёр): старую отметку не показываем и повторным нажатием не снимаем
        if (o.rate) { P.setExam(n, st); rated = st; } else if (P.examState(n) === st) P.clearExam(n); else P.setExam(n, st);
        sync();
        if (o.onChange) o.onChange(o.rate ? st : P.examState(n));
      });
      box.append(b);
      return b;
    });
    let off = null, rated = null;
    function sync() {
      // кнопки убрали со страницы (тренажёр вытянул другой билет) — отписываемся
      if (off && !box.isConnected) { off(); off = null; return; }
      const cur = o.rate ? rated : P.examState(n);
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-st') === cur)));
    }
    sync();
    off = P.onChange(sync);
    return box;
  };

  App.examSaid = (st) => (st ? SAID[st] : 'без отметки');

  // Под каждым разобранным вопросом на странице темы: «Как ты знаешь этот вопрос?»
  App.initExamBlocks = function () {
    const { $$, h } = App.ui;
    $$('.exam-q[data-q]').forEach((sec) => {
      const n = Number(sec.getAttribute('data-q'));
      const end = sec.querySelector('.chunk-end');
      const box = h('div', { class: 'q-status' },
        h('p', { class: 'q-status-title' }, `Как ты знаешь вопрос ${n}? Отвечай честно: от этого зависит, что даст тренажёр.`),
        App.statusButtons(n));
      if (end) sec.insertBefore(box, end); else sec.append(box);
    });
  };
})(window);

/* topic.js */
// Страница темы: оглавление, учёт прочитанного, анимации, тест, задачи, статус освоения.
(function (g) {
  'use strict';
  const App = g.App;
  g.DEMOS = g.DEMOS || {};

  const BLOCK_TITLES = { video: 'Ролик', formulas: 'Шпаргалка', explain: 'Объясни сам', quiz: 'Тест', problems: 'Задачи' };

  function buildToc(topicId) {
    const { $, $$, h } = App.ui;
    const toc = $('[data-toc]');
    const list = h('ol', { class: 'toc-list' });
    const chunks = $$('.theory > .chunk');
    chunks.forEach((c) => {
      const title = c.querySelector('h2');
      const badge = title && title.querySelector('.q-badge');
      // У вопроса билета в оглавлении номер вопроса: «Вопрос 2. Определители…».
      const text = !title ? c.id : badge ? `${badge.textContent}. ${title.textContent.slice(badge.textContent.length).trim()}` : title.textContent;
      list.append(h('li', { 'data-toc-for': c.id, class: badge ? 'toc-q' : null }, h('a', { href: `#${c.id}` }, text)));
    });
    const extra = h('ul', { class: 'toc-extra' });
    $$('.theory > .block').forEach((b) => {
      const key = b.getAttribute('data-block');
      extra.append(h('li', { 'data-toc-for': b.id }, h('a', { href: `#${b.id}` }, BLOCK_TITLES[key] || key)));
    });
    toc.append(h('p', { class: 'toc-title' }, 'Теория'), list, extra);

    // Подсветка раздела, который сейчас на экране.
    if ('IntersectionObserver' in g) {
      const items = $$('[data-toc-for]', toc);
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          items.forEach((it) => {
            const here = it.getAttribute('data-toc-for') === e.target.id;
            it.classList.toggle('is-here', here);
            const a = it.querySelector('a');
            if (here) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
          });
        });
      }, { rootMargin: '-35% 0px -60% 0px' });
      [...chunks, ...$$('.theory > .block')].forEach((el) => io.observe(el));
    }
    return chunks;
  }

  // Кусок теории считается прочитанным, когда дочитан до конца и пробыл на экране хотя бы 20 секунд.
  function trackReading(topicId, chunks) {
    const MIN_MS = 20000;
    const seen = {};
    if (!('IntersectionObserver' in g)) return;
    const startIo = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting && !seen[e.target.id]) seen[e.target.id] = Date.now(); });
    }, { threshold: 0.15 });
    const endVisible = {}, timers = {};
    function tryRead(chunk, end) {
      const t0 = seen[chunk.id];
      if (!t0) return;
      const left = MIN_MS - (Date.now() - t0);
      if (left <= 0) { g.Progress.readChunk(topicId, chunk.id); endIo.unobserve(end); return; }
      clearTimeout(timers[chunk.id]);
      timers[chunk.id] = setTimeout(() => { if (endVisible[chunk.id]) tryRead(chunk, end); }, left + 50);
    }
    const endIo = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const chunk = e.target.parentElement;
        endVisible[chunk.id] = e.isIntersecting;
        if (e.isIntersecting) tryRead(chunk, e.target);
      });
    }, { threshold: 1 });
    chunks.forEach((c) => {
      startIo.observe(c);
      const end = document.createElement('span');
      end.className = 'chunk-end';
      end.setAttribute('aria-hidden', 'true');
      c.append(end);
      endIo.observe(end);
    });
  }

  function initDemos() {
    App.ui.$$('[data-demo]').forEach((el) => {
      const name = el.getAttribute('data-demo');
      const fn = g.DEMOS[name];
      let opts = {};
      try { opts = JSON.parse(el.getAttribute('data-opts') || '{}'); } catch (e) { console.error('Неверные data-opts у анимации', name, e); }
      if (!fn) { el.textContent = 'Анимация не загрузилась.'; console.error('Нет анимации', name); return; }
      try { fn(el, opts); } catch (e) { el.textContent = 'Анимация не запустилась.'; console.error(name, e); }
    });
  }

  // Кнопка «Пауза» под роликом. Ролик живёт в iframe, поэтому говорим с ним сообщениями
  // (так работает и с сервера, и при открытии файла двойным щелчком).
  function initVideoToggle() {
    const { $ } = App.ui;
    const btn = $('[data-video-toggle]');
    const frame = $('[data-video-frame]');
    if (!btn || !frame) return;
    const show = (paused) => {
      btn.hidden = false;
      btn.textContent = paused ? 'Смотреть' : 'Пауза';
      btn.setAttribute('aria-pressed', String(!!paused));
    };
    g.addEventListener('message', (e) => {
      const d = e.data;
      if (e.source === frame.contentWindow && d && d.vyshmat === 'video-state') show(d.paused);
    });
    btn.addEventListener('click', () => {
      if (frame.contentWindow) frame.contentWindow.postMessage({ vyshmat: 'video', cmd: 'toggle' }, '*');
    });
  }

  function renderStatus(topicId, chunks) {
    const { $, h } = App.ui;
    const P = g.Progress;
    const box = $('[data-topic-status]');
    const meta = (g.COURSE.sections.flatMap((s) => s.topics).find((t) => t.id === topicId)) || {};
    const rec = P.peek(topicId) || { chunks: {}, checks: {}, probs: {}, explain: {} };
    const T = g.TOPIC;
    const read = chunks.filter((c) => rec.chunks[c.id]).length;
    const checksTotal = Object.keys(T.checks || {}).length;
    const checksOk = Object.values(rec.checks).filter((c) => c.ok).length;
    const req = meta.required || [];
    const reqDone = req.filter((p) => rec.probs[p] && !rec.probs[p].shown).length;
    const quiz = rec.quiz;
    const mastered = P.isMastered(topicId);

    box.innerHTML = '';
    box.append(h('p', { class: 'ts-title' }, mastered ? 'Тема освоена' : 'До освоения темы'));
    const row = (label, value, ok) => h('li', { class: ok ? 'ok' : '' }, h('span', {}, label), h('b', {}, value));
    box.append(h('ul', { class: 'ts-list' },
      row('Теория прочитана', `${read} из ${chunks.length}`, read === chunks.length),
      row('Проверь себя', `${checksOk} из ${checksTotal}`, checksOk === checksTotal),
      row('Тест', quiz ? `${quiz.best}%, оценка ${P.grade(quiz.best)}` : 'не сдан', quiz && quiz.best >= P.PASS_PCT),
      row('Обязательные задачи', `${reqDone} из ${req.length}`, reqDone === req.length)));
    box.append(h('p', { class: 'ts-xp' }, `Очки за тему: ${P.topicXp(topicId)}`));
    App.ui.$$('[data-toc-for]').forEach((li) => li.classList.toggle('is-read', !!rec.chunks[li.getAttribute('data-toc-for')]));
  }

  App.initTopic = function (topicId) {
    const { $ } = App.ui;
    const T = g.TOPIC;
    if (!T) { console.error('Нет данных темы', topicId); return; }
    const chunks = buildToc(topicId);
    trackReading(topicId, chunks);
    App.initExamBlocks();
    App.renderChecks(topicId, T.checks || {});
    initDemos();
    initVideoToggle();
    App.renderExplain(topicId, T.explain || [], $('[data-explain]'));
    App.renderQuiz(topicId, T.quiz || [], $('[data-quiz]'));
    App.renderProblems(topicId, T.problems || [], $('[data-problems]'));
    renderStatus(topicId, chunks);
    g.Progress.onChange(() => renderStatus(topicId, chunks));
    // Ссылка из поиска может вести к задаче, которая появилась только сейчас: докручиваем до неё.
    const goal = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (goal) requestAnimationFrame(() => goal.scrollIntoView({ behavior: 'instant', block: 'start' }));
  };
})(window);

/* bilety.js */
// Страница «58 вопросов»: отметки и фильтр.
(function (g) {
  'use strict';
  const App = g.App;

  App.initBilety = function () {
    const { $, $$ } = App.ui;
    const P = g.Progress;
    let filter = 'all';

    $$('[data-status-for]').forEach((slot) => {
      const n = Number(slot.getAttribute('data-status-for'));
      slot.append(App.statusButtons(n, { onChange: () => apply(false) }));
    });

    function apply(refilter = true) {
      let shown = 0;
      $$('[data-bq]').forEach((li) => {
        if (refilter) {
          const st = P.examState(li.getAttribute('data-bq'));
          li.hidden = !(filter === 'all' || (filter === 'none' ? !st : st === filter));
        }
        if (!li.hidden) shown++;
      });
      $$('.bq-sec').forEach((sec) => { sec.hidden = !sec.querySelector('[data-bq]:not([hidden])'); });
      const c = P.examCounts();
      $('[data-bq-summary]').textContent = `Знаю ${c.know}, повторить ${c.repeat}, не знаю ${c.no}, без отметки ${58 - c.know - c.repeat - c.no}.` + (filter === 'all' ? '' : ` Показано: ${shown}.`);
    }

    $$('[data-bq-filter] button').forEach((b) => b.addEventListener('click', () => {
      filter = b.getAttribute('data-f');
      $$('[data-bq-filter] button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      apply();
    }));
    apply();
  };
})(window);

/* trainer.js */
// Тренажёр билета: два теоретических вопроса из разных разделов и три задачи.
(function (g) {
  'use strict';
  const App = g.App;

  // Насколько чаще выпадает вопрос в зависимости от отметки (если включено «чаще слабые»).
  const WEIGHT = { no: 4, repeat: 3, none: 2, know: 1 };

  function weightedPick(items, weightOf) {
    const total = items.reduce((s, x) => s + weightOf(x), 0);
    let r = Math.random() * total;
    for (const x of items) { r -= weightOf(x); if (r <= 0) return x; }
    return items[items.length - 1];
  }

  // Два вопроса; если можно — из разных разделов.
  function drawQuestions(weak) {
    const P = g.Progress;
    const Q = g.COURSE.questions;
    const ready = Object.keys(Q).filter((n) => Q[n].ready && g.EXAM_PLANS[n]).map(Number);
    if (ready.length < 2) return null;
    const w = (n) => (weak ? WEIGHT[P.examState(n) || 'none'] : 1);
    const first = weightedPick(ready, w);
    const others = ready.filter((n) => n !== first);
    const otherSection = others.filter((n) => Q[n].section !== Q[first].section);
    const second = weightedPick(otherSection.length ? otherSection : others, w);
    return [first, second].sort((a, b) => a - b);
  }

  // Три задачи, по возможности из трёх разных разделов.
  function drawTasks() {
    const pool = App.ui.shuffle(g.TASKS || []);
    const out = [];
    const used = new Set();
    for (const t of pool) { if (!used.has(t.section)) { out.push(t); used.add(t.section); } if (out.length === 3) return out; }
    for (const t of pool) { if (!out.includes(t)) out.push(t); if (out.length === 3) break; }
    return out;
  }

  function questionCard(n, idx, onRate) {
    const { h } = App.ui;
    const Q = g.COURSE.questions[n];
    const plan = g.EXAM_PLANS[n];
    const card = h('article', { class: 'tq' },
      h('p', { class: 'tq-label' }, `Теоретический вопрос ${idx + 1}`),
      h('h3', {}, h('span', { class: 'q-badge' }, `Вопрос ${n}`), Q.w));
    const out = h('div', { class: 'tq-plan', hidden: true });
    const reveal = h('button', { type: 'button', class: 'btn' }, 'Показать план ответа');
    reveal.addEventListener('click', () => {
      out.hidden = false;
      reveal.hidden = true;
      out.innerHTML = '';
      const head = h('h4', { tabindex: '-1' }, 'План ответа');
      out.append(head, h('div', { class: 'tq-plan-body', html: plan.plan }),
        h('p', {}, h('a', { href: `t-${Q.topic}.html#q${n}`, target: '_blank', rel: 'noopener' }, 'Полный ответ с выводом'), ' откроется в новой вкладке.'),
        h('p', { class: 'tq-rate' }, 'Как ты ответил?'),
        App.statusButtons(n, { rate: true, onChange: onRate }));
      head.focus();
    });
    card.append(h('p', { class: 'tq-hint' }, 'Напиши на листке определение, формулировку и вывод. Потом сверься с планом.'), reveal, out);
    return card;
  }

  // ---------- прошлые билеты ----------

  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const when = (at) => { const d = new Date(at); return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const minutes = (sec) => (sec < 60 ? 'меньше минуты' : `${Math.round(sec / 60)} мин`);

  // Сколько ответов и задач удалось по каждому разделу.
  function bySection(tickets) {
    const out = {};
    const add = (id, ok) => { const s = (out[id] = out[id] || { ok: 0, all: 0 }); s.all++; if (ok) s.ok++; };
    tickets.forEach((t) => {
      Object.entries(t.q).forEach(([n, m]) => { if (m) add(g.COURSE.questions[n].section, m === 'know'); });
      t.t.forEach((x) => { if (x.ok !== null) add(x.s, x.ok); });
    });
    return g.COURSE.sections.filter((s) => out[s.id]).map((s) => ({ s, ...out[s.id] })).sort((a, b) => a.ok / a.all - b.ok / b.all || b.all - a.all);
  }

  function renderHistory(box) {
    const { h } = App.ui;
    const list = g.Progress.state.tickets.slice().reverse();
    box.hidden = !list.length;
    box.innerHTML = '';
    if (!list.length) return;
    const secs = bySection(list), worst = secs[0];
    box.append(h('h2', {}, 'Прошлые билеты'));
    if (secs.length) {
      box.append(h('p', { class: 'th-say' }, worst.ok === worst.all ? 'Пока все ответы и задачи удались.'
        : ['Слабее всего идёт раздел «', h('a', { href: `index.html#sec-${worst.s.id}` }, worst.s.title), `»: удалось ${worst.ok} из ${worst.all}.`]));
      box.append(h('ul', { class: 'th-secs' }, secs.map(({ s, ok, all }) => h('li', {}, h('span', {}, s.title), h('i', { class: 'th-bar', style: `--p:${ok / all}`, 'aria-hidden': 'true' }), h('b', {}, `${ok} из ${all}`)))));
    }
    box.append(h('ol', { class: 'th-list' }, list.map((t) => {
      const solved = t.t.filter((x) => x.ok).length;
      return h('li', {}, h('p', { class: 'th-when' }, `${when(t.at)}, ${minutes(t.sec)}`),
        h('ul', {}, Object.entries(t.q).map(([n, m]) => { const q = g.COURSE.questions[n]; return h('li', { class: m ? `is-${m}` : '' }, h('a', { href: `t-${q.topic}.html#q${n}` }, `${n}. ${q.w}`), ` ${App.examSaid(m)}`); })),
        h('p', { class: 'th-tasks' }, `Задачи: ${solved} из ${t.t.length} без подсмотренного решения.`));
    })));
  }

  App.initTrainer = function () {
    const { $, h } = App.ui;
    const ticket = $('[data-ticket]');
    const msg = $('[data-tr-msg]');
    let timer = 0;
    const history = $('[data-history]');
    renderHistory(history);
    g.Progress.onChange(() => renderHistory(history));

    function draw() {
      const qs = drawQuestions($('[data-tr-weak]').checked);
      if (!qs) { msg.textContent = 'Пока готово меньше двух вопросов. Тренажёр заработает, когда ответы появятся.'; return; }
      msg.textContent = '';
      clearInterval(timer);
      ticket.hidden = false;
      ticket.innerHTML = '';
      const t0 = Date.now();
      // В историю билет попадает после первой оценки: просто открытый и брошенный там не нужен.
      const tasks = drawTasks();
      const rec = { at: t0, sec: 0, q: Object.fromEntries(qs.map((n) => [n, ''])), t: tasks.map((t) => ({ s: t.section, ok: null })) };
      const keep = () => { rec.sec = Math.floor((Date.now() - t0) / 1000); g.Progress.saveTicket(rec); if (Object.values(rec.q).every(Boolean) && rec.t.every((x) => x.ok !== null)) finish(); };
      const finish = () => {
        clearInterval(timer);
        done.hidden = false;
        done.textContent = `Билет разобран ${rec.sec < 60 ? 'меньше чем за минуту' : `за ${minutes(rec.sec)}`}: вопросов «знаю» ${Object.values(rec.q).filter((m) => m === 'know').length} из 2, задач ${rec.t.filter((x) => x.ok).length} из ${rec.t.length}. Он уже в списке прошлых билетов.`;
      };
      const done = h('p', { class: 'tk-done', role: 'status', hidden: true });
      const clock = h('span', { class: 'tk-time', 'aria-live': 'off' }, '0:00');
      timer = setInterval(() => {
        const s = Math.floor((Date.now() - t0) / 1000);
        clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      }, 1000);
      const head = h('header', { class: 'tk-head' },
        h('h2', { tabindex: '-1' }, 'Билет'),
        h('p', { class: 'tk-meta' }, 'Прошло ', clock),
        h('button', { type: 'button', class: 'btn btn-quiet', onclick: draw }, 'Вытянуть другой'));
      ticket.append(head);
      const theory = h('section', { class: 'tk-part' }, h('h3', { class: 'tk-part-h' }, 'Теория'));
      qs.forEach((n, i) => theory.append(questionCard(n, i, (m) => { rec.q[n] = m; keep(); })));
      ticket.append(theory);

      const practice = h('section', { class: 'tk-part' }, h('h3', { class: 'tk-part-h' }, 'Задачи'));
      if (!tasks.length) practice.append(h('p', { class: 'muted' }, 'Задачи появятся вместе с темами.'));
      tasks.forEach((t, i) => {
        const sec = g.COURSE.sections.find((s) => s.id === t.section);
        practice.append(h('p', { class: 'tk-from' }, `Раздел: ${sec ? sec.title.toLowerCase() : ''}`));
        practice.append(App.problemCard(t.topic, t.p, i, true, (ok) => { if (rec.t[i].ok === null) { rec.t[i].ok = ok; keep(); } }));
      });
      ticket.append(practice, done);
      head.querySelector('h2').focus();
    }

    $('[data-tr-draw]').addEventListener('click', draw);
  };
})(window);

/* repeat.js */
// Повторение за 5 минут: вопрос, попытка вспомнить, план ответа, честная отметка.
// Кто и когда повторяется, решают Progress.review (сроки) и Shell.due (очередь на сегодня).
(function (g) {
  'use strict';
  const App = g.App;
  const SESSION = 6;                                         // столько вопросов укладывается в пять минут

  function daysUntil(key) { return Math.round((new Date(key + 'T12:00:00') - new Date(g.Progress.dayKey() + 'T12:00:00')) / 864e5); }
  const inDays = (n) => (n <= 0 ? 'сегодня' : n === 1 ? 'завтра' : `через ${n} ${g.Shell.plural(n, 'день', 'дня', 'дней')}`);

  App.initRepeat = function () {
    const { h, shuffle } = App.ui;
    const P = g.Progress, Q = g.COURSE.questions;
    const box = document.querySelector('[data-repeat-box]');
    const due = () => g.Shell.due(P.state, P.dayKey());
    const touched = () => [...new Set([...Object.keys(P.state.exam), ...Object.keys(P.state.cards)].map(Number))];
    const untouched = () => { const seen = new Set(touched()); return g.COURSE.sections.flatMap((s) => Object.keys(Q).map(Number).filter((n) => Q[n].section === s.id)).filter((n) => !seen.has(n)); };
    const takeNew = (text, quiet) => button(text, () => run(untouched().slice(0, SESSION)), quiet);

    // Когда вернутся остальные: «завтра 3, через 4 дня 2».
    function schedule() {
      const byDay = {};
      const waiting = new Set(due());
      Object.entries(P.state.cards).forEach(([n, c]) => { if (!waiting.has(+n)) byDay[c.due] = (byDay[c.due] || 0) + 1; });
      return Object.keys(byDay).sort().slice(0, 4).map((k) => `${inDays(daysUntil(k))} ${byDay[k]}`).join(', ');
    }

    const button = (text, onclick, quiet) => h('button', { type: 'button', class: quiet ? 'btn' : 'btn-primary', onclick }, text);

    function start() {
      const list = due(), plan = schedule();
      box.innerHTML = '';
      const card = h('section', { class: 'rp-card' });
      if (list.length) {
        const n = Math.min(SESSION, list.length);
        card.append(h('h2', {}, `${g.Shell.plural(list.length, 'Ждёт', 'Ждут', 'Ждут')} ${list.length} ${g.Shell.plural(list.length, 'вопрос', 'вопроса', 'вопросов')}`),
          h('p', {}, list.length > SESSION ? `За один подход возьмём ${n}, сначала то, что помнится хуже всего.` : 'Хватит на один подход.'),
          button('Начать', () => run(list.slice(0, SESSION))));
      } else if (touched().length) {
        card.append(h('h2', {}, 'На сегодня всё повторено'), h('p', {}, plan ? `Дальше вернутся: ${plan}.` : 'Выученные вопросы вернутся через два дня после отметки «знаю».'),
          h('div', { class: 'rp-rate' }, untouched().length ? takeNew('Взять новые вопросы') : null, button('Повторить наугад', () => run(shuffle(touched()).slice(0, SESSION)), true)));
      } else {
        card.append(h('h2', {}, 'Пока повторять нечего'), h('p', {}, 'Сюда попадают вопросы, которые ты отметил в темах, в билетах или в тренажёре. Можно и сразу проверить себя на первых вопросах курса.'),
          takeNew('Взять первые шесть вопросов'));
      }
      box.append(card);
      if (list.length && plan) box.append(h('p', { class: 'rp-next' }, `Дальше вернутся: ${plan}.`));
    }

    function run(list) {
      const t0 = Date.now(), results = [];
      const step = (i) => {
        if (i >= list.length) { finish(list, results, Math.round((Date.now() - t0) / 60000)); return; }
        const n = list[i], q = Q[n], plan = g.EXAM_PLANS[n];
        box.innerHTML = '';
        const dots = h('ol', { class: 'rp-dots', 'aria-hidden': 'true' }, list.map((x, k) => h('li', { class: k < i ? (results[k] ? 'ok' : 'no') : k === i ? 'now' : '' })));
        const title = h('h2', { tabindex: '-1' }, q.w);
        const out = h('div', { class: 'rp-plan', hidden: true });
        const answer = (ok) => { results.push(ok); P.review(n, ok); step(i + 1); };
        const show = button('Показать план ответа', () => {
          show.hidden = true; out.hidden = false;
          const head = h('h3', { tabindex: '-1' }, 'План ответа');
          out.append(head, h('div', { html: plan.plan }),
            h('p', {}, h('a', { href: `t-${q.topic}.html#q${n}`, target: '_blank', rel: 'noopener' }, 'Полный ответ с выводом'), ' откроется в новой вкладке.'),
            h('div', { class: 'rp-rate', role: 'group', 'aria-label': 'Удалось вспомнить?' }, button('Знал', () => answer(true)), button('Не знал', () => answer(false), true)));
          head.focus({ preventScroll: true });
        });
        box.append(dots, h('section', { class: 'rp-card' }, h('p', { class: 'rp-count' }, `Вопрос ${n}, ${i + 1} из ${list.length}`), title,
          h('p', { class: 'rp-hint' }, 'Вспомни определение, формулировку и главный шаг вывода. Вслух или на листке.'), show, out));
        title.focus({ preventScroll: true });
        if (box.getBoundingClientRect().top < 0) box.scrollIntoView();
      };
      step(0);
    }

    function finish(list, results, min) {
      const ok = results.filter(Boolean).length, left = due().length;
      box.innerHTML = '';
      const title = h('h2', { tabindex: '-1' }, ok === list.length ? 'Вспомнил всё' : `Вспомнил ${ok} из ${list.length}`);
      box.append(h('section', { class: 'rp-card' }, title, h('p', {}, min < 1 ? 'Уложился в минуту.' : `Заняло ${min} ${g.Shell.plural(min, 'минуту', 'минуты', 'минут')}.`),
        h('ul', { class: 'rp-list' }, list.map((n, i) => h('li', { class: results[i] ? 'ok' : 'no' }, h('a', { href: `t-${Q[n].topic}.html#q${n}` }, `${n}. ${Q[n].w}`), h('span', {}, `вернётся ${inDays(daysUntil(P.state.cards[n].due))}`)))),
        h('div', { class: 'rp-rate' }, left ? button(`Ещё ${Math.min(SESSION, left)}`, () => run(due().slice(0, SESSION))) : null, h('a', { class: 'btn', href: 'index.html' }, 'На главную'))));
      title.focus({ preventScroll: true });
    }

    start();
  };
})(window);

/* design.js */
// Страница выбора оформления: четыре окошка с одним и тем же сайтом.
(function (g) {
  'use strict';
  const App = g.App;

  const PAGE_W = 1280; // ширина, на которой показываем сайт внутри окошка

  // Окошко показывает уменьшенную копию страницы шириной PAGE_W во всю ширину карточки.
  function fitFrames() {
    App.ui.$$('.dz-frame').forEach((box) => {
      const f = box.querySelector('iframe');
      const k = box.clientWidth / PAGE_W;
      f.style.width = PAGE_W + 'px';
      f.style.height = Math.ceil(box.clientHeight / k) + 'px';
      f.style.transform = `scale(${k})`;
    });
  }

  App.initDesign = function () {
    const { $$ } = App.ui;
    fitFrames();
    g.addEventListener('resize', fitFrames);
    const buttons = $$('[data-dz-show]');
    buttons.forEach((b) => b.addEventListener('click', () => {
      const page = b.getAttribute('data-dz-show');
      buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $$('[data-dz]').forEach((card) => {
        const theme = card.getAttribute('data-dz');
        const [file, hash] = page.split('#');
        card.querySelector('[data-dz-frame]').src = `${file}?theme=${theme}&embed=1${hash ? '#' + hash : ''}`;
      });
    }));
  };
})(window);

/* анимации */
// Набор деталей для анимаций: SVG, стрелки-векторы, ползунки, табло с числами.
(function (g) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  function s(tag, attrs, parent) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    if (parent) parent.append(el);
    return el;
  }

  // Стрелка: линия и треугольный наконечник. cls задаёт цвет (vec-u, vec-a …).
  function arrow(parent, cls, width) {
    const grp = s('g', { class: cls }, parent);
    const line = s('line', { 'stroke-width': width || 2.6, 'stroke-linecap': 'round' }, grp);
    const head = s('polygon', { stroke: 'none' }, grp);
    return {
      el: grp,
      set(x1, y1, x2, y2) {
        const dx = x2 - x1, dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len < 1) { grp.setAttribute('visibility', 'hidden'); return; }
        grp.setAttribute('visibility', 'visible');
        const hl = Math.min(12, len * 0.45), hw = hl * 0.5;
        const ux = dx / len, uy = dy / len;
        const bx = x2 - ux * hl, by = y2 - uy * hl;
        line.setAttribute('x1', x1); line.setAttribute('y1', y1);
        line.setAttribute('x2', bx); line.setAttribute('y2', by);
        head.setAttribute('points', `${x2},${y2} ${bx - uy * hw},${by + ux * hw} ${bx + uy * hw},${by - ux * hw}`);
      },
      hide() { grp.setAttribute('visibility', 'hidden'); },
    };
  }

  function label(parent, cls, html) {
    const t = s('text', { class: cls }, parent);
    t.textContent = html;
    return t;
  }

  // На телефоне подписи крупнее, и крайние могут вылезти за рисунок. Такую подпись сдвигаем внутрь.
  const PHONE = '(max-width: 560px)';
  const EDGE = 4;
  function keepInside(svg, w, h) {
    const shift = (lo, hi, max) => (lo < EDGE ? EDGE - lo : hi > max - EDGE ? max - EDGE - hi : 0);
    const fit = () => {
      const phone = g.matchMedia(PHONE).matches;
      svg.querySelectorAll('text').forEach((t) => {
        if (t.hasAttribute('data-own-transform') || t.parentNode.closest('g[transform]')) return;
        if (t.hasAttribute('transform') && !t.hasAttribute('data-fit')) { t.setAttribute('data-own-transform', ''); return; }
        const b = phone ? t.getBBox() : null;   // getBBox не учитывает собственный сдвиг подписи
        const visible = b && b.width && b.x < w && b.x + b.width > 0;
        const dx = visible ? shift(b.x, b.x + b.width, w) : 0;
        const dy = visible ? shift(b.y, b.y + b.height, h) : 0;
        if (dx || dy) { t.setAttribute('data-fit', ''); t.setAttribute('transform', `translate(${dx.toFixed(1)} ${dy.toFixed(1)})`); }
        else if (t.hasAttribute('data-fit')) { t.removeAttribute('data-fit'); t.removeAttribute('transform'); }
      });
    };
    let queued = false;
    const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; fit(); }); } };
    new MutationObserver(() => { if (g.matchMedia(PHONE).matches) later(); })
      .observe(svg, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['x', 'y', 'visibility'] });
    g.addEventListener('resize', later);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
    later();
  }

  // Каркас: заголовок, подсказка «попробуй», сцена, ползунки, табло, кнопки.
  function frame(el, { title, note, w, h, aria }) {
    el.classList.add('demo-ready');
    if (title) el.append(Object.assign(document.createElement('p'), { className: 'demo-title', textContent: title }));
    if (note) { const p = document.createElement('p'); p.className = 'demo-note'; p.innerHTML = note; el.append(p); }
    const svg = s('svg', { viewBox: `0 0 ${w} ${h}`, class: 'demo-stage', role: 'img', 'aria-label': aria || title || 'Анимация' });
    el.append(svg);
    keepInside(svg, w, h);
    const controls = document.createElement('div'); controls.className = 'demo-controls';
    const buttons = document.createElement('div'); buttons.className = 'demo-buttons';
    const read = document.createElement('div'); read.className = 'demo-read';
    el.append(controls, buttons, read);
    return { svg, controls, buttons, read };
  }

  function slider(container, { label: text, min, max, step, value, show }, onInput) {
    const lab = document.createElement('label');
    const row = document.createElement('span'); row.className = 'demo-row';
    const name = document.createElement('span'); name.innerHTML = text;
    const out = document.createElement('output');
    const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value });
    input.setAttribute('aria-label', text.replace(/<[^>]+>/g, ''));
    const render = () => { out.textContent = show ? show(+input.value) : input.value; input.setAttribute('aria-valuetext', out.textContent); };
    input.addEventListener('input', () => { render(); onInput(+input.value); });
    row.append(name, out); lab.append(row, input); container.append(lab);
    render();
    return { input, set(v) { input.value = v; render(); }, get value() { return +input.value; } };
  }

  function button(container, text, onClick) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: text });
    b.addEventListener('click', onClick);
    container.append(b);
    return b;
  }

  // Табло: {ключ: 'подпись'} → update({ключ: 'значение'})
  function readout(container, labels) {
    const cells = {};
    const names = {};
    for (const [k, l] of Object.entries(labels)) {
      const d = document.createElement('div');
      const span = document.createElement('span'); span.innerHTML = l + ' ';
      const b = document.createElement('b');
      b.setAttribute('aria-hidden', 'true');
      d.append(span, b); container.append(d); cells[k] = b; names[k] = span.textContent.trim();
    }
    const live = document.createElement('p');
    live.className = 'sr-only';
    live.setAttribute('aria-live', 'polite');
    container.append(live);
    let timer = 0;
    return (vals) => {
      for (const [k, v] of Object.entries(vals)) if (cells[k]) cells[k].textContent = v;
      clearTimeout(timer);
      timer = setTimeout(() => { live.textContent = Object.keys(cells).map((k) => `${names[k]} ${cells[k].textContent}`).join('; '); }, 700);
    };
  }

  // Плавная анимация с учётом настройки «меньше движения».
  function animate(duration, onFrame, onDone) {
    const reduce = g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { onFrame(1); if (onDone) onDone(); return () => {}; }
    let raf = 0;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      onFrame(k);
      if (k < 1) raf = requestAnimationFrame(step); else if (onDone) onDone();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }

  // ---------- тащить точку прямо на чертеже ----------
  // grab(svg, точка, [ползунки], {wrap}) связывает точку (circle или стрелку из arrow) с ползунками, которые её двигают.
  // Куда поставить ползунки, подбирает сама: пробует шаги всё мельче, пока точка не окажется под пальцем.
  // wrap: [true, …] — ползунок-угол, после 359° снова 0°.
  const GRAB_PX = 30;
  function tipOf(node) {
    const el = node.el || node;
    if (el.getAttribute('visibility') === 'hidden') return null;
    if (node.el) { const [x, y] = (el.querySelector('polygon').getAttribute('points') || '').split(/[ ,]/).map(Number); return isFinite(y) ? [x, y] : null; }
    return [+el.getAttribute('cx'), +el.getAttribute('cy')];
  }
  function toSvg(svg, ev) {
    const m = svg.getScreenCTM().inverse(), t = ev.touches ? ev.touches[0] : ev;
    return { x: m.a * t.clientX + m.c * t.clientY + m.e, y: m.b * t.clientX + m.d * t.clientY + m.f, k: m.a };
  }
  function grab(svg, node, sliders, { wrap = [] } = {}) {
    if (!svg.grabs) initGrab(svg);
    (node.el || node).classList.add('grab-dot');
    svg.grabs.push({ node, sliders, wrap });
  }
  function pull({ node, sliders, wrap }, x, y) {
    const put = (i, v) => { const { input } = sliders[i]; if (+input.value !== v) { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); } return +input.value; };
    const miss = () => { const p = tipOf(node); return p ? Math.hypot(p[0] - x, p[1] - y) : Infinity; };
    const lim = sliders.map(({ input }) => ({ lo: +input.min, hi: +input.max, step: +input.step || 1 }));
    let best = miss();
    for (let part = 12; part <= 12 * 1024 && best > 0.4; part *= 2) {
      let fine = true;
      sliders.forEach((sl, i) => {
        const { lo, hi, step } = lim[i], h = Math.max(step, (hi - lo) / part);
        if (h > step) fine = false;
        for (const dir of [1, -1]) {
          for (let go = 0; go < 6; go++) {
            const was = +sl.input.value;
            let v = was + dir * h;
            if (wrap[i]) { const span = hi - lo + step; v = lo + ((((v - lo) % span) + span) % span); }
            const now = put(i, Math.min(hi, Math.max(lo, v)));
            const m = now === was ? Infinity : miss();
            if (m < best - 1e-6) best = m; else { put(i, was); break; }
          }
        }
      });
      if (fine) break;
    }
  }
  function initGrab(svg) {
    svg.grabs = [];
    svg.classList.add('can-grab');
    const near = (ev) => {
      const p = toSvg(svg, ev); let hit = null, d0 = GRAB_PX * p.k;
      for (const h of svg.grabs) { const t = tipOf(h.node); if (!t) continue; const d = Math.hypot(t[0] - p.x, t[1] - p.y); if (d < d0) { d0 = d; hit = h; } }
      return hit;
    };
    let held = null, last = null, raf = 0;
    const move = () => { raf = 0; if (held && last) pull(held, last.x, last.y); };
    // Палец на точке двигает точку, палец мимо точки листает страницу.
    svg.addEventListener('touchstart', (ev) => { if (ev.touches.length === 1 && near(ev)) ev.preventDefault(); }, { passive: false });
    svg.addEventListener('pointerdown', (ev) => { if (ev.button) return; held = near(ev); if (!held) return; ev.preventDefault(); last = toSvg(svg, ev); svg.setPointerCapture(ev.pointerId); svg.classList.add('is-held'); });
    svg.addEventListener('pointermove', (ev) => {
      if (!held) { if (ev.pointerType === 'mouse') svg.classList.toggle('near-dot', !!near(ev)); return; }
      last = toSvg(svg, ev); if (!raf) raf = requestAnimationFrame(move);
    });
    const drop = () => { if (held) move(); held = null; svg.classList.remove('is-held'); };
    svg.addEventListener('pointerup', drop); svg.addEventListener('pointercancel', drop);
    const note = svg.parentNode.querySelector('.demo-note'), tip = document.createElement('p');
    tip.className = 'demo-grab'; tip.textContent = 'Светящиеся точки можно тащить прямо на чертеже.';
    if (note) note.after(tip); else svg.before(tip);
  }

  const f = (x, d = 2) => (Math.abs(x) < 1e-9 ? '0' : x.toFixed(d).replace('-', '−').replace('.', ','));

  g.DemoKit = { s, arrow, label, frame, slider, button, readout, animate, grab, f };
  g.DEMOS = g.DEMOS || {};
})(window);

// Асимптоты графика: вертикальные, наклонные, горизонтальные.
// Точка M(x, f(x)) бежит по графику, N(x, kx + b) — по асимптоте. Окно отъезжает вместе с точкой,
// а табло показывает, что f(x)/x → k, f(x) − kx → b и f(x) − (kx + b) → 0.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // Примеры: функция, область определения, вертикальные асимптоты, асимптоты при x → +∞ и x → −∞.
  const FUNCS = [
    {
      name: 'x³/(x² − 1), пример с доски', f: (x) => (x * x * x) / (x * x - 1), ok: (x) => Math.abs(Math.abs(x) - 1) > 1e-9,
      vert: [-1, 1], plus: { k: 1, b: 0 }, minus: { k: 1, b: 0 },
      about: 'Вертикальные x = ±1: знаменатель обнуляется, числитель нет. Наклонная y = x с обеих сторон.',
    },
    {
      name: '(x² + 2x)/(x − 1)', f: (x) => (x * x + 2 * x) / (x - 1), ok: (x) => Math.abs(x - 1) > 1e-9,
      vert: [1], plus: { k: 1, b: 3 }, minus: { k: 1, b: 3 },
      about: 'Деление с остатком: x² + 2x = (x − 1)(x + 3) + 3, поэтому f(x) = x + 3 + 3/(x − 1). Асимптота y = x + 3.',
    },
    {
      name: '(2x² + 1)/(x² − 4)', f: (x) => (2 * x * x + 1) / (x * x - 4), ok: (x) => Math.abs(Math.abs(x) - 2) > 1e-9,
      vert: [-2, 2], plus: { k: 0, b: 2 }, minus: { k: 0, b: 2 },
      about: 'Степени числителя и знаменателя равны: k = 0, горизонтальная асимптота y = 2 (отношение старших коэффициентов).',
    },
    {
      name: '√(x² + 2x)', f: (x) => Math.sqrt(x * x + 2 * x), ok: (x) => x * x + 2 * x >= 0,
      vert: [], plus: { k: 1, b: 1 }, minus: { k: -1, b: -1 },
      about: 'Две разные наклонные: y = x + 1 при x → +∞ и y = −x − 1 при x → −∞. Каждую сторону считают отдельно.',
    },
  ];

  // Число для табло: три значащие цифры, степень десяти для очень малых.
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function num(v) {
    if (!isFinite(v)) return '—';
    if (Math.abs(v) < 1e-12) return '0';
    const a = Math.abs(v);
    let s;
    if (a >= 100) s = v.toFixed(1);
    else if (a >= 1e-4) s = String(Number(v.toPrecision(4)));
    else {
      const e = Math.floor(Math.log10(a));
      const m = (v / Math.pow(10, e)).toFixed(2);
      s = m + '·10' + String(e).split('').map((c) => SUP[c]).join('');
    }
    return s.replace('-', '−').replace('.', ',');
  }
  const lineTxt = ({ k, b }) => {
    if (k === 0) return `y = ${num(b)}`;
    const kx = k === 1 ? 'x' : k === -1 ? '−x' : `${num(k)}x`;
    return b === 0 ? `y = ${kx}` : `y = ${kx} ${b < 0 ? '−' : '+'} ${num(Math.abs(b))}`;
  };

  g.DEMOS.asymptote = function (el) {
    const W = 560, H = 420, CX = 280, CY = 210;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Асимптоты: точка уходит на бесконечность',
      note: 'Ползунок двигает точку M по графику. Чем дальше M, тем сильнее отъезжает камера, и график сливается с пунктирной асимптотой. Красный отрезок MN — разность f(x) − (kx + b), на табло видно, как она стремится к нулю. Кнопки «в +∞» и «в −∞» запускают точку на бесконечность.',
      w: W, h: H, aria: 'График дробно-рациональной функции, её вертикальные и наклонная асимптоты, точка на графике и точка на асимптоте с той же абсциссой',
    });

    const clipId = 'as-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: 0, y: 0, width: W, height: H }, clip);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1, opacity: '.6' }, plot);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, plot);
    const ticks = K.s('g', {}, plot);
    const asym = K.s('g', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 2, 'stroke-dasharray': '9 6' }, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, plot);
    const gap = K.s('line', { stroke: 'var(--fig-c)', 'stroke-width': 3, 'stroke-linecap': 'round' }, plot);
    const ptN = K.s('circle', { r: 5, fill: 'var(--fig-b)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const ptM = K.s('circle', { r: 6.5, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const lM = K.label(svg, 'lbl-c', 'M'), lN = K.label(svg, 'lbl-b', 'N');
    for (const t of [lM, lN]) t.setAttribute('font-weight', '700');

    const st = { fi: 0, t: 0.6 };
    // ползунок t ∈ [−3; 3] → x = sign(t)·(10^|t| − 1): от 0 до ±999
    const xOf = (t) => Math.sign(t) * (Math.pow(10, Math.abs(t)) - 1);
    const show = K.readout(read, {
      fn: 'f(x) =', x: 'x =', fx: 'f(x) =', k: 'f(x)/x =', b: 'f(x) − kx =', d: 'f(x) − (kx + b) =', line: 'асимптота здесь:',
    });
    const say = K.readout(read, { msg: '' });

    function niceStep(R) {
      const raw = R / 3, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
      return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
    }

    function draw() {
      const F = FUNCS[st.fi];
      const x = xOf(st.t);
      const R = Math.max(5, 1.3 * Math.abs(x));
      const S = 190 / R; // пикселей в единице
      const X = (u) => CX + u * S, Y = (v) => CY - v * S;
      const XR = CX / S, YR = CY / S; // половины видимого окна

      // сетка и подписи
      grid.textContent = ''; ticks.textContent = ''; axes.textContent = '';
      const step = niceStep(R);
      for (let u = -Math.floor(XR / step) * step; u <= XR; u += step) {
        K.s('line', { x1: X(u), y1: 0, x2: X(u), y2: H }, grid);
        if (Math.abs(u) > 1e-9) {
          const t = K.label(ticks, 'lbl-m', num(u)); t.setAttribute('x', X(u) + 3); t.setAttribute('y', CY + 16); t.setAttribute('font-size', '12');
        }
      }
      for (let v = -Math.floor(YR / step) * step; v <= YR; v += step) K.s('line', { x1: 0, y1: Y(v), x2: W, y2: Y(v) }, grid);
      K.s('line', { x1: 0, y1: CY, x2: W, y2: CY }, axes);
      K.s('line', { x1: CX, y1: 0, x2: CX, y2: H }, axes);

      // асимптоты
      asym.textContent = '';
      for (const a of F.vert) K.s('line', { x1: X(a), y1: 0, x2: X(a), y2: H }, asym);
      const sides = [[F.plus, 0, XR + 1], [F.minus, -XR - 1, 0]];
      for (const [L, u1, u2] of sides) K.s('line', { x1: X(u1), y1: Y(L.k * u1 + L.b), x2: X(u2), y2: Y(L.k * u2 + L.b) }, asym);

      // график: рвём линию у вертикальных асимптот и вне области определения
      let d = '', pen = false, prev = null;
      const N = 700;
      for (let i = 0; i <= N; i++) {
        const u = -XR + (2 * XR * i) / N;
        const crossed = prev !== null && F.vert.some((a) => (prev - a) * (u - a) <= 0);
        if (!F.ok(u) || crossed) { pen = false; prev = u; if (!F.ok(u)) continue; }
        const v = F.f(u);
        if (!isFinite(v) || Math.abs(v) > 6 * YR) { pen = false; prev = u; continue; }
        d += `${pen ? 'L' : 'M'}${X(u).toFixed(1)},${Y(v).toFixed(1)}`;
        pen = true; prev = u;
      }
      curve.setAttribute('d', d);

      // точки M и N
      const L = x >= 0 ? F.plus : F.minus;
      const inD = F.ok(x);
      const fx = inD ? F.f(x) : NaN;
      const ax = L.k * x + L.b;
      const vis = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');
      vis(ptM, inD); vis(lM, inD); vis(gap, inD);
      ptN.setAttribute('cx', X(x)); ptN.setAttribute('cy', Y(ax));
      lN.setAttribute('x', X(x) + 10); lN.setAttribute('y', Y(ax) + (fx > ax ? 18 : -8));
      if (inD) {
        const yM = Math.max(-20, Math.min(H + 20, Y(fx)));
        ptM.setAttribute('cx', X(x)); ptM.setAttribute('cy', yM);
        gap.setAttribute('x1', X(x)); gap.setAttribute('y1', yM); gap.setAttribute('x2', X(x)); gap.setAttribute('y2', Y(ax));
        lM.setAttribute('x', X(x) - 22); lM.setAttribute('y', yM + (fx > ax ? -8 : 18));
      }

      show({
        fn: F.name,
        x: num(x),
        fx: inD ? num(fx) : 'не определена',
        k: inD && Math.abs(x) > 1e-9 ? `${num(fx / x)} → k = ${num(L.k)}` : '—',
        b: inD ? `${num(fx - L.k * x)} → b = ${num(L.b)}` : '—',
        d: inD ? `${num(fx - ax)} → 0` : '—',
        line: `${lineTxt(L)} (x → ${x >= 0 ? '+' : '−'}∞)`,
      });
      let msg = F.about;
      if (!inD) msg = 'Здесь функция не определена: точки M нет. Сдвинь ползунок.';
      else if (Math.abs(x) >= 50) msg = `При |x| = ${num(Math.abs(x))} график и асимптота на рисунке уже не различить, а разность f(x) − (kx + b) = ${num(fx - ax)}. ${F.about}`;
      else if (F.vert.some((a) => Math.abs(x - a) < 0.3)) msg = 'M у вертикальной асимптоты: f(x) уходит в бесконечность, а расстояние от M до прямой x = a равно |x − a| и стремится к нулю.';
      say({ msg });
    }

    const sl = K.slider(controls, { label: 'положение точки M', min: -3, max: 3, step: 0.01, value: st.t, show: (v) => `x = ${num(xOf(v))}` }, (v) => { stop(); st.t = v; draw(); });
    let stop = () => {};
    const fly = (to) => {
      stop();
      const from = st.t;
      stop = K.animate(2600, (k) => { st.t = from + (to - from) * (1 - Math.pow(1 - k, 3)); sl.set(st.t); draw(); });
    };
    const fbtn = FUNCS.map((F, i) => {
      const b = K.button(buttons, F.name.replace(', пример с доски', ' (доска)'), () => {
        stop(); st.fi = i; st.t = 0.6; sl.set(st.t);
        fbtn.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        draw();
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    K.button(buttons, 'M в +∞', () => fly(3));
    K.button(buttons, 'M в −∞', () => fly(-3));
    K.grab(svg, ptM, [sl]);
    draw();
  };
})(window);

// Выпуклость и перегиб: касательная едет по графику.
// Подсветка между графиком и касательной показывает, с какой стороны график: над ней (∪) или под ней (∩).
// Под графиком числовая ось со знаком f″ и отметками точек перегиба.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // f, f′, f″, окно просмотра, разрывы (не входят в D(f)), точки перегиба, пояснение.
  const FUNCS = [
    {
      name: 'x³ − 3x', f: (x) => x * x * x - 3 * x, d1: (x) => 3 * x * x - 3, d2: (x) => 6 * x,
      view: [-3, 3, -5, 5], breaks: [], infl: [0],
      about: 'f″ = 6x: слева от нуля купол, справа чашка. Перегиб в (0; 0).',
    },
    {
      name: 'x⁴ − 6x²', f: (x) => x ** 4 - 6 * x * x, d1: (x) => 4 * x ** 3 - 12 * x, d2: (x) => 12 * x * x - 12,
      view: [-3, 3, -12, 8], breaks: [], infl: [-1, 1],
      about: 'f″ = 12(x² − 1): два перегиба, x = −1 и x = 1, между ними купол.',
    },
    {
      name: 'x⁴', f: (x) => x ** 4, d1: (x) => 4 * x ** 3, d2: (x) => 12 * x * x,
      view: [-2, 2, -1, 6], breaks: [], infl: [],
      about: 'f″ = 12x² ≥ 0. В нуле f″ = 0, но знак не меняется: перегиба нет, везде чашка.',
    },
    {
      name: 'x³/(x² − 1), пример с доски', f: (x) => (x * x * x) / (x * x - 1),
      d1: (x) => (x * x * (x * x - 3)) / (x * x - 1) ** 2, d2: (x) => (2 * x * (x * x + 3)) / (x * x - 1) ** 3,
      view: [-4, 4, -8, 8], breaks: [-1, 1], infl: [0],
      about: 'Знаки f″: −, +, −, +. Перегиб только в (0; 0); в x = ±1 знак тоже меняется, но там асимптоты.',
    },
    {
      name: '∛x', f: (x) => Math.cbrt(x), d1: (x) => 1 / (3 * Math.cbrt(x * x)), d2: (x) => -2 / (9 * Math.cbrt(x ** 5)),
      view: [-3, 3, -2.2, 2.2], breaks: [], infl: [0], cusp: true,
      about: 'В нуле f″ не существует, касательная вертикальная, но знак f″ меняется: это перегиб.',
    },
  ];

  g.DEMOS.convexity = function (el) {
    const W = 560, PH = 330, H = 430, SY = 388;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Выпуклость: касательная едет по графику',
      note: 'Ползунок двигает точку касания. Подсветка того же цвета, что «+ ∪» на оси внизу, значит «график над касательной» (выпуклость вниз), цвета «− ∩» — «под касательной» (выпуклость вверх). Ось внизу показывает знак f″. В точке перегиба половинки подсветки разного цвета: график переходит через касательную.',
      w: W, h: H, aria: 'График функции с касательной в подвижной точке, подсветка области между графиком и касательной, ось со знаком второй производной и точками перегиба',
    });

    const clipId = 'cv-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: 0, y: 0, width: W, height: PH }, clip);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.3 }, plot);
    const asym = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.2, 'stroke-dasharray': '6 5' }, plot);
    const fillL = K.s('path', { stroke: 'none' }, plot);
    const fillR = K.s('path', { stroke: 'none' }, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, plot);
    const tang = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2.2, 'stroke-dasharray': '9 5' }, plot);
    const inflG = K.s('g', {}, plot);
    const pt = K.s('circle', { r: 6.5, fill: 'var(--fig-d)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    K.s('line', { x1: 0, y1: PH, x2: W, y2: PH, stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    const strip = K.s('g', {}, svg);
    const marker = K.s('polygon', { fill: 'var(--fig-d)' }, svg);
    const stripLbl = K.label(svg, 'lbl-m', 'знак f″');
    stripLbl.setAttribute('x', 6); stripLbl.setAttribute('y', SY - 26); stripLbl.setAttribute('font-size', '13');

    const st = { fi: 0, x0: -1.5 };
    const show = K.readout(read, { fn: 'f(x) =', x0: 'x₀ =', d1: 'f′(x₀) =', d2: 'f″(x₀) =', side: 'график:' });
    const say = K.readout(read, { msg: '' });

    const inDomain = (F, x) => F.breaks.every((b) => Math.abs(x - b) > 0.02);
    const fmt = (v) => (isFinite(v) ? K.f(v, 2) : 'не существует');

    function draw() {
      const F = FUNCS[st.fi];
      const [xa, xb, ya, yb] = F.view;
      const X = (u) => ((u - xa) / (xb - xa)) * W;
      const Y = (v) => PH * (1 - (v - ya) / (yb - ya));
      const x0 = st.x0;

      axes.textContent = '';
      K.s('line', { x1: 0, y1: Y(0), x2: W, y2: Y(0) }, axes);
      K.s('line', { x1: X(0), y1: 0, x2: X(0), y2: PH }, axes);
      asym.textContent = '';
      for (const b of F.breaks) K.s('line', { x1: X(b), y1: 0, x2: X(b), y2: PH }, asym);

      // график: рвём у разрывов и там, где значения улетают за окно
      const N = 600;
      let d = '', pen = false, prev = null;
      for (let i = 0; i <= N; i++) {
        const u = xa + ((xb - xa) * i) / N;
        const crossed = prev !== null && F.breaks.some((b) => (prev - b) * (u - b) <= 0);
        prev = u;
        if (crossed || !inDomain(F, u)) { pen = false; continue; }
        const v = F.f(u);
        if (!isFinite(v) || Math.abs(v) > 4 * (yb - ya)) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${X(u).toFixed(1)},${Y(v).toFixed(1)}`;
        pen = true;
      }
      curve.setAttribute('d', d);

      // точки перегиба
      inflG.textContent = '';
      for (const xi of F.infl) K.s('circle', { cx: X(xi), cy: Y(F.f(xi)), r: 5, fill: 'var(--bg)', stroke: 'var(--fig-a)', 'stroke-width': 2.5 }, inflG);

      // ось знака f″
      strip.textContent = '';
      K.s('line', { x1: 0, y1: SY, x2: W, y2: SY, stroke: 'var(--fig-soft)', 'stroke-width': 1 }, strip);
      const M = 280;
      const segs = [];
      let cur = null;
      for (let i = 0; i <= M; i++) {
        const u = xa + ((xb - xa) * i) / M;
        const s2 = inDomain(F, u) ? F.d2(u) : NaN;
        const sg = !isFinite(s2) ? 0 : s2 > 1e-9 ? 1 : s2 < -1e-9 ? -1 : (cur ? cur.sg : 1);
        if (!cur || cur.sg !== sg) { cur = { sg, a: u, b: u }; segs.push(cur); } else cur.b = u;
      }
      for (const sgm of segs) {
        if (!sgm.sg) continue;
        const col = sgm.sg > 0 ? 'var(--fig-b)' : 'var(--fig-c)';
        K.s('line', { x1: X(sgm.a), y1: SY, x2: X(sgm.b), y2: SY, stroke: col, 'stroke-width': 7, 'stroke-linecap': 'butt' }, strip);
        if (X(sgm.b) - X(sgm.a) > 30) {
          const mid = (X(sgm.a) + X(sgm.b)) / 2;
          const t1 = K.label(strip, sgm.sg > 0 ? 'lbl-b' : 'lbl-c', sgm.sg > 0 ? '+  ∪' : '−  ∩');
          t1.setAttribute('x', mid - 14); t1.setAttribute('y', SY - 10); t1.setAttribute('font-weight', '700');
        }
      }
      for (const b of F.breaks) {
        const t = K.label(strip, 'lbl-m', `${b}`.replace('-', '−'));
        t.setAttribute('x', X(b) - 6); t.setAttribute('y', SY + 24); t.setAttribute('font-size', '12');
      }
      for (const xi of F.infl) {
        K.s('circle', { cx: X(xi), cy: SY, r: 5, fill: 'var(--bg)', stroke: 'var(--fig-a)', 'stroke-width': 2.5 }, strip);
        const t = K.label(strip, 'lbl-a', `перегиб ${String(xi).replace('-', '−')}`);
        t.setAttribute('x', X(xi) - 30); t.setAttribute('y', SY + 26); t.setAttribute('font-size', '12');
      }
      const mx = X(x0);
      marker.setAttribute('points', `${mx},${SY + 6} ${mx - 7},${SY + 18} ${mx + 7},${SY + 18}`);

      // касательная и подсветка
      const ok = inDomain(F, x0);
      const vis = (n, on) => n.setAttribute('visibility', on ? 'visible' : 'hidden');
      vis(pt, ok); vis(tang, ok); vis(fillL, ok); vis(fillR, ok);
      let side = '—', msg = F.about;
      const y0 = ok ? F.f(x0) : NaN, k = ok ? F.d1(x0) : NaN, s2 = ok ? F.d2(x0) : NaN;
      if (!ok) {
        msg = 'Здесь функция не определена (вертикальная асимптота). Сдвинь точку.';
      } else {
        pt.setAttribute('cx', X(x0)); pt.setAttribute('cy', Y(y0));
        const vertical = !isFinite(k) || Math.abs(k) > 500;
        if (vertical) {
          tang.setAttribute('x1', X(x0)); tang.setAttribute('y1', 0); tang.setAttribute('x2', X(x0)); tang.setAttribute('y2', PH);
          vis(fillL, false); vis(fillR, false);
          side = 'касательная вертикальная';
        } else {
          const T = (u) => y0 + k * (u - x0);
          tang.setAttribute('x1', X(xa)); tang.setAttribute('y1', Y(T(xa)));
          tang.setAttribute('x2', X(xb)); tang.setAttribute('y2', Y(T(xb)));
          const span = 0.22 * (xb - xa);
          const half = (node, dir) => {
            let end = x0 + dir * span;
            for (const b of F.breaks) if ((b - x0) * dir > 0 && Math.abs(b - x0) < Math.abs(end - x0)) end = b - dir * 0.04;
            const n = 40, top = [], bot = [];
            let sum = 0;
            for (let i = 0; i <= n; i++) {
              const u = x0 + ((end - x0) * i) / n;
              const v = F.f(u);
              top.push(`${X(u).toFixed(1)},${Y(v).toFixed(1)}`);
              bot.push(`${X(u).toFixed(1)},${Y(T(u)).toFixed(1)}`);
              sum += v - T(u);
            }
            node.setAttribute('d', 'M' + top.join('L') + 'L' + bot.reverse().join('L') + 'Z');
            node.setAttribute('fill', sum >= 0 ? 'var(--fig-b)' : 'var(--fig-c)');
            node.setAttribute('fill-opacity', '0.28');
            return sum >= 0 ? 1 : -1;
          };
          const sl = half(fillL, -1), sr = half(fillR, 1);
          side = sl === sr ? (sl > 0 ? 'над касательной' : 'под касательной') : (sl > 0 ? 'слева над, справа под' : 'слева под, справа над');
        }
        const nearInfl = F.infl.some((xi) => Math.abs(xi - x0) < 0.035);
        if (nearInfl) {
          msg = vertical
            ? 'Точка перегиба ∛x: f″ здесь не существует, касательная вертикальная, а знак f″ слева и справа разный.'
            : 'Точка перегиба: f″(x₀) = 0 и меняет знак. График переходит через касательную, половинки подсветки разного цвета.';
          if (vertical) side = 'касательная вертикальная, график пересекает её';
          else if (F.cusp) msg = 'Рядом x = 0, точка перегиба ∛x: там f″ не существует, касательная вертикальная, а знак f″ слева и справа разный. Здесь f″ ≠ 0.';
        } else if (!isFinite(s2)) {
          msg = 'Вторая производная здесь не существует.';
        } else if (Math.abs(s2) < 1e-6) {
          msg = 'f″(x₀) = 0, но знак f″ слева и справа одинаковый: график с обеих сторон над касательной, перегиба нет.';
        } else if (s2 > 0) {
          msg = `f″(x₀) > 0: график над касательной, выпуклость вниз ∪. ${F.about}`;
        } else {
          msg = `f″(x₀) < 0: график под касательной, выпуклость вверх ∩. ${F.about}`;
        }
      }
      show({ fn: F.name, x0: K.f(x0, 2), d1: ok ? (Math.abs(k) > 500 || !isFinite(k) ? '∞' : fmt(k)) : '—', d2: ok ? fmt(s2) : '—', side });
      say({ msg });
    }

    let stop = () => {};
    const sl = K.slider(controls, { label: 'точка касания x₀', min: -3, max: 3, step: 0.01, value: st.x0, show: (v) => `x₀ = ${K.f(v, 2)}` }, (v) => { stop(); st.x0 = v; draw(); });
    const setRange = () => {
      const [xa, xb] = FUNCS[st.fi].view;
      sl.input.min = xa + 0.05; sl.input.max = xb - 0.05;
    };
    const fbtn = FUNCS.map((F, i) => {
      const b = K.button(buttons, F.name.replace(', пример с доски', ' (доска)'), () => {
        stop(); st.fi = i; setRange();
        st.x0 = F.view[0] + 0.3 * (F.view[1] - F.view[0]); sl.set(st.x0);
        fbtn.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        draw();
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    K.button(buttons, 'Прокатить касательную', () => {
      stop();
      const [xa, xb] = FUNCS[st.fi].view;
      const a = xa + 0.05, b = xb - 0.05;
      stop = K.animate(6000, (t) => { st.x0 = a + (b - a) * t; sl.set(st.x0); draw(); });
    });
    setRange();
    K.grab(svg, pt, [sl]);
    draw();
  };
})(window);

// Система двух уравнений с двумя неизвестными как две прямые на плоскости.
// Ползунки меняют коэффициенты; табло считает Δ, Δ₁, Δ₂ и ответ по Крамеру.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R = 7; // сетка от −7 до 7

  g.DEMOS['cramer-lines'] = function (el) {
    const W = 520, H = 520, S = 34, C = W / 2;
    const X = (x) => C + x * S, Y = (y) => C - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Система 2×2 — это две прямые',
      note: 'Уравнение a₁₁x + a₁₂y = b₁ задаёт первую прямую, a₂₁x + a₂₂y = b₂ — вторую. Решение системы — точка их пересечения. Двигай коэффициенты и смотри, когда Δ становится нулём.',
      w: W, h: H, aria: 'Две прямые на клетчатой плоскости и точка их пересечения',
    });

    // область графика и обрезка прямых по ней
    const clipId = 'cr-clip-' + Math.random().toString(36).slice(2, 8);
    const defs = K.s('defs', {}, svg);
    const clip = K.s('clipPath', { id: clipId }, defs);
    K.s('rect', { x: X(-R), y: Y(R), width: 2 * R * S, height: 2 * R * S }, clip);
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -R; k <= R; k++) {
      K.s('line', { x1: X(k), y1: Y(-R), x2: X(k), y2: Y(R) }, grid);
      K.s('line', { x1: X(-R), y1: Y(k), x2: X(R), y2: Y(k) }, grid);
    }
    K.s('line', { x1: X(-R), y1: C, x2: X(R), y2: C, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: C, y1: Y(-R), x2: C, y2: Y(R), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    const lx = K.label(svg, 'lbl-m', 'x'); lx.setAttribute('x', X(R) - 12); lx.setAttribute('y', C - 8);
    const ly = K.label(svg, 'lbl-m', 'y'); ly.setAttribute('x', C + 8); ly.setAttribute('y', Y(R) + 16);

    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const l1 = K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linecap': 'round' }, plot);
    const l2 = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 3, 'stroke-linecap': 'round' }, plot);
    const dot = K.s('circle', { r: 7, fill: 'var(--fig-d)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const tag = K.label(svg, 'lbl-d', '');
    tag.setAttribute('font-weight', '700');

    const st = { a11: 2, a12: 1, b1: 4, a21: 1, a22: -1, b2: -1 };
    const minus = (v) => String(v).replace('-', '−');
    const pn = (v) => (v < 0 ? `(${minus(v)})` : String(v));
    const show = K.readout(read, { det: 'Δ =', d1: 'Δ₁ =', d2: 'Δ₂ =', ans: 'Ответ' });

    // дробь p/q в коротком виде: 3/2, −1, 0
    function fr(p, q) {
      if (q < 0) { p = -p; q = -q; }
      const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
      const d = gcd(p, q) || 1;
      p /= d; q /= d;
      return q === 1 ? minus(p) : `${minus(p)}/${q}`;
    }

    function setLine(node, a, b, c) {
      const n2 = a * a + b * b;
      if (n2 === 0) { node.setAttribute('visibility', 'hidden'); return; }
      node.setAttribute('visibility', 'visible');
      const px = (a * c) / n2, py = (b * c) / n2;      // ближайшая к началу координат точка прямой
      const len = Math.sqrt(n2), dx = -b / len, dy = a / len;
      const T = 40;
      node.setAttribute('x1', X(px - dx * T)); node.setAttribute('y1', Y(py - dy * T));
      node.setAttribute('x2', X(px + dx * T)); node.setAttribute('y2', Y(py + dy * T));
    }

    function draw() {
      const { a11, a12, b1, a21, a22, b2 } = st;
      setLine(l1, a11, a12, b1);
      setLine(l2, a21, a22, b2);
      const D = a11 * a22 - a12 * a21;
      const D1 = b1 * a22 - a12 * b2;
      const D2 = a11 * b2 - b1 * a21;
      let ans;
      if (D !== 0) {
        const x = D1 / D, y = D2 / D;
        ans = `x = ${fr(D1, D)}, y = ${fr(D2, D)}: прямые пересекаются в одной точке`;
        const inside = Math.abs(x) <= R && Math.abs(y) <= R;
        dot.setAttribute('visibility', inside ? 'visible' : 'hidden');
        tag.setAttribute('visibility', inside ? 'visible' : 'hidden');
        dot.setAttribute('cx', X(x)); dot.setAttribute('cy', Y(y));
        tag.textContent = `(${fr(D1, D)}; ${fr(D2, D)})`;
        tag.setAttribute('x', X(x) + (x > R - 3 ? -12 : 12)); tag.setAttribute('y', Y(y) - 12);
        tag.setAttribute('text-anchor', x > R - 3 ? 'end' : 'start');
        if (!inside) ans += ' (точка за краем сетки)';
      } else {
        dot.setAttribute('visibility', 'hidden'); tag.setAttribute('visibility', 'hidden');
        const sameLine = D1 === 0 && D2 === 0 && (a11 || a12) && (a21 || a22);
        ans = sameLine
          ? 'Δ = 0: прямые совпали, решений бесконечно много. Формулы Крамера не работают'
          : 'Δ = 0: прямые параллельны или уравнение вырождено, единственного решения нет. Формулы Крамера не работают';
      }
      show({
        det: `${pn(a11)}·${pn(a22)} − ${pn(a12)}·${pn(a21)} = ${minus(D)}`,
        d1: `${pn(b1)}·${pn(a22)} − ${pn(a12)}·${pn(b2)} = ${minus(D1)}`,
        d2: `${pn(a11)}·${pn(b2)} − ${pn(b1)}·${pn(a21)} = ${minus(D2)}`,
        ans,
      });
    }

    const sliders = {};
    const spec = [['a11', 'a₁₁'], ['a12', 'a₁₂'], ['b1', 'b₁'], ['a21', 'a₂₁'], ['a22', 'a₂₂'], ['b2', 'b₂']];
    for (const [key, name] of spec) {
      sliders[key] = K.slider(controls, { label: name, min: -6, max: 6, step: 1, value: st[key], show: minus }, (v) => { st[key] = v; draw(); });
    }
    const setAll = (vals) => { Object.assign(st, vals); for (const k of Object.keys(vals)) sliders[k].set(vals[k]); draw(); };

    const say = K.readout(read, { msg: '' });
    const noLine = () => {
      if (st.a11 || st.a12) return false;
      say({ msg: 'В первом уравнении нет ни x, ни y, это не прямая. Сначала сдвинь a₁₁ или a₁₂.' });
      return true;
    };
    K.button(buttons, 'Сделать параллельными', () => {
      if (noLine()) return;
      setAll({ a21: st.a11, a22: st.a12, b2: st.b1 + (st.b1 < 4 ? 2 : -2) });
      say({ msg: 'Вторая строка коэффициентов совпала с первой: Δ = 0, а хотя бы один из Δ₁, Δ₂ не ноль. Решений нет.' });
    });
    K.button(buttons, 'Сделать одной прямой', () => {
      if (noLine()) return;
      const k = Math.abs(st.a11) <= 3 && Math.abs(st.a12) <= 3 && Math.abs(st.b1) <= 3 ? 2 : -1;
      setAll({ a21: k * st.a11, a22: k * st.a12, b2: k * st.b1 });
      say({ msg: `Второе уравнение — первое, умноженное на ${minus(k)}. Δ = Δ₁ = Δ₂ = 0, решений бесконечно много.` });
    });
    K.button(buttons, 'Вернуть пример', () => {
      setAll({ a11: 2, a12: 1, b1: 4, a21: 1, a22: -1, b2: -1 });
      say({ msg: 'Система 2x + y = 4, x − y = −1: Δ = −3, x = 1, y = 2.' });
    });
    draw();
  };
})(window);

// Определитель порядка 2 как ориентированная площадь параллелограмма на столбцах матрицы.
// Концы векторов тянутся мышью или пальцем и прилипают к целым точкам сетки.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const RANGE = 5; // сетка от −5 до 5 по обеим осям

  g.DEMOS['det-area'] = function (el) {
    const W = 520, H = 520, S = 44, C = W / 2;
    const X = (x) => C + x * S, Y = (y) => C - y * S;
    const { svg, buttons, read } = K.frame(el, {
      title: 'Определитель — это площадь со знаком',
      note: 'Тяни концы векторов. Столбцы матрицы — это векторы a и b, закрашен параллелограмм на них. Кнопки показывают свойства 2, 3, 5 и 6.',
      w: W, h: H, aria: 'Два вектора на клетчатой плоскости и параллелограмм на них; площадь равна модулю определителя',
    });

    // сетка и оси
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -RANGE; k <= RANGE; k++) {
      K.s('line', { x1: X(k), y1: Y(-RANGE), x2: X(k), y2: Y(RANGE) }, grid);
      K.s('line', { x1: X(-RANGE), y1: Y(k), x2: X(RANGE), y2: Y(k) }, grid);
    }
    K.s('line', { x1: X(-RANGE), y1: C, x2: X(RANGE), y2: C, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: C, y1: Y(-RANGE), x2: C, y2: Y(RANGE), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);

    const poly = K.s('polygon', { 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, svg);
    const arc = K.s('path', { fill: 'none', 'stroke-width': 1.6, 'stroke-dasharray': '4 4' }, svg);
    const va = K.arrow(svg, 'vec-u', 3.2);
    const vb = K.arrow(svg, 'vec-t', 3.2);
    const la = K.label(svg, 'lbl-a', 'a'), lb = K.label(svg, 'lbl-b', 'b');
    la.setAttribute('font-weight', '700'); lb.setAttribute('font-weight', '700');
    la.setAttribute('font-style', 'italic'); lb.setAttribute('font-style', 'italic');
    const handle = (cls) => K.s('circle', { r: 13, class: 'det-handle', fill: 'transparent', stroke: cls, 'stroke-width': 2.4, tabindex: '0' }, svg);
    const ha = handle('var(--fig-a)'), hb = handle('var(--fig-b)');
    ha.setAttribute('aria-label', 'Конец вектора a, стрелки двигают его по сетке');
    hb.setAttribute('aria-label', 'Конец вектора b, стрелки двигают его по сетке');

    const state = { a: [3, 1], b: [1, 2] };
    const show = K.readout(read, { m: 'Матрица', det: 'det =', area: 'площадь', turn: 'поворот от a к b' });
    const minus = (v) => String(v).replace('-', '−');
    const pn = (v) => (v < 0 ? `(${minus(v)})` : String(v));

    function draw() {
      const [a1, a2] = state.a, [b1, b2] = state.b;
      const d = a1 * b2 - b1 * a2;
      va.set(C, C, X(a1), Y(a2));
      vb.set(C, C, X(b1), Y(b2));
      poly.setAttribute('points', `${C},${C} ${X(a1)},${Y(a2)} ${X(a1 + b1)},${Y(a2 + b2)} ${X(b1)},${Y(b2)}`);
      const col = d > 0 ? 'var(--fig-d)' : d < 0 ? 'var(--fig-c)' : 'var(--fig-soft)';
      poly.setAttribute('fill', col); poly.setAttribute('fill-opacity', d === 0 ? '0' : '.22'); poly.setAttribute('stroke', col);
      // дуга поворота от a к b по кратчайшему углу
      const ang = (v) => Math.atan2(v[1], v[0]);
      const r = 34, t1 = ang(state.a);
      let dt = ang(state.b) - t1;
      while (dt > Math.PI) dt -= 2 * Math.PI;
      while (dt < -Math.PI) dt += 2 * Math.PI;
      if (d === 0 || Math.hypot(a1, a2) === 0 || Math.hypot(b1, b2) === 0) arc.setAttribute('d', '');
      else {
        const p = (t) => `${C + r * Math.cos(t)},${C - r * Math.sin(t)}`;
        arc.setAttribute('d', `M ${p(t1)} A ${r} ${r} 0 0 ${dt > 0 ? 0 : 1} ${p(t1 + dt)}`);
      }
      arc.setAttribute('stroke', col);
      ha.setAttribute('aria-label', `Конец вектора a, сейчас (${minus(a1)}; ${minus(a2)}). Стрелки двигают его по сетке`);
      hb.setAttribute('aria-label', `Конец вектора b, сейчас (${minus(b1)}; ${minus(b2)}). Стрелки двигают его по сетке`);
      ha.setAttribute('cx', X(a1)); ha.setAttribute('cy', Y(a2));
      hb.setAttribute('cx', X(b1)); hb.setAttribute('cy', Y(b2));
      const place = (t, v) => { const n = Math.hypot(v[0], v[1]) || 1; t.setAttribute('x', X(v[0]) + (v[0] / n) * 16 - 5); t.setAttribute('y', Y(v[1]) - (v[1] / n) * 16 + 6); };
      place(la, state.a); place(lb, state.b);
      show({
        m: `(${minus(a1)} ${minus(b1)}; ${minus(a2)} ${minus(b2)})`,
        det: `${pn(a1)}·${pn(b2)} − ${pn(b1)}·${pn(a2)} = ${minus(d)}`,
        area: String(Math.abs(d)),
        turn: d > 0 ? 'против часовой, знак «+»' : d < 0 ? 'по часовой, знак «−»' : 'векторы на одной прямой, площадь 0',
      });
    }

    // перетаскивание
    const clamp = (v) => Math.max(-RANGE, Math.min(RANGE, v));
    function toGrid(e) {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      const q = pt.matrixTransform(svg.getScreenCTM().inverse());
      return [clamp(Math.round((q.x - C) / S)), clamp(Math.round((C - q.y) / S))];
    }
    function drag(h, key) {
      h.addEventListener('pointerdown', (e) => {
        h.setPointerCapture(e.pointerId);
        const move = (ev) => { const v = toGrid(ev); if (v[0] !== state[key][0] || v[1] !== state[key][1]) { state[key] = v; draw(); } };
        const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); };
        h.addEventListener('pointermove', move);
        h.addEventListener('pointerup', up);
        h.addEventListener('pointercancel', up);
        e.preventDefault();
      });
      h.addEventListener('keydown', (e) => {
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
        if (!step) return;
        state[key] = [clamp(state[key][0] + step[0]), clamp(state[key][1] + step[1])];
        draw();
        e.preventDefault();
      });
    }
    drag(ha, 'a'); drag(hb, 'b');

    const fits = (v) => Math.abs(v[0]) <= RANGE && Math.abs(v[1]) <= RANGE;
    const say = K.readout(read, { msg: '' });
    K.button(buttons, 'Поменять a и b (свойство 2)', () => { [state.a, state.b] = [state.b, state.a]; draw(); say({ msg: 'Столбцы поменялись местами: знак сменился, площадь та же.' }); });
    K.button(buttons, 'Растянуть a вдвое (свойство 5)', () => {
      const v = [state.a[0] * 2, state.a[1] * 2];
      if (!fits(v)) { say({ msg: 'Вдвое длиннее не помещается на сетке. Сначала укороти a.' }); return; }
      state.a = v; draw(); say({ msg: 'Столбец умножен на 2, площадь тоже умножилась на 2.' });
    });
    K.button(buttons, 'Прибавить a к b (свойство 6)', () => {
      const v = [state.b[0] + state.a[0], state.b[1] + state.a[1]];
      if (!fits(v)) { say({ msg: 'b + a не помещается на сетке. Попробуй векторы покороче.' }); return; }
      state.b = v; draw(); say({ msg: 'Параллелограмм перекосился, а определитель не изменился: основание и высота прежние.' });
    });
    K.button(buttons, 'Сделать b = a (свойство 3)', () => { state.b = state.a.slice(); draw(); say({ msg: 'Два одинаковых столбца: параллелограмм сплющился, определитель 0.' }); });
    draw();
  };
})(window);

// Дифференциал на графике: касательная в M0(x0, f(x0)), приращение Δy до кривой и дифференциал dy до касательной.
// Ползунок Δx (логарифмический) сжимает приращение к нулю; «лупа» держит отрезок Δx на весь экран,
// и видно, что зазор Δy − dy исчезает быстрее самого Δx: Δy − dy = o(Δx).
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // f, f′, окно по x в обычном режиме, ползунок x0, наибольший |Δx|.
  const FUNCS = [
    { name: 'x²', f: (x) => x * x, d: (x) => 2 * x, win: [-2.6, 3.6], x0: [-2, 2, 1], maxD: 1.5,
      about: 'У параболы Δy − dy = Δx² ровно: зазор уменьшается как квадрат Δx.' },
    { name: 'x³', f: (x) => x * x * x, d: (x) => 3 * x * x, win: [-2.4, 2.4], x0: [-1.5, 1.5, 0.8], maxD: 1,
      about: 'Поставь x0 = 0: касательная горизонтальна, dy = 0, а Δy = Δx³ всё равно o(Δx).' },
    { name: '√x', f: (x) => Math.sqrt(x), d: (x) => 0.5 / Math.sqrt(x), win: [-0.3, 8.5], x0: [1, 6, 4], maxD: 1,
      about: 'Кривая выпукла вверх и лежит под касательной: Δy < dy, зазор отрицательный.' },
    { name: 'sin x', f: (x) => Math.sin(x), d: (x) => Math.cos(x), win: [-3.6, 3.6], x0: [-3, 3, 0.6], maxD: 1.5,
      about: 'В точке перегиба x0 = 0 касательная y = x пересекает график, а зазор меняет знак вместе с Δx.' },
  ];

  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function num(v) {
    if (!isFinite(v)) return '—';
    if (Math.abs(v) < 1e-13) return '0';
    const a = Math.abs(v);
    let s;
    if (a >= 1e-3) s = String(Number(v.toPrecision(4)));
    else {
      const e = Math.floor(Math.log10(a));
      s = (v / Math.pow(10, e)).toFixed(2) + '·10' + String(e).split('').map((c) => SUP[c]).join('');
    }
    return s.replace('-', '−').replace('.', ',');
  }

  g.DEMOS.differential = function (el) {
    const W = 560, H = 400, PAD = 18;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Приращение Δy и дифференциал dy',
      note: 'Зелёный отрезок dy поднимается до касательной, красный зазор Δy − dy добирает до кривой. Двигай Δx к нулю или нажми «Δx → 0». С включённой лупой отрезок Δx всегда во весь экран: зелёный остаётся заметным, а красный тает. Это и значит Δy − dy = o(Δx).',
      w: W, h: H, aria: 'График функции, касательная в точке M0, горизонтальный отрезок Δx, вертикальные отрезки dy до касательной и Δy − dy от касательной до кривой',
    });

    const clipId = 'dif-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: 0, y: 0, width: W, height: H }, clip);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, plot);
    const tang = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 2.2, 'stroke-dasharray': '9 6' }, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, plot);
    const segDx = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 2, 'stroke-dasharray': '5 4' }, plot);
    const segDy = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 4, 'stroke-linecap': 'round' }, plot);
    const segGap = K.s('line', { stroke: 'var(--fig-c)', 'stroke-width': 4, 'stroke-linecap': 'round' }, plot);
    const pT = K.s('circle', { r: 4.5, fill: 'var(--fig-b)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const p0 = K.s('circle', { r: 6, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const p1 = K.s('circle', { r: 6, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const halo = { style: 'paint-order:stroke;stroke:var(--bg);stroke-width:5px;stroke-linejoin:round' };
    const lab = (cls, txt) => { const t = K.label(svg, cls, txt); t.setAttribute('style', halo.style); return t; };
    const l0 = lab('lbl-a', 'M₀'), l1 = lab('lbl-c', 'M₁'), lDx = lab('lbl-m', 'dx = Δx'), lDy = lab('lbl-d', 'dy'), lGap = lab('lbl-c', 'Δy − dy');
    for (const t of [l0, l1]) t.setAttribute('font-weight', '700');

    const st = { fi: 0, x0: FUNCS[0].x0[2], s: 85, sign: 1, zoom: false };
    const dxOf = () => st.sign * FUNCS[st.fi].maxD * Math.pow(10, -3 * (1 - st.s / 100));

    const show = K.readout(read, {
      fn: 'f(x) =', x0: 'x₀ =', dx: 'Δx = dx =', dely: 'Δy = f(x₀ + Δx) − f(x₀) =', dy: 'dy = f′(x₀)·Δx =',
      gap: 'Δy − dy =', ratio: '(Δy − dy)/Δx =',
    });
    const say = K.readout(read, { msg: '' });

    function draw() {
      const Fn = FUNCS[st.fi];
      const x0 = st.x0, dx = dxOf(), x1 = x0 + dx;
      const y0 = Fn.f(x0), k = Fn.d(x0), y1 = Fn.f(x1);
      const dy = k * dx, dely = y1 - y0, yT = y0 + dy;

      // окно: обычное или «лупа» вокруг отрезка [x0, x0 + Δx]
      let xa, xb;
      if (st.zoom) {
        const lo = Math.min(x0, x1), hi = Math.max(x0, x1), m = 0.45 * (hi - lo);
        xa = lo - m; xb = hi + m;
      } else [xa, xb] = Fn.win;
      let ya = Infinity, yb = -Infinity;
      const N = 400, pts = [];
      for (let i = 0; i <= N; i++) {
        const u = xa + ((xb - xa) * i) / N;
        if (Fn.name === '√x' && u < 0) continue;
        const v = Fn.f(u);
        pts.push([u, v]);
        ya = Math.min(ya, v); yb = Math.max(yb, v);
      }
      for (const v of [y0, y1, yT]) { ya = Math.min(ya, v); yb = Math.max(yb, v); }
      if (yb - ya < 1e-12) { ya -= 1e-12; yb += 1e-12; }
      const py = 0.12 * (yb - ya);
      ya -= py; yb += py;
      const X = (u) => PAD + ((u - xa) / (xb - xa)) * (W - 2 * PAD);
      const Y = (v) => H - PAD - ((v - ya) / (yb - ya)) * (H - 2 * PAD);

      axes.textContent = '';
      if (ya < 0 && yb > 0) K.s('line', { x1: 0, y1: Y(0), x2: W, y2: Y(0) }, axes);
      if (xa < 0 && xb > 0) K.s('line', { x1: X(0), y1: 0, x2: X(0), y2: H }, axes);

      curve.setAttribute('d', pts.map(([u, v], i) => `${i ? 'L' : 'M'}${X(u).toFixed(2)},${Y(v).toFixed(2)}`).join(''));
      const ext = xb - xa;
      tang.setAttribute('x1', X(xa - ext)); tang.setAttribute('y1', Y(y0 + k * (xa - ext - x0)));
      tang.setAttribute('x2', X(xb + ext)); tang.setAttribute('y2', Y(y0 + k * (xb + ext - x0)));

      const set = (node, a) => { for (const [n, v] of Object.entries(a)) node.setAttribute(n, v); };
      set(segDx, { x1: X(x0), y1: Y(y0), x2: X(x1), y2: Y(y0) });
      set(segDy, { x1: X(x1), y1: Y(y0), x2: X(x1), y2: Y(yT) });
      set(segGap, { x1: X(x1), y1: Y(yT), x2: X(x1), y2: Y(y1) });
      set(p0, { cx: X(x0), cy: Y(y0) });
      set(p1, { cx: X(x1), cy: Y(y1) });
      set(pT, { cx: X(x1), cy: Y(yT) });

      // подписи: сбоку от вертикальных отрезков, с той стороны, где нет точки M0
      const side = dx > 0 ? 1 : -1;
      const anchor = side > 0 ? 'start' : 'end';
      const tx = X(x1) + side * 12;
      set(l0, { x: X(x0) - side * 10, y: Y(y0) + (k * side > 0 ? 20 : -10), 'text-anchor': side > 0 ? 'end' : 'start' });
      set(l1, { x: tx, y: Y(y1) + (y1 >= yT ? -8 : 18), 'text-anchor': anchor });
      set(lDx, { x: (X(x0) + X(x1)) / 2, y: Y(y0) + (dy >= 0 ? 20 : -10), 'text-anchor': 'middle' });
      const big = (a, b) => Math.abs(Y(a) - Y(b)) > 16;
      set(lDy, { x: tx, y: (Y(y0) + Y(yT)) / 2 + 5, 'text-anchor': anchor, visibility: big(y0, yT) ? 'visible' : 'hidden' });
      set(lGap, { x: tx, y: (Y(yT) + Y(y1)) / 2 + 5, 'text-anchor': anchor, visibility: big(yT, y1) ? 'visible' : 'hidden' });
      lDx.setAttribute('visibility', Math.abs(X(x1) - X(x0)) > 60 ? 'visible' : 'hidden');

      const gap = dely - dy;
      show({
        fn: Fn.name, x0: num(x0), dx: num(dx), dely: num(dely), dy: num(dy), gap: num(gap), ratio: `${num(gap / dx)} → 0`,
      });
      let msg = Fn.about;
      if (Math.abs(dx) < 0.01) msg = `Δx уже ${num(dx)}. Зазор Δy − dy = ${num(gap)} меньше Δx в ${num(Math.abs(dx / gap))} раз. Поэтому f(x₀ + Δx) ≈ f(x₀) + dy.`;
      else if (Math.abs(k) < 1e-9) msg = 'Здесь f′(x₀) = 0: касательная горизонтальна и dy = 0. Всё приращение Δy — это зазор.';
      say({ msg });
    }

    const slX = K.slider(controls, { label: 'точка касания x₀', min: FUNCS[0].x0[0], max: FUNCS[0].x0[1], step: 0.05, value: st.x0, show: (v) => num(v) }, (v) => { stop(); st.x0 = v; draw(); });
    const slD = K.slider(controls, { label: 'размер |Δx|', min: 0, max: 100, step: 1, value: st.s, show: () => num(Math.abs(dxOf())) }, (v) => { stop(); st.s = v; draw(); });

    let stop = () => {};
    K.button(buttons, 'Δx → 0', () => {
      stop();
      const from = st.s;
      stop = K.animate(3000, (q) => { st.s = from * (1 - q); slD.set(st.s); draw(); });
    });
    K.button(buttons, 'знак Δx', () => { st.sign = -st.sign; slD.set(st.s); draw(); });
    const zb = K.button(buttons, 'лупа: выкл', () => {
      st.zoom = !st.zoom; zb.textContent = st.zoom ? 'лупа: вкл' : 'лупа: выкл';
      zb.setAttribute('aria-pressed', String(st.zoom)); dragOff(st.zoom); draw();
    });
    zb.setAttribute('aria-pressed', 'false');
    K.button(buttons, 'другая функция', () => {
      stop();
      st.fi = (st.fi + 1) % FUNCS.length;
      const r = FUNCS[st.fi].x0;
      st.x0 = r[2]; st.s = 85;
      slX.input.min = r[0]; slX.input.max = r[1]; slX.set(st.x0); slD.set(st.s);
      draw();
    });
    K.grab(svg, p0, [slX]); K.grab(svg, p1, [slD]);
    // с лупой точки стоят на экране на месте, тащить их некуда
    const dots = svg.grabs;
    const dragOff = (off) => {
      svg.grabs = off ? [] : dots;
      for (const p of [p0, p1]) p.classList.toggle('grab-dot', !off);
      el.querySelector('.demo-grab').style.display = off ? 'none' : '';
    };
    draw();
  };
})(window);

// Виды точек разрыва. Переключатель функций, две точки слева и справа от x₀,
// ползунок подводит их к x₀; табло показывает значения и односторонние пределы.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const X0 = 1;
  const XMIN = -1, XMAX = 3, YMIN = -3, YMAX = 4;

  // lim — подпись предела для табло; dotL/dotR — где рисовать пустой кружок (null — не рисовать).
  const CASES = [
    {
      name: 'Непрерывна', formula: 'f(x) = (x² + 1)/2',
      f: (x) => (x * x + 1) / 2, val: 1, dotL: null, dotR: null,
      limL: '1', limR: '1', fx0: '1',
      verdict: 'Пределы слева и справа равны 1 и совпадают с f(1). Разрыва нет.',
    },
    {
      name: 'Устранимый', formula: 'f(x) = (x² − 1)/(x − 1) при x ≠ 1, f(1) = 3',
      f: (x) => x + 1, val: 3, dotL: 2, dotR: 2,
      limL: '2', limR: '2', fx0: '3',
      verdict: 'Оба предела равны 2, а f(1) = 3. Устранимый разрыв: переопредели f(1) = 2, и дырка заклеится.',
    },
    {
      name: 'Скачок (1-й род)', formula: 'f(x) = 1 − x при x < 1, 2x − x² при x ≥ 1',
      f: (x) => (x < X0 ? 1 - x : 2 * x - x * x), val: 1, dotL: 0, dotR: null,
      limL: '0', limR: '1', fx0: '1',
      verdict: 'Пределы конечные, но разные: 0 и 1. Разрыв первого рода, скачок |1 − 0| = 1 (пример из конспекта 8).',
    },
    {
      name: '2-й род: уход в ∞', formula: 'f(x) = 1/(x − 1)',
      f: (x) => 1 / (x - X0), val: null, dotL: null, dotR: null,
      limL: '−∞', limR: '+∞', fx0: 'не определено',
      verdict: 'Слева −∞, справа +∞. Бесконечный односторонний предел — разрыв второго рода (и вертикальная асимптота).',
    },
    {
      name: '2-й род: колебания', formula: 'f(x) = sin(1/(x − 1))',
      f: (x) => Math.sin(1 / (x - X0)), val: null, dotL: null, dotR: null, osc: true,
      limL: 'не существует', limR: 'не существует', fx0: 'не определено',
      verdict: 'Чем ближе к 1, тем чаще функция мечется между −1 и 1. Ни слева, ни справа предела нет — второй род без всякой бесконечности.',
    },
  ];

  g.DEMOS['discontinuity'] = function (el) {
    const W = 560, H = 400, L = 34, R = 18, T = 16, B = 30;
    const SX = (W - L - R) / (XMAX - XMIN), SY = (H - T - B) / (YMAX - YMIN);
    const X = (x) => L + (x - XMIN) * SX, Y = (y) => T + (YMAX - y) * SY;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Какой бывает разрыв',
      note: 'Выбери функцию и тяни ползунок: две точки подходят к x₀ = 1 слева и справа. Смотри, к чему стремятся их высоты и совпадает ли это с f(1).',
      w: W, h: H, aria: 'График функции около точки x₀ = 1, две подвижные точки слева и справа от неё',
    });

    const clipId = 'dc-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: X(XMIN), y: Y(YMAX), width: X(XMAX) - X(XMIN), height: Y(YMIN) - Y(YMAX) }, clip);

    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = XMIN; k <= XMAX; k++) K.s('line', { x1: X(k), y1: Y(YMIN), x2: X(k), y2: Y(YMAX) }, grid);
    for (let k = YMIN; k <= YMAX; k++) K.s('line', { x1: X(XMIN), y1: Y(k), x2: X(XMAX), y2: Y(k) }, grid);
    K.s('line', { x1: X(XMIN), y1: Y(0), x2: X(XMAX), y2: Y(0), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: X(0), y1: Y(YMIN), x2: X(0), y2: Y(YMAX), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    for (let k = XMIN; k <= XMAX; k++) {
      if (k === 0) continue;
      const t = K.label(svg, 'lbl-m', String(k).replace('-', '−'));
      t.setAttribute('x', X(k) - 4); t.setAttribute('y', Y(0) + 18);
    }
    for (let k = YMIN; k <= YMAX; k++) {
      if (k === 0) continue;
      const t = K.label(svg, 'lbl-m', String(k).replace('-', '−'));
      t.setAttribute('x', X(0) - 8); t.setAttribute('y', Y(k) + 5); t.setAttribute('text-anchor', 'end');
    }
    K.s('line', { x1: X(X0), y1: Y(YMIN), x2: X(X0), y2: Y(YMAX), stroke: 'var(--fig-soft)', 'stroke-width': 1.4, 'stroke-dasharray': '6 5' }, svg);
    const x0lab = K.label(svg, 'lbl-m', 'x₀');
    x0lab.setAttribute('x', X(X0) + 6); x0lab.setAttribute('y', Y(YMIN) - 6);

    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const band = K.s('rect', { fill: 'var(--fig-a)', opacity: 0.45 }, plot);
    const curveL = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, plot);
    const curveR = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, plot);
    const guideL = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 1.4, 'stroke-dasharray': '3 4' }, plot);
    const guideR = K.s('line', { stroke: 'var(--fig-c)', 'stroke-width': 1.4, 'stroke-dasharray': '3 4' }, plot);
    const hollowL = K.s('circle', { r: 6, fill: 'var(--bg)', stroke: 'var(--fig-a)', 'stroke-width': 2.4 }, svg);
    const hollowR = K.s('circle', { r: 6, fill: 'var(--bg)', stroke: 'var(--fig-a)', 'stroke-width': 2.4 }, svg);
    const filled = K.s('circle', { r: 6, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const pL = K.s('circle', { r: 6.5, fill: 'var(--fig-b)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const pR = K.s('circle', { r: 6.5, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);

    const show = K.readout(read, {
      fn: 'Функция:', vl: 'f(x₀ − h) =', vr: 'f(x₀ + h) =',
      ll: 'f(x₀ − 0) =', lr: 'f(x₀ + 0) =', v0: 'f(x₀) =', verdict: 'Вывод:',
    });

    let cur = 0;
    let s = 0.3; // h = 10^(−s)
    const clampY = (y) => Math.max(YMIN - 40, Math.min(YMAX + 40, y));
    const num = (v) => {
      if (!isFinite(v)) return '—';
      const a = Math.abs(v);
      const d = a >= 100 ? 0 : a >= 10 ? 1 : 3;
      return K.f(v, d);
    };

    // Кривая по одну сторону от x₀; side = −1 слева, +1 справа. Отступ t = |x − x₀|.
    function sidePath(c, side) {
      const ts = [];
      if (c.osc) {
        for (let u = 0.5; u <= 1 / 0.025; u += 0.03) ts.push(1 / u); // равномерно по углу 1/t
      } else {
        for (let k = 0; k <= 400; k++) ts.push(2 * Math.pow(k / 400, 2) + 1e-4);
      }
      ts.sort((a, b) => b - a);
      let d = '';
      for (const t of ts) {
        const x = X0 + side * t;
        if (x < XMIN - 0.01 || x > XMAX + 0.01) continue;
        d += (d ? ' L' : 'M') + X(x).toFixed(1) + ',' + Y(clampY(c.f(x))).toFixed(1);
      }
      return d;
    }

    function place(node, x, y, on) {
      node.setAttribute('visibility', on ? 'visible' : 'hidden');
      if (on) { node.setAttribute('cx', X(x)); node.setAttribute('cy', Y(y)); }
    }

    function drawCurve() {
      const c = CASES[cur];
      curveL.setAttribute('d', sidePath(c, -1));
      curveR.setAttribute('d', sidePath(c, 1));
      if (c.osc) {
        band.setAttribute('visibility', 'visible');
        band.setAttribute('x', X(X0 - 0.025)); band.setAttribute('width', X(X0 + 0.025) - X(X0 - 0.025));
        band.setAttribute('y', Y(1)); band.setAttribute('height', Y(-1) - Y(1));
      } else band.setAttribute('visibility', 'hidden');
      place(filled, X0, c.val, c.val != null);
      place(hollowL, X0, c.dotL, c.dotL != null);
      place(hollowR, X0, c.dotR, c.dotR != null && c.dotR !== c.dotL);
    }

    function drawPoints() {
      const c = CASES[cur];
      const h = Math.pow(10, -s);
      const yl = c.f(X0 - h), yr = c.f(X0 + h);
      place(pL, X0 - h, clampY(yl), true);
      place(pR, X0 + h, clampY(yr), true);
      guideL.setAttribute('x1', X(XMIN)); guideL.setAttribute('x2', X(X0 - h));
      guideL.setAttribute('y1', Y(clampY(yl))); guideL.setAttribute('y2', Y(clampY(yl)));
      guideR.setAttribute('x1', X(X0 + h)); guideR.setAttribute('x2', X(XMAX));
      guideR.setAttribute('y1', Y(clampY(yr))); guideR.setAttribute('y2', Y(clampY(yr)));
      show({
        fn: c.formula, vl: num(yl), vr: num(yr),
        ll: c.limL, lr: c.limR, v0: c.fx0, verdict: c.verdict,
      });
    }

    const hSlider = K.slider(controls, {
      label: 'Расстояние h до x₀', min: 0, max: 3, step: 0.01, value: s,
      show: (v) => K.f(Math.pow(10, -v), v > 2 ? 4 : 3),
    }, (v) => { s = v; drawPoints(); });

    const caseButtons = CASES.map((c, i) => K.button(buttons, c.name, () => choose(i)));
    function choose(i) {
      cur = i;
      caseButtons.forEach((b, k) => {
        b.className = k === i ? 'btn btn-primary' : 'btn';
        b.setAttribute('aria-pressed', String(k === i));
      });
      drawCurve(); drawPoints();
    }

    let stop = () => {};
    K.button(buttons, 'Подвести точки к x₀', () => {
      stop();
      const from = 0;
      stop = K.animate(2600, (k) => {
        s = from + (3 - from) * k;
        hSlider.set(s); drawPoints();
      });
    });

    K.grab(svg, pL, [hSlider]); K.grab(svg, pR, [hSlider]);
    choose(2);
  };
})(window);

// Эллипс «садовника с ниткой»: точка M бежит по эллипсу, нитка F−M + MF+ всегда длиной 2a.
// Ползунки: главная полуось a и эксцентриситет ε (b = a·√(1 − ε²)). Справа и слева директрисы x = ±a/ε,
// на табло отношение |MF+| / d+, оно всё время равно ε.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const LAP_MS = 9000; // один оборот точки M

  g.DEMOS['ellipse-string'] = function (el) {
    const W = 600, H = 420, S = 34, CX = 300, CY = 190, XMAX = (W / 2 - 12) / S;
    const P = (x, y) => [CX + S * x, CY - S * y];
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Эллипс садовника: нитка длиной 2a',
      note: 'Нитка привязана к фокусам F− и F+ и натянута точкой M. Её части меняются, а сумма |MF−| + |MF+| всё время равна 2a: смотри полоску внизу. Двигай ε: при ε = 0 фокусы сливаются и выходит окружность, при ε близком к 1 эллипс сплющивается, а директрисы подходят к нему.',
      w: W, h: H, aria: 'Эллипс с двумя фокусами, точка M соединена с ними ниткой, по бокам директрисы, внизу полоска длиной 2a из двух частей',
    });

    // оси
    const axes = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    K.s('line', { x1: 0, y1: CY, x2: W, y2: CY }, axes);
    K.s('line', { x1: CX, y1: 8, x2: CX, y2: H - 62 }, axes);

    const full = K.s('ellipse', { cx: CX, cy: CY, fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1.2, 'stroke-dasharray': '4 5' }, svg);
    const trace = K.s('path', { fill: 'none', stroke: 'var(--fig-ink)', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, svg);
    const dirs = [0, 1].map(() => K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.6, 'stroke-dasharray': '7 6' }, svg));
    const dirLbl = [0, 1].map(() => K.label(svg, 'lbl-m', ''));
    const perp = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2.2, 'stroke-dasharray': '5 4' }, svg);
    const dLbl = K.label(svg, 'lbl-d', 'd+');
    const strA = K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, svg);
    const strB = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, svg);
    const pins = [0, 1].map(() => K.s('circle', { r: 5, fill: 'var(--fig-ink)' }, svg));
    const fLbl = [K.label(svg, '', 'F−'), K.label(svg, '', 'F+')];
    const dotM = K.s('circle', { r: 6, fill: 'var(--fig-c)' }, svg);
    const mLbl = K.label(svg, 'lbl-c', 'M');

    // полоска внизу: нитка, вытянутая в линию
    const BY = H - 36;
    const barA = K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 8 }, svg);
    const barB = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 8 }, svg);
    const barLbl = K.label(svg, 'lbl-m', '');
    const barA_t = K.label(svg, 'lbl-a', ''), barB_t = K.label(svg, 'lbl-b', '');

    const st = { a: 4, e: 0.6, t: 0.9, playing: true };
    const reduce = g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) st.playing = false;

    const show = K.readout(read, {
      r: '|MF−| + |MF+| =',
      sum: 'сумма = 2a =',
      ce: 'фокусы и малая полуось:',
      dir: 'директрисы x = ±a/ε:',
      ratio: '|MF+| / d+ =',
    });

    const setLine = (ln, p, q) => { ln.setAttribute('x1', p[0]); ln.setAttribute('y1', p[1]); ln.setAttribute('x2', q[0]); ln.setAttribute('y2', q[1]); };
    const place = (t, x, y) => { t.setAttribute('x', x); t.setAttribute('y', y); };

    function draw() {
      const a = st.a, e = st.e, b = a * Math.sqrt(1 - e * e), c = a * e;
      const x = a * Math.cos(st.t), y = b * Math.sin(st.t);
      const rm = Math.hypot(x + c, y), rp = Math.hypot(x - c, y);
      const M = P(x, y), Fm = P(-c, 0), Fp = P(c, 0);

      full.setAttribute('rx', a * S); full.setAttribute('ry', b * S);
      // след карандаша: дуга от t = 0 до текущего t
      const n = Math.max(2, Math.round(st.t / 0.05));
      const pts = [];
      for (let k = 0; k <= n; k++) { const u = (st.t * k) / n; pts.push(P(a * Math.cos(u), b * Math.sin(u)).map((v) => v.toFixed(1)).join(',')); }
      trace.setAttribute('d', 'M' + pts.join('L'));

      setLine(strA, Fm, M); setLine(strB, Fp, M);
      pins[0].setAttribute('cx', Fm[0]); pins[0].setAttribute('cy', Fm[1]);
      pins[1].setAttribute('cx', Fp[0]); pins[1].setAttribute('cy', Fp[1]);
      place(fLbl[0], Fm[0] - 22, Fm[1] + 22); place(fLbl[1], Fp[0] + 4, Fp[1] + 22);
      fLbl[1].setAttribute('visibility', e < 0.02 ? 'hidden' : 'visible');
      dotM.setAttribute('cx', M[0]); dotM.setAttribute('cy', M[1]);
      place(mLbl, M[0] + (x >= 0 ? 10 : -24), M[1] + (y >= 0 ? -10 : 22));

      // директрисы
      const D = e > 1e-9 ? a / e : Infinity;
      const visible = D <= XMAX;
      [-1, 1].forEach((s, i) => {
        if (visible) {
          const X = CX + s * D * S;
          setLine(dirs[i], [X, 10], [X, H - 62]);
          dirs[i].setAttribute('visibility', 'visible');
          dirLbl[i].textContent = `x = ${s < 0 ? '−' : ''}${K.f(D, 2)}`;
          place(dirLbl[i], s < 0 ? X + 6 : X - 78, 24);
        } else {
          dirs[i].setAttribute('visibility', 'hidden');
          dirLbl[i].textContent = e > 1e-9 ? (s < 0 ? '← директриса дальше' : 'директриса дальше →') : '';
          place(dirLbl[i], s < 0 ? 8 : W - 150, 24);
        }
      });
      if (visible) {
        const foot = P(D, y);
        setLine(perp, M, foot); perp.setAttribute('visibility', 'visible');
        place(dLbl, (M[0] + foot[0]) / 2 - 8, M[1] - 8); dLbl.setAttribute('visibility', 'visible');
      } else { perp.setAttribute('visibility', 'hidden'); dLbl.setAttribute('visibility', 'hidden'); }

      // полоска 2a
      const L = 2 * a * S, x0 = (W - L) / 2;
      setLine(barA, [x0, BY], [x0 + rm * S, BY]);
      setLine(barB, [x0 + rm * S, BY], [x0 + L, BY]);
      place(barA_t, x0, BY - 10); barA_t.textContent = `|MF−| = ${K.f(rm)}`;
      barB_t.setAttribute('text-anchor', 'end'); place(barB_t, x0 + L, BY + 28); barB_t.textContent = `|MF+| = ${K.f(rp)}`;
      place(barLbl, x0 + L + 8, BY + 5); barLbl.textContent = `= 2a = ${K.f(2 * a, 1)}`;

      show({
        r: `${K.f(rm)} + ${K.f(rp)}`,
        sum: K.f(rm + rp),
        ce: `c = aε = ${K.f(c)}; b = ${K.f(b)}`,
        dir: e > 1e-9 ? `±${K.f(D)}` : 'нет: при ε = 0 это окружность',
        ratio: e > 1e-9 ? `${K.f(rp)} / ${K.f(D - x)} = ${K.f(rp / (D - x))} = ε` : 'нет директрисы',
      });
    }

    let last = 0;
    function tick(now) {
      if (!el.isConnected) return;
      if (st.playing) {
        if (last) st.t += ((now - last) / LAP_MS) * 2 * Math.PI;
        if (st.t > 2 * Math.PI) st.t -= 2 * Math.PI;
        tSlider.set(Math.round((st.t * 180) / Math.PI));
        draw();
      }
      last = now;
      requestAnimationFrame(tick);
    }

    K.slider(controls, { label: 'главная полуось a', min: 2, max: 5, step: 0.1, value: st.a, show: (v) => K.f(v, 1) }, (v) => { st.a = v; draw(); });
    const eSlider = K.slider(controls, { label: 'эксцентриситет ε', min: 0, max: 0.95, step: 0.01, value: st.e, show: (v) => K.f(v, 2) }, (v) => { st.e = v; draw(); });
    const tSlider = K.slider(controls, { label: 'положение M: параметр t (x = a cos t, y = b sin t)', min: 0, max: 360, step: 1, value: Math.round((st.t * 180) / Math.PI), show: (v) => `${v}°` }, (v) => {
      st.t = (v * Math.PI) / 180; st.playing = false; playBtn.textContent = 'Пустить точку'; draw();
    });
    const playBtn = K.button(buttons, st.playing ? 'Пауза' : 'Пустить точку', () => {
      st.playing = !st.playing; last = 0;
      playBtn.textContent = st.playing ? 'Пауза' : 'Пустить точку';
    });
    K.button(buttons, 'Окружность (ε = 0)', () => { st.e = 0; eSlider.set(0); draw(); });

    K.grab(svg, dotM, [tSlider], { wrap: [true] });
    // взяли точку пальцем: бег останавливаем, иначе она уезжает из-под пальца
    svg.addEventListener('pointerdown', () => {
      if (svg.classList.contains('is-held')) { st.playing = false; playBtn.textContent = 'Пустить точку'; }
    });

    draw();
    requestAnimationFrame(tick);
  };
})(window);

// Эквивалентные бесконечно малые: график f(x) и его эквивалента g(x) около нуля.
// Ползунок «масштаб» приближает окно к началу координат. Табло показывает f/g → 1
// и относительную разность (f − g)/g → 0: разность — б. м. более высокого порядка.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // Число с n значащими цифрами по-русски: 0,0123 или 1,23·10⁻⁵.
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function sig(x, n = 4) {
    if (!isFinite(x)) return '—';
    if (x === 0) return '0';
    const ax = Math.abs(x);
    if (ax < 1e-3) {
      const e = Math.floor(Math.log10(ax));
      let m = (x / Math.pow(10, e)).toPrecision(n - 1);
      m = String(Number(m)).replace('.', ',').replace('-', '−');
      return `${m}·10${String(e).split('').map((c) => SUP[c]).join('')}`;
    }
    return String(Number(x.toPrecision(n))).replace('.', ',').replace('-', '−');
  }

  const MODES = [
    { name: 'sin x', gName: 'x', f: Math.sin, g: (x) => x, diff: 'sin x − x ≈ −x³/6', ord: 3 },
    { name: 'tg x', gName: 'x', f: Math.tan, g: (x) => x, diff: 'tg x − x ≈ x³/3', ord: 3 },
    { name: 'ln(1 + x)', gName: 'x', f: Math.log1p, g: (x) => x, diff: 'ln(1 + x) − x ≈ −x²/2', ord: 2 },
    { name: 'eˣ − 1', gName: 'x', f: Math.expm1, g: (x) => x, diff: 'eˣ − 1 − x ≈ x²/2', ord: 2 },
    { name: '1 − cos x', gName: 'x²/2', f: (x) => 2 * Math.sin(x / 2) ** 2, g: (x) => (x * x) / 2, diff: '(1 − cos x) − x²/2 ≈ −x⁴/24', ord: 4, quad: true },
  ];
  const ORD = { 2: 'второго', 3: 'третьего', 4: 'четвёртого' };

  g.DEMOS['equiv-zoom'] = function (el) {
    const W = 560, H = 420;
    const L = 40, R = 520, T = 16, B = 396; // поле графика
    const CX = (L + R) / 2, CY = (T + B) / 2, HW = (R - L) / 2, HH = (B - T) / 2;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Приближаем окно к нулю: функция и её эквивалент',
      note: 'Выбери функцию и тяни ползунок масштаба вправо (или нажми «Приблизить к нулю»). Сплошная линия — сама функция, пунктир — её эквивалент из таблицы. Издалека они расходятся, а у нуля сливаются: отношение на табло подходит к 1.',
      w: W, h: H, aria: 'График функции и её эквивалента около нуля с изменяемым масштабом',
    });

    const clipId = 'ez-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: L, y: T, width: R - L, height: B - T }, clip);
    K.s('rect', { x: L, y: T, width: R - L, height: B - T, fill: 'none', stroke: 'var(--line)', 'stroke-width': 1 }, svg);

    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1, opacity: '.7' }, svg);
    const gridLines = [];
    for (const k of [-0.5, 0.5]) {
      gridLines.push(K.s('line', { x1: CX + k * HW, y1: T, x2: CX + k * HW, y2: B }, grid));
      gridLines.push(K.s('line', { x1: L, y1: CY - k * HH, x2: R, y2: CY - k * HH }, grid));
    }
    K.s('line', { x1: L, y1: CY, x2: R, y2: CY, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: CX, y1: T, x2: CX, y2: B, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    const tx = [-1, -0.5, 0.5, 1].map(() => K.label(svg, 'lbl-m', ''));
    const ty = [0.5, 1].map(() => K.label(svg, 'lbl-m', ''));
    for (const t of [...tx, ...ty]) t.setAttribute('font-size', '13');

    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const pathG = K.s('path', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 2.4, 'stroke-dasharray': '8 5' }, plot);
    const pathF = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linecap': 'round' }, plot);
    const gap = K.s('line', { stroke: 'var(--fig-c)', 'stroke-width': 3 }, plot);
    const dotF = K.s('circle', { r: 5, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 1.5 }, plot);
    const dotG = K.s('circle', { r: 5, fill: 'var(--fig-b)', stroke: 'var(--bg)', 'stroke-width': 1.5 }, plot);
    const lf = K.label(svg, 'lbl-a', ''), lg = K.label(svg, 'lbl-b', '');
    lf.setAttribute('font-weight', '700'); lg.setAttribute('font-weight', '700');
    lf.setAttribute('x', L + 10); lf.setAttribute('y', T + 22);
    lg.setAttribute('x', L + 10); lg.setAttribute('y', T + 44);

    const st = { mode: 0, zoom: 0 };
    const half = (z) => 2.5 * Math.pow(10, -z / 40); // полуширина окна по x
    const show = K.readout(read, {
      win: 'окно по x:', x: 'точка x =', fg: 'f(x) и g(x):', ratio: 'f(x) / g(x) =', rel: '(f − g) / g =',
    });
    const say = K.readout(read, { msg: '' });

    function curve(fn, xr, yr) {
      let d = '', pen = false;
      const N = 320;
      for (let i = 0; i <= N; i++) {
        const x = -xr + (2 * xr * i) / N;
        const y = fn(x);
        if (!isFinite(y) || Math.abs(y) > 4 * yr) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${(CX + (x / xr) * HW).toFixed(1)},${(CY - (y / yr) * HH).toFixed(1)}`;
        pen = true;
      }
      return d;
    }

    function draw() {
      const m = MODES[st.mode];
      const xr = half(st.zoom);
      const yr = m.quad ? 0.75 * xr * xr : (xr * HH) / HW; // для 1 − cos x масштаб по y квадратичный
      pathF.setAttribute('d', curve(m.f, xr, yr));
      pathG.setAttribute('d', curve(m.g, xr, yr));
      lf.textContent = `f(x) = ${m.name}`;
      lg.textContent = `g(x) = ${m.gName}`;
      [-1, -0.5, 0.5, 1].forEach((k, i) => {
        tx[i].textContent = sig(k * xr, 2);
        tx[i].setAttribute('x', CX + k * HW - (k === 1 ? 34 : 14));
        tx[i].setAttribute('y', CY + 18);
      });
      [0.5, 1].forEach((k, i) => {
        ty[i].textContent = sig(k * yr, 2);
        ty[i].setAttribute('x', CX + 6);
        ty[i].setAttribute('y', CY - k * HH + (k === 1 ? 16 : -4));
      });
      // точка сравнения: x = 0,6 от края окна
      const x = 0.6 * xr, fx = m.f(x), gx = m.g(x);
      const px = CX + 0.6 * HW, pyF = CY - (fx / yr) * HH, pyG = CY - (gx / yr) * HH;
      gap.setAttribute('x1', px); gap.setAttribute('x2', px); gap.setAttribute('y1', pyF); gap.setAttribute('y2', pyG);
      dotF.setAttribute('cx', px); dotF.setAttribute('cy', pyF);
      dotG.setAttribute('cx', px); dotG.setAttribute('cy', pyG);
      const ratio = fx / gx, rel = (fx - gx) / gx;
      show({
        win: `от −${sig(xr, 3)} до ${sig(xr, 3)}`,
        x: sig(x, 3),
        fg: `${sig(fx, 5)} и ${sig(gx, 5)}`,
        ratio: sig(ratio, 7),
        rel: `${sig(rel, 3)} (${sig(rel * 100, 3)} %)`,
      });
      const near = Math.abs(rel) < 5e-3;
      say({
        msg: `${m.diff}: разность — б. м. ${ORD[m.ord]} порядка, она стремится к нулю быстрее, чем ${m.gName}. ` +
          (near
            ? `Сейчас графики слились: расхождение меньше 0,5 %, и в пределе отношения ${m.name} можно заменить на ${m.gName}.`
            : `Пока окно широкое, расхождение заметно (отрезок между точками). Приближай дальше.`),
      });
    }

    const sz = K.slider(controls, {
      label: 'масштаб (приближение к нулю)', min: 0, max: 100, step: 1, value: st.zoom,
      show: (v) => `×${sig(2.5 / half(v), 3)}`,
    }, (v) => { st.zoom = v; draw(); });

    const modeBtns = MODES.map((m, i) => {
      const b = K.button(buttons, m.name, () => {
        st.mode = i;
        modeBtns.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        draw();
      });
      b.setAttribute('aria-pressed', String(i === st.mode));
      return b;
    });

    let stop = () => {};
    K.button(buttons, 'Приблизить к нулю', () => {
      stop();
      const z0 = st.zoom;
      stop = K.animate(4000, (k) => {
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        st.zoom = Math.round(z0 + (100 - z0) * e);
        sz.set(st.zoom); draw();
      });
    });
    K.button(buttons, 'Отдалить', () => { stop(); st.zoom = 0; sz.set(0); draw(); });
    draw();
  };
})(window);

// Монотонность и экстремум: график, касательная в бегущей точке и ось со знаками f′ под графиком.
// Видно, что max — там, где плюс сменяется минусом, min — наоборот, а у x³ f′(0) = 0 без смены знака.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R3 = Math.sqrt(3);

  // Примеры: функция, производная (null — не существует), кандидаты, выколотые точки, окно по x и y.
  const FUNCS = [
    {
      name: 'x³ − 3x', f: (x) => x ** 3 - 3 * x, df: (x) => 3 * x * x - 3,
      crit: [{ x: -1, kind: 'max' }, { x: 1, kind: 'min' }], holes: [], xr: [-2.2, 2.2], yr: [-4.5, 4.5],
      about: 'f′ = 3(x − 1)(x + 1): знаки +, −, +. В −1 максимум, в 1 минимум.',
    },
    {
      name: 'x³', f: (x) => x ** 3, df: (x) => 3 * x * x,
      crit: [{ x: 0, kind: 'none' }], holes: [], xr: [-1.55, 1.55], yr: [-4, 4],
      about: 'f′(0) = 0, касательная горизонтальна, но f′ ≥ 0 с обеих сторон: знак не меняется, экстремума нет. Функция строго возрастает.',
    },
    {
      name: 'x³/(x² − 1), пример с доски', f: (x) => x ** 3 / (x * x - 1), df: (x) => (x * x * (x * x - 3)) / (x * x - 1) ** 2,
      crit: [{ x: -R3, kind: 'max' }, { x: 0, kind: 'none' }, { x: R3, kind: 'min' }], holes: [-1, 1], xr: [-3.6, 3.6], yr: [-7, 7],
      about: 'Кандидаты 0 и ±√3. В −√3 максимум ≈ −2,60, в √3 минимум ≈ 2,60: максимум ниже минимума, они на разных ветвях. В нуле f′ = 0, но знак минус с обеих сторон.',
    },
    {
      name: 'x^(2/3)', f: (x) => Math.cbrt(x * x), df: (x) => (Math.abs(x) < 1e-12 ? null : 2 / (3 * Math.cbrt(x))),
      crit: [{ x: 0, kind: 'min', nodiff: true }], holes: [], xr: [-2.2, 2.2], yr: [-0.6, 2],
      about: 'В нуле производной нет (касательная вертикальна), а минимум есть: знак f′ меняется с минуса на плюс. Такие точки тоже кандидаты.',
    },
    {
      name: 'x⁴', f: (x) => x ** 4, df: (x) => 4 * x ** 3,
      crit: [{ x: 0, kind: 'min' }], holes: [], xr: [-1.3, 1.3], yr: [-0.5, 3],
      about: 'f′(0) = f″(0) = f‴(0) = 0, признак по f″ молчит. Первая ненулевая f⁽⁴⁾(0) = 24 > 0, порядок чётный: минимум. Знак f′ тоже меняется с − на +.',
    },
  ];

  const KIND = { max: 'max', min: 'min', none: 'нет экстр.' };

  g.DEMOS.extremum = function (el) {
    const W = 560, H = 440;
    const PL = 20, PR = 540, PT = 14, PB = 330; // окно графика
    const AX = 384; // числовая ось знаков f′
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Знак производной и экстремумы',
      note: 'Ползунок двигает точку по графику, в ней нарисована касательная. Под графиком ось со знаками f′ на каждом интервале. Найди, где плюс сменяется минусом (максимум) и минус плюсом (минимум). У x³ касательная в нуле горизонтальна, а смены знака нет.',
      w: W, h: H, aria: 'График функции с касательной в подвижной точке, отмеченные максимумы и минимумы и числовая ось со знаками производной',
    });

    const clipId = 'ex-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: PL, y: PT, width: PR - PL, height: PB - PT }, clip);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.3 }, plot);
    const guides = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1, 'stroke-dasharray': '4 5' }, svg);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, plot);
    const tang = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, plot);
    const marks = K.s('g', {}, plot);
    const pt = K.s('circle', { r: 6.5, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const line = K.s('g', {}, svg); // ось знаков
    const axPt = K.s('circle', { r: 7, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);

    const st = { fi: 0, x: -1.8 };
    const show = K.readout(read, { fn: 'f(x) =', x: 'x =', fx: 'f(x) =', d: 'f′(x) =', mono: 'здесь f' });
    const say = K.readout(read, { msg: '' });
    const num = (v) => (v === null || !isFinite(v) ? '—' : K.f(v, 2));

    function draw() {
      const F = FUNCS[st.fi];
      const [x0, x1] = F.xr, [y0, y1] = F.yr;
      const X = (u) => PL + ((u - x0) / (x1 - x0)) * (PR - PL);
      const Y = (v) => PB - ((v - y0) / (y1 - y0)) * (PB - PT);
      const inD = (u) => F.holes.every((h) => Math.abs(u - h) > 1e-6);

      axes.textContent = '';
      if (y0 < 0 && y1 > 0) K.s('line', { x1: PL, y1: Y(0), x2: PR, y2: Y(0) }, axes);
      if (x0 < 0 && x1 > 0) K.s('line', { x1: X(0), y1: PT, x2: X(0), y2: PB }, axes);
      guides.textContent = '';
      for (const h of F.holes) K.s('line', { x1: X(h), y1: PT, x2: X(h), y2: AX + 18 }, guides);

      // график, с разрывами у выколотых точек
      let d = '', pen = false, prev = null;
      const N = 600;
      for (let i = 0; i <= N; i++) {
        const u = x0 + ((x1 - x0) * i) / N;
        const crossed = prev !== null && F.holes.some((h) => (prev - h) * (u - h) <= 0);
        prev = u;
        const v = inD(u) ? F.f(u) : NaN;
        if (crossed || !isFinite(v) || Math.abs(v) > 4 * (y1 - y0)) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${X(u).toFixed(1)},${Y(v).toFixed(1)}`;
        pen = true;
      }
      curve.setAttribute('d', d);

      // кандидаты на графике
      marks.textContent = '';
      for (const c of F.crit) {
        const cx = X(c.x), cy = Y(F.f(c.x));
        K.s('circle', { cx, cy, r: 5, fill: c.kind === 'none' ? 'var(--bg)' : 'var(--fig-d)', stroke: 'var(--fig-d)', 'stroke-width': 2 }, marks);
        const t = K.label(marks, 'lbl-d', KIND[c.kind]);
        t.setAttribute('x', cx - 18); t.setAttribute('y', c.kind === 'min' ? cy + 22 : cy - 12);
        t.setAttribute('font-weight', '700');
      }

      // ось знаков f′
      line.textContent = '';
      K.s('line', { x1: PL, y1: AX, x2: PR, y2: AX, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, line);
      const name = K.label(line, 'lbl-m', 'знак f′');
      name.setAttribute('x', PL); name.setAttribute('y', AX + 40);
      const cuts = [x0, ...[...F.crit.map((c) => c.x), ...F.holes].sort((a, b) => a - b), x1];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const m = (cuts[i] + cuts[i + 1]) / 2;
        const s = F.df(m);
        const up = s > 0;
        const t = K.label(line, up ? 'lbl-b' : 'lbl-c', up ? '+ ↗' : '− ↘');
        t.setAttribute('x', X(m) - 12); t.setAttribute('y', AX - 10); t.setAttribute('font-weight', '700');
      }
      for (const c of F.crit) {
        K.s('circle', { cx: X(c.x), cy: AX, r: 4.5, fill: 'var(--fig-d)' }, line);
        const t = K.label(line, 'lbl-d', c.nodiff ? '∄ f′' : 'f′ = 0');
        t.setAttribute('x', X(c.x) - 16); t.setAttribute('y', AX + 22); t.setAttribute('font-size', '12');
      }
      for (const h of F.holes) {
        K.s('circle', { cx: X(h), cy: AX, r: 4.5, fill: 'var(--bg)', stroke: 'var(--fig-soft)', 'stroke-width': 2 }, line);
        const t = K.label(line, 'lbl-m', '∉ D');
        t.setAttribute('x', X(h) - 12); t.setAttribute('y', AX + 22); t.setAttribute('font-size', '12');
      }

      // точка и касательная
      const x = st.x;
      const ok = inD(x);
      const fx = ok ? F.f(x) : NaN;
      const k = ok ? F.df(x) : null;
      const vis = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');
      vis(pt, ok && isFinite(fx)); vis(tang, ok && isFinite(fx));
      axPt.setAttribute('cx', X(x)); axPt.setAttribute('cy', AX);
      if (ok && isFinite(fx)) {
        const px = X(x), py = Y(fx);
        pt.setAttribute('cx', px); pt.setAttribute('cy', py);
        // направление касательной в пикселях; без производной — вертикальная линия
        let dx = 1, dy = 0;
        if (k === null || !isFinite(k)) { dx = 0; dy = 1; } else {
          dx = (PR - PL) / (x1 - x0); dy = -k * (PB - PT) / (y1 - y0);
          const L = Math.hypot(dx, dy); dx /= L; dy /= L;
        }
        tang.setAttribute('x1', px - 90 * dx); tang.setAttribute('y1', py - 90 * dy);
        tang.setAttribute('x2', px + 90 * dx); tang.setAttribute('y2', py + 90 * dy);
      }

      let mono = '—';
      if (ok && k !== null && isFinite(k)) mono = Math.abs(k) < 0.02 ? 'f′ ≈ 0: касательная горизонтальна' : k > 0 ? 'возрастает (f′ > 0)' : 'убывает (f′ < 0)';
      else if (ok) mono = 'производной нет';
      show({ fn: F.name, x: num(x), fx: ok ? num(fx) : 'не определена', d: ok ? (k === null ? 'не существует' : num(k)) : '—', mono });

      let msg = F.about;
      if (!ok) msg = 'Здесь функция не определена. Через такие точки интервалы монотонности не склеивают.';
      else {
        const near = F.crit.find((c) => Math.abs(c.x - x) < 0.06);
        if (near) {
          msg = near.kind === 'none'
            ? 'Кандидат: f′ = 0. Посмотри на ось: знак слева и справа одинаковый, значит, экстремума нет.'
            : `Точка ${near.kind === 'max' ? 'максимума' : 'минимума'}: знак f′ меняется с ${near.kind === 'max' ? '+ на −' : '− на +'}. ${near.nodiff ? (Math.abs(x - near.x) < 1e-9 ? 'Производной здесь нет, а экстремум есть.' : 'Рядом x = 0: там производной нет, а экстремум есть.') : 'Касательная горизонтальна, как требует теорема Ферма.'}`;
        }
      }
      say({ msg });
    }

    const sl = K.slider(controls, { label: 'положение точки', min: 0, max: 1, step: 0.002, value: 0.12, show: () => `x = ${num(st.x)}` }, (v) => {
      stop(); const F = FUNCS[st.fi]; st.x = F.xr[0] + v * (F.xr[1] - F.xr[0]); draw(); sl.set(v);
    });
    const setT = (t) => { const F = FUNCS[st.fi]; st.x = F.xr[0] + t * (F.xr[1] - F.xr[0]); sl.set(t); draw(); };
    let stop = () => {};
    const fbtn = FUNCS.map((F, i) => {
      const b = K.button(buttons, F.name.replace(', пример с доски', ' (доска)'), () => {
        stop(); st.fi = i;
        fbtn.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        setT(0.12);
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    K.button(buttons, 'Пройти по графику', () => {
      stop();
      stop = K.animate(7000, (k) => setT(0.03 + 0.94 * k));
    });
    K.grab(svg, pt, [sl]); K.grab(svg, axPt, [sl]);
    setT(0.12);
  };
})(window);

// Основные элементарные функции и их свойства. Кнопки выбирают функцию; на осях подсвечены
// D(f) и E(f). Режим «Чётность» отражает график: x → −x (симметрия относительно Oy)
// и (x, y) → (−x, −y) (симметрия относительно начала). Режим «Обратная» складывает график
// по прямой y = x; у немонотонных функций отражается только ветка, где обратная существует.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const PI = Math.PI;
  const INF = Infinity;
  const XR = 7.5, YR = 5.5;   // видимая часть: |x| ≤ 7,5, |y| ≤ 5,5
  const YCUT = 8;             // точки с |y| > 8 не рисуем (за краем и у асимптот)
  const DUR = 900;            // длительность отражения, мс

  const minus = (s) => String(s).replace(/-/g, '−');
  const all = [[-INF, INF, false, false]];

  // tg x: интервалы (−π/2 + πk; π/2 + πk), попадающие в кадр
  const tgD = [];
  for (let k = -3; k <= 3; k++) tgD.push([(k - 0.5) * PI, (k + 0.5) * PI, false, false]);

  // D, E — промежутки [a, b, левый конец входит, правый входит]; br — ветка для обратной
  const FUNCS = [
    { id: 'x2', name: 'x²', f: (x) => x * x, D: all, E: [[0, INF, true, false]],
      Dt: 'ℝ', Et: '[0; +∞)', par: 'even', parT: 'чётная: (−x)² = x²', T: 0,
      mono: 'убывает на (−∞; 0], возрастает на [0; +∞)', bnd: 'снизу: x² ≥ 0; сверху нет',
      br: [0, INF], inv: 'на ℝ нет: f(−2) = f(2). На ветке x ≥ 0 обратная √x' },
    { id: 'x3', name: 'x³', f: (x) => x * x * x, D: all, E: all,
      Dt: 'ℝ', Et: 'ℝ', par: 'odd', parT: 'нечётная: (−x)³ = −x³', T: 0,
      mono: 'возрастает на ℝ', bnd: 'не ограничена', br: null, inv: '∛x' },
    { id: 'hyp', name: '1/x', f: (x) => 1 / x, D: [[-INF, 0, false, false], [0, INF, false, false]], E: [[-INF, 0, false, false], [0, INF, false, false]],
      Dt: 'x ≠ 0', Et: 'y ≠ 0', par: 'odd', parT: 'нечётная: 1/(−x) = −1/x', T: 0,
      mono: 'убывает на (−∞; 0) и на (0; +∞), но не на всей D', bnd: 'не ограничена', br: null, inv: '1/x: обратна сама себе' },
    { id: 'sqrt', name: '√x', f: (x) => Math.sqrt(x), D: [[0, INF, true, false]], E: [[0, INF, true, false]],
      Dt: '[0; +∞)', Et: '[0; +∞)', par: 'none', parT: 'общего вида: D(f) несимметрична', T: 0,
      mono: 'возрастает', bnd: 'снизу: √x ≥ 0; сверху нет', br: null, inv: 'x² при x ≥ 0' },
    { id: 'exp', name: '2ˣ', f: (x) => Math.pow(2, x), D: all, E: [[0, INF, false, false]],
      Dt: 'ℝ', Et: '(0; +∞)', par: 'none', parT: 'общего вида: 2⁻ˣ не равно ни 2ˣ, ни −2ˣ', T: 0,
      mono: 'возрастает (основание 2 > 1)', bnd: 'снизу: 2ˣ > 0; сверху нет', br: null, inv: 'log₂ x' },
    { id: 'ln', name: 'ln x', f: (x) => Math.log(x), D: [[0, INF, false, false]], E: all,
      Dt: '(0; +∞)', Et: 'ℝ', par: 'none', parT: 'общего вида: D(f) несимметрична', T: 0,
      mono: 'возрастает', bnd: 'не ограничена', br: null, inv: 'eˣ' },
    { id: 'sin', name: 'sin x', f: Math.sin, D: all, E: [[-1, 1, true, true]],
      Dt: 'ℝ', Et: '[−1; 1]', par: 'odd', parT: 'нечётная: sin(−x) = −sin x', T: 2 * PI, Tt: '2π ≈ 6,28',
      mono: 'возрастает на [−π/2 + 2πk; π/2 + 2πk], между ними убывает', bnd: 'ограничена: |sin x| ≤ 1',
      br: [-PI / 2, PI / 2], inv: 'на ℝ нет. На [−π/2; π/2] обратная arcsin x' },
    { id: 'cos', name: 'cos x', f: Math.cos, D: all, E: [[-1, 1, true, true]],
      Dt: 'ℝ', Et: '[−1; 1]', par: 'even', parT: 'чётная: cos(−x) = cos x', T: 2 * PI, Tt: '2π ≈ 6,28',
      mono: 'убывает на [2πk; π + 2πk], возрастает на [π + 2πk; 2π + 2πk]', bnd: 'ограничена: |cos x| ≤ 1',
      br: [0, PI], inv: 'на ℝ нет. На [0; π] обратная arccos x' },
    { id: 'tg', name: 'tg x', f: Math.tan, D: tgD, E: all,
      Dt: 'x ≠ π/2 + πk', Et: 'ℝ', par: 'odd', parT: 'нечётная: tg(−x) = −tg x', T: PI, Tt: 'π ≈ 3,14',
      mono: 'возрастает на каждом (−π/2 + πk; π/2 + πk)', bnd: 'не ограничена',
      br: [-PI / 2, PI / 2], inv: 'на D нет. На (−π/2; π/2) обратная arctg x' },
    { id: 'atg', name: 'arctg x', f: Math.atan, D: all, E: [[-PI / 2, PI / 2, false, false]],
      Dt: 'ℝ', Et: '(−π/2; π/2)', par: 'odd', parT: 'нечётная: arctg(−x) = −arctg x', T: 0,
      mono: 'возрастает на ℝ', bnd: 'ограничена: |arctg x| < π/2', br: null, inv: 'tg x на (−π/2; π/2)' },
  ];

  // Точки графика кусками: разрыв там, где функция не определена, уходит за |y| > YCUT или скачет.
  function sample(fn, lo, hi) {
    const a = Math.max(-XR - 0.5, lo), b = Math.min(XR + 0.5, hi);
    const segs = [];
    let cur = [];
    const n = Math.ceil((b - a) / 0.01);
    for (let i = 0; i <= n; i++) {
      let x = a + ((b - a) * i) / n;
      if (i === 0 && isFinite(lo)) x += 1e-6;
      if (i === n && isFinite(hi)) x -= 1e-6;
      const y = fn(x);
      const ok = isFinite(y) && Math.abs(y) <= YCUT;
      const jump = cur.length && Math.abs(y - cur[cur.length - 1][1]) > 4;
      if (!ok || jump) { if (cur.length > 1) segs.push(cur); cur = []; }
      if (ok) cur.push([x, y]);
    }
    if (cur.length > 1) segs.push(cur);
    return segs;
  }

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));

  g.DEMOS['func-props'] = function (el) {
    const W = 600, H = 440, S = 40, CX = W / 2, CY = H / 2;
    const X = (x) => CX + x * S, Y = (y) => CY - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Элементарные функции: область, значения, чётность, обратная',
      note: 'Выбери функцию. Полоса на оси Ox — область определения D(f), полоса на оси Oy — множество значений E(f); пустой кружок значит, что конец не входит. «Чётность» отражает график двумя способами: зеркально относительно Oy и поворотом вокруг начала. Совпало первое — функция чётная, второе — нечётная. «Обратная» складывает график по прямой y = x. Ползунок двигает точку x₀.',
      w: W, h: H, aria: 'График выбранной элементарной функции с подсвеченными областью определения и множеством значений, его отражения для проверки чётности и график обратной функции',
    });
    const modes = document.createElement('div');
    modes.className = 'demo-buttons';
    buttons.after(modes);

    const clipId = 'fp-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: X(-XR), y: Y(YR), width: 2 * XR * S, height: 2 * YR * S }, clip);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);

    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, plot);
    for (let k = -7; k <= 7; k++) K.s('line', { x1: X(k), y1: Y(-YR), x2: X(k), y2: Y(YR) }, grid);
    for (let k = -5; k <= 5; k++) K.s('line', { x1: X(-XR), y1: Y(k), x2: X(XR), y2: Y(k) }, grid);
    K.s('line', { x1: X(-XR), y1: CY, x2: X(XR), y2: CY, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, plot);
    K.s('line', { x1: CX, y1: Y(-YR), x2: CX, y2: Y(YR), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, plot);
    const tick = (x, y, t) => { const l = K.label(svg, 'lbl-m', t); l.setAttribute('x', x); l.setAttribute('y', y); l.setAttribute('font-size', '12'); };
    for (const k of [-6, -4, -2, 2, 4, 6]) tick(X(k) - 6, CY + 16, minus(k));
    for (const k of [-4, -2, 2, 4]) tick(CX + 6, Y(k) + 4, minus(k));
    tick(X(XR) - 12, CY - 8, 'x'); tick(CX + 8, Y(YR) + 14, 'y');

    const diag = K.s('line', { x1: X(-YR), y1: Y(-YR), x2: X(YR), y2: Y(YR), stroke: 'var(--fig-soft)', 'stroke-width': 1.6, 'stroke-dasharray': '6 6' }, plot);
    const bandD = K.s('g', {}, plot);
    const bandE = K.s('g', {}, plot);
    const branch = K.s('path', { fill: 'none', stroke: 'var(--fig-d)', 'stroke-width': 7, 'stroke-opacity': '.25', 'stroke-linecap': 'round' }, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-ink)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, plot);
    const ghost1 = K.s('path', { fill: 'none', 'stroke-width': 2.6, 'stroke-dasharray': '8 5' }, plot);
    const ghost2 = K.s('path', { fill: 'none', 'stroke-width': 2.6, 'stroke-dasharray': '3 5' }, plot);
    const drop = K.s('polyline', { fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1.4, 'stroke-dasharray': '4 4' }, plot);
    const link = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.6, 'stroke-dasharray': '3 4' }, plot);
    const dotM = K.s('circle', { r: 6, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const dotM2 = K.s('circle', { r: 6, stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const tagM = K.label(svg, 'lbl-a', 'M');
    const tagM2 = K.label(svg, 'lbl-d', "M′");
    const tagD = K.label(svg, 'lbl-a', 'D(f)');
    const tagE = K.label(svg, 'lbl-c', 'E(f)');
    const tagG1 = K.label(svg, 'lbl-b', '');
    const tagG2 = K.label(svg, 'lbl-c', '');
    [tagM, tagM2, tagD, tagE].forEach((t) => t.setAttribute('font-weight', '700'));
    tagD.setAttribute('x', X(-XR) + 8); tagD.setAttribute('y', CY - 10);
    tagE.setAttribute('x', CX - 46); tagE.setAttribute('y', Y(YR) + 16);
    tagG1.setAttribute('x', X(-XR) + 8); tagG1.setAttribute('y', Y(-YR) - 30);
    tagG2.setAttribute('x', X(-XR) + 8); tagG2.setAttribute('y', Y(-YR) - 10);

    const show = K.readout(read, {
      fn: 'функция:', D: 'D(f) =', E: 'E(f) =', par: 'чётность:', T: 'период:',
      mono: 'монотонность:', bnd: 'ограниченность:', pt: 'точка:', inv: 'обратная:',
    });

    const st = { fn: FUNCS[0], mode: 'none', x0: 1, t: 1 };
    let segs = [], brSegs = [], stop = () => {};

    const vis = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');
    const pathOf = (list, map) => list.map((seg) => seg.map(([x, y], i) => {
      const [u, v] = map(x, y);
      return `${i ? 'L' : 'M'}${X(u).toFixed(1)},${Y(v).toFixed(1)}`;
    }).join('')).join('');
    const ident = (x, y) => [x, y];
    const defined = (x) => st.fn.D.some(([a, b, ca, cb]) => (x > a || (ca && x === a)) && (x < b || (cb && x === b)));

    // Полоса промежутков на оси: horiz — ось Ox, иначе Oy.
    function band(gEl, list, horiz, color) {
      gEl.textContent = '';
      const lim = horiz ? XR : YR;
      for (const [a, b, ca, cb] of list) {
        const lo = Math.max(a, -lim - 1), hi = Math.min(b, lim + 1);
        if (lo >= hi) continue;
        const p = (v) => (horiz ? [X(v), CY] : [CX, Y(v)]);
        const [x1, y1] = p(lo), [x2, y2] = p(hi);
        K.s('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': 7, 'stroke-opacity': '.45' }, gEl);
        for (const [v, closed] of [[a, ca], [b, cb]]) {
          if (!isFinite(v) || Math.abs(v) > lim) continue;
          const [cx, cy] = p(v);
          K.s('circle', { cx, cy, r: 5, fill: closed ? color : 'var(--bg)', stroke: color, 'stroke-width': 2 }, gEl);
        }
      }
    }

    function pick(fn) {
      st.fn = fn;
      segs = sample(fn.f, -INF, INF);
      brSegs = fn.br ? sample(fn.f, fn.br[0], fn.br[1]) : segs;
      curve.setAttribute('d', pathOf(segs, ident));
      branch.setAttribute('d', pathOf(brSegs, ident));
      band(bandD, fn.D, true, 'var(--fig-a)');
      band(bandE, fn.E, false, 'var(--fig-c)');
      fnBtns.forEach((b) => mark(b, b.dataset.id === fn.id));
      run();
    }

    function mark(b, on) {
      b.className = on ? 'btn btn-primary' : 'btn';
      b.setAttribute('aria-pressed', String(on));
    }

    function setMode(m) {
      st.mode = st.mode === m ? 'none' : m;
      mark(bPar, st.mode === 'parity');
      mark(bInv, st.mode === 'inverse');
      run();
    }

    // Отражение разворачивается за DUR мс: t от 0 до 1.
    function run() {
      stop();
      if (st.mode === 'none') { st.t = 1; draw(); return; }
      stop = K.animate(DUR, (k) => { st.t = ease(k); draw(); });
    }

    function draw() {
      const fn = st.fn, t = st.t, mode = st.mode;
      vis(diag, mode === 'inverse');
      vis(branch, mode === 'inverse' && !!fn.br);
      vis(ghost1, mode !== 'none');
      vis(ghost2, mode === 'parity');
      vis(tagG1, mode !== 'none');
      vis(tagG2, mode === 'parity');

      if (mode === 'parity') {
        ghost1.setAttribute('stroke', 'var(--fig-b)');
        ghost1.setAttribute('d', pathOf(segs, (x, y) => [(1 - 2 * t) * x, y]));
        ghost2.setAttribute('stroke', 'var(--fig-c)');
        ghost2.setAttribute('d', pathOf(segs, (x, y) => [(1 - 2 * t) * x, (1 - 2 * t) * y]));
        tagG1.textContent = '- - отражение в Oy: y = f(−x)';
        tagG2.textContent = '··· поворот вокруг O: y = −f(−x)';
      } else if (mode === 'inverse') {
        ghost1.setAttribute('stroke', 'var(--fig-d)');
        ghost1.setAttribute('d', pathOf(brSegs, (x, y) => [x + (y - x) * t, y + (x - y) * t]));
        tagG1.textContent = '- - отражение в y = x: график обратной';
      }

      // точка M(x₀; f(x₀)) и её пара
      const x0 = st.x0, y0 = fn.f(x0);
      const okM = defined(x0) && isFinite(y0);
      const inView = okM && Math.abs(y0) <= YR;
      vis(dotM, inView); vis(tagM, inView); vis(drop, inView);
      if (inView) {
        dotM.setAttribute('cx', X(x0)); dotM.setAttribute('cy', Y(y0));
        drop.setAttribute('points', `${X(x0)},${CY} ${X(x0)},${Y(y0)} ${CX},${Y(y0)}`);
        tagM.setAttribute('x', X(x0) + 9); tagM.setAttribute('y', Y(y0) - 9);
      }

      let m2 = null, pt;
      const val = (x) => K.f(fn.f(x));
      if (!okM) {
        pt = `x₀ = ${K.f(x0, 1)} ∉ D(f): значения нет`;
      } else if (mode === 'inverse') {
        const onBr = !fn.br || (x0 >= fn.br[0] && x0 <= fn.br[1]);
        if (onBr) m2 = [y0, x0];
        pt = onBr ? `f(${K.f(x0, 1)}) = ${K.f(y0)}, значит f⁻¹(${K.f(y0)}) = ${K.f(x0, 1)}`
          : `x₀ = ${K.f(x0, 1)} вне ветки, на которой строится обратная`;
      } else if (mode === 'parity') {
        const okN = defined(-x0);
        if (okN) m2 = [-x0, fn.f(-x0)];
        pt = okN ? `f(${K.f(x0, 1)}) = ${val(x0)}, f(${K.f(-x0, 1)}) = ${val(-x0)}`
          : `f(${K.f(x0, 1)}) = ${val(x0)}, а −x₀ ∉ D(f)`;
      } else if (fn.T) {
        const x1 = x0 + fn.T <= XR ? x0 + fn.T : x0 - fn.T;
        if (defined(x1)) m2 = [x1, fn.f(x1)];
        pt = `f(${K.f(x0, 1)}) = ${val(x0)}, f(${K.f(x1, 2)}) = ${val(x1)}: сдвиг на ${x1 > x0 ? '+' : '−'}T`;
      } else {
        pt = `f(${K.f(x0, 1)}) = ${val(x0)}`;
      }

      const show2 = m2 && inView && Math.abs(m2[1]) <= YR && Math.abs(m2[0]) <= XR && st.t > 0.98;
      vis(dotM2, show2); vis(tagM2, show2); vis(link, show2);
      if (show2) {
        const color = mode === 'parity' ? 'var(--fig-b)' : 'var(--fig-d)';
        dotM2.setAttribute('fill', color);
        tagM2.setAttribute('class', mode === 'parity' ? 'lbl-b' : 'lbl-d');
        dotM2.setAttribute('cx', X(m2[0])); dotM2.setAttribute('cy', Y(m2[1]));
        tagM2.setAttribute('x', X(m2[0]) + 9); tagM2.setAttribute('y', Y(m2[1]) + 20);
        link.setAttribute('x1', X(x0)); link.setAttribute('y1', Y(y0));
        link.setAttribute('x2', X(m2[0])); link.setAttribute('y2', Y(m2[1]));
      }

      show({
        fn: `y = ${fn.name}`, D: fn.Dt, E: fn.Et, par: fn.parT,
        T: fn.T ? `основной период ${fn.Tt}` : 'не периодическая',
        mono: fn.mono, bnd: fn.bnd, pt, inv: fn.inv,
      });
    }

    const fnBtns = FUNCS.map((fn) => {
      const b = K.button(buttons, `y = ${fn.name}`, () => pick(fn));
      b.dataset.id = fn.id;
      return b;
    });
    const bPar = K.button(modes, 'Чётность: отразить график', () => setMode('parity'));
    const bInv = K.button(modes, 'Обратная: отразить в y = x', () => setMode('inverse'));
    mark(bPar, false); mark(bInv, false);
    const x0Slider = K.slider(controls, { label: 'x₀', min: -6, max: 6, step: 0.1, value: st.x0, show: (v) => K.f(v, 1) }, (v) => { st.x0 = v; draw(); });

    K.grab(svg, dotM, [x0Slider]);
    pick(FUNCS[0]);
  };
})(window);

// Метод Гаусса по шагам на расширенной матрице: прямой ход, проверка на «0 = c», обратный ход.
// Числа хранятся точными дробями, поэтому на экране нет округлений.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

  // ---------- дроби [p, q], q > 0 ----------
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
  const fr = (p, q = 1) => { if (q < 0) { p = -p; q = -q; } const d = gcd(p, q); return [p / d, q / d]; };
  const add = (a, b) => fr(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
  const mul = (a, b) => fr(a[0] * b[0], a[1] * b[1]);
  const div = (a, b) => fr(a[0] * b[1], a[1] * b[0]);
  const neg = (a) => [-a[0], a[1]];
  const isZero = (a) => a[0] === 0;
  const isOne = (a) => a[0] === a[1];
  const txt = (a) => (a[1] === 1 ? String(a[0]) : `${a[0]}/${a[1]}`).replace('-', '−');
  const coef = (a) => (a[1] === 1 ? (Math.abs(a[0]) === 1 ? '' : `${Math.abs(a[0])}·`) : `${txt([Math.abs(a[0]), a[1]])}·`);

  const EXAMPLES = {
    one: { name: 'одно решение', rows: [[1, 1, 1, 6], [1, -1, 2, 5], [2, 1, -1, 1]] },
    many: { name: 'бесконечно много', rows: [[1, 2, -1, 3, 12], [2, 1, 2, -1, 18], [1, -1, 3, -4, 6], [-1, 7, -11, 18, 6]] },
    none: { name: 'нет решений', rows: [[1, 1, 1, 1], [2, 1, -1, 3], [3, 2, 0, 5]] },
  };

  // Список снимков: матрица, подсвеченные строки, пояснение.
  function plan(rows) {
    let M = rows.map((r) => r.map((v) => fr(v)));
    const n = M[0].length - 1;
    const snaps = [{ M: M.map((r) => r.slice()), hl: [], text: 'Расширенная матрица (A | b). Справа от черты — свободные члены.' }];
    const push = (hl, text) => snaps.push({ M: M.map((r) => r.slice()), hl, text });
    const pivots = [];
    let r = 0;
    for (let c = 0; c < n && r < M.length; c++) {
      let p = -1;
      for (let i = r; i < M.length; i++) if (!isZero(M[i][c]) && (p < 0 || (isOne(M[i][c]) && !isOne(M[p][c])))) p = i;
      if (p < 0) continue;
      if (p !== r) { [M[r], M[p]] = [M[p], M[r]]; push([r, p], isZero(M[p][c])
        ? `Меняем местами строки ${ROMAN[r]} и ${ROMAN[p]}: на месте ведущего элемента стоял ноль.`
        : `Меняем местами строки ${ROMAN[r]} и ${ROMAN[p]}: ведущим удобнее сделать единицу.`); }
      if (!isOne(M[r][c])) {
        const k = M[r][c];
        M[r] = M[r].map((v) => div(v, k));
        push([r], `Делим строку ${ROMAN[r]} на ${txt(k)}: ведущий элемент стал 1.`);
      }
      const ops = [], changed = [];
      for (let i = r + 1; i < M.length; i++) {
        const k = M[i][c];
        if (isZero(k)) continue;
        M[i] = M[i].map((v, j) => add(v, neg(mul(k, M[r][j]))));
        ops.push(`${ROMAN[i]} ${k[0] > 0 ? '−' : '+'} ${coef(k)}${ROMAN[r]}`);
        changed.push(i);
      }
      if (ops.length) push(changed, `Нули под ведущей единицей: ${ops.join(', ')}. Это преобразование 3: к строке прибавляем другую с множителем.`);
      pivots.push([r, c]);
      // нулевые строки вычёркиваем, противоречивую — показываем и останавливаемся
      const bad = M.findIndex((row) => row.slice(0, n).every(isZero) && !isZero(row[n]));
      if (bad >= 0) {
        push([bad], `Строка ${ROMAN[bad]}: слева нули, справа ${txt(M[bad][n])}. Это уравнение 0 = ${txt(M[bad][n])}, оно не выполняется ни при каких x. Система несовместна: rg A = ${pivots.length}, rg(A | b) = ${pivots.length + 1}.`);
        return { snaps, verdict: 'нет решений' };
      }
      const zeros = M.map((row, i) => (row.every(isZero) ? i : -1)).filter((i) => i >= 0);
      if (zeros.length) {
        const names = zeros.map((i) => ROMAN[i]).join(', ');
        push(zeros, zeros.length === 1
          ? `Строка ${names} нулевая, это уравнение 0 = 0. Вычёркиваем.`
          : `Строки ${names} нулевые, это уравнения 0 = 0. Вычёркиваем.`);
        M = M.filter((row) => !row.every(isZero));
        push([], `Осталось ${M.length} строк${M.length === 1 ? 'а' : M.length < 5 ? 'и' : ''}.`);
      }
      r++;
    }
    const rank = pivots.length;
    push([], `Прямой ход закончен. Ненулевых строк ${rank}, поэтому rg A = rg(A | b) = ${rank}, неизвестных ${n}.`);
    // обратный ход
    for (let t = pivots.length - 1; t > 0; t--) {
      const [pr, pc] = pivots[t];
      const ops = [], changed = [];
      for (let i = 0; i < pr; i++) {
        const k = M[i][pc];
        if (isZero(k)) continue;
        M[i] = M[i].map((v, j) => add(v, neg(mul(k, M[pr][j]))));
        ops.push(`${ROMAN[i]} ${k[0] > 0 ? '−' : '+'} ${coef(k)}${ROMAN[pr]}`);
        changed.push(i);
      }
      if (ops.length) push(changed, `Обратный ход, нули над единицей в строке ${ROMAN[pr]}: ${ops.join(', ')}.`);
    }
    let verdict;
    if (rank === n) {
      verdict = 'одно решение';
      push([], `Слева единичная матрица, справа ответ: ${M.map((row, i) => `x${'₁₂₃₄₅'[i]} = ${txt(row[n])}`).join(', ')}.`);
    } else {
      verdict = 'бесконечно много решений';
      const free = [];
      for (let c = 0; c < n; c++) if (!pivots.some(([, pc]) => pc === c)) free.push(c);
      push([], `Ранг ${rank} < ${n}: свободных неизвестных ${n - rank} (${free.map((c) => `x${'₁₂₃₄₅'[c]}`).join(', ')}). Их можно брать любыми, базисные выражаются через них.`);
    }
    return { snaps, verdict };
  }

  g.DEMOS['gauss-steps'] = function (el) {
    const CW = 76, CH = 46, W = 520, H = 250;
    const { svg, buttons, read } = K.frame(el, {
      title: 'Метод Гаусса по шагам',
      note: 'Выбери пример и нажимай «Шаг вперёд». Подсвечены строки, которые меняются на этом шаге.',
      w: W, h: H, aria: 'Расширенная матрица системы, которая меняется по шагам метода Гаусса',
    });
    const layer = K.s('g', {}, svg);
    const show = K.readout(read, { step: 'Шаг', what: '' });
    const st = { key: 'one', idx: 0, data: plan(EXAMPLES.one.rows) };

    function draw() {
      layer.replaceChildren();
      const snap = st.data.snaps[st.idx];
      const M = snap.M, cols = M[0] ? M[0].length : 1;
      const x0 = (W - cols * CW) / 2 + 14, y0 = (H - M.length * CH) / 2;
      M.forEach((row, i) => {
        if (snap.hl.includes(i)) {
          K.s('rect', { x: x0 - 8, y: y0 + i * CH + 3, width: cols * CW + 16, height: CH - 6, rx: 8, fill: 'var(--fig-a)', 'fill-opacity': '.16' }, layer);
        }
        const lab = K.label(layer, 'lbl-m', ROMAN[i]);
        lab.setAttribute('x', x0 - 18); lab.setAttribute('y', y0 + i * CH + CH / 2 + 6); lab.setAttribute('text-anchor', 'end');
        row.forEach((v, j) => {
          const t = K.label(layer, j === cols - 1 ? 'lbl-b' : '', txt(v));
          t.setAttribute('x', x0 + j * CW + CW / 2); t.setAttribute('y', y0 + i * CH + CH / 2 + 7);
          t.setAttribute('text-anchor', 'middle'); t.style.fontSize = '19px';
        });
      });
      if (M.length) {
        const bx = x0 + (cols - 1) * CW;
        K.s('line', { x1: bx, y1: y0 + 4, x2: bx, y2: y0 + M.length * CH - 4, stroke: 'var(--fig-soft)', 'stroke-width': 1.6 }, layer);
        const yb = y0 + 2, ye = y0 + M.length * CH - 2;
        K.s('path', { d: `M ${x0 - 2} ${yb} q -12 0 -12 12 V ${ye - 12} q 0 12 12 12`, fill: 'none', stroke: 'var(--fig-ink)', 'stroke-width': 1.6 }, layer);
        const xr = x0 + cols * CW + 2;
        K.s('path', { d: `M ${xr} ${yb} q 12 0 12 12 V ${ye - 12} q 0 12 -12 12`, fill: 'none', stroke: 'var(--fig-ink)', 'stroke-width': 1.6 }, layer);
      }
      show({ step: `${st.idx + 1} из ${st.data.snaps.length}`, what: snap.text });
      back.disabled = st.idx === 0;
      next.disabled = st.idx === st.data.snaps.length - 1;
    }

    const choose = (key) => { st.key = key; st.data = plan(EXAMPLES[key].rows); st.idx = 0; draw(); };
    const next = K.button(buttons, 'Шаг вперёд', () => { if (st.idx < st.data.snaps.length - 1) { st.idx++; draw(); } });
    const back = K.button(buttons, 'Шаг назад', () => { if (st.idx > 0) { st.idx--; draw(); } });
    for (const key of Object.keys(EXAMPLES)) K.button(buttons, `Пример: ${EXAMPLES[key].name}`, () => choose(key));
    draw();
  };
})(window);

// Градиент и производная по направлению на контурной карте.
// Слева карта линий уровня z = f(x, y), точка P (её можно тащить), стрелка grad f и единичный вектор e.
// Справа график ∂f/∂e = |grad f|·cos φ в зависимости от угла φ между grad f и e.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  const FUNS = [
    { name: 'чаша', formula: 'f = x²/2 + y²', f: (x, y) => x * x / 2 + y * y },
    { name: 'седло', formula: 'f = (x² − y²)/2', f: (x, y) => (x * x - y * y) / 2 },
    {
      name: 'два холма', formula: 'f = 3e^(−((x−1)² + (y−0,6)²)/1,6) + 2e^(−(x+1,2)² − (y+1)²)',
      f: (x, y) => 3 * Math.exp(-((x - 1) ** 2 + (y - 0.6) ** 2) / 1.6) + 2 * Math.exp(-((x + 1.2) ** 2) - (y + 1) ** 2),
    },
  ];
  const R = 3;          // карта: квадрат [−R, R] × [−R, R]
  const N = 60;         // клеток сетки для линий уровня
  const MAP = 400, MX = 10, MY = 10;
  const S = MAP / (2 * R); // пикселей в единице длины

  const X = (x) => MX + (x + R) * S;
  const Y = (y) => MY + (R - y) * S;

  // «Круглый» шаг уровней: 1, 2 или 5 на степень десяти.
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : 5) * p;
  }

  // Отрезки линии уровня f = c по сетке значений v (marching squares).
  function contour(v, c) {
    const segs = [];
    const h = (2 * R) / N;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const x0 = -R + i * h, y0 = -R + j * h;
        const q = [[x0, y0, v[i][j]], [x0 + h, y0, v[i + 1][j]], [x0 + h, y0 + h, v[i + 1][j + 1]], [x0, y0 + h, v[i][j + 1]]];
        const pts = [];
        for (let k = 0; k < 4; k++) {
          const a = q[k], b = q[(k + 1) % 4];
          if ((a[2] >= c) !== (b[2] >= c)) {
            const t = (c - a[2]) / (b[2] - a[2]);
            pts.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
          }
        }
        if (pts.length >= 2) segs.push([pts[0], pts[1]]);
        if (pts.length === 4) segs.push([pts[2], pts[3]]);
      }
    }
    return segs;
  }

  const pathOf = (segs) => segs.map(([a, b]) => `M${X(a[0]).toFixed(1)} ${Y(a[1]).toFixed(1)}L${X(b[0]).toFixed(1)} ${Y(b[1]).toFixed(1)}`).join('');
  const lvl = (c) => (Math.abs(c) < 1e-9 ? '0' : String(Number(c.toFixed(2))).replace('-', '−').replace('.', ','));

  g.DEMOS['gradient-field'] = function (el) {
    const W = 660, H = 420;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Градиент и производная по направлению',
      note: 'Тащи точку P по карте или двигай ползунки. Стрелка grad f всегда поперёк линии уровня. Крути единичный вектор e: производная по направлению равна |grad f|·cos φ, она наибольшая при φ = 0 и равна нулю, когда e идёт вдоль линии уровня.',
      w: W, h: H, aria: 'Карта линий уровня функции двух переменных, точка P со стрелкой градиента и вращаемым единичным вектором e; справа график производной по направлению от угла',
    });

    K.s('rect', { x: MX, y: MY, width: MAP, height: MAP, fill: 'none', stroke: 'var(--line)' }, svg);
    const clip = K.s('clipPath', { id: 'gf-clip' }, K.s('defs', {}, svg));
    K.s('rect', { x: MX, y: MY, width: MAP, height: MAP }, clip);
    const mapG = K.s('g', { 'clip-path': 'url(#gf-clip)' }, svg);
    const levelsG = K.s('path', { fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1.1 }, mapG);
    const fieldG = K.s('g', {}, mapG);
    const ownLevel = K.s('path', { fill: 'none', stroke: 'var(--fig-d)', 'stroke-width': 2.2 }, mapG);
    const labelsG = K.s('g', { class: 'small-lbl' }, svg);
    const tangent = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 1.6, 'stroke-dasharray': '6 5' }, svg);
    const gradA = K.arrow(svg, 'vec-a', 3);
    const eA = K.arrow(svg, 'vec-t', 3);
    const dot = K.s('circle', { r: 6, fill: 'var(--fig-ink)', style: 'cursor: grab' }, svg);
    const lp = K.label(svg, '', 'P'), lg = K.label(svg, 'lbl-c', 'grad f'), le = K.label(svg, 'lbl-b', 'e');

    // график ∂f/∂e(φ)
    const GX = 440, GW = 200, GY = 150, GA = 80; // ось φ на высоте GY, амплитуда GA
    const gx = (phi) => GX + ((phi + 180) / 360) * GW;
    K.s('path', { d: `M${GX} ${GY}H${GX + GW}M${gx(0)} ${GY - GA - 16}V${GY + GA + 16}`, stroke: 'var(--fig-soft)', 'stroke-width': 1 }, svg);
    K.s('path', { d: `M${GX} ${GY - GA}H${GX + GW}M${GX} ${GY + GA}H${GX + GW}`, stroke: 'var(--line)', 'stroke-dasharray': '3 4' }, svg);
    let cosPath = '';
    for (let k = 0; k <= 72; k++) {
      const phi = -180 + k * 5;
      cosPath += `${k ? 'L' : 'M'}${gx(phi).toFixed(1)} ${(GY - GA * Math.cos((phi * Math.PI) / 180)).toFixed(1)}`;
    }
    K.s('path', { d: cosPath, fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 2.2 }, svg);
    const marker = K.s('circle', { r: 6, fill: 'var(--fig-b)' }, svg);
    const t1 = K.label(svg, 'lbl-a', '∂f/∂e'); t1.setAttribute('text-anchor', 'end'); t1.setAttribute('x', gx(0) - 6); t1.setAttribute('y', GY - GA - 22);
    const tMax = K.label(svg, 'lbl-m', '|grad f|'); tMax.setAttribute('x', GX + GW - 52); tMax.setAttribute('y', GY - GA - 6);
    const tMin = K.label(svg, 'lbl-m', '−|grad f|'); tMin.setAttribute('x', GX + GW - 64); tMin.setAttribute('y', GY + GA + 18);
    [[-180, '−180°'], [-90, '−90°'], [90, '90°'], [180, '180°']].forEach(([phi, txt]) => {
      const t = K.label(svg, Math.abs(phi) === 90 ? 'lbl-m wide-only' : 'lbl-m', txt); t.setAttribute('x', gx(phi) - 14); t.setAttribute('y', GY + 18); t.setAttribute('font-size', '12');
    });
    const tphi = K.label(svg, '', 'φ'); tphi.setAttribute('x', GX + GW - 8); tphi.setAttribute('y', GY - 6);
    const tFun = K.label(svg, '', ''); tFun.setAttribute('x', GX - 6); tFun.setAttribute('y', 300); tFun.setAttribute('font-size', '13');
    const tVerdict = K.label(svg, 'lbl-d wide-only', ''); tVerdict.setAttribute('x', GX - 6); tVerdict.setAttribute('y', 330); tVerdict.setAttribute('font-size', '13');
    const tVerdict2 = K.label(svg, 'lbl-d wide-only', ''); tVerdict2.setAttribute('x', GX - 6); tVerdict2.setAttribute('y', 350); tVerdict2.setAttribute('font-size', '13');

    const st = { fi: 0, px: 1.2, py: 0.8, theta: 120, field: false, gScale: 1 };
    const show = K.readout(read, {
      grad: 'grad f(P) =', len: '|grad f| =', phi: 'угол φ между grad f и e:',
      d: '∂f/∂e = |grad f|·cos φ =', num: 'проверка (f(P + t·e) − f(P))/t при t = 0,001:',
    });

    const fun = () => FUNS[st.fi].f;
    const grad = (x, y) => {
      const f = fun(), h = 1e-5;
      return [(f(x + h, y) - f(x - h, y)) / (2 * h), (f(x, y + h) - f(x, y - h)) / (2 * h)];
    };

    // Линии уровня с подписями и масштаб стрелки градиента — один раз на функцию.
    function drawMap() {
      const f = fun(), h = (2 * R) / N, v = [];
      let lo = Infinity, hi = -Infinity, sum = 0;
      for (let i = 0; i <= N; i++) {
        v.push([]);
        for (let j = 0; j <= N; j++) {
          const z = f(-R + i * h + 1e-7, -R + j * h + 1e-7);
          v[i].push(z); lo = Math.min(lo, z); hi = Math.max(hi, z);
        }
      }
      st.v = v;
      const step = niceStep((hi - lo) / 10);
      let d = '';
      labelsG.replaceChildren();
      const placed = [];
      for (let c = Math.ceil(lo / step) * step; c < hi; c += step) {
        const segs = contour(v, c);
        if (!segs.length) continue;
        d += pathOf(segs);
        // подпись уровня: точка подальше от краёв и от других подписей
        const cand = segs.map(([a, b]) => [(X(a[0]) + X(b[0])) / 2, (Y(a[1]) + Y(b[1])) / 2])
          .filter(([sx, sy]) => sx > MX + 16 && sx < MX + MAP - 24 && sy > MY + 16 && sy < MY + MAP - 10)
          .sort((p, q) => (q[0] - q[1]) - (p[0] - p[1]));
        const spot = cand.find(([sx, sy]) => placed.every(([u, w]) => Math.hypot(sx - u, sy - w) > 34));
        if (spot) {
          placed.push(spot);
          const t = K.label(labelsG, 'lbl-m', lvl(c));
          t.setAttribute('x', spot[0] - 6); t.setAttribute('y', spot[1] + 4); t.setAttribute('font-size', '12');
          t.setAttribute('style', 'paint-order: stroke; stroke: var(--bg); stroke-width: 4px');
        }
      }
      levelsG.setAttribute('d', d);
      // средняя длина градиента по сетке → масштаб стрелки
      for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) sum += Math.hypot(...grad(-R + i * 0.6, -R + j * 0.6));
      st.gScale = 90 / (sum / 121);
      drawField();
      tFun.textContent = FUNS[st.fi].formula.length > 26 ? 'f — два холма' : FUNS[st.fi].formula;
    }

    function drawField() {
      fieldG.replaceChildren();
      if (!st.field) return;
      let mx = 0;
      const pts = [];
      for (let i = 0; i < 11; i++) for (let j = 0; j < 11; j++) {
        const x = -R + 0.3 + i * 0.54, y = -R + 0.3 + j * 0.54, gr = grad(x, y);
        pts.push([x, y, gr]); mx = Math.max(mx, Math.hypot(gr[0], gr[1]));
      }
      pts.forEach(([x, y, gr]) => {
        const len = Math.hypot(gr[0], gr[1]);
        if (len < 1e-6) return;
        const L = 8 + 16 * (len / mx);
        const a = K.arrow(fieldG, 'vec-n', 1.4);
        a.el.setAttribute('opacity', '.75');
        a.set(X(x), Y(y), X(x) + (L * gr[0]) / len, Y(y) - (L * gr[1]) / len);
      });
    }

    function draw() {
      const f = fun(), [gx0, gy0] = grad(st.px, st.py), G = Math.hypot(gx0, gy0);
      const sx = X(st.px), sy = Y(st.py);
      const th = (st.theta * Math.PI) / 180, ex = Math.cos(th), ey = Math.sin(th);
      // линия уровня через P и касательная к ней
      ownLevel.setAttribute('d', pathOf(contour(st.v, f(st.px, st.py))));
      if (G > 1e-6) {
        const tx = -gy0 / G, ty = gx0 / G;
        tangent.setAttribute('x1', sx - 70 * tx); tangent.setAttribute('y1', sy + 70 * ty);
        tangent.setAttribute('x2', sx + 70 * tx); tangent.setAttribute('y2', sy - 70 * ty);
        tangent.setAttribute('visibility', 'visible');
      } else tangent.setAttribute('visibility', 'hidden');
      const glen = Math.min(170, G * st.gScale);
      if (G > 1e-6) gradA.set(sx, sy, sx + (glen * gx0) / G, sy - (glen * gy0) / G); else gradA.hide();
      eA.set(sx, sy, sx + S * ex, sy - S * ey);
      dot.setAttribute('cx', sx); dot.setAttribute('cy', sy);
      lp.setAttribute('x', sx - 18); lp.setAttribute('y', sy + 20);
      lg.setAttribute('x', sx + (G > 1e-6 ? ((glen + 8) * gx0) / G : 0) - 10);
      lg.setAttribute('y', sy - (G > 1e-6 ? ((glen + 8) * gy0) / G : 0) + 4);
      lg.setAttribute('visibility', G > 1e-6 ? 'visible' : 'hidden');
      // числа на линиях уровня под буквами P и grad f прячем
      const gxL = +lg.getAttribute('x'), gyL = +lg.getAttribute('y');
      labelsG.querySelectorAll('text').forEach((t) => {
        const x = +t.getAttribute('x'), y = +t.getAttribute('y');
        const underP = Math.abs(x - (sx - 14)) < 24 && Math.abs(y - (sy + 18)) < 22;
        const underG = G > 1e-6 && x > gxL - 22 && x < gxL + 86 && Math.abs(y - gyL) < 22;
        t.setAttribute('visibility', underP || underG ? 'hidden' : 'visible');
      });
      le.setAttribute('x', sx + (S + 10) * ex - 4); le.setAttribute('y', sy - (S + 10) * ey + 5);

      // угол φ от grad f к e, в (−180°, 180°]
      let phi = 0;
      if (G > 1e-6) {
        phi = ((st.theta - (Math.atan2(gy0, gx0) * 180) / Math.PI) % 360 + 540) % 360 - 180;
        if (phi === -180) phi = 180;
      }
      const dfe = gx0 * ex + gy0 * ey;
      const t = 1e-3, num = (f(st.px + t * ex, st.py + t * ey) - f(st.px, st.py)) / t;
      marker.setAttribute('cx', gx(phi));
      marker.setAttribute('cy', GY - GA * (G > 1e-6 ? Math.cos((phi * Math.PI) / 180) : 0));
      let v1 = '', v2 = '';
      if (G < 1e-6) { v1 = 'grad f = 0: точка стационарная'; v2 = 'все ∂f/∂e = 0'; }
      else if (Math.abs(phi) < 2.5) { v1 = 'φ = 0: e по градиенту'; v2 = 'наибольший рост, |grad f|'; }
      else if (Math.abs(Math.abs(phi) - 90) < 2.5) { v1 = 'φ = ±90°: вдоль линии уровня'; v2 = 'f не меняется, ∂f/∂e = 0'; }
      else if (Math.abs(phi) > 177.5) { v1 = 'φ = 180°: против градиента'; v2 = 'наибольшее убывание'; }
      tVerdict.textContent = v1; tVerdict2.textContent = v2;
      show({
        grad: `(${K.f(gx0)}; ${K.f(gy0)})`, len: K.f(G),
        phi: (G > 1e-6 ? `${K.f(phi, 0)}°` : 'не определён') + (v2 ? ` — ${v2}` : ''),
        d: K.f(Math.abs(dfe) < 5e-3 ? 0 : dfe), num: K.f(Math.abs(num) < 5e-3 ? 0 : num),
      });
    }

    // перетаскивание точки P
    const toMap = (evt) => {
      const pt = svg.createSVGPoint(); pt.x = evt.clientX; pt.y = evt.clientY;
      const q = pt.matrixTransform(svg.getScreenCTM().inverse());
      const clamp = (u) => Math.max(-2.8, Math.min(2.8, u));
      return [clamp((q.x - MX) / S - R), clamp(R - (q.y - MY) / S)];
    };
    let drag = false;
    const moveTo = (evt) => {
      [st.px, st.py] = toMap(evt);
      st.px = Math.round(st.px * 10) / 10; st.py = Math.round(st.py * 10) / 10;
      sxSl.set(st.px); sySl.set(st.py); draw();
    };
    svg.addEventListener('pointerdown', (evt) => {
      const pt = svg.createSVGPoint(); pt.x = evt.clientX; pt.y = evt.clientY;
      const s = pt.matrixTransform(svg.getScreenCTM().inverse());
      if (s.x > MX + MAP || s.y > MY + MAP) return;
      drag = true; svg.setPointerCapture(evt.pointerId); moveTo(evt);
    });
    svg.addEventListener('pointermove', (evt) => { if (drag) moveTo(evt); });
    svg.addEventListener('pointerup', () => { drag = false; });
    svg.addEventListener('pointercancel', () => { drag = false; });

    const thSl = K.slider(controls, { label: 'угол вектора e с осью Ox', min: 0, max: 359, step: 1, value: st.theta, show: (v) => `${v}°` }, (v) => { st.theta = v; draw(); });
    const sxSl = K.slider(controls, { label: 'x точки P', min: -2.8, max: 2.8, step: 0.1, value: st.px, show: (v) => K.f(v, 1) }, (v) => { st.px = v; draw(); });
    const sySl = K.slider(controls, { label: 'y точки P', min: -2.8, max: 2.8, step: 0.1, value: st.py, show: (v) => K.f(v, 1) }, (v) => { st.py = v; draw(); });

    FUNS.forEach((F0, i) => K.button(buttons, F0.name, () => { st.fi = i; drawMap(); draw(); }));
    const gradAngle = () => { const [a, b] = grad(st.px, st.py); return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360; };
    K.button(buttons, 'e по grad f', () => { st.theta = gradAngle(); thSl.set(Math.round(st.theta) % 360); draw(); });
    K.button(buttons, 'e вдоль линии уровня', () => { st.theta = (gradAngle() + 90) % 360; thSl.set(Math.round(st.theta) % 360); draw(); });
    const fb = K.button(buttons, 'Показать поле градиентов', () => {
      st.field = !st.field;
      fb.textContent = st.field ? 'Скрыть поле градиентов' : 'Показать поле градиентов';
      drawField();
    });

    drawMap();
    draw();
  };
})(window);

// Гипербола x²/a² − y²/b² = 1: основной прямоугольник 2a×2b, асимптоты y = ±(b/a)x,
// фокусы, директрисы и точка M на ветви. Табло проверяет ||MF−| − |MF+|| = 2a и |MF|/d = ε.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  g.DEMOS['hyperbola-asymptotes'] = function (el) {
    const W = 560, H = 440, S = 30, CX = 280, CY = 220;
    const RX = 9, RY = 7; // видимая область: |x| ≤ 9, |y| ≤ 7
    const X = (x) => CX + x * S, Y = (y) => CY - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Гипербола, её прямоугольник и асимптоты',
      note: 'Ползунки a и b меняют полуоси. Пунктирные диагонали прямоугольника 2a×2b и есть асимптоты: ветви прижимаются к ним, но не касаются. Двигай точку M и смотри на табло: разность расстояний до фокусов всё время равна 2a.',
      w: W, h: H, aria: 'Гипербола с двумя ветвями, основной прямоугольник, асимптоты, фокусы, директрисы и точка M на ветви',
    });

    const clipId = 'hy-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: X(-RX), y: Y(RY), width: 2 * RX * S, height: 2 * RY * S }, clip);

    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1, opacity: '.6' }, svg);
    for (let k = -RX; k <= RX; k++) K.s('line', { x1: X(k), y1: Y(-RY), x2: X(k), y2: Y(RY) }, grid);
    for (let k = -RY; k <= RY; k++) K.s('line', { x1: X(-RX), y1: Y(k), x2: X(RX), y2: Y(k) }, grid);
    K.s('line', { x1: X(-RX), y1: CY, x2: X(RX), y2: CY, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: CX, y1: Y(-RY), x2: CX, y2: Y(RY), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    const lx = K.label(svg, 'lbl-m', 'x'); lx.setAttribute('x', X(RX) - 12); lx.setAttribute('y', CY - 8);
    const ly = K.label(svg, 'lbl-m', 'y'); ly.setAttribute('x', CX + 8); ly.setAttribute('y', Y(RY) + 16);

    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const rect = K.s('rect', { fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1.4, 'stroke-dasharray': '5 4' }, plot);
    const as1 = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.6, 'stroke-dasharray': '9 5' }, plot);
    const as2 = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.6, 'stroke-dasharray': '9 5' }, plot);
    const dirL = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 1.6, 'stroke-dasharray': '3 5' }, plot);
    const dirR = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 1.6, 'stroke-dasharray': '3 5' }, plot);
    const conj = K.s('path', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 2.4, 'stroke-dasharray': '7 4' }, plot);
    const branches = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linecap': 'round' }, plot);
    const segM = K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 2, opacity: '.75' }, plot);
    const segP = K.s('line', { stroke: 'var(--fig-c)', 'stroke-width': 2, opacity: '.75' }, plot);
    const segD = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2 }, plot);

    const fM = K.s('circle', { r: 5, fill: 'var(--fig-ink)' }, svg);
    const fP = K.s('circle', { r: 5, fill: 'var(--fig-ink)' }, svg);
    const vL = K.s('circle', { r: 3.5, fill: 'var(--fig-soft)' }, svg);
    const vR = K.s('circle', { r: 3.5, fill: 'var(--fig-soft)' }, svg);
    const dot = K.s('circle', { r: 7, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const lfM = K.label(svg, 'lbl-a', 'F−'), lfP = K.label(svg, 'lbl-c', 'F+'), lM = K.label(svg, 'lbl-c', 'M');
    const la = K.label(svg, 'lbl-m', 'a'), lb = K.label(svg, 'lbl-m', 'b');
    for (const t of [lfM, lfP, lM]) t.setAttribute('font-weight', '700');

    const st = { a: 4, b: 3, u: 0.45, left: false, conj: false };
    const show = K.readout(read, {
      c: 'c = √(a² + b²) =', eps: 'ε = c/a =', asym: 'асимптоты y = ±(b/a)·x:', dir: 'директрисы x = ±a/ε =',
      r: '|MF−| и |MF+|:', diff: '||MF−| − |MF+|| =', ratio: '',
    });
    const say = K.readout(read, { msg: '' });
    const f = K.f;

    // Ветвь x = ±a·ch t, y = b·sh t; t ограничен так, чтобы ветвь доходила до края рисунка.
    const ch = Math.cosh, sh = Math.sinh;
    function tMax(a, b) { return Math.min(Math.asinh((RY + 1) / b), Math.acosh(Math.max(1, (RX + 1) / a))); }
    function branchPath(fx, fy, T) {
      let d = '';
      for (let i = 0; i <= 90; i++) {
        const t = -T + (2 * T * i) / 90;
        d += `${i ? 'L' : 'M'}${X(fx(t)).toFixed(1)},${Y(fy(t)).toFixed(1)}`;
      }
      return d;
    }

    function draw() {
      const { a, b } = st;
      const c = Math.hypot(a, b), eps = c / a, xd = a / eps, k = b / a;
      // прямоугольник и асимптоты
      rect.setAttribute('x', X(-a)); rect.setAttribute('y', Y(b));
      rect.setAttribute('width', 2 * a * S); rect.setAttribute('height', 2 * b * S);
      const L = 30;
      as1.setAttribute('x1', X(-L)); as1.setAttribute('y1', Y(-k * L)); as1.setAttribute('x2', X(L)); as1.setAttribute('y2', Y(k * L));
      as2.setAttribute('x1', X(-L)); as2.setAttribute('y1', Y(k * L)); as2.setAttribute('x2', X(L)); as2.setAttribute('y2', Y(-k * L));
      la.setAttribute('x', X(a / 2) - 4); la.setAttribute('y', CY + 18);
      lb.setAttribute('x', CX + 6); lb.setAttribute('y', Y(b / 2) + 5);
      // директрисы
      for (const [node, x] of [[dirL, -xd], [dirR, xd]]) {
        node.setAttribute('x1', X(x)); node.setAttribute('y1', Y(RY)); node.setAttribute('x2', X(x)); node.setAttribute('y2', Y(-RY));
      }
      // ветви
      const T = tMax(a, b);
      branches.setAttribute('d', branchPath((t) => a * ch(t), (t) => b * sh(t), T) + branchPath((t) => -a * ch(t), (t) => b * sh(t), T));
      if (st.conj) {
        const Tc = Math.min(Math.asinh((RX + 1) / a), Math.acosh(Math.max(1, (RY + 1) / b)));
        conj.setAttribute('d', branchPath((t) => a * sh(t), (t) => b * ch(t), Tc) + branchPath((t) => a * sh(t), (t) => -b * ch(t), Tc));
        conj.setAttribute('visibility', 'visible');
      } else conj.setAttribute('visibility', 'hidden');
      // фокусы и вершины
      const vis = (node, x) => node.setAttribute('visibility', Math.abs(x) <= RX ? 'visible' : 'hidden');
      fM.setAttribute('cx', X(-c)); fM.setAttribute('cy', CY); vis(fM, c); vis(lfM, c);
      fP.setAttribute('cx', X(c)); fP.setAttribute('cy', CY); vis(fP, c); vis(lfP, c);
      lfM.setAttribute('x', X(-c) - 10); lfM.setAttribute('y', CY + 22);
      lfP.setAttribute('x', X(c) - 8); lfP.setAttribute('y', CY + 22);
      vL.setAttribute('cx', X(-a)); vL.setAttribute('cy', CY);
      vR.setAttribute('cx', X(a)); vR.setAttribute('cy', CY);
      // точка M
      const tm = st.u * Math.min(T, 2.2);
      const mx = (st.left ? -1 : 1) * a * ch(tm), my = b * sh(tm);
      dot.setAttribute('cx', X(mx)); dot.setAttribute('cy', Y(my));
      lM.setAttribute('x', X(mx) + (st.left ? -22 : 10)); lM.setAttribute('y', Y(my) - 10);
      segM.setAttribute('x1', X(mx)); segM.setAttribute('y1', Y(my)); segM.setAttribute('x2', X(-c)); segM.setAttribute('y2', CY);
      segP.setAttribute('x1', X(mx)); segP.setAttribute('y1', Y(my)); segP.setAttribute('x2', X(c)); segP.setAttribute('y2', CY);
      const xdM = st.left ? -xd : xd;
      segD.setAttribute('x1', X(mx)); segD.setAttribute('y1', Y(my)); segD.setAttribute('x2', X(xdM)); segD.setAttribute('y2', Y(my));
      const rM = Math.hypot(mx + c, my), rP = Math.hypot(mx - c, my), d = Math.abs(mx - xdM);
      const near = st.left ? rM : rP;
      show({
        c: f(c), eps: `${f(c)} / ${f(a, 1)} = ${f(eps, 3)}`,
        asym: `y = ±${f(k, 3)}·x`, dir: `±${f(xd)}`,
        r: `${f(rM)} и ${f(rP)}`, diff: `${f(Math.abs(rM - rP))} = 2a = ${f(2 * a, 1)}`,
        ratio: st.left
          ? `|MF−| / d = ${f(near)} / ${f(d)} = ${f(near / d, 3)} = ε (d — до левой директрисы)`
          : `|MF+| / d = ${f(near)} / ${f(d)} = ${f(near / d, 3)} = ε (d — до правой директрисы)`,
      });
      if (st.conj) {
        const e2 = c / b;
        say({ msg: `Сопряжённая гипербола −x²/a² + y²/b² = 1 (синий пунктир): те же асимптоты и тот же прямоугольник, ветви вверх и вниз, фокусы (0; ±${f(c)}), ε' = c/b = ${f(e2, 3)}. Проверка: 1/ε² + 1/ε'² = ${f(1 / (eps * eps) + 1 / (e2 * e2), 3)}.${Math.abs(a - b) < 1e-9 ? ' Сейчас a = b: обе гиперболы равносторонние, ε = ε\' = √2.' : ''}` });
      } else if (Math.abs(a - b) < 1e-9) {
        say({ msg: 'a = b: гипербола равносторонняя. Асимптоты y = ±x перпендикулярны, прямоугольник стал квадратом, ε = √2 ≈ 1,414.' });
      } else if (k > 1.6) {
        say({ msg: 'b заметно больше a: асимптоты крутые, ветви раскрыты широко, ε велик. Директрисы прижались к центру.' });
      } else if (k < 0.45) {
        say({ msg: 'b мало по сравнению с a: ветви сплющены к оси x, ε близок к 1, директрисы почти дошли до вершин.' });
      } else {
        say({ msg: 'Директрисы x = ±a/ε стоят между центром и вершинами: a/ε < a, потому что ε > 1.' });
      }
    }

    const sa = K.slider(controls, { label: 'a (действительная полуось)', min: 1, max: 5, step: 0.5, value: st.a, show: (v) => f(v, 1) }, (v) => { st.a = v; draw(); });
    const sb = K.slider(controls, { label: 'b (мнимая полуось)', min: 0.5, max: 5, step: 0.5, value: st.b, show: (v) => f(v, 1) }, (v) => { st.b = v; draw(); });
    const su = K.slider(controls, { label: 'положение M на ветви', min: -1, max: 1, step: 0.02, value: st.u, show: (v) => (v === 0 ? 'вершина' : v > 0 ? 'выше оси' : 'ниже оси') }, (v) => { st.u = v; draw(); });

    const bConj = K.button(buttons, 'Сопряжённая гипербола', () => {
      st.conj = !st.conj;
      bConj.setAttribute('aria-pressed', String(st.conj));
      draw();
    });
    bConj.setAttribute('aria-pressed', 'false');
    K.grab(svg, dot, [su]);
    K.button(buttons, 'M на другую ветвь', () => { st.left = !st.left; draw(); });
    K.button(buttons, 'Равносторонняя: b = a', () => { st.b = st.a; sb.set(st.b); draw(); });
    K.button(buttons, 'Вернуть пример', () => {
      Object.assign(st, { a: 4, b: 3, u: 0.45, left: false, conj: false });
      sa.set(4); sb.set(3); su.set(0.45); bConj.setAttribute('aria-pressed', 'false');
      draw();
      say({ msg: 'x²/16 − y²/9 = 1: c = 5, ε = 1,25, асимптоты y = ±0,75x, директрисы x = ±3,2.' });
    });
    draw();
  };
})(window);

// Матрица 2×2 как преобразование плоскости: буква F переходит в свой образ.
// Обратная матрица возвращает образ на место; при det = 0 фигура сплющена и вернуть её нельзя.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R = 6; // сетка от −6 до 6
  // буква F: несимметричная, чтобы были видны и поворот, и отражение
  const SHAPE = [[0, 0], [0.9, 0], [0.9, 1.2], [1.9, 1.2], [1.9, 2], [0.9, 2], [0.9, 2.6], [2.4, 2.6], [2.4, 3.4], [0, 3.4]];

  g.DEMOS['inverse-map'] = function (el) {
    const W = 500, H = 500, S = 38, C = W / 2;
    const X = (x) => C + x * S, Y = (y) => C - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Обратная матрица отменяет преобразование',
      note: 'Пунктир — исходная буква F, закрашенная — её образ после умножения на A. Кнопка «Применить A⁻¹» возвращает образ на место. Сделай det A = 0 и попробуй вернуть.',
      w: W, h: H, aria: 'Буква F на клетчатой плоскости и её образ после умножения на матрицу',
    });

    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -R; k <= R; k++) {
      K.s('line', { x1: X(k), y1: Y(-R), x2: X(k), y2: Y(R) }, grid);
      K.s('line', { x1: X(-R), y1: Y(k), x2: X(R), y2: Y(k) }, grid);
    }
    K.s('line', { x1: X(-R), y1: C, x2: X(R), y2: C, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: C, y1: Y(-R), x2: C, y2: Y(R), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    const pts = (P) => P.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ');
    K.s('polygon', { points: pts(SHAPE), fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1.6, 'stroke-dasharray': '5 4' }, svg);
    const img = K.s('polygon', { 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
    const e1 = K.arrow(svg, 'vec-u', 2.6), e2 = K.arrow(svg, 'vec-t', 2.6);

    const st = { a: 1, b: 1, c: -0.5, d: 1, s: 1 };
    let stopAnim = () => {};
    const minus = (v) => K.f(v, Number.isInteger(v) ? 0 : 2);
    const show = K.readout(read, { m: 'A =', det: 'det A =', inv: 'A⁻¹ =' });
    const say = K.readout(read, { msg: '' });

    const det = () => st.a * st.d - st.b * st.c;
    const apply = ([x, y]) => [st.a * x + st.b * y, st.c * x + st.d * y];

    function draw() {
      const D = det();
      // s = 1: образ под действием A; s = 0: исходная фигура
      const cur = SHAPE.map((p) => { const q = apply(p); return [p[0] + st.s * (q[0] - p[0]), p[1] + st.s * (q[1] - p[1])]; });
      img.setAttribute('points', pts(cur));
      const col = Math.abs(D) < 1e-9 ? 'var(--fig-c)' : 'var(--fig-a)';
      img.setAttribute('fill', col); img.setAttribute('fill-opacity', '.22'); img.setAttribute('stroke', col);
      // столбцы матрицы — куда уходят базисные векторы
      const u = [1 + st.s * (st.a - 1), st.s * st.c], v = [st.s * st.b, 1 + st.s * (st.d - 1)];
      e1.set(C, C, X(u[0]), Y(u[1])); e2.set(C, C, X(v[0]), Y(v[1]));
      const inv = Math.abs(D) < 1e-9
        ? 'нет: det A = 0'
        : `(1/${minus(D)})·(${minus(st.d)} ${minus(-st.b)}; ${minus(-st.c)} ${minus(st.a)}) = (${minus(st.d / D)} ${minus(-st.b / D)}; ${minus(-st.c / D)} ${minus(st.a / D)})`;
      show({ m: `(${minus(st.a)} ${minus(st.b)}; ${minus(st.c)} ${minus(st.d)})`, det: `${minus(D)}, площадь умножается на ${minus(Math.abs(D))}`, inv });
    }

    const sliders = {};
    for (const [key, name] of [['a', 'a₁₁'], ['b', 'a₁₂'], ['c', 'a₂₁'], ['d', 'a₂₂']]) {
      sliders[key] = K.slider(controls, { label: name, min: -2, max: 2, step: 0.5, value: st[key], show: (v) => minus(v) }, (v) => { stopAnim(); st[key] = v; st.s = 1; draw(); });
    }

    function run(from, to, msg) {
      stopAnim();
      stopAnim = K.animate(900, (k) => { const e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k); st.s = from + (to - from) * e; draw(); });
      say({ msg });
    }
    K.button(buttons, 'Применить A⁻¹', () => {
      if (Math.abs(det()) < 1e-9) { say({ msg: 'Не выйдет: det A = 0, фигура сплющилась в отрезок или точку. Разные точки слились, и обратного преобразования нет.' }); return; }
      if (st.s < 0.5) { say({ msg: 'Фигура уже на месте. Сначала примени A.' }); return; }
      run(1, 0, 'A⁻¹A = I: образ вернулся точно на исходную букву.');
    });
    K.button(buttons, 'Применить A', () => run(0, 1, 'Умножили каждую точку на A. Стрелки — столбцы A: в них переходят единичные векторы осей.'));
    K.button(buttons, 'Сделать det A = 0', () => {
      stopAnim();
      const vals = st.a === 0 && st.b === 0 ? { c: 1, d: 0.5 } : { c: st.a, d: st.b };
      for (const k of Object.keys(vals)) { st[k] = vals[k]; sliders[k].set(vals[k]); }
      st.s = 1; draw();
      say({ msg: 'Строки матрицы стали пропорциональны. Определитель 0, буква легла на прямую.' });
    });
    // конец стрелки — столбец матрицы
    K.grab(svg, e1, [sliders.a, sliders.c]); K.grab(svg, e2, [sliders.b, sliders.d]);
    draw();
  };
})(window);

// Правило Лопиталя: f и g обнуляются в точке x0, отношение f/g и отношение производных f′/g′
// подходят к одному числу. Сверху графики f и g, снизу оба отношения как функции от x.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // Примеры: f, g, их производные, точка x0, предел L (null — предела f′/g′ нет), окно по y для нижней панели.
  const FUNCS = [
    {
      name: '(e²ˣ − 1)/(eˣ − 1)', x0: 0, L: 2, ry: [0.5, 4],
      f: (x) => Math.exp(2 * x) - 1, g: (x) => Math.exp(x) - 1,
      df: (x) => 2 * Math.exp(2 * x), dg: (x) => Math.exp(x),
      about: 'Наклон f в нуле равен 2, наклон g равен 1. Около нуля f ≈ 2x, g ≈ x, отношение → 2. Здесь f′/g′ = 2eˣ сразу подставляется в ноль.',
    },
    {
      name: 'ln x/(x − 1)', x0: 1, L: 1, ry: [0, 2.5],
      f: (x) => Math.log(x), g: (x) => x - 1, ok: (x) => x > 0,
      df: (x) => 1 / x, dg: () => 1,
      about: 'Обе функции равны нулю при x = 1, наклоны в этой точке одинаковые (1 и 1), поэтому предел 1.',
    },
    {
      name: '(1 − cos x)/x²', x0: 0, L: 0.5, ry: [0, 1.2],
      f: (x) => 1 - Math.cos(x), g: (x) => x * x,
      df: (x) => Math.sin(x), dg: (x) => 2 * x,
      about: 'Обе касательные в нуле горизонтальны, и f′/g′ = sin x/(2x) снова 0/0. Правило применяют второй раз: cos x/2 → 1/2. Линии всё равно сходятся к одному числу.',
    },
    {
      name: '(x − sin x)/x³', x0: 0, L: 1 / 6, ry: [0, 0.4],
      f: (x) => x - Math.sin(x), g: (x) => x * x * x,
      df: (x) => 1 - Math.cos(x), dg: (x) => 3 * x * x,
      about: 'Пример из теории: правило применяют три раза, ответ 1/6 ≈ 0,167. Графики f и g у нуля прижаты к оси очень плотно.',
    },
    {
      name: 'x² sin(1/x)/sin x', x0: 0, L: 0, nolim: true, ry: [-2.5, 2.5],
      f: (x) => x * x * Math.sin(1 / x), g: (x) => Math.sin(x), ok: (x) => x !== 0,
      df: (x) => 2 * x * Math.sin(1 / x) - Math.cos(1 / x), dg: (x) => Math.cos(x),
      about: 'Обратного правила нет: f/g → 0, а f′/g′ ≈ −cos(1/x) мечется от −1 до 1 и предела не имеет. Правило Лопиталя здесь молчит, хотя предел f/g существует.',
    },
  ];

  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function num(v) {
    if (!isFinite(v)) return '—';
    if (v === 0) return '0';
    const a = Math.abs(v);
    let s;
    if (a >= 1e-3) s = String(Number(v.toPrecision(4)));
    else {
      const e = Math.floor(Math.log10(a));
      s = (v / Math.pow(10, e)).toFixed(2) + '·10' + String(e).split('').map((c) => SUP[c]).join('');
    }
    return s.replace('-', '−').replace('.', ',');
  }

  g.DEMOS.lhopital = function (el) {
    const W = 560, H = 460, L0 = 40, R0 = 545;
    const TOP = [14, 214], BOT = [244, 444];
    const SPAN = 1.5; // полуширина окна по x
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Правило Лопиталя: отношение функций и отношение производных',
      note: 'Сверху графики f и g, оба проходят через ноль в точке x₀. Снизу сплошная линия — отношение f/g, пунктир — отношение производных f′/g′. Ползунок двигает точку x, кнопка «x → x₀» подводит её к x₀. Отрезки на верхнем графике — значения f(x) и g(x): их отношение и считается внизу.',
      w: W, h: H, aria: 'Два графика функций, обращающихся в ноль в одной точке, и под ними графики отношения функций и отношения их производных',
    });

    const panel = (y0, y1) => {
      const grp = K.s('g', {}, svg);
      K.s('rect', { x: L0, y: y0, width: R0 - L0, height: y1 - y0, fill: 'none', stroke: 'var(--line)', 'stroke-width': 1 }, grp);
      return grp;
    };
    const top = panel(TOP[0], TOP[1]), bot = panel(BOT[0], BOT[1]);
    const topAxes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.2 }, top);
    const botAxes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.2 }, bot);
    const limLine = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 1.6, 'stroke-dasharray': '3 5' }, bot);
    const cf = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 2.8, 'stroke-linejoin': 'round' }, top);
    const cg = K.s('path', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 2.8, 'stroke-linejoin': 'round' }, top);
    const segF = K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 5, opacity: '.45', 'stroke-linecap': 'round' }, top);
    const segG = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 5, opacity: '.45', 'stroke-linecap': 'round' }, top);
    const cr = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 2.8, 'stroke-linejoin': 'round' }, bot);
    const cd = K.s('path', { fill: 'none', stroke: 'var(--fig-c)', 'stroke-width': 2.2, 'stroke-dasharray': '7 5', 'stroke-linejoin': 'round' }, bot);
    const vTop = K.s('line', { stroke: 'var(--fig-ink)', 'stroke-width': 1, 'stroke-dasharray': '2 4', opacity: '.6' }, svg);
    const vBot = K.s('line', { stroke: 'var(--fig-ink)', 'stroke-width': 1, 'stroke-dasharray': '2 4', opacity: '.6' }, svg);
    const pr = K.s('circle', { r: 6, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, bot);
    const pd = K.s('circle', { r: 7, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, bot);
    const lab = (cls, x, y, txt) => { const t = K.label(svg, cls, txt); t.setAttribute('x', x); t.setAttribute('y', y); return t; };
    lab('lbl-a', L0 + 8, TOP[0] + 18, 'f(x)');
    lab('lbl-b', L0 + 52, TOP[0] + 18, 'g(x)');
    lab('lbl-a', L0 + 8, BOT[0] + 18, 'f/g');
    lab('lbl-c', L0 + 52, BOT[0] + 18, 'f′/g′');
    const lx0 = lab('lbl-m', 0, TOP[1] + 16, 'x₀');
    const lL = lab('lbl-d', R0 - 70, 0, '');

    const st = { fi: 0, s: 0.8 };
    // ползунок s ∈ [−1; 1] → x = x0 + 1,5·s·|s|: у x0 шаг мельче
    const hOf = (s) => SPAN * s * Math.abs(s);
    const show = K.readout(read, { fn: 'пример:', x: 'x =', fx: 'f(x) =', gx: 'g(x) =', r: 'f(x)/g(x) =', d: 'f′(x)/g′(x) =', lim: 'предел:' });
    const say = K.readout(read, { msg: '' });

    function path(fn, X, Y, ok, lo, hi) {
      let d = '', pen = false;
      const N = 900;
      for (let i = 0; i <= N; i++) {
        const u = -SPAN + (2 * SPAN * i) / N;
        const v = ok(u) ? fn(u) : NaN;
        const yy = Y(v);
        if (!isFinite(v) || yy < lo - 40 || yy > hi + 40) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${X(u).toFixed(1)},${Math.max(lo - 40, Math.min(hi + 40, yy)).toFixed(1)}`;
        pen = true;
      }
      return d;
    }

    function draw() {
      const Fn = FUNCS[st.fi];
      const ok = (u) => Math.abs(u) > 1e-9 && (!Fn.ok || Fn.ok(Fn.x0 + u));
      const okTop = (u) => !Fn.ok || Fn.ok(Fn.x0 + u);
      const X = (u) => L0 + ((u + SPAN) / (2 * SPAN)) * (R0 - L0);

      // верх: масштаб по значениям f и g в окне
      let m = 0.2;
      for (let i = 0; i <= 120; i++) {
        const u = -SPAN + (2 * SPAN * i) / 120;
        if (!okTop(u)) continue;
        const a = Math.abs(Fn.f(Fn.x0 + u)), b = Math.abs(Fn.g(Fn.x0 + u));
        if (isFinite(a)) m = Math.max(m, a);
        if (isFinite(b)) m = Math.max(m, b);
      }
      m = Math.min(m, 8);
      const midT = (TOP[0] + TOP[1]) / 2, sT = (TOP[1] - TOP[0]) / 2 / (1.1 * m);
      const YT = (v) => midT - v * sT;
      // низ: фиксированное окно примера
      const [r0, r1] = Fn.ry;
      const YB = (v) => BOT[1] - ((v - r0) / (r1 - r0)) * (BOT[1] - BOT[0]);

      topAxes.textContent = ''; botAxes.textContent = '';
      K.s('line', { x1: L0, y1: midT, x2: R0, y2: midT }, topAxes);
      K.s('line', { x1: X(0), y1: TOP[0], x2: X(0), y2: TOP[1] }, topAxes);
      K.s('line', { x1: X(0), y1: BOT[0], x2: X(0), y2: BOT[1] }, botAxes);
      if (r0 < 0 && r1 > 0) K.s('line', { x1: L0, y1: YB(0), x2: R0, y2: YB(0) }, botAxes);
      lx0.setAttribute('x', X(0) - 8);
      lx0.textContent = Fn.x0 === 0 ? 'x₀ = 0' : `x₀ = ${num(Fn.x0)}`;

      cf.setAttribute('d', path((u) => Fn.f(Fn.x0 + u), X, YT, okTop, TOP[0], TOP[1]));
      cg.setAttribute('d', path((u) => Fn.g(Fn.x0 + u), X, YT, okTop, TOP[0], TOP[1]));
      cr.setAttribute('d', path((u) => Fn.f(Fn.x0 + u) / Fn.g(Fn.x0 + u), X, YB, ok, BOT[0], BOT[1]));
      cd.setAttribute('d', path((u) => Fn.df(Fn.x0 + u) / Fn.dg(Fn.x0 + u), X, YB, ok, BOT[0], BOT[1]));
      limLine.setAttribute('x1', L0); limLine.setAttribute('x2', R0);
      limLine.setAttribute('y1', YB(Fn.L)); limLine.setAttribute('y2', YB(Fn.L));
      lL.setAttribute('y', YB(Fn.L) - 6);
      lL.textContent = Fn.nolim ? 'lim f/g = 0' : `предел ${num(Fn.L)}`;

      const h = hOf(st.s), x = Fn.x0 + h;
      const here = ok(h);
      const fx = here ? Fn.f(x) : NaN, gx = here ? Fn.g(x) : NaN;
      const r = fx / gx, dd = here ? Fn.df(x) / Fn.dg(x) : NaN;
      const vis = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');
      [segF, segG, pr, pd, vTop, vBot].forEach((n) => vis(n, here));
      if (here) {
        const xx = X(h), clamp = (y, a, b) => Math.max(a, Math.min(b, y));
        segF.setAttribute('x1', xx - 3); segF.setAttribute('x2', xx - 3);
        segF.setAttribute('y1', midT); segF.setAttribute('y2', clamp(YT(fx), TOP[0], TOP[1]));
        segG.setAttribute('x1', xx + 3); segG.setAttribute('x2', xx + 3);
        segG.setAttribute('y1', midT); segG.setAttribute('y2', clamp(YT(gx), TOP[0], TOP[1]));
        for (const [n, y0, y1] of [[vTop, TOP[0], TOP[1]], [vBot, BOT[0], BOT[1]]]) {
          n.setAttribute('x1', xx); n.setAttribute('x2', xx); n.setAttribute('y1', y0); n.setAttribute('y2', y1);
        }
        pr.setAttribute('cx', xx); pr.setAttribute('cy', clamp(YB(r), BOT[0], BOT[1]));
        pd.setAttribute('cx', xx); pd.setAttribute('cy', clamp(YB(dd), BOT[0], BOT[1]));
      }

      show({
        fn: Fn.name,
        x: h === 0 ? `x₀ = ${num(Fn.x0)}` : `${num(x)} (x − x₀ = ${num(h)})`,
        fx: here ? num(fx) : h === 0 ? (Fn.nolim ? 'не определена (доопределяем 0)' : '0') : 'не определена',
        gx: here ? num(gx) : h === 0 ? '0' : '—',
        r: here ? num(r) : h === 0 ? '0/0 — не определено' : '—',
        d: here ? num(dd) : '—',
        lim: Fn.nolim ? 'f/g → 0, у f′/g′ предела нет' : `оба → ${num(Fn.L)}`,
      });
      let msg = Fn.about;
      if (!here && h !== 0) msg = 'Здесь f не определена (логарифм от неположительного числа). Сдвинь ползунок ближе к x₀.';
      else if (!here) msg = 'В самой точке x₀ дробь f/g равна 0/0 и не определена. Предел смотрят по точкам рядом: сдвинь ползунок.';
      else if (Math.abs(h) < 0.02 && !Fn.nolim) msg = `x почти в x₀: f(x) и g(x) крошечные, а их отношение ${num(r)} уже рядом с пределом ${num(Fn.L)}. ${Fn.about}`;
      say({ msg });
    }

    const sl = K.slider(controls, { label: 'положение точки x', min: -1, max: 1, step: 0.005, value: st.s, show: (v) => `x − x₀ = ${num(hOf(v))}` }, (v) => { stop(); st.s = v; draw(); });
    let stop = () => {};
    const go = () => {
      stop();
      const from = st.s || 0.8, to = Math.sign(from) * 0.03;
      stop = K.animate(2600, (k) => { st.s = from + (to - from) * (1 - Math.pow(1 - k, 3)); sl.set(st.s); draw(); });
    };
    const fbtn = FUNCS.map((Fn, i) => {
      const b = K.button(buttons, Fn.name, () => {
        stop(); st.fi = i; st.s = 0.8; sl.set(st.s);
        fbtn.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        draw();
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    K.button(buttons, 'x → x₀', go);
    K.grab(svg, pr, [sl]); K.grab(svg, pd, [sl]);
    draw();
  };
})(window);

// Предел функции по Коши: полоса ε вокруг α по оси y, полоса δ вокруг x₀ по оси x, выколотая точка.
// Кусок графика над δ-полосой подсвечивается: внутри ε-полосы — зелёным, снаружи — красным.
// Кнопка «Последовательность Гейне» показывает точки xₙ → x₀ и значения f(xₙ).
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // Набор функций: формула, точка x₀, кандидат α, окно просмотра, значение в точке (если есть).
  const FUNCS = [
    {
      name: '(x² − 4)/(x − 2)', x0: 2, alpha: 4, view: [-0.5, 4.5, 0, 7.5],
      f: (x) => x + 2, valueAt: null,
      msg: 'В точке 2 функция не определена (дробь 0/0), а предел есть и равен 4. Здесь наибольшее δ равно ε: наклон графика 1.',
    },
    {
      name: 'x²', x0: 1, alpha: 1, view: [-1, 3, -0.8, 4.5],
      f: (x) => x * x, valueAt: 1,
      msg: 'Парабола: справа от x₀ = 1 график круче, поэтому граница δ определяется правой стороной. При меньшем ε нужно меньшее δ.',
    },
    {
      name: 'x/2 + 1, но f(2) = 3,5', x0: 2, alpha: 2, view: [-0.5, 4.5, 0, 4.5],
      f: (x) => x / 2 + 1, valueAt: 3.5,
      msg: 'Значение в самой точке «выбито» вверх, но предел всё равно 2: точка x₀ выколота и в определении не участвует. δ = 2ε.',
    },
    {
      name: 'скачок: x − 1 слева, x + 1 справа', x0: 1, alpha: 1, view: [-1, 3, -2, 4.5],
      f: (x) => (x < 1 ? x - 1 : x + 1), valueAt: null, jump: true,
      msg: 'Слева значения подходят к 0, справа к 2. Для α = 1 при любом ε < 1 одна из сторон вылезает из полосы, δ не найти. Предела нет.',
    },
  ];

  g.DEMOS['limit-delta'] = function (el) {
    const W = 560, H = 400, PADL = 44, PADR = 16, PADT = 14, PADB = 30;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Предел по Коши: полосы ε и δ',
      note: 'Выбери ε ползунком, потом подбери δ. Кусок графика над вертикальной полосой (ширина 2δ) должен целиком лечь в горизонтальную (ширина 2ε). Зелёные участки внутри, красные вылезли. Кнопка «Наибольшее δ» ставит самое широкое подходящее δ.',
      w: W, h: H, aria: 'График функции с выколотой точкой, горизонтальная полоса ширины 2ε вокруг предела и вертикальная полоса ширины 2δ вокруг x₀',
    });

    const st = { fi: 0, eps: 0.6, delta: 0.3, heine: false };
    let X = (x) => x, Y = (y) => y;

    const clipId = 'ld-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: PADL, y: PADT, width: W - PADL - PADR, height: H - PADT - PADB }, clip);

    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1, opacity: '.6' }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    const ticks = K.s('g', {}, svg);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const epsBand = K.s('rect', { fill: 'var(--fig-a)', opacity: '.18' }, plot);
    const epsTop = K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 1.4, 'stroke-dasharray': '6 4' }, plot);
    const epsBot = K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 1.4, 'stroke-dasharray': '6 4' }, plot);
    const delBand = K.s('rect', { fill: 'var(--fig-b)', opacity: '.16' }, plot);
    const delL = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 1.4, 'stroke-dasharray': '6 4' }, plot);
    const delR = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 1.4, 'stroke-dasharray': '6 4' }, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 2.4, 'stroke-linecap': 'round' }, plot);
    const good = K.s('path', { fill: 'none', stroke: 'var(--fig-d)', 'stroke-width': 4, 'stroke-linecap': 'round' }, plot);
    const bad = K.s('path', { fill: 'none', stroke: 'var(--fig-c)', 'stroke-width': 4, 'stroke-linecap': 'round' }, plot);
    const heineG = K.s('g', {}, plot);
    const holes = K.s('g', {}, svg);
    const valDot = K.s('circle', { r: 5, fill: 'var(--fig-ink)' }, svg);
    const lAlpha = K.label(svg, 'lbl-a', 'α'), lX0 = K.label(svg, 'lbl-b', 'x₀');
    const lEps = K.label(svg, 'lbl-a', '2ε'), lDel = K.label(svg, 'lbl-b', '2δ');
    for (const t of [lAlpha, lX0]) t.setAttribute('font-weight', '700');

    const show = K.readout(read, { f: 'функция:', lim: 'точка и кандидат:', eps: 'ε =', del: 'твоё δ =', best: 'наибольшее подходящее δ =', ok: 'проверка:' });
    const say = K.readout(read, { msg: '' });
    const fmt = K.f;

    // Наибольшее δ: идём от x₀ в обе стороны мелким шагом до первой точки, где |f(x) − α| ≥ ε.
    function bestDelta(F, eps) {
      const span = F.view[1] - F.view[0], h = span / 4000;
      let best = Infinity;
      for (const s of [-1, 1]) {
        let d = h;
        while (d < span && Math.abs(F.f(F.x0 + s * d) - F.alpha) < eps) d += h;
        best = Math.min(best, d - h);
      }
      return Math.max(0, best);
    }

    function setView(F) {
      const [x1, x2, y1, y2] = F.view;
      X = (x) => PADL + ((x - x1) / (x2 - x1)) * (W - PADL - PADR);
      Y = (y) => H - PADB - ((y - y1) / (y2 - y1)) * (H - PADT - PADB);
      grid.textContent = ''; axes.textContent = ''; ticks.textContent = '';
      for (let k = Math.ceil(x1); k <= x2; k++) {
        K.s('line', { x1: X(k), y1: Y(y1), x2: X(k), y2: Y(y2) }, grid);
        const t = K.label(ticks, 'lbl-m', String(k).replace('-', '−'));
        t.setAttribute('x', X(k) - 4); t.setAttribute('y', H - 10);
      }
      for (let k = Math.ceil(y1); k <= y2; k++) {
        K.s('line', { x1: X(x1), y1: Y(k), x2: X(x2), y2: Y(k) }, grid);
        const t = K.label(ticks, 'lbl-m', String(k).replace('-', '−'));
        t.setAttribute('x', 12); t.setAttribute('y', Y(k) + 4);
      }
      if (x1 < 0 && x2 > 0) K.s('line', { x1: X(0), y1: Y(y1), x2: X(0), y2: Y(y2) }, axes);
      if (y1 < 0 && y2 > 0) K.s('line', { x1: X(x1), y1: Y(0), x2: X(x2), y2: Y(0) }, axes);
    }

    // Путь графика на отрезке [a, b]; в точке x₀ всегда разрыв линии.
    function path(F, a, b, keep) {
      let d = '', pen = false;
      const n = Math.max(2, Math.round(((b - a) / (F.view[1] - F.view[0])) * 400));
      for (let i = 0; i <= n; i++) {
        const x = a + ((b - a) * i) / n;
        if (Math.abs(x - F.x0) < 1e-9 || (keep && !keep(x))) { pen = false; continue; }
        if (pen && (x - F.x0) * (a + ((b - a) * (i - 1)) / n - F.x0) < 0) pen = false;
        d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)},${Y(F.f(x)).toFixed(1)}`;
        pen = true;
      }
      return d;
    }

    function hole(x, y) {
      K.s('circle', { cx: X(x), cy: Y(y), r: 5.5, fill: 'var(--bg)', stroke: 'var(--fig-ink)', 'stroke-width': 2 }, holes);
    }

    function draw() {
      const F = FUNCS[st.fi], { eps, delta } = st;
      const [x1, x2] = F.view;
      const a = F.alpha, x0 = F.x0;
      epsBand.setAttribute('x', X(x1)); epsBand.setAttribute('width', X(x2) - X(x1));
      epsBand.setAttribute('y', Y(a + eps)); epsBand.setAttribute('height', Y(a - eps) - Y(a + eps));
      for (const [ln, y] of [[epsTop, a + eps], [epsBot, a - eps]]) {
        ln.setAttribute('x1', X(x1)); ln.setAttribute('x2', X(x2)); ln.setAttribute('y1', Y(y)); ln.setAttribute('y2', Y(y));
      }
      const [, , y1, y2] = F.view;
      delBand.setAttribute('x', X(x0 - delta)); delBand.setAttribute('width', X(x0 + delta) - X(x0 - delta));
      delBand.setAttribute('y', Y(y2)); delBand.setAttribute('height', Y(y1) - Y(y2));
      for (const [ln, x] of [[delL, x0 - delta], [delR, x0 + delta]]) {
        ln.setAttribute('x1', X(x)); ln.setAttribute('x2', X(x)); ln.setAttribute('y1', Y(y1)); ln.setAttribute('y2', Y(y2));
      }
      curve.setAttribute('d', path(F, x1, x2));
      const inside = (x) => Math.abs(F.f(x) - a) < eps;
      good.setAttribute('d', path(F, x0 - delta, x0 + delta, inside));
      bad.setAttribute('d', path(F, x0 - delta, x0 + delta, (x) => !inside(x)));

      // Выколотые точки и значение в точке.
      holes.textContent = '';
      if (F.jump) { hole(x0, F.f(x0 - 1e-9)); hole(x0, F.f(x0 + 1e-9)); } else if (F.valueAt !== a) hole(x0, a);
      if (F.valueAt != null) {
        valDot.setAttribute('visibility', 'visible'); valDot.setAttribute('cx', X(x0)); valDot.setAttribute('cy', Y(F.valueAt));
      } else valDot.setAttribute('visibility', 'hidden');

      lAlpha.setAttribute('x', X(x1) + 6); lAlpha.setAttribute('y', Y(a) - 6);
      lX0.setAttribute('x', X(x0) - 8); lX0.setAttribute('y', H - PADB - 6);
      lEps.setAttribute('x', X(x2) - 28); lEps.setAttribute('y', Y(a + eps) - 6);
      lDel.setAttribute('x', X(x0 + delta) + 4); lDel.setAttribute('y', PADT + 14);

      // Последовательность Гейне: xₙ = x₀ ± 1,2/n по очереди слева и справа.
      heineG.textContent = '';
      if (st.heine) {
        for (let n = 1; n <= 24; n++) {
          const xn = x0 + ((n % 2 ? -1 : 1) * 1.2) / n, yn = F.f(xn);
          K.s('line', { x1: X(xn), y1: Y(y1), x2: X(xn), y2: Y(y1) - 8, stroke: 'var(--fig-ink)', 'stroke-width': 1.4 }, heineG);
          K.s('circle', { cx: X(xn), cy: Y(yn), r: 3.6, fill: 'var(--fig-ink)', opacity: String(Math.max(0.35, 1 - n / 30)) }, heineG);
          K.s('line', { x1: X(x1), y1: Y(yn), x2: X(x1) + 10, y2: Y(yn), stroke: 'var(--fig-ink)', 'stroke-width': 1.4 }, heineG);
        }
      }

      // Проверка δ на сетке точек внутри полосы.
      let worst = 0;
      for (let i = 1; i <= 600; i++) {
        const h = (delta * i) / 600;
        worst = Math.max(worst, Math.abs(F.f(x0 - h) - a), Math.abs(F.f(x0 + h) - a));
      }
      const best = bestDelta(F, eps);
      show({
        f: F.name, lim: `x₀ = ${fmt(x0, 0)}, α = ${fmt(a, 0)}`,
        eps: fmt(eps), del: fmt(delta, 3),
        best: best > 1e-3 ? `≈ ${fmt(best, 3)}` : 'нет: даже при крошечном δ график вылезает',
        ok: worst < eps ? `да, max |f(x) − α| = ${fmt(worst, 3)} < ε` : `нет, max |f(x) − α| = ${fmt(worst, 3)} ≥ ε`,
      });
      say({ msg: st.heine
        ? (F.jump ? 'Точки xₙ подходят к x₀ то слева, то справа, а значения f(xₙ) скачут между 0 и 2. По Гейне предела нет.'
          : 'Точки xₙ на оси x подходят к x₀ с двух сторон, засечки f(xₙ) на оси y сбегаются к α. Так выглядит определение Гейне.')
        : F.msg });
    }

    const sEps = K.slider(controls, { label: 'ε (полуширина горизонтальной полосы)', min: 0.05, max: 1.5, step: 0.05, value: st.eps, show: (v) => fmt(v) }, (v) => { st.eps = v; draw(); });
    const sDel = K.slider(controls, { label: 'δ (полуширина вертикальной полосы)', min: 0.01, max: 3, step: 0.01, value: st.delta, show: (v) => fmt(v) }, (v) => { st.delta = v; draw(); });

    const fnButtons = FUNCS.map((F, i) => {
      const b = K.button(buttons, F.name, () => {
        st.fi = i; fnButtons.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        setView(F); draw();
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    K.button(buttons, 'Наибольшее δ', () => {
      const best = bestDelta(FUNCS[st.fi], st.eps);
      st.delta = Math.max(0.01, Math.floor(best * 100) / 100);
      sDel.set(st.delta); draw();
    });
    const bH = K.button(buttons, 'Последовательность Гейне', () => {
      st.heine = !st.heine; bH.setAttribute('aria-pressed', String(st.heine)); draw();
    });
    bH.setAttribute('aria-pressed', 'false');
    K.button(buttons, 'Уменьшить ε вдвое', () => {
      st.eps = Math.max(0.05, Math.round((st.eps / 2) * 20) / 20); sEps.set(st.eps); draw();
    });

    setView(FUNCS[0]);
    draw();
  };
})(window);

// Прямая ax + by + c = 0 на клетчатой плоскости. Ползунки двигают прямую и точку P.
// Одновременно видны нормаль N, направляющий вектор m, угол наклона и перпендикуляр из P,
// а табло пишет ту же прямую в общем виде, параметрически и с угловым коэффициентом.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R = 7;        // сетка от −7 до 7
  const ARROW = 2;    // длина стрелок N и m в клетках: показываем только направление

  const minus = (s) => String(s).replace(/-/g, '−');

  // дробь p/q в коротком виде: 3/2, −1, 0
  function fr(p, q) {
    if (q < 0) { p = -p; q = -q; }
    const gcd = (x, y) => (y ? gcd(y, x % y) : Math.abs(x));
    const d = gcd(p, q) || 1;
    p /= d; q /= d;
    if (p === 0) return '0';
    return q === 1 ? minus(p) : `${minus(p)}/${q}`;
  }

  // «2x − 3y + 7» без «1x», «+ −3» и нулевых слагаемых
  function lin(a, b, c) {
    let s = '';
    const add = (v, name) => {
      if (!v) return;
      const abs = Math.abs(v);
      const body = abs === 1 && name ? name : abs + name;
      s += s ? (v < 0 ? ' − ' : ' + ') + body : (v < 0 ? '−' : '') + body;
    };
    add(a, 'x'); add(b, 'y'); add(c, '');
    return s || '0';
  }

  // «y = kx + b» из ax + by + c = 0 при b ≠ 0: k = −a/b, отрезок на Oy = −c/b
  function yForm(a, b, c) {
    let s = '';
    if (a !== 0) {
      const kf = fr(-a, b);
      s = (kf === '1' ? '' : kf === '−1' ? '−' : kf.includes('/') ? `(${kf})` : kf) + 'x';
    }
    if (c !== 0) {
      const free = fr(Math.abs(c), Math.abs(b));
      s = s ? s + (-c / b < 0 ? ' − ' : ' + ') + free : fr(-c, b);
    }
    return 'y = ' + (s || '0');
  }

  // «x0 + m t» для параметрической записи; x0 — дробь p/q
  function coordT(p, q, m) {
    const head = p === 0 ? '' : fr(p, q);
    if (m === 0) return head || '0';
    const abs = Math.abs(m);
    const tpart = (abs === 1 ? '' : abs) + 't';
    if (!head) return (m < 0 ? '−' : '') + tpart;
    return `${head} ${m < 0 ? '−' : '+'} ${tpart}`;
  }

  // часть квадрата [−R, R]², где ax + by + c > 0 (отсечение многоугольника прямой)
  function halfPlane(a, b, c) {
    const sq = [[-R, -R], [R, -R], [R, R], [-R, R]];
    const out = [];
    for (let i = 0; i < 4; i++) {
      const p = sq[i], q = sq[(i + 1) % 4];
      const fp = a * p[0] + b * p[1] + c, fq = a * q[0] + b * q[1] + c;
      if (fp > 0) out.push(p);
      if ((fp > 0) !== (fq > 0)) {
        const t = fp / (fp - fq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
    return out;
  }

  g.DEMOS['line-forms'] = function (el) {
    const W = 520, H = 520, S = 34, C = W / 2;
    const X = (x) => C + x * S, Y = (y) => C - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Одна прямая, три записи и расстояние до точки',
      note: 'Ползунки a, b, c двигают прямую ax + by + c = 0, ползунки x̃ и ỹ — точку P. Нормаль N всегда смотрит в закрашенную полуплоскость: там отклонение δ положительно. Стрелки N и m укорочены до одной длины и показывают только направление. Поставь b = 0 и посмотри, что станет с угловым коэффициентом.',
      w: W, h: H, aria: 'Прямая на клетчатой плоскости, её нормаль и направляющий вектор, точка P и перпендикуляр из неё на прямую',
    });

    const clipId = 'lf-clip-' + Math.random().toString(36).slice(2, 8);
    const defs = K.s('defs', {}, svg);
    const clip = K.s('clipPath', { id: clipId }, defs);
    K.s('rect', { x: X(-R), y: Y(R), width: 2 * R * S, height: 2 * R * S }, clip);

    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const half = K.s('polygon', { fill: 'var(--fig-b)', 'fill-opacity': '.12', stroke: 'none' }, plot);
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, plot);
    for (let k = -R; k <= R; k++) {
      K.s('line', { x1: X(k), y1: Y(-R), x2: X(k), y2: Y(R) }, grid);
      K.s('line', { x1: X(-R), y1: Y(k), x2: X(R), y2: Y(k) }, grid);
    }
    K.s('line', { x1: X(-R), y1: C, x2: X(R), y2: C, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, plot);
    K.s('line', { x1: C, y1: Y(-R), x2: C, y2: Y(R), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, plot);
    const lx = K.label(svg, 'lbl-m', 'x'); lx.setAttribute('x', X(R) - 12); lx.setAttribute('y', C - 8);
    const ly = K.label(svg, 'lbl-m', 'y'); ly.setAttribute('x', C + 8); ly.setAttribute('y', Y(R) + 16);

    const arc = K.s('path', { fill: 'none', stroke: 'var(--fig-c)', 'stroke-width': 2 }, plot);
    const line = K.s('line', { stroke: 'var(--fig-ink)', 'stroke-width': 3, 'stroke-linecap': 'round' }, plot);
    const perp = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2.2, 'stroke-dasharray': '7 5' }, plot);
    const corner = K.s('polyline', { fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1.6 }, plot);
    const mArr = K.arrow(svg, 'vec-u', 3);
    const nArr = K.arrow(svg, 'vec-t', 3);
    const dotP = K.s('circle', { r: 6, fill: 'var(--fig-d)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const dotH = K.s('circle', { r: 3.5, fill: 'var(--fig-ink)' }, svg);
    const tagP = K.label(svg, 'lbl-d', 'P');
    const tagN = K.label(svg, 'lbl-b', 'N');
    const tagM = K.label(svg, 'lbl-a', 'm');
    const tagPhi = K.label(svg, 'lbl-c', 'φ');
    [tagP, tagN, tagM, tagPhi].forEach((t) => { t.setAttribute('font-style', 'italic'); t.setAttribute('font-weight', '700'); });

    const st = { a: 3, b: -4, c: 5, px: 2, py: 4 };
    const show = K.readout(read, {
      eq: 'общее уравнение:',
      nm: 'нормаль и направляющий:',
      k: 'угловой коэффициент:',
      yk: 'с угловым коэффициентом:',
      par: 'параметрически:',
      d: 'dist(P, L) =',
      delta: 'отклонение δ:',
    });

    const vis = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');
    const inView = (x, y) => Math.abs(x) <= R && Math.abs(y) <= R;

    function draw() {
      const { a, b, c, px, py } = st;
      const n2 = a * a + b * b;
      dotP.setAttribute('cx', X(px)); dotP.setAttribute('cy', Y(py));
      tagP.setAttribute('x', X(px) + 10); tagP.setAttribute('y', Y(py) - 10);
      tagP.textContent = `P(${minus(px)}; ${minus(py)})`;

      if (n2 === 0) {
        [half, line, perp, corner, arc, dotH, tagN, tagM, tagPhi].forEach((x) => vis(x, false));
        nArr.hide(); mArr.hide();
        const no = 'нет: при a = b = 0 это не прямая';
        show({ eq: `${minus(c)} = 0`, nm: no, k: '—', yk: '—', par: '—', d: '—', delta: '—' });
        return;
      }

      const len = Math.sqrt(n2);
      const nx = a / len, ny = b / len;     // единичная нормаль
      const ux = -b / len, uy = a / len;    // единичный направляющий, m = (−b, a)
      // точка прямой, ближайшая к началу координат: от неё рисуем стрелки
      const x0 = (-a * c) / n2, y0 = (-b * c) / n2;

      vis(line, true);
      line.setAttribute('x1', X(x0 - ux * 40)); line.setAttribute('y1', Y(y0 - uy * 40));
      line.setAttribute('x2', X(x0 + ux * 40)); line.setAttribute('y2', Y(y0 + uy * 40));

      const poly = halfPlane(a, b, c);
      vis(half, poly.length > 2);
      half.setAttribute('points', poly.map(([x, y]) => `${X(x)},${Y(y)}`).join(' '));

      const anchor = inView(x0, y0);
      if (anchor) {
        nArr.set(X(x0), Y(y0), X(x0 + nx * ARROW), Y(y0 + ny * ARROW));
        mArr.set(X(x0), Y(y0), X(x0 + ux * ARROW), Y(y0 + uy * ARROW));
        tagN.setAttribute('x', X(x0 + nx * (ARROW + 0.45)) - 6); tagN.setAttribute('y', Y(y0 + ny * (ARROW + 0.45)) + 6);
        tagM.setAttribute('x', X(x0 + ux * (ARROW + 0.45)) - 6); tagM.setAttribute('y', Y(y0 + uy * (ARROW + 0.45)) + 6);
      } else { nArr.hide(); mArr.hide(); }
      vis(tagN, anchor); vis(tagM, anchor);

      // перпендикуляр из P: основание H = P − f·N/|N|²
      const f = a * px + b * py + c;
      const hx = px - (a * f) / n2, hy = py - (b * f) / n2;
      const onLine = f === 0;
      vis(perp, !onLine); vis(corner, !onLine); vis(dotH, !onLine);
      perp.setAttribute('x1', X(px)); perp.setAttribute('y1', Y(py));
      perp.setAttribute('x2', X(hx)); perp.setAttribute('y2', Y(hy));
      dotH.setAttribute('cx', X(hx)); dotH.setAttribute('cy', Y(hy));
      if (!onLine) {
        const s = f > 0 ? 1 : -1, q = 0.35; // уголок смотрит в сторону P
        const p1 = [hx + ux * q, hy + uy * q], p2 = [p1[0] + s * nx * q, p1[1] + s * ny * q], p3 = [hx + s * nx * q, hy + s * ny * q];
        corner.setAttribute('points', [p1, p2, p3].map(([x, y]) => `${X(x)},${Y(y)}`).join(' '));
      }

      // угол наклона φ ∈ [0, π) у точки пересечения с осью Ox
      let phi = Math.atan2(uy, ux);
      if (phi < 0) phi += Math.PI;
      if (phi >= Math.PI - 1e-9) phi = 0;
      const showArc = a !== 0 && phi > 1e-9 && inView(-c / a, 0);
      vis(arc, showArc); vis(tagPhi, showArc);
      if (showArc) {
        const cx = -c / a, r = 0.9;
        arc.setAttribute('d', `M ${X(cx + r)} ${Y(0)} A ${r * S} ${r * S} 0 0 0 ${X(cx + r * Math.cos(phi))} ${Y(r * Math.sin(phi))}`);
        tagPhi.setAttribute('x', X(cx + 1.25 * Math.cos(phi / 2)) - 5);
        tagPhi.setAttribute('y', Y(1.25 * Math.sin(phi / 2)) + 6);
      }

      // табло
      const phiDeg = K.f((phi * 180) / Math.PI, 1);
      const root = Number.isInteger(len) ? String(len) : `√${n2}`;
      const dist = Math.abs(f) / len;
      // точка для параметрической записи: пересечение с осью Oy, а у вертикальной — с осью Ox
      const par = b !== 0
        ? `x = ${coordT(0, 1, -b)}, y = ${coordT(-c, b, a)}`
        : `x = ${coordT(-c, a, -b)}, y = ${coordT(0, 1, a)}`;
      show({
        eq: `${lin(a, b, c)} = 0`,
        nm: `N = (${minus(a)}; ${minus(b)}), m = (${minus(-b)}; ${minus(a)})`,
        k: b !== 0 ? `k = −a/b = ${fr(-a, b)}, угол наклона φ ≈ ${phiDeg}°` : 'нет: b = 0, прямая вертикальна, φ = 90°',
        yk: b !== 0 ? yForm(a, b, c) : `не записать, только x = ${fr(-c, a)}`,
        par: `${par}, t ∈ ℝ`,
        d: `|${minus(f)}| / ${root} ≈ ${K.f(dist)}`,
        delta: onLine ? '0: P лежит на прямой'
          : f > 0 ? `+${K.f(dist)}: P там, куда смотрит N` : `${K.f(-dist)}: P по другую сторону, чем смотрит N`,
      });
    }

    const sl = {};
    sl.a = K.slider(controls, { label: 'a', min: -5, max: 5, step: 1, value: st.a, show: minus }, (v) => { st.a = v; draw(); });
    sl.b = K.slider(controls, { label: 'b', min: -5, max: 5, step: 1, value: st.b, show: minus }, (v) => { st.b = v; draw(); });
    sl.c = K.slider(controls, { label: 'c', min: -12, max: 12, step: 1, value: st.c, show: minus }, (v) => { st.c = v; draw(); });
    sl.px = K.slider(controls, { label: 'x̃ точки P', min: -6, max: 6, step: 1, value: st.px, show: minus }, (v) => { st.px = v; draw(); });
    sl.py = K.slider(controls, { label: 'ỹ точки P', min: -6, max: 6, step: 1, value: st.py, show: minus }, (v) => { st.py = v; draw(); });

    K.grab(svg, dotP, [sl.px, sl.py]);

    const preset = (vals) => {
      Object.assign(st, vals);
      for (const k of Object.keys(vals)) sl[k].set(vals[k]);
      draw();
    };
    K.button(buttons, 'Пример из теории: 3x − 4y + 5 = 0, P(2; 4)', () => preset({ a: 3, b: -4, c: 5, px: 2, py: 4 }));
    K.button(buttons, 'Вертикальная прямая (b = 0)', () => preset({ a: 1, b: 0, c: -3 }));
    K.button(buttons, 'Перпендикулярная к примеру: 4x + 3y − 10 = 0', () => preset({ a: 4, b: 3, c: -10 }));
    draw();
  };
})(window);

// Прямая и плоскость в пространстве. Проекция та же, что в vec-cross: ось y уходит вглубь под 30°.
// Режим 1: прямая через M0 с направляющим вектором l (ползунки) и плоскость П: −y + 2z = 0, N = (0, −1, 2).
// Видны нормаль N, точка пересечения K, угол φ и табло sin φ = |(l, N)| / (|l|·|N|).
// Режим 2: прямая как пересечение двух плоскостей, l = [N1, N2].
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const N = [0, -1, 2];
  const NN = Math.sqrt(5);
  const M_UP = [-1, -1, 2];      // M0 над плоскостью: (N, M0) = 5
  const M_IN = [-1, -1, -0.5];   // M0 в плоскости: (N, M0) = 0
  const U = [1, 0, 0], V = [0, 2 / NN, 1 / NN]; // единичные векторы в плоскости П

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const len = (a) => Math.sqrt(dot(a, a));
  const unit = (a) => mul(a, 1 / len(a));
  const DEG = 180 / Math.PI;

  g.DEMOS['line-plane-3d'] = function (el) {
    const W = 520, H = 440, S = 46, CX = 250, CY = 240;
    const cy = Math.cos(Math.PI / 6) * 0.6, sy = Math.sin(Math.PI / 6) * 0.6;
    const P = (v) => [CX + S * (v[0] + v[1] * cy), CY - S * (v[1] * sy + v[2])];
    const pts = (list) => list.map((v) => P(v).join(',')).join(' ');
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Прямая и плоскость в пространстве',
      note: 'Ползунки задают направляющий вектор l прямой через точку M₀. Плоскость П: −y + 2z = 0, её нормаль N = (0, −1, 2). Часть прямой по другую сторону от плоскости, чем смотрит N, нарисована пунктиром. Последняя кнопка показывает прямую как пересечение двух плоскостей.',
      w: W, h: H, aria: 'Плоскость с нормалью N, прямая с направляющим вектором l, точка их пересечения и угол между прямой и плоскостью',
    });

    const fi = (x) => K.f(x, Math.abs(x - Math.round(x)) < 1e-9 ? 0 : 2);
    const vec = (v) => `(${v.map(fi).join('; ')})`;
    const pr = (x) => (x < 0 ? `(${fi(x)})` : fi(x));
    const lab = (parent, cls, text) => {
      const t = K.label(parent, cls, text);
      t.setAttribute('font-style', 'italic'); t.setAttribute('font-weight', '700');
      t.setAttribute('style', 'paint-order:stroke;stroke:var(--bg);stroke-width:5px;stroke-linejoin:round');
      return t;
    };
    const place = (t, v, dx, dy) => { const [x, y] = P(v); t.setAttribute('x', x + dx); t.setAttribute('y', y + dy); };
    const seg = (line, a, b) => {
      const [x1, y1] = P(a), [x2, y2] = P(b);
      line.setAttribute('x1', x1); line.setAttribute('y1', y1); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    };
    const show = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');

    // ---------- режим 1: прямая и плоскость ----------
    const g1 = K.s('g', {}, svg);
    const plane = K.s('polygon', { fill: 'var(--fig-b)', 'fill-opacity': '.13', stroke: 'var(--fig-b)', 'stroke-width': 1.4 }, g1);
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, g1);
    for (let k = -2; k <= 2; k++) {
      seg(K.s('line', {}, grid), add(mul(U, k), V, -3), add(mul(U, k), V, 3));
      seg(K.s('line', {}, grid), add(mul(V, k), U, -3), add(mul(V, k), U, 3));
    }
    plane.setAttribute('points', pts([add(mul(U, -3), V, -3), add(mul(U, 3), V, -3), add(mul(U, 3), V, 3), add(mul(U, -3), V, 3)]));
    const lP = lab(g1, 'lbl-b', 'П');
    place(lP, add(mul(U, 3), V, -3), -26, -8);
    const lineA = K.s('line', { 'stroke-width': 2.6, 'stroke-linecap': 'round', stroke: 'var(--fig-ink)' }, g1);
    const lineB = K.s('line', { 'stroke-width': 2.6, 'stroke-linecap': 'round', stroke: 'var(--fig-ink)' }, g1);
    const projL = K.s('line', { 'stroke-width': 1.6, 'stroke-dasharray': '5 4', stroke: 'var(--fig-d)' }, g1);
    const arc = K.s('path', { fill: 'none', stroke: 'var(--fig-d)', 'stroke-width': 2.2 }, g1);
    const vN = K.arrow(g1, 'vec-t', 3), vl = K.arrow(g1, 'vec-u', 3);
    const dotM = K.s('circle', { r: 4.5, fill: 'var(--fig-ink)' }, g1);
    const dotK = K.s('circle', { r: 5.5, fill: 'var(--fig-d)' }, g1);
    const lN = lab(g1, 'lbl-b', 'N'), ll = lab(g1, 'lbl-a', 'l'), lM = lab(g1, '', 'M₀'), lK = lab(g1, 'lbl-d', 'K'), lphi = lab(g1, 'lbl-d', 'φ');

    const st = { l: [1, 1, -1], inPlane: false, mode: 1, d: 60, gam: 0 };

    function styleLine(line, delta) {
      line.setAttribute('stroke-dasharray', delta < -1e-9 ? '6 5' : 'none');
      line.setAttribute('stroke-opacity', delta < -1e-9 ? '.5' : '1');
    }

    function draw1() {
      const l = st.l, M0 = st.inPlane ? M_IN : M_UP;
      const L2 = dot(l, l);
      place(lM, M0, -30, -8);
      const [mx, my] = P(M0); dotM.setAttribute('cx', mx); dotM.setAttribute('cy', my);
      if (L2 === 0) {
        [lineA, lineB, projL, arc, dotK, lK, lphi, ll].forEach((n) => show(n, false));
        vl.hide();
        const base = [1.8, -0.9, -0.45];
        vN.set(...P(base), ...P(add(base, unit(N), 1.5))); place(lN, add(base, unit(N), 1.5), 8, 4);
        show1({ l: '(0; 0; 0)', n: '(0; −1; 2)', ln: '—', sin: '—', phi: '—', k: '—' });
        say1({ msg: 'Нулевой вектор не задаёт направления. Сдвинь любой ползунок.' });
        return;
      }
      const ln = dot(l, N), dM = dot(N, M0);
      const absl = Math.sqrt(L2);
      const cross0 = Math.abs(ln) < 1e-9;
      let tK = null, Kp = null, visible = false;
      if (!cross0) {
        tK = -dM / ln; Kp = add(M0, l, tK);
        visible = Math.max(...Kp.map(Math.abs)) <= 4.5;
      }
      const r = 2.2 / absl;
      let tA, tB;
      if (visible) { tA = Math.min(0, tK) - r; tB = Math.max(0, tK) + r; } else { tA = -3 / absl; tB = 3 / absl; }
      const A = add(M0, l, tA), B = add(M0, l, tB);
      const delta = (v) => dot(N, v) / NN;
      if (!cross0 && tK > tA && tK < tB) {
        seg(lineA, A, Kp); seg(lineB, Kp, B);
        styleLine(lineA, delta(A)); styleLine(lineB, delta(B));
        show(lineB, true);
      } else {
        seg(lineA, A, B); styleLine(lineA, delta(add(A, B, 1)) / 2);
        show(lineB, false);
      }
      show(lineA, true);
      // направляющий вектор: показываем только направление
      const tipl = add(M0, unit(l), 1.6);
      vl.set(...P(M0), ...P(tipl)); place(ll, tipl, 6, -6); show(ll, true);
      const n = unit(N);
      const base = visible ? Kp : [1.8, -0.9, -0.45];
      const tipN = add(base, n, 1.5);
      vN.set(...P(base), ...P(tipN)); place(lN, tipN, 8, 4);
      const sinv = Math.abs(ln) / (absl * NN);
      const phi = Math.asin(Math.min(1, sinv));
      if (visible) {
        const [kx, ky] = P(Kp); dotK.setAttribute('cx', kx); dotK.setAttribute('cy', ky);
        place(lK, Kp, 10, 18); show(dotK, true); show(lK, true);
        const d = mul(unit(l), Math.sign(ln));
        let dp = add(d, n, -dot(d, n));
        if (len(dp) < 1e-6) dp = U;
        const e1 = unit(dp);
        seg(projL, add(Kp, e1, -1.8), add(Kp, e1, 1.8)); show(projL, true);
        const R = 0.9;
        let path = '';
        for (let i = 0; i <= 18; i++) {
          const a = (phi * i) / 18;
          const q = P(add(mul(e1, R * Math.cos(a)), n, R * Math.sin(a)).map((c, j) => c + Kp[j]));
          path += (i ? ' L ' : 'M ') + q[0].toFixed(1) + ' ' + q[1].toFixed(1);
        }
        arc.setAttribute('d', path); show(arc, true);
        place(lphi, add(add(Kp, e1, 1.25 * Math.cos(phi / 2)), n, 1.25 * Math.sin(phi / 2)), 2, 4); show(lphi, true);
      } else {
        [dotK, lK, projL, arc, lphi].forEach((x) => show(x, false));
      }
      show1({
        l: vec(l),
        n: '(0; −1; 2)',
        ln: `${pr(l[0])}·0 + ${pr(l[1])}·(−1) + ${pr(l[2])}·2 = ${fi(ln)}`,
        sin: `${fi(Math.abs(ln))} / (√${L2}·√5) = ${K.f(sinv, 3)}`,
        phi: `${K.f(phi * DEG, 1)}°`,
        k: cross0 ? 'нет' : visible ? vec(Kp) : `${vec(Kp)}, за краем рисунка`,
      });
      let msg;
      if (cross0) {
        msg = '(l, N) = 0: прямая параллельна плоскости или лежит в ней. '
          + (Math.abs(dM) < 1e-9 ? 'Точка M₀ лежит в П, значит, и вся прямая лежит в П.' : `M₀ не лежит в П, прямая параллельна плоскости, расстояние до неё |(N, M₀)|/|N| = ${K.f(Math.abs(dM) / NN, 3)}.`);
      } else if (Math.abs(sinv - 1) < 1e-9) {
        msg = 'l ∥ N: прямая перпендикулярна плоскости, φ = 90°.';
      } else {
        msg = `(l, N) ≠ 0: прямая пересекает плоскость в одной точке K, параметр t = −(N, M₀)/(l, N) = ${fi(tK)}.`;
      }
      say1({ msg });
    }

    // ---------- режим 2: пересечение двух плоскостей ----------
    const g2 = K.s('g', {}, svg);
    const pl1 = K.s('polygon', { fill: 'var(--fig-b)', 'fill-opacity': '.14', stroke: 'var(--fig-b)', 'stroke-width': 1.4 }, g2);
    const pl2 = K.s('polygon', { fill: 'var(--fig-c)', 'fill-opacity': '.14', stroke: 'var(--fig-c)', 'stroke-width': 1.4 }, g2);
    const lineL = K.s('line', { 'stroke-width': 3, 'stroke-linecap': 'round', stroke: 'var(--fig-ink)' }, g2);
    const vN1 = K.arrow(g2, 'vec-t', 3), vN2 = K.arrow(g2, 'vec-a', 3), vl2 = K.arrow(g2, 'vec-u', 3.4);
    const lP1 = lab(g2, 'lbl-b', 'П₁'), lP2 = lab(g2, 'lbl-c', 'П₂'), lN1 = lab(g2, 'lbl-b', 'N₁'), lN2 = lab(g2, 'lbl-c', 'N₂');
    const ll2 = lab(g2, 'lbl-a', 'l = [N₁, N₂]'), lL = lab(g2, '', 'L');
    const N1 = [0, 0, 1];

    function draw2() {
      const d = st.d / DEG, gm = st.gam / DEG;
      // при повороте 0° прямая пересечения идёт вдоль оси x, так её лучше видно
      const N2 = [-Math.sin(d) * Math.sin(gm), Math.sin(d) * Math.cos(gm), Math.cos(d)].map((x) => (Math.abs(x) < 1e-12 ? 0 : x));
      const l = cross(N1, N2);
      const par = len(l) < 1e-9;
      const patch = (c, e, w, a, b) => pts([add(add(c, e, -a), w, -b), add(add(c, e, a), w, -b), add(add(c, e, a), w, b), add(add(c, e, -a), w, b)]);
      const O = [0, 0, 0];
      if (par) {
        pl1.setAttribute('points', patch(O, U, [0, 1, 0], 3, 2.4));
        const up = [0, 0, Math.cos(d) > 0 ? 0 : 1.3];
        pl2.setAttribute('points', patch(up, U, [0, 1, 0], 3, 2.4));
        place(lP1, [3, -2.4, 0], -30, 18); place(lP2, add(up, [3, 2.4, 0]), -28, -6);
        show(lineL, false); show(lL, false); vl2.hide(); show(ll2, false);
        const b = [-1.5, 0, 0];
        vN1.set(...P(b), ...P(add(b, N1, 1.5))); place(lN1, add(b, N1, 1.5), -26, 0);
        const b2 = add(b, up); const n2 = add(b2, N2, 1.5);
        vN2.set(...P(b2), ...P(n2)); place(lN2, n2, 8, 4);
        show2({ n1: '(0; 0; 1)', n2: vec(N2), l: '(0; 0; 0)', chk: '—', ang: `${Math.round(Math.min(st.d, 180 - st.d))}°` });
        say2({ msg: 'N₁ ∥ N₂: [N₁, N₂] = 0. Плоскости параллельны (общих точек нет) или совпадают (тогда единственной прямой пересечения нет). Поэтому на доске условие N₁ ∦ N₂ обведено.' });
        return;
      }
      const e = unit(l);
      const w1 = cross(N1, e), w2 = cross(N2, e);
      pl1.setAttribute('points', patch(O, e, w1, 3.2, 2.2));
      pl2.setAttribute('points', patch(O, e, w2, 3.2, 2.2));
      place(lP1, add(add(O, e, 3.2), w1, 2.2), 6, 4);
      place(lP2, add(add(O, e, -3.2), w2, 2.2), -30, -4);
      seg(lineL, add(O, e, -3.8), add(O, e, 3.8)); show(lineL, true);
      place(lL, add(O, e, -3.8), -6, -10); show(lL, true);
      const b = add(O, e, -1.8);
      const t1 = add(b, N1, 1.5), t2 = add(b, N2, 1.5);
      vN1.set(...P(b), ...P(t1)); place(lN1, t1, -28, 0);
      vN2.set(...P(b), ...P(t2)); place(lN2, t2, 8, 4);
      const tl = add(O, e, 2.2);
      vl2.set(...P(O), ...P(tl)); place(ll2, tl, 4, -10); show(ll2, true);
      show2({
        n1: '(0; 0; 1)', n2: vec(N2), l: vec(l),
        chk: `${fi(dot(l, N1))} и ${fi(dot(l, N2))}`,
        ang: `${Math.round(Math.min(st.d, 180 - st.d))}°, |l| = sin этого угла = ${K.f(len(l), 3)}`,
      });
      say2({ msg: 'l = [N₁, N₂] перпендикулярен обеим нормалям, значит, лежит и в П₁, и в П₂. Это направляющий вектор их общей прямой L.' });
    }

    function draw() {
      g1.setAttribute('display', st.mode === 1 ? 'inline' : 'none');
      g2.setAttribute('display', st.mode === 2 ? 'inline' : 'none');
      if (st.mode === 1) draw1(); else draw2();
    }

    // ---------- управление ----------
    const box = (parent) => { const d = document.createElement('div'); d.style.display = 'contents'; parent.append(d); return d; };
    const c1 = box(controls), c2 = box(controls), b1 = box(buttons), r1 = box(read), r2 = box(read);
    const sl = ['l_x', 'l_y', 'l_z'].map((name, i) => K.slider(c1, { label: `<i>${name[0]}</i><sub>${name[2]}</sub>`, min: -3, max: 3, step: 1, value: st.l[i], show: fi }, (v) => { st.l[i] = v; draw(); }));
    K.slider(c2, { label: 'угол между нормалями N₁ и N₂', min: 0, max: 180, step: 5, value: st.d, show: (v) => `${v}°` }, (v) => { st.d = v; draw(); });
    K.slider(c2, { label: 'поворот П₂ вокруг N₁', min: -180, max: 180, step: 5, value: st.gam, show: (v) => `${v}°` }, (v) => { st.gam = v; draw(); });
    const show1 = K.readout(r1, { l: 'l =', n: 'N =', ln: '(l, N) =', sin: 'sin φ = |(l, N)| / (|l|·|N|) =', phi: 'φ =', k: 'точка пересечения K:' });
    const say1 = K.readout(r1, { msg: '' });
    const show2 = K.readout(r2, { n1: 'N₁ =', n2: 'N₂ ≈', l: 'l = [N₁, N₂] ≈', chk: '(l, N₁) и (l, N₂):', ang: 'угол между плоскостями' });
    const say2 = K.readout(r2, { msg: '' });

    const setL = (v) => { st.l = v.slice(); sl.forEach((s, i) => s.set(v[i])); draw(); };
    K.button(b1, 'Сделать l ∥ П', () => setL([2, 2, 1]));
    K.button(b1, 'Сделать l ⊥ П', () => setL([0, -1, 2]));
    const bM = K.button(b1, 'Положить M₀ в плоскость', () => {
      st.inPlane = !st.inPlane;
      bM.textContent = st.inPlane ? 'Поднять M₀ над плоскостью' : 'Положить M₀ в плоскость';
      draw();
    });
    const bMode = K.button(buttons, 'Прямая как пересечение двух плоскостей', () => {
      st.mode = st.mode === 1 ? 2 : 1;
      bMode.textContent = st.mode === 1 ? 'Прямая как пересечение двух плоскостей' : 'Назад: прямая и плоскость';
      [c1, b1, r1].forEach((d) => { d.style.display = st.mode === 1 ? 'contents' : 'none'; });
      [c2, r2].forEach((d) => { d.style.display = st.mode === 2 ? 'contents' : 'none'; });
      draw();
    });
    [c2, r2].forEach((d) => { d.style.display = 'none'; });
    draw();
  };
})(window);

// Умножение матриц «строка на столбец» по схеме Фалька: B стоит над произведением, A слева от него.
// Выбираешь клетку произведения, и полосы строки A и столбца B пересекаются ровно в ней.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const CELL = 54, GAP = 26;
  const SUB = '₀₁₂₃₄₅₆₇₈₉';
  const sub = (n) => String(n).split('').map((d) => SUB[+d]).join('');
  const minus = (v) => String(v).replace('-', '−');
  const pn = (v) => (v < 0 ? `(${minus(v)})` : String(v));
  const rnd = () => Math.floor(Math.random() * 9) - 4; // от −4 до 4

  g.DEMOS['mat-mul'] = function (el) {
    const W = 560, H = 380;
    const { svg, buttons, read } = K.frame(el, {
      title: 'Строка на столбец',
      note: 'Щёлкни клетку произведения или выбери её клавишами Tab и Enter. Подсветятся строка левой матрицы и столбец верхней, которые её дают.',
      w: W, h: H, aria: 'Схема умножения матриц: левая матрица, верхняя матрица и их произведение в правом нижнем углу',
    });
    const layer = K.s('g', {}, svg);
    const show = K.readout(read, { sz: 'Размеры', cell: 'Элемент' });
    const say = K.readout(read, { msg: '' });

    const st = {
      L: [[1, -1, 3], [2, 0, 1]],
      R: [[2, 1], [0, -3], [4, 1]],
      names: ['A', 'B'],
      sel: [0, 1],
      timer: 0,
    };

    // своё умножение: анимация не должна зависеть от того, загружен ли модуль задач
    function product() { return st.L.map((row) => st.R[0].map((_, j) => row.reduce((s, v, t) => s + v * st.R[t][j], 0))); }

    function draw() {
      layer.replaceChildren();
      const L = st.L, R = st.R, P = product();
      const m = L.length, n = L[0].length, k = R[0].length;
      const wL = n * CELL, hL = m * CELL, wR = k * CELL, hR = n * CELL;
      const totalW = wL + GAP + wR, totalH = hR + GAP + hL;
      const x0 = (W - totalW) / 2 + 10, y0 = (H - totalH) / 2 + 12;
      const box = {
        L: { x: x0, y: y0 + hR + GAP },
        R: { x: x0 + wL + GAP, y: y0 },
        P: { x: x0 + wL + GAP, y: y0 + hR + GAP },
      };
      const [si, sl] = st.sel;

      // полосы: строка левой матрицы тянется вправо до клетки, столбец верхней — вниз до неё
      K.s('rect', { x: box.L.x, y: box.L.y + si * CELL, width: wL + GAP + (sl + 1) * CELL, height: CELL, rx: 6, fill: 'var(--fig-a)', 'fill-opacity': '.16' }, layer);
      K.s('rect', { x: box.R.x + sl * CELL, y: box.R.y, width: CELL, height: hR + GAP + (si + 1) * CELL, rx: 6, fill: 'var(--fig-b)', 'fill-opacity': '.16' }, layer);

      function grid(M, at, kind) {
        const rows = M.length, cols = M[0].length;
        K.s('rect', { x: at.x, y: at.y, width: cols * CELL, height: rows * CELL, rx: 6, fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, layer);
        M.forEach((row, i) => row.forEach((v, j) => {
          const hot = (kind === 'L' && i === si) || (kind === 'R' && j === sl) || (kind === 'P' && i === si && j === sl);
          const cx = at.x + j * CELL + CELL / 2, cy = at.y + i * CELL + CELL / 2;
          if (kind === 'P') {
            const r = K.s('rect', {
              x: at.x + j * CELL + 3, y: at.y + i * CELL + 3, width: CELL - 6, height: CELL - 6, rx: 6,
              fill: hot ? 'var(--fig-d)' : 'transparent', 'fill-opacity': hot ? '.35' : '0',
              stroke: hot ? 'var(--fig-d)' : 'var(--line)', 'stroke-width': hot ? 2 : 1,
              tabindex: '0', role: 'button', class: 'mm-cell',
              'aria-label': `Элемент c${sub(i + 1)}${sub(j + 1)} = ${minus(v)}`,
              'aria-pressed': hot ? 'true' : 'false',
            }, layer);
            r.style.cursor = 'pointer';
            const pickIt = () => { stop(); st.sel = [i, j]; draw(); };
            r.addEventListener('click', pickIt);
            r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickIt(); focusSel(); } });
          }
          const t = K.label(layer, kind === 'L' && hot ? 'lbl-a' : kind === 'R' && hot ? 'lbl-b' : '', minus(v));
          t.setAttribute('x', cx); t.setAttribute('y', cy + 7);
          t.setAttribute('text-anchor', 'middle');
          t.style.fontSize = '20px';
          t.style.pointerEvents = 'none';
          if (hot) t.setAttribute('font-weight', '700');
        }));
      }
      grid(L, box.L, 'L');
      grid(R, box.R, 'R');
      grid(P, box.P, 'P');

      const nameL = K.label(layer, 'lbl-a', st.names[0]);
      nameL.setAttribute('x', box.L.x - 14); nameL.setAttribute('y', box.L.y + hL / 2 + 7);
      nameL.setAttribute('text-anchor', 'end');
      const nameR = K.label(layer, 'lbl-b', st.names[1]);
      nameR.setAttribute('x', box.R.x + wR / 2); nameR.setAttribute('y', box.R.y - 12);
      nameR.setAttribute('text-anchor', 'middle');
      const nameP = K.label(layer, 'lbl-d', st.names.join(''));
      nameP.setAttribute('x', box.P.x + wR + 12); nameP.setAttribute('y', box.P.y + hL / 2 + 7);
      [nameL, nameR, nameP].forEach((t) => { t.setAttribute('font-style', 'italic'); t.setAttribute('font-weight', '700'); t.style.fontSize = '20px'; });

      const terms = L[si].map((v, j) => `${pn(v)}·${pn(R[j][sl])}`).join(' + ');
      show({
        sz: `(${m}×${n})·(${n}×${k}) = ${m}×${k}`,
        cell: `c${sub(si + 1)}${sub(sl + 1)} = ${terms} = ${minus(P[si][sl])}`,
      });
    }

    function focusSel() {
      const cells = layer.querySelectorAll('.mm-cell');
      const k = st.R[0].length;
      const c = cells[st.sel[0] * k + st.sel[1]];
      if (c) c.focus();
    }

    function stop() { if (st.timer) { clearInterval(st.timer); st.timer = 0; } }

    K.button(buttons, 'Пройти все клетки', () => {
      stop();
      const m = st.L.length, k = st.R[0].length;
      let idx = 0;
      st.sel = [0, 0]; draw();
      say({ msg: 'Идём по строкам произведения: каждая клетка — своя строка слева и свой столбец сверху.' });
      st.timer = setInterval(() => {
        idx += 1;
        if (idx >= m * k) { stop(); say({ msg: 'Все клетки посчитаны.' }); return; }
        st.sel = [Math.floor(idx / k), idx % k]; draw();
      }, 1300);
    });
    K.button(buttons, 'Поменять множители местами', () => {
      stop();
      [st.L, st.R] = [st.R, st.L];
      st.names = [st.names[1], st.names[0]];
      st.sel = [0, 0];
      draw();
      const m = st.L.length, k = st.R[0].length;
      say({ msg: `Теперь считаем ${st.names.join('')}: размер ${m}×${k}, совсем другая матрица. Перестановочности нет (II.1).` });
    });
    K.button(buttons, 'Новые числа', () => {
      stop();
      st.L = st.L.map((row) => row.map(rnd));
      st.R = st.R.map((row) => row.map(rnd));
      draw();
      say({ msg: 'Числа новые, правило то же.' });
    });

    draw();
  };
})(window);

// Парабола как множество точек, равноудалённых от фокуса и директрисы.
// Точка M бегает по параболе, отрезки MF и MD всегда равны. Ползунок p, четыре положения,
// кнопка пускает луч параллельно оси: после отражения он проходит через фокус.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R = 6.5; // видимая область от −R до R по обеим осям

  // Четыре положения: точка в «своих» координатах (u вдоль оси, v поперёк) → (x, y).
  const FORMS = [
    { name: 'y² = 2px', map: (u, v) => [u, v], dir: 'x', sign: 1 },
    { name: 'y² = −2px', map: (u, v) => [-u, v], dir: 'x', sign: -1 },
    { name: 'x² = 2py', map: (u, v) => [v, u], dir: 'y', sign: 1 },
    { name: 'x² = −2py', map: (u, v) => [v, -u], dir: 'y', sign: -1 },
  ];

  g.DEMOS['parabola-focus'] = function (el) {
    const W = 480, H = 480, S = 34, C = W / 2;
    const X = (x) => C + x * S, Y = (y) => C - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Парабола: до фокуса и до директрисы одинаково',
      note: 'Двигай точку M по параболе: отрезок до фокуса MF и отрезок до директрисы MD всё время равны. Ползунок p раздвигает фокус и директрису. Кнопки переключают четыре положения с доски, последняя пускает луч вдоль оси.',
      w: W, h: H, aria: 'Парабола с фокусом F и директрисой, точка M на параболе и равные отрезки MF и MD',
    });

    const clipId = 'pf-clip-' + Math.random().toString(36).slice(2, 8);
    const defs = K.s('defs', {}, svg);
    const clip = K.s('clipPath', { id: clipId }, defs);
    K.s('rect', { x: X(-R), y: Y(R), width: 2 * R * S, height: 2 * R * S }, clip);

    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -6; k <= 6; k++) {
      K.s('line', { x1: X(k), y1: Y(-R), x2: X(k), y2: Y(R) }, grid);
      K.s('line', { x1: X(-R), y1: Y(k), x2: X(R), y2: Y(k) }, grid);
    }
    K.s('line', { x1: X(-R), y1: C, x2: X(R), y2: C, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: C, y1: Y(-R), x2: C, y2: Y(R), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    const lx = K.label(svg, 'lbl-m', 'x'); lx.setAttribute('x', X(R) - 12); lx.setAttribute('y', C - 8);
    const ly = K.label(svg, 'lbl-m', 'y'); ly.setAttribute('x', C + 8); ly.setAttribute('y', Y(R) + 16);

    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const directrix = K.s('line', { stroke: 'var(--fig-c)', 'stroke-width': 2.4, 'stroke-dasharray': '8 6' }, plot);
    const curve = K.s('polyline', { fill: 'none', stroke: 'var(--fig-ink)', 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, plot);
    const tangent = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.4, 'stroke-dasharray': '4 5', visibility: 'hidden' }, plot);
    const segF = K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
    const segD = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
    // луч поверх отрезков: отражённая часть идёт ровно по MF
    const ray = K.s('polyline', { fill: 'none', stroke: 'var(--fig-d)', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-dasharray': '10 6', visibility: 'hidden', 'clip-path': `url(#${clipId})` }, svg);
    const dotD = K.s('circle', { r: 4.5, fill: 'var(--fig-b)' }, svg);
    const dotF = K.s('circle', { r: 6, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const dotM = K.s('circle', { r: 7, fill: 'var(--fig-ink)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const lF = K.label(svg, 'lbl-a', 'F'), lM = K.label(svg, '', 'M'), lD = K.label(svg, 'lbl-b', 'D'), ld = K.label(svg, 'lbl-c', 'директриса');
    for (const t of [lF, lM, lD]) { t.setAttribute('font-weight', '700'); t.setAttribute('font-style', 'italic'); }

    const st = { p: 2, form: 0, s: 0.55 };
    let stopRay = () => {};
    const show = K.readout(read, { eq: 'уравнение:', f: 'фокус F', dir: 'директриса:', mf: '|MF| =', md: '|MD| =', eps: '|MF| / |MD| =' });
    const say = K.readout(read, { msg: '' });

    const vMax = () => Math.sqrt(2 * st.p * (R - 0.3)); // чтобы M не уходила за край
    const P = (u, v) => { const [x, y] = FORMS[st.form].map(u, v); return [X(x), Y(y)]; };
    const num = (x) => K.f(x, 2).replace(/,00$/, '').replace(/(,\d)0$/, '$1');

    function pointM() {
      const v = st.s * vMax();
      return { u: (v * v) / (2 * st.p), v };
    }

    function draw() {
      const form = FORMS[st.form], p = st.p;
      // кривая: u = v²/(2p)
      const pts = [];
      const vEnd = Math.sqrt(2 * p * (R + 1));
      for (let k = 0; k <= 120; k++) {
        const v = -vEnd + (2 * vEnd * k) / 120;
        pts.push(P((v * v) / (2 * p), v).join(','));
      }
      curve.setAttribute('points', pts.join(' '));
      const [d1x, d1y] = P(-p / 2, -R - 2), [d2x, d2y] = P(-p / 2, R + 2);
      directrix.setAttribute('x1', d1x); directrix.setAttribute('y1', d1y);
      directrix.setAttribute('x2', d2x); directrix.setAttribute('y2', d2y);

      const M = pointM();
      const [fx, fy] = P(p / 2, 0), [mx, my] = P(M.u, M.v), [dx, dy] = P(-p / 2, M.v);
      segF.setAttribute('x1', mx); segF.setAttribute('y1', my); segF.setAttribute('x2', fx); segF.setAttribute('y2', fy);
      segD.setAttribute('x1', mx); segD.setAttribute('y1', my); segD.setAttribute('x2', dx); segD.setAttribute('y2', dy);
      dotF.setAttribute('cx', fx); dotF.setAttribute('cy', fy);
      dotM.setAttribute('cx', mx); dotM.setAttribute('cy', my);
      dotD.setAttribute('cx', dx); dotD.setAttribute('cy', dy);
      // подписи: F чуть в стороне от оси, M и D рядом со своими точками
      const [lfx, lfy] = P(p / 2 + 0.2, -0.65);
      lF.setAttribute('x', lfx); lF.setAttribute('y', lfy + 5); lF.setAttribute('text-anchor', 'middle');
      lM.setAttribute('x', mx + 10); lM.setAttribute('y', my - 10);
      lD.setAttribute('x', dx + 8); lD.setAttribute('y', dy - 8);
      const [tx, ty] = P(-p / 2 - (st.form === 2 ? 0.7 : 0.25), form.dir === 'x' ? -5.6 : -4.4);
      ld.setAttribute('x', tx); ld.setAttribute('y', ty);
      ld.setAttribute('text-anchor', form.dir === 'x' ? (form.sign > 0 ? 'end' : 'start') : 'middle');

      const mf = Math.hypot(M.u - p / 2, M.v), md = M.u + p / 2;
      const [Fx, Fy] = form.map(p / 2, 0);
      const dirTxt = `${form.dir} = ${num(-form.sign * p / 2)}`;
      show({
        eq: form.name.replace('2p', 2 * p === 1 ? '' : num(2 * p)),
        f: `(${num(Fx)}; ${num(Fy)})`,
        dir: dirTxt,
        mf: num(mf),
        md: num(md),
        eps: '1',
      });
    }

    function hideRay() {
      stopRay();
      ray.setAttribute('visibility', 'hidden');
      tangent.setAttribute('visibility', 'hidden');
    }

    function shootRay() {
      hideRay();
      const p = st.p, M = pointM();
      // луч приходит изнутри ветвей параллельно оси, отражается в M и идёт в F
      const A = [R + 3, M.v], B = [M.u, M.v], Fp = [p / 2, 0];
      const L1 = A[0] - B[0], L2 = Math.hypot(Fp[0] - B[0], Fp[1] - B[1]);
      // касательная в M: направление (dv·v/p, dv) в своих координатах
      const tl = 3 / Math.hypot(M.v / p, 1);
      const [t1x, t1y] = P(M.u - (M.v / p) * tl, M.v - tl), [t2x, t2y] = P(M.u + (M.v / p) * tl, M.v + tl);
      tangent.setAttribute('x1', t1x); tangent.setAttribute('y1', t1y); tangent.setAttribute('x2', t2x); tangent.setAttribute('y2', t2y);
      tangent.setAttribute('visibility', 'visible');
      ray.setAttribute('visibility', 'visible');
      stopRay = K.animate(1800, (k) => {
        const run = k * (L1 + L2);
        const pts = [P(A[0], A[1])];
        if (run <= L1) pts.push(P(A[0] - run, A[1]));
        else {
          const q = Math.min(1, (run - L1) / (L2 || 1));
          pts.push(P(B[0], B[1]), P(B[0] + (Fp[0] - B[0]) * q, B[1] + (Fp[1] - B[1]) * q));
        }
        ray.setAttribute('points', pts.map((t) => t.join(',')).join(' '));
      }, () => {
        say({ msg: 'Луч шёл параллельно оси, отразился от параболы (пунктир — касательная в M, углы с ней равны) и прошёл через фокус. Передвинь M и пусти снова.' });
      });
    }

    const mSlider = K.slider(controls, { label: 'положение M', min: -1, max: 1, step: 0.01, value: st.s, show: (v) => num(v * vMax()) }, (v) => { st.s = v; hideRay(); draw(); });
    const pSlider = K.slider(controls, { label: 'параметр p', min: 0.5, max: 4, step: 0.5, value: st.p, show: num }, (v) => { st.p = v; mSlider.set(st.s); hideRay(); draw(); });

    FORMS.forEach((form, i) => K.button(buttons, form.name, () => {
      st.form = i; hideRay(); draw();
      const where = ['вправо', 'влево', 'вверх', 'вниз'][i];
      say({ msg: `${form.name}: ветви ${where}, фокус внутри ветвей на p/2 от вершины, директриса на p/2 с другой стороны.` });
    }));
    K.button(buttons, 'Пустить луч вдоль оси', shootRay);
    K.grab(svg, dotM, [mSlider]); K.grab(svg, dotF, [pSlider]);
    draw();
  };
})(window);

// Частные производные: слева карта линий уровня z = f(x, y) с точкой (x₀, y₀) и линией сечения,
// справа график сечения z(x, y₀) или z(x₀, y) с касательной, наклон которой равен f′ₓ или f′ᵧ.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // Функции: формула, частные производные, окно по x и y, уровни для карты.
  const FUNCS = [
    {
      name: 'x² + y²', f: (x, y) => x * x + y * y, fx: (x) => 2 * x, fy: (x, y) => 2 * y,
      r: 2, levels: [0.5, 1, 2, 3, 4, 6],
      about: 'Чаша. Линии уровня — окружности. f′ₓ = 2x, f′ᵧ = 2y: на оси y наклон по x нулевой.',
    },
    {
      name: 'x² − y²', f: (x, y) => x * x - y * y, fx: (x) => 2 * x, fy: (x, y) => -2 * y,
      r: 2, levels: [-3, -2, -1, 0, 1, 2, 3],
      about: 'Седло. По x сечение — парабола ветвями вверх, по y — ветвями вниз.',
    },
    {
      name: 'x·y', f: (x, y) => x * y, fx: (x, y) => y, fy: (x) => x,
      r: 2, levels: [-3, -2, -1, -0.5, 0, 0.5, 1, 2, 3],
      about: 'Тоже седло, повёрнутое на 45°. Сечение y = y₀ — прямая z = y₀x, её наклон f′ₓ = y₀ один во всех точках.',
    },
    {
      name: 'sin x · cos y', f: (x, y) => Math.sin(x) * Math.cos(y), fx: (x, y) => Math.cos(x) * Math.cos(y), fy: (x, y) => -Math.sin(x) * Math.sin(y),
      r: 3, levels: [-0.8, -0.5, -0.2, 0, 0.2, 0.5, 0.8],
      about: 'Холмы и впадины. f′ₓ = cos x · cos y, f′ᵧ = −sin x · sin y.',
    },
  ];

  // Отрезки линии уровня f = c на сетке (метод квадратов).
  function contour(fn, r, c, n) {
    const h = (2 * r) / n;
    const V = [];
    for (let i = 0; i <= n; i++) { V.push([]); for (let j = 0; j <= n; j++) V[i].push(fn(-r + i * h, -r + j * h) - c); }
    const segs = [];
    const lerp = (a, b, va, vb) => a + (b - a) * (va / (va - vb));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const x0 = -r + i * h, y0 = -r + j * h, x1 = x0 + h, y1 = y0 + h;
        const a = V[i][j], b = V[i + 1][j], cc = V[i + 1][j + 1], d = V[i][j + 1];
        const pts = [];
        if ((a > 0) !== (b > 0)) pts.push([lerp(x0, x1, a, b), y0]);
        if ((b > 0) !== (cc > 0)) pts.push([x1, lerp(y0, y1, b, cc)]);
        if ((cc > 0) !== (d > 0)) pts.push([lerp(x1, x0, cc, d), y1]);
        if ((d > 0) !== (a > 0)) pts.push([x0, lerp(y1, y0, d, a)]);
        if (pts.length >= 2) segs.push([pts[0], pts[1]]);
        if (pts.length === 4) segs.push([pts[2], pts[3]]);
      }
    }
    return segs;
  }

  g.DEMOS['partial-slice'] = function (el) {
    const W = 640, H = 368;
    const M = { l: 20, t: 20, s: 290 }; // карта: квадрат s×s
    const G = { l: 350, r: 625, t: 20, b: 310 }; // график сечения
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Частная производная как наклон сечения',
      note: 'Слева карта линий уровня, точку двигай ползунками или щелчком по карте. Пунктир — линия, по которой плоскость режет поверхность. Справа сама кривая сечения и касательная к ней: её наклон и есть частная производная. Переключи сечение по x и по y.',
      w: W, h: H, aria: 'Слева карта линий уровня функции двух переменных с точкой и линией сечения, справа график кривой сечения с касательной',
    });

    const st = { fi: 0, x: 1, y: 0.6, mode: 'x' };
    const clipId = 'ps-clip-' + Math.random().toString(36).slice(2, 8);
    const defs = K.s('defs', {}, svg);
    const clip = K.s('clipPath', { id: clipId }, defs);
    K.s('rect', { x: G.l, y: G.t, width: G.r - G.l, height: G.b - G.t }, clip);

    K.s('rect', { x: M.l, y: M.t, width: M.s, height: M.s, fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1 }, svg);
    const mapAxes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1 }, svg);
    const lines = K.s('g', { fill: 'none', 'stroke-width': 1.6 }, svg);
    const tags = K.s('g', { style: 'paint-order:stroke;stroke:var(--bg);stroke-width:4px;stroke-linejoin:round', 'font-size': 12 }, svg);
    const cut = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 2.4, 'stroke-dasharray': '7 5' }, svg);
    const dot = K.s('circle', { r: 6.5, fill: 'var(--fig-d)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const hit = K.s('rect', { x: M.l, y: M.t, width: M.s, height: M.s, fill: 'transparent', style: 'cursor:crosshair' }, svg);
    const mapLbl = K.s('g', { style: 'paint-order:stroke;stroke:var(--bg);stroke-width:4px' }, svg);

    K.s('rect', { x: G.l, y: G.t, width: G.r - G.l, height: G.b - G.t, fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1 }, svg);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const gAxes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.2 }, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, plot);
    const tang = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, plot);
    const gDot = K.s('circle', { r: 6, fill: 'var(--fig-d)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const gLbl = K.s('g', { style: 'paint-order:stroke;stroke:var(--bg);stroke-width:4px' }, svg);

    const show = K.readout(read, { fn: 'z =', pt: 'точка', z: 'f(x₀, y₀) =', fx: 'f′ₓ(x₀, y₀) =', fy: 'f′ᵧ(x₀, y₀) =' });
    const say = K.readout(read, { msg: '' });

    const text = (parent, cls, str, x, y, extra) => {
      const t = K.label(parent, cls, str);
      t.setAttribute('x', x); t.setAttribute('y', y);
      for (const [k, v] of Object.entries(extra || {})) t.setAttribute(k, v);
      return t;
    };

    // Карта перерисовывается только при смене функции.
    function drawMap() {
      const F = FUNCS[st.fi];
      const X = (u) => M.l + ((u + F.r) / (2 * F.r)) * M.s;
      const Y = (v) => M.t + M.s - ((v + F.r) / (2 * F.r)) * M.s;
      mapAxes.textContent = ''; lines.textContent = ''; tags.textContent = '';
      K.s('line', { x1: M.l, y1: Y(0), x2: M.l + M.s, y2: Y(0) }, mapAxes);
      K.s('line', { x1: X(0), y1: M.t, x2: X(0), y2: M.t + M.s }, mapAxes);
      const placed = []; // уже поставленные подписи уровней (в пикселях)
      for (const c of F.levels) {
        const segs = contour(F.f, F.r, c, 72);
        if (!segs.length) continue;
        const d = segs.map(([p, q]) => `M${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}L${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join('');
        const col = c > 0 ? 'var(--fig-a)' : c < 0 ? 'var(--fig-c)' : 'var(--fig-ink)';
        K.s('path', { d, stroke: col, 'stroke-opacity': c === 0 ? 0.7 : 0.85, 'stroke-dasharray': c === 0 ? '3 4' : 'none' }, lines);
        // подпись уровня — там, где дальше всего от других подписей (чуть предпочитая правый верх)
        let best = null, bs = -Infinity;
        for (const [p, q] of segs) {
          const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
          if (Math.abs(mx) > F.r * 0.88 || Math.abs(my) > F.r * 0.88) continue;
          const px = X(mx), py = Y(my);
          const gap = placed.reduce((m, [a, b]) => Math.min(m, Math.hypot(a - px, b - py)), 60);
          const sc = gap + 0.04 * (px - py);
          if (sc > bs) { bs = sc; best = [px, py]; }
        }
        if (best) {
          placed.push(best);
          text(tags, c > 0 ? 'lbl-a' : c < 0 ? 'lbl-c' : 'lbl-m', K.f(c, Number.isInteger(c) ? 0 : 1), best[0] - 6, best[1] + 4);
        }
      }
      mapLbl.textContent = '';
      text(mapLbl, 'lbl-m', 'x', M.l + M.s - 12, Y(0) - 6);
      text(mapLbl, 'lbl-m', 'y', X(0) + 6, M.t + 14);
    }

    function draw() {
      const F = FUNCS[st.fi];
      const X = (u) => M.l + ((u + F.r) / (2 * F.r)) * M.s;
      const Y = (v) => M.t + M.s - ((v + F.r) / (2 * F.r)) * M.s;
      const x0 = st.x, y0 = st.y;
      const z0 = F.f(x0, y0), fx = F.fx(x0, y0), fy = F.fy(x0, y0);
      dot.setAttribute('cx', X(x0)); dot.setAttribute('cy', Y(y0));
      const byX = st.mode === 'x';
      if (byX) { cut.setAttribute('x1', M.l); cut.setAttribute('x2', M.l + M.s); cut.setAttribute('y1', Y(y0)); cut.setAttribute('y2', Y(y0)); }
      else { cut.setAttribute('y1', M.t); cut.setAttribute('y2', M.t + M.s); cut.setAttribute('x1', X(x0)); cut.setAttribute('x2', X(x0)); }

      // сечение: z как функция одной переменной s (это x или y)
      const phi = byX ? (s) => F.f(s, y0) : (s) => F.f(x0, s);
      const s0 = byX ? x0 : y0, k = byX ? fx : fy;
      const N = 160, vals = [];
      for (let i = 0; i <= N; i++) { const s = -F.r + (2 * F.r * i) / N; vals.push([s, phi(s)]); }
      let lo = Math.min(...vals.map((v) => v[1])), hi = Math.max(...vals.map((v) => v[1]));
      if (hi - lo < 1) { const m = (hi + lo) / 2; lo = m - 0.5; hi = m + 0.5; }
      const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
      const GX = (s) => G.l + ((s + F.r) / (2 * F.r)) * (G.r - G.l);
      const GY = (z) => G.b - ((z - lo) / (hi - lo)) * (G.b - G.t);
      gAxes.textContent = '';
      if (lo < 0 && hi > 0) K.s('line', { x1: G.l, y1: GY(0), x2: G.r, y2: GY(0) }, gAxes);
      K.s('line', { x1: GX(0), y1: G.t, x2: GX(0), y2: G.b }, gAxes);
      curve.setAttribute('d', vals.map(([s, z], i) => `${i ? 'L' : 'M'}${GX(s).toFixed(1)},${GY(z).toFixed(1)}`).join(''));
      const px = GX(s0), py = GY(z0);
      gDot.setAttribute('cx', px); gDot.setAttribute('cy', py);
      // касательная: z = z0 + k(s − s0), рисуем на ±0,45 r
      const d = F.r * 0.45;
      tang.setAttribute('x1', GX(s0 - d)); tang.setAttribute('y1', GY(z0 - k * d));
      tang.setAttribute('x2', GX(s0 + d)); tang.setAttribute('y2', GY(z0 + k * d));

      gLbl.textContent = '';
      const v = byX ? 'x' : 'y';
      text(gLbl, 'lbl-m', v, G.r - 12, (lo < 0 && hi > 0 ? GY(0) : G.b) - 6);
      text(gLbl, 'lbl-m', 'z', GX(0) + 6, G.t + 14);
      text(gLbl, 'lbl-b small-text', byX ? `сечение z = f(x; ${K.f(y0, 2)})` : `сечение z = f(${K.f(x0, 2)}; y)`, G.l, H - 26, { 'font-size': 13 });
      text(gLbl, 'lbl-d small-text', `наклон касательной: f′${byX ? 'ₓ' : 'ᵧ'} = ${K.f(k, 2)}`, G.l, H - 6, { 'font-size': 13, 'font-weight': 700 });

      show({ fn: F.name, pt: `(${K.f(x0, 2)}; ${K.f(y0, 2)})`, z: K.f(z0, 2), fx: K.f(fx, 2), fy: K.f(fy, 2) });
      let msg = F.about;
      if (Math.abs(k) < 0.03) msg = `Здесь f′${byX ? 'ₓ' : 'ᵧ'} ≈ 0: касательная к сечению горизонтальна, а на карте линия уровня касается пунктира (если точка стационарная, как центр у x² + y², линия уровня стягивается в точку).`;
      else msg += k > 0 ? ` Сейчас при движении вдоль ${v} функция растёт: на карте ты переходишь на линии с большими числами.`
        : ` Сейчас при движении вдоль ${v} функция убывает: числа на линиях уменьшаются.`;
      say({ msg });
    }

    const fmt = (t) => K.f(t, 2);
    const sx = K.slider(controls, { label: 'x₀', min: -1, max: 1, step: 0.01, value: 0.5, show: () => fmt(st.x) }, (t) => { st.x = t * FUNCS[st.fi].r; draw(); sx.set(t); });
    const sy = K.slider(controls, { label: 'y₀', min: -1, max: 1, step: 0.01, value: 0.3, show: () => fmt(st.y) }, (t) => { st.y = t * FUNCS[st.fi].r; draw(); sy.set(t); });

    function syncSliders() { const r = FUNCS[st.fi].r; sx.set(st.x / r); sy.set(st.y / r); }

    // щелчок или протяжка по карте ставит точку
    const place = (e) => {
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const q = pt.matrixTransform(ctm.inverse());
      const F = FUNCS[st.fi];
      const cl = (v) => Math.max(-F.r, Math.min(F.r, v));
      st.x = cl(((q.x - M.l) / M.s) * 2 * F.r - F.r);
      st.y = cl(F.r - ((q.y - M.t) / M.s) * 2 * F.r);
      syncSliders(); draw();
    };
    let drag = false;
    hit.addEventListener('pointerdown', (e) => { drag = true; hit.setPointerCapture(e.pointerId); place(e); });
    hit.addEventListener('pointermove', (e) => { if (drag) place(e); });
    hit.addEventListener('pointerup', () => { drag = false; });

    const fbtn = FUNCS.map((F, i) => {
      const b = K.button(buttons, F.name, () => {
        const t = [st.x / FUNCS[st.fi].r, st.y / FUNCS[st.fi].r];
        st.fi = i; st.x = t[0] * F.r; st.y = t[1] * F.r;
        fbtn.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        drawMap(); syncSliders(); draw();
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    const mbtn = [['x', 'сечение по x (y = y₀)'], ['y', 'сечение по y (x = x₀)']].map(([m, t]) => {
      const b = K.button(buttons, t, () => {
        st.mode = m;
        mbtn.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.mode === m)));
        draw();
      });
      b.dataset.mode = m;
      b.setAttribute('aria-pressed', String(m === 'x'));
      return b;
    });

    drawMap(); syncSliders(); draw();
  };
})(window);

// Плоскость ax + by + cz + d = 0 в пространстве. Ползунки a, b, c поворачивают плоскость, d сдвигает её.
// Видны кусок плоскости (параллелограмм вокруг основания перпендикуляра), нормаль N,
// точка P с перпендикуляром на плоскость; табло пишет отклонение δ и расстояние.
// Кнопка «Плоскость в отрезках» рисует треугольник следов и отрезки α, β, γ на осях.
// Косоугольная проекция как в учебнике: ось x идёт на зрителя (влево вниз), y вправо, z вверх.
// Так плоскость с положительными отрезками на осях никогда не видна «с ребра».
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R = 2.3;     // полуразмер куска плоскости
  const NL = 1.6;    // длина стрелки N: показываем только направление

  const minus = (s) => String(s).replace(/-/g, '−');
  const nf = (x) => { const r = Math.round(x * 100) / 100; return Number.isInteger(r) ? K.f(r, 0) : K.f(r, 2); };

  // «2x − 3y + 6z − 12» без «1x», «+ −3» и нулевых слагаемых
  function lin(a, b, c, d) {
    let s = '';
    [[a, 'x'], [b, 'y'], [c, 'z'], [d, '']].forEach(([v, name]) => {
      if (!v) return;
      const abs = Math.abs(v);
      const body = abs === 1 && name ? name : abs + name;
      s += s ? (v < 0 ? ' − ' : ' + ') + body : (v < 0 ? '−' : '') + body;
    });
    return s || '0';
  }

  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const add = (u, v, k = 1) => [u[0] + k * v[0], u[1] + k * v[1], u[2] + k * v[2]];
  const unit = (u) => { const l = Math.hypot(...u); return [u[0] / l, u[1] / l, u[2] / l]; };

  g.DEMOS['plane-3d'] = function (el) {
    const W = 540, H = 460, S = 40, CX = 225, CY = 265;
    const KX = 0.6, KY = 0.42; // ось x на экране: влево на 0,6 и вниз на 0,42 клетки
    const P = (v) => [CX + S * (v[1] - KX * v[0]), CY + S * (KY * v[0] - v[2])];
    const pts = (list) => list.map((v) => P(v).join(',')).join(' ');
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Плоскость, её нормаль и расстояние от точки',
      note: 'Ползунки a, b, c поворачивают плоскость: это координаты нормали N. Ползунок d сдвигает плоскость вдоль N, не поворачивая. Точку P двигают ползунки x̃, ỹ, z̃; пунктир — перпендикуляр на плоскость. Кнопка «Плоскость в отрезках» рисует треугольник, который плоскость отсекает на осях.',
      w: W, h: H, aria: 'Оси координат, кусок плоскости, нормаль N, точка P и перпендикуляр из неё на плоскость; по кнопке — треугольник отрезков на осях',
    });

    // пол xOy для глубины
    const floor = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -2; k <= 5; k++) {
      const [x1, y1] = P([k, -2, 0]), [x2, y2] = P([k, 5, 0]);
      K.s('line', { x1, y1, x2, y2 }, floor);
      const [u1, v1] = P([-2, k, 0]), [u2, v2] = P([5, k, 0]);
      K.s('line', { x1: u1, y1: v1, x2: u2, y2: v2 }, floor);
    }
    // отрицательные полуоси пунктиром
    const neg = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.4, 'stroke-dasharray': '4 4' }, svg);
    [[-4, 0, 0], [0, -4, 0], [0, 0, -3]].forEach((v) => { const [x1, y1] = P([0, 0, 0]), [x2, y2] = P(v); K.s('line', { x1, y1, x2, y2 }, neg); });

    const patch = K.s('polygon', { fill: 'var(--fig-b)', 'fill-opacity': '.2', stroke: 'var(--fig-b)', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, svg);
    const tri = K.s('polygon', { fill: 'var(--fig-a)', 'fill-opacity': '.18', stroke: 'var(--fig-a)', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, svg);
    const segs = [0, 1, 2].map(() => K.s('line', { stroke: 'var(--fig-a)', 'stroke-width': 5, 'stroke-linecap': 'round' }, svg));

    // положительные полуоси со стрелками
    const axes = [[7, 0, 0], [0, 6.5, 0], [0, 0, 5.5]].map((v) => { const a = K.arrow(svg, '', 1.8); a.el.setAttribute('stroke', 'var(--fig-ink)'); a.el.setAttribute('fill', 'var(--fig-ink)'); a.set(...P([0, 0, 0]), ...P(v)); return v; });
    ['x', 'y', 'z'].forEach((n, i) => {
      const [x, y] = P(axes[i]);
      const t = K.label(svg, '', n);
      t.setAttribute('x', x + [-8, 2, 10][i]); t.setAttribute('y', y + [24, -10, 8][i]);
      t.setAttribute('font-style', 'italic');
    });

    const perp = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2.4, 'stroke-dasharray': '7 5' }, svg);
    const nArrow = K.arrow(svg, 'vec-n', 3);
    const foot = K.s('circle', { r: 4, fill: 'var(--fig-ink)' }, svg);
    const pDot = K.s('circle', { r: 6, fill: 'var(--fig-d)' }, svg);
    const icDots = [0, 1, 2].map(() => K.s('circle', { r: 4.5, fill: 'var(--fig-a)' }, svg));
    const halo = { style: 'paint-order:stroke;stroke:var(--bg);stroke-width:6px;stroke-linejoin:round' };
    const lN = K.label(svg, 'lbl-d', 'N'), lP = K.label(svg, 'lbl-d', 'P'), lPi = K.label(svg, 'lbl-b', 'П');
    const lIc = ['α', 'β', 'γ'].map((n) => K.label(svg, 'lbl-a', n));
    [lN, lP, lPi, ...lIc].forEach((t) => { t.setAttribute('font-weight', '700'); t.setAttribute('font-style', 'italic'); t.setAttribute('style', halo.style); });

    const st = { a: 2, b: 3, c: 6, d: -12, px: 2, py: 2, pz: 2, ic: false };
    let stopAnim = () => {};
    const show = K.readout(read, {
      eq: 'П:', n: 'N =', p: 'p = dist(O, П) =', pt: 'P =', delta: 'δ =', dist: 'dist(P, П) =', side: 'P лежит', ic: 'в отрезках:',
    });

    const place = (t, v, dx, dy) => { const [x, y] = P(v); t.setAttribute('x', x + dx); t.setAttribute('y', y + dy); };
    const vis = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');

    function intercepts() {
      const { a, b, c, d } = st;
      if (d === 0) return { ok: false, why: 'нет: d = 0, плоскость проходит через начало координат' };
      const zero = [[a, 'Ox'], [b, 'Oy'], [c, 'Oz']].filter(([v]) => v === 0).map(([, n]) => n);
      if (zero.length) return { ok: false, why: `нет: плоскость параллельна ${zero.length > 1 ? 'осям' : 'оси'} ${zero.join(' и ')}` };
      return { ok: true, al: -d / a, be: -d / b, ga: -d / c };
    }

    function draw() {
      const N = [st.a, st.b, st.c];
      const nn = Math.hypot(...N);
      const Pt = [st.px, st.py, st.pz];
      place(lP, Pt, 9, -9);
      const [qx, qy] = P(Pt); pDot.setAttribute('cx', qx); pDot.setAttribute('cy', qy);
      const ptText = `(${nf(st.px)}; ${nf(st.py)}; ${nf(st.pz)})`;

      if (nn === 0) {
        [patch, perp, foot, lN, lPi, tri, ...segs, ...icDots, ...lIc].forEach((x) => vis(x, false));
        nArrow.hide();
        show({ eq: minus(`${lin(st.a, st.b, st.c, st.d)} = 0`), n: '0: это не плоскость, нужна ненулевая нормаль', p: '—', pt: ptText, delta: '—', dist: '—', side: '—', ic: '—' });
        return;
      }
      const n = unit(N);
      const f = dot(N, Pt) + st.d;
      const delta = f / nn;
      const Hf = add(Pt, n, -delta); // основание перпендикуляра
      // базис в плоскости: u — горизонтальная линия плоскости, v = n × u
      const u = Math.hypot(n[0], n[1]) < 1e-9 ? [1, 0, 0] : unit(cross([0, 0, 1], n));
      const v = cross(n, u);
      const corner = (i, j) => add(add(Hf, u, i * R), v, j * R);
      patch.setAttribute('points', pts([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]));
      vis(patch, true);
      place(lPi, corner(1, -1), 6, 16); vis(lPi, true);

      const [hx, hy] = P(Hf);
      perp.setAttribute('x1', qx); perp.setAttribute('y1', qy); perp.setAttribute('x2', hx); perp.setAttribute('y2', hy);
      vis(perp, Math.abs(delta) > 1e-9);
      foot.setAttribute('cx', hx); foot.setAttribute('cy', hy); vis(foot, true);
      // нормаль рисуем сбоку от перпендикуляра, чтобы стрелки не слились
      const base = add(Hf, u, -0.55 * R);
      const tip = add(base, n, NL);
      nArrow.set(...P(base), ...P(tip));
      place(lN, tip, 8, -6); vis(lN, true);

      const ic = intercepts();
      let icText = 'нажми «Плоскость в отрезках»';
      if (st.ic && ic.ok) {
        const A = [ic.al, 0, 0], B = [0, ic.be, 0], C = [0, 0, ic.ga];
        tri.setAttribute('points', pts([A, B, C])); vis(tri, true);
        [A, B, C].forEach((q, i) => {
          const [x2, y2] = P(q), [x1, y1] = P([0, 0, 0]);
          segs[i].setAttribute('x1', x1); segs[i].setAttribute('y1', y1); segs[i].setAttribute('x2', x2); segs[i].setAttribute('y2', y2);
          vis(segs[i], true);
          icDots[i].setAttribute('cx', x2); icDots[i].setAttribute('cy', y2); vis(icDots[i], true);
        });
        lIc[0].textContent = `α = ${nf(ic.al)}`; lIc[1].textContent = `β = ${nf(ic.be)}`; lIc[2].textContent = `γ = ${nf(ic.ga)}`;
        place(lIc[0], A, 10, 4); place(lIc[1], B, 2, 24); place(lIc[2], C, 10, -2);
        lIc.forEach((t) => vis(t, true));
        const den = (x) => (x < 0 ? `(${nf(x)})` : nf(x));
        icText = `x/${den(ic.al)} + y/${den(ic.be)} + z/${den(ic.ga)} = 1`;
      } else {
        [tri, ...segs, ...icDots, ...lIc].forEach((x) => vis(x, false));
        if (st.ic) icText = ic.why;
      }

      show({
        eq: minus(`${lin(st.a, st.b, st.c, st.d)} = 0`),
        n: `(${minus(st.a)}; ${minus(st.b)}; ${minus(st.c)}), |N| = ${nf(nn)}`,
        p: nf(Math.abs(st.d) / nn),
        pt: ptText,
        delta: `${nf(f)} / ${nf(nn)} = ${nf(delta)}`,
        dist: nf(Math.abs(delta)),
        side: Math.abs(delta) < 1e-9 ? 'в плоскости, δ = 0' : delta > 0 ? 'с той стороны, куда смотрит N (δ > 0)' : 'по другую сторону от N (δ < 0)',
        ic: icText,
      });
    }

    const sl = {};
    const mk = (key, label, min, max, step) => {
      sl[key] = K.slider(controls, { label, min, max, step, value: st[key], show: (x) => minus(nf(x)) }, (x) => { stopAnim(); st[key] = x; draw(); });
    };
    mk('a', 'a (при x)', -6, 6, 1); mk('b', 'b (при y)', -6, 6, 1); mk('c', 'c (при z)', -6, 6, 1); mk('d', 'd (свободный член)', -12, 12, 1);
    mk('px', 'x̃ точки P', -3, 4, 0.5); mk('py', 'ỹ точки P', -3, 4, 0.5); mk('pz', 'z̃ точки P', -3, 4, 0.5);

    // P тащится по экрану вдоль осей y и z, x̃ остаётся ползунку
    K.grab(svg, pDot, [sl.py, sl.pz]);

    // ползунок с шагом 0,5 округлит точное значение, поэтому подпись пишем сами
    const setExact = (key, x) => { sl[key].set(x); const o = sl[key].input.parentNode.querySelector('output'); if (o) o.textContent = minus(nf(x)); };

    const say = K.readout(read, { msg: '' });
    function moveP(target, msg) {
      stopAnim();
      const from = [st.px, st.py, st.pz];
      stopAnim = K.animate(700, (k) => {
        st.px = from[0] + (target[0] - from[0]) * k; st.py = from[1] + (target[1] - from[1]) * k; st.pz = from[2] + (target[2] - from[2]) * k;
        draw();
      }, () => {
        [st.px, st.py, st.pz] = target;
        setExact('px', st.px); setExact('py', st.py); setExact('pz', st.pz);
        draw(); say({ msg });
      });
    }
    const delta = () => (dot([st.a, st.b, st.c], [st.px, st.py, st.pz]) + st.d) / Math.hypot(st.a, st.b, st.c);
    const icBtn = K.button(buttons, 'Плоскость в отрезках', () => {
      st.ic = !st.ic; icBtn.textContent = st.ic ? 'Скрыть отрезки' : 'Плоскость в отрезках'; draw();
      const ic = intercepts();
      say({ msg: !st.ic ? '' : ic.ok ? 'Плоскость протыкает оси в точках α, β, γ. Подвигай d: треугольник растёт или сжимается, но не поворачивается.' : 'У этой плоскости уравнения в отрезках нет: смотри строку «в отрезках».' });
    });
    K.button(buttons, 'Опустить P на плоскость', () => {
      if (!Math.hypot(st.a, st.b, st.c)) return;
      const n = unit([st.a, st.b, st.c]);
      moveP(add([st.px, st.py, st.pz], n, -delta()), 'P дошла до основания перпендикуляра: подстановка в уравнение даёт ноль, δ = 0.');
    });
    K.button(buttons, 'Отразить P через плоскость', () => {
      if (!Math.hypot(st.a, st.b, st.c)) return;
      const n = unit([st.a, st.b, st.c]);
      moveP(add([st.px, st.py, st.pz], n, -2 * delta()), 'P перешла на другую сторону: расстояние то же, знак δ сменился.');
    });
    K.button(buttons, 'Сбросить', () => {
      stopAnim();
      Object.assign(st, { a: 2, b: 3, c: 6, d: -12, px: 2, py: 2, pz: 2 });
      ['a', 'b', 'c', 'd', 'px', 'py', 'pz'].forEach((k) => sl[k].set(st[k]));
      draw(); say({ msg: '' });
    });
    draw();
  };
})(window);

// Полярные координаты: точка M с ползунками r и φ, рядом её декартовы x, y.
// Щелчок по сетке ставит точку и показывает обратный перевод (x, y) → (r, φ) с поправкой по четверти.
// Кнопки рисуют кривые r = f(φ): точка бежит по кривой, след остаётся.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R = 5; // сетка до r = 5

  // Кривые: формула, функция r(φ), до какого угла рисовать и декартово уравнение для подписи.
  const CURVES = [
    { btn: 'Окружность r = 2a cos φ', a: 2, f: (a, t) => 2 * a * Math.cos(t), end: 2 * Math.PI,
      say: 'Окружность r = 4 cos φ (a = 2), в декартовых x² + y² = 4x. При 90° < φ < 270° косинус отрицательный, r < 0, точек нет: окружность рисуется на углах от 270° до 90°.' },
    { btn: 'Кардиоида r = a(1 + cos φ)', a: 2, f: (a, t) => a * (1 + Math.cos(t)), end: 2 * Math.PI,
      say: 'Кардиоида r = 2(1 + cos φ). При φ = 180° радиус обнуляется, получается острие в полюсе.' },
    { btn: 'Спираль Архимеда r = aφ', a: 0.35, f: (a, t) => a * t, end: 4 * Math.PI,
      say: 'Спираль r = 0,35·φ, два оборота. За оборот радиус растёт на 2π·0,35 ≈ 2,2: витки идут с одинаковым шагом.' },
    { btn: 'Роза r = a cos 2φ', a: 4, f: (a, t) => a * Math.cos(2 * t), end: 2 * Math.PI,
      say: 'Роза r = 4 cos 2φ. Где cos 2φ < 0, радиус вышел бы отрицательным; при r ≥ 0 таких точек нет, лепестков два. Если разрешить r < 0, их станет четыре.' },
  ];

  g.DEMOS['polar-point'] = function (el) {
    const W = 520, H = 520, S = 48, C = W / 2;
    const X = (x) => C + x * S, Y = (y) => C - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Полярные и декартовы координаты одной точки',
      note: 'Двигай r и φ: табло пересчитывает x = r cos φ и y = r sin φ. Щёлкни по сетке, чтобы поставить точку и посмотреть обратный перевод с поправкой угла по четверти. Кнопки рисуют кривые r = f(φ).',
      w: W, h: H, aria: 'Полярная сетка из окружностей и лучей, точка M с полярным радиусом и углом, пунктирные проекции на декартовы оси',
    });

    // полярная сетка: окружности r = 1…5 и лучи через 30°
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1, fill: 'none' }, svg);
    for (let k = 1; k <= R; k++) K.s('circle', { cx: C, cy: C, r: k * S }, grid);
    for (let d = 0; d < 360; d += 30) {
      const t = (d * Math.PI) / 180;
      K.s('line', { x1: C, y1: C, x2: X(R * Math.cos(t)), y2: Y(R * Math.sin(t)) }, grid);
    }
    K.s('line', { x1: X(-R - 0.3), y1: C, x2: X(R + 0.3), y2: C, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: C, y1: Y(-R - 0.3), x2: C, y2: Y(R + 0.3), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    const lx = K.label(svg, 'lbl-m', 'x'); lx.setAttribute('x', X(R + 0.3) - 4); lx.setAttribute('y', C - 8);
    const ly = K.label(svg, 'lbl-m', 'y'); ly.setAttribute('x', C + 8); ly.setAttribute('y', Y(R + 0.3) + 14);
    const lo = K.label(svg, 'lbl-m', 'O'); lo.setAttribute('x', C - 16); lo.setAttribute('y', C + 16);
    for (let k = 1; k <= R; k++) {
      const t = K.label(svg, 'lbl-m', String(k));
      t.setAttribute('x', X(k) - 4); t.setAttribute('y', C + 15); t.setAttribute('font-size', '12');
    }

    const trace = K.s('path', { fill: 'none', stroke: 'var(--fig-c)', 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, svg);
    const proj = K.s('path', { fill: 'none', stroke: 'var(--fig-c)', 'stroke-width': 1.4, 'stroke-dasharray': '5 5', opacity: '.7' }, svg);
    const arc = K.s('path', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 2.4 }, svg);
    const ray = K.arrow(svg, 'vec-u', 3);
    const dot = K.s('circle', { r: 6, fill: 'var(--fig-d)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const lr = K.label(svg, 'lbl-a', 'r'), lf = K.label(svg, 'lbl-b', 'φ'), lm = K.label(svg, 'lbl-d', 'M');
    for (const t of [lr, lf, lm]) { t.setAttribute('font-weight', '700'); t.setAttribute('font-style', 'italic'); }

    const st = { r: 3, deg: 50 };
    let stop = () => {};
    const show = K.readout(read, {
      pol: 'Полярные:', cart: 'Декартовы:', back: 'Обратно:', msg: '',
    });
    const f = K.f;

    // обратный перевод (x, y) → φ с пояснением поправки
    function backText(x, y) {
      const r = Math.hypot(x, y);
      if (r < 1e-9) return 'r = 0: это полюс, угол не определён';
      const rr = `r = √(x² + y²) = ${f(r)}`;
      if (Math.abs(x) < 1e-9) return `${rr}; x = 0, точка на оси Oy: φ = ${y > 0 ? 90 : 270}°`;
      const base = (Math.atan(y / x) * 180) / Math.PI;
      const add = x > 0 ? (y >= -1e-9 ? 0 : 360) : 180;
      const q = Math.abs(y) < 1e-9 ? (x > 0 ? 'на оси Ox' : 'на отрицательной полуоси Ox')
        : x > 0 ? (y > 0 ? 'I четверть' : 'IV четверть') : y > 0 ? 'II четверть' : 'III четверть';
      const fix = add ? ` + ${add}° = ${f(base + add, 1)}°` : ` = ${f(base, 1)}°`;
      return `${rr}; arctg(y/x) = ${f(base, 1)}°, ${q}: φ = ${f(base, 1)}°${add ? fix : ''}`;
    }

    function draw() {
      const t = (st.deg * Math.PI) / 180;
      const x = st.r * Math.cos(t), y = st.r * Math.sin(t);
      const px = X(x), py = Y(y);
      ray.set(C, C, px, py);
      dot.setAttribute('cx', px); dot.setAttribute('cy', py);
      proj.setAttribute('d', st.r > 0.05 ? `M${px} ${py}V${C}M${px} ${py}H${C}` : '');
      // дуга угла φ радиусом 0,7 клетки, против часовой стрелки
      const ar = 0.7 * S;
      if (st.r > 0.05 && st.deg > 0) {
        const ex = C + ar * Math.cos(t), ey = C - ar * Math.sin(t);
        arc.setAttribute('d', `M${C + ar} ${C}A${ar} ${ar} 0 ${st.deg > 180 ? 1 : 0} 0 ${ex} ${ey}`);
      } else arc.setAttribute('d', '');
      const hm = t / 2;
      lf.setAttribute('x', C + 1.1 * S * Math.cos(hm) - 5); lf.setAttribute('y', C - 1.1 * S * Math.sin(hm) + 5);
      lr.setAttribute('x', (C + px) / 2 - 14 * Math.sin(t)); lr.setAttribute('y', (C + py) / 2 - 14 * Math.cos(t));
      lm.setAttribute('x', px + 10); lm.setAttribute('y', py - 10);
      for (const el2 of [lr, lf]) el2.setAttribute('visibility', st.r > 0.3 ? 'visible' : 'hidden');
      show({
        pol: `r = ${f(st.r, 1)}, φ = ${st.deg}° = ${f(t, 3)} рад`,
        cart: `x = r cos φ = ${f(x)}, y = r sin φ = ${f(y)}`,
        back: backText(x, y),
      });
    }

    const sr = K.slider(controls, { label: 'полярный радиус r', min: 0, max: R, step: 0.1, value: st.r, show: (v) => f(v, 1) }, (v) => { stop(); st.r = v; draw(); });
    const sf = K.slider(controls, { label: 'полярный угол φ', min: 0, max: 359, step: 1, value: st.deg, show: (v) => `${v}°` }, (v) => { stop(); st.deg = v; draw(); });

    K.grab(svg, dot, [sr, sf], { wrap: [false, true] });
    // после перетаскивания браузер шлёт ещё и щелчок, его пропускаем
    let held = null;
    svg.addEventListener('pointerdown', (ev) => { held = svg.classList.contains('is-held') ? [ev.clientX, ev.clientY] : null; });

    // щелчок по сетке: (x, y) → (r, φ)
    svg.addEventListener('click', (ev) => {
      if (held && Math.hypot(ev.clientX - held[0], ev.clientY - held[1]) > 4) return;
      const m = svg.getScreenCTM();
      if (!m) return;
      const pt = svg.createSVGPoint();
      pt.x = ev.clientX; pt.y = ev.clientY;
      const q = pt.matrixTransform(m.inverse());
      let x = Math.round(((q.x - C) / S) * 10) / 10, y = Math.round(((C - q.y) / S) * 10) / 10;
      const r = Math.hypot(x, y);
      if (r > R) { x *= R / r; y *= R / r; }
      stop();
      st.r = Math.round(Math.min(r, R) * 10) / 10;
      st.deg = st.r > 0 ? Math.round((((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360) % 360 : 0;
      sr.set(st.r); sf.set(st.deg);
      draw();
      show({ msg: `Поставил точку около (${f(x, 1)}; ${f(y, 1)}). Угол округлён до градуса.` });
    });

    // кривая r = f(φ): точка бежит по ней, след рисуется только при r ≥ 0
    function drawCurve(cv) {
      stop();
      trace.setAttribute('d', '');
      show({ msg: cv.say });
      const N = 720;
      stop = K.animate(cv.end === 2 * Math.PI ? 4000 : 6000, (k) => {
        const n = Math.round(k * N);
        let d = '', pen = false;
        for (let i = 0; i <= n; i++) {
          const t = (i / N) * cv.end;
          const r = cv.f(cv.a, t);
          if (r < -1e-9) { pen = false; continue; }
          d += `${pen ? 'L' : 'M'}${X(r * Math.cos(t)).toFixed(1)} ${Y(r * Math.sin(t)).toFixed(1)}`;
          pen = true;
        }
        trace.setAttribute('d', d);
        const t = (n / N) * cv.end;
        const r = cv.f(cv.a, t);
        st.deg = Math.round((t * 180) / Math.PI) % 360;
        st.r = Math.max(0, Math.round(r * 10) / 10);
        sr.set(st.r); sf.set(st.deg);
        draw();
        if (r < -1e-9) show({ back: `здесь r = ${f(r)} < 0: при r ≥ 0 такой точки нет, след прерван` });
      }, () => { stop = () => {}; });
    }

    for (const cv of CURVES) K.button(buttons, cv.btn, () => drawCurve(cv));
    K.button(buttons, 'Стереть кривую', () => { stop(); stop = () => {}; trace.setAttribute('d', ''); show({ msg: '' }); });
    draw();
  };
})(window);

// Замечательные пределы. Два режима:
// «sin x / x» — четверть единичного круга (треугольник MOB, сектор, треугольник COB) и график sin x / x;
// «(1 + 1/n)^n» — точки x_n на логарифмической шкале по n, потолок e и оценка сверху суммой 1/k!.
// Начальный режим берётся из data-mode у блока: "sin" или "e".
(function (g) {
  'use strict';
  const K = g.DemoKit;

  g.DEMOS['remarkable'] = function (el) {
    const W = 560, H = 380;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Замечательные пределы на картинке',
      note: 'Переключай режим кнопками. В режиме sin x / x уменьшай угол: три фигуры сжимаются, а отношение sin x / x подходит к 1. В режиме (1 + 1/n)ⁿ двигай n: точки растут, но не пробивают линию e.',
      w: W, h: H, aria: 'Слева четверть единичного круга с треугольниками и сектором, справа график sin x / x; во втором режиме — точки последовательности (1 + 1/n)^n под линией e',
    });
    const f = K.f;
    const line = (attrs, parent) => K.s('line', attrs, parent);
    const text = (parent, cls, str, x, y, extra) => {
      const t = K.label(parent, cls, str);
      t.setAttribute('x', x); t.setAttribute('y', y);
      for (const [k, v] of Object.entries(extra || {})) t.setAttribute(k, v);
      return t;
    };

    // ---------- режим sin x / x ----------
    const gSin = K.s('g', {}, svg);
    const O = [34, 345], R = 205;
    const P = (r, a) => [O[0] + r * Math.cos(a), O[1] - r * Math.sin(a)];
    line({ x1: 14, y1: O[1], x2: O[0] + R + 30, y2: O[1], stroke: 'var(--fig-soft)', 'stroke-width': 1.3 }, gSin);
    line({ x1: O[0], y1: O[1] + 16, x2: O[0], y2: 20, stroke: 'var(--fig-soft)', 'stroke-width': 1.3 }, gSin);
    K.s('path', { d: `M${O[0] + R},${O[1]} A${R},${R} 0 0 0 ${O[0]},${O[1] - R}`, fill: 'none', stroke: 'var(--fig-ink)', 'stroke-width': 1.6 }, gSin);
    const triC = K.s('polygon', { fill: 'var(--fig-c)', 'fill-opacity': '.16', stroke: 'var(--fig-c)', 'stroke-width': 1.5 }, gSin);
    const sector = K.s('path', { fill: 'var(--fig-b)', 'fill-opacity': '.25', stroke: 'none' }, gSin);
    const triM = K.s('polygon', { fill: 'var(--fig-a)', 'fill-opacity': '.32', stroke: 'var(--fig-a)', 'stroke-width': 1.5 }, gSin);
    const arcMB = K.s('path', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 3.4 }, gSin);
    const ray = line({ stroke: 'var(--fig-ink)', 'stroke-width': 1.8 }, gSin);
    const segAM = line({ stroke: 'var(--fig-a)', 'stroke-width': 2.6 }, gSin);
    const segBC = line({ stroke: 'var(--fig-c)', 'stroke-width': 2.6 }, gSin);
    const lM = text(gSin, '', 'M', 0, 0, { 'font-style': 'italic' });
    const lC = text(gSin, '', 'C', 0, 0, { 'font-style': 'italic' });
    text(gSin, '', 'O', O[0] - 18, O[1] + 20, { 'font-style': 'italic' });
    text(gSin, '', 'B', O[0] + R + 6, O[1] + 20, { 'font-style': 'italic' });
    const lSin = text(gSin, 'lbl-a', 'sin x', 0, 0);
    const lTg = text(gSin, 'lbl-c', 'tg x', 0, 0);

    // график y = sin t / t справа
    const GX = (t) => 420 + t * 16, GY = (v) => 250 - v * 165;
    line({ x1: GX(-8), y1: GY(0), x2: GX(8), y2: GY(0), stroke: 'var(--fig-soft)', 'stroke-width': 1.3 }, gSin);
    line({ x1: GX(0), y1: GY(-0.35), x2: GX(0), y2: GY(1.2), stroke: 'var(--fig-soft)', 'stroke-width': 1.3 }, gSin);
    line({ x1: GX(-8), y1: GY(1), x2: GX(8), y2: GY(1), stroke: 'var(--fig-soft)', 'stroke-width': 1.2, 'stroke-dasharray': '6 5' }, gSin);
    text(gSin, 'lbl-m', '1', GX(-8) - 2, GY(1) - 6);
    let d = '';
    for (let k = 0; k <= 320; k++) {
      const t = -8 + k * 0.05;
      const v = Math.abs(t) < 1e-9 ? 1 : Math.sin(t) / t;
      d += `${k ? 'L' : 'M'}${GX(t).toFixed(1)},${GY(v).toFixed(1)}`;
    }
    K.s('path', { d, fill: 'none', stroke: 'var(--fig-d)', 'stroke-width': 2.4 }, gSin);
    K.s('circle', { cx: GX(0), cy: GY(1), r: 5, fill: 'var(--bg)', stroke: 'var(--fig-d)', 'stroke-width': 2 }, gSin);
    text(gSin, 'lbl-d', 'y = sin x / x', GX(-7.8), GY(-0.3));
    text(gSin, 'lbl-m', 'x', GX(8) - 10, GY(0) + 20);
    const dotR = K.s('circle', { r: 5.5, fill: 'var(--fig-a)' }, gSin);
    const dotL = K.s('circle', { r: 5.5, fill: 'var(--fig-a)', 'fill-opacity': '.55' }, gSin);

    const stS = { x: 0.8 };
    function drawSin() {
      const x = stS.x;
      const M = P(R, x), A = [M[0], O[1]], B = [O[0] + R, O[1]];
      const C = [B[0], O[1] - R * Math.tan(x)];
      triC.setAttribute('points', [O, B, C].map((q) => q.join(',')).join(' '));
      triM.setAttribute('points', [O, B, M].map((q) => q.join(',')).join(' '));
      sector.setAttribute('d', `M${O[0]},${O[1]} L${B[0]},${B[1]} A${R},${R} 0 0 0 ${M[0]},${M[1]} Z`);
      arcMB.setAttribute('d', `M${B[0]},${B[1]} A${R},${R} 0 0 0 ${M[0]},${M[1]}`);
      const far = P(R / Math.cos(x) + 18, x);
      ray.setAttribute('x1', O[0]); ray.setAttribute('y1', O[1]); ray.setAttribute('x2', far[0]); ray.setAttribute('y2', far[1]);
      segAM.setAttribute('x1', A[0]); segAM.setAttribute('y1', A[1]); segAM.setAttribute('x2', M[0]); segAM.setAttribute('y2', M[1]);
      segBC.setAttribute('x1', B[0]); segBC.setAttribute('y1', B[1]); segBC.setAttribute('x2', C[0]); segBC.setAttribute('y2', C[1]);
      lM.setAttribute('x', M[0] - 20); lM.setAttribute('y', M[1] - 6);
      lC.setAttribute('x', C[0] + 6); lC.setAttribute('y', C[1] + 4);
      lSin.setAttribute('x', A[0] - 44); lSin.setAttribute('y', (A[1] + M[1]) / 2 + 5);
      lTg.setAttribute('x', B[0] + 6); lTg.setAttribute('y', (B[1] + C[1]) / 2 + 5);
      const small = Math.sin(x) * R < 26; // при маленьком угле подписи не влезают
      lSin.setAttribute('visibility', small ? 'hidden' : 'visible');
      const v = Math.sin(x) / x;
      dotR.setAttribute('cx', GX(x)); dotR.setAttribute('cy', GY(v));
      dotL.setAttribute('cx', GX(-x)); dotL.setAttribute('cy', GY(v));
      showSin({
        x: `${f(x)} рад ≈ ${f((x * 180) / Math.PI, 1)}°`,
        tri: `sin x = ${f(Math.sin(x), 4)} < x = ${f(x, 4)} < tg x = ${f(Math.tan(x), 4)}`,
        cos: f(Math.cos(x), 4),
        ratio: f(v, 4),
        gap: f(1 - v, 5),
      });
    }

    // ---------- режим (1 + 1/n)^n ----------
    const gE = K.s('g', {}, svg);
    const NX = (n) => 70 + Math.log10(n) * 158, VY = (v) => 340 - (v - 1.9) * 250;
    for (const n of [1, 10, 100, 1000]) {
      line({ x1: NX(n), y1: VY(1.9), x2: NX(n), y2: VY(3.08), stroke: 'var(--line)', 'stroke-width': 1 }, gE);
      text(gE, 'lbl-m', String(n), Math.min(NX(n), W - 22), VY(1.9) + 20, { 'text-anchor': 'middle' });
    }
    for (const n of [2, 3, 4, 5, 20, 30, 50, 200, 500]) {
      line({ x1: NX(n), y1: VY(1.9), x2: NX(n), y2: VY(1.9) - 6, stroke: 'var(--fig-soft)', 'stroke-width': 1 }, gE);
    }
    line({ x1: NX(1) - 20, y1: VY(1.9), x2: NX(1000) + 10, y2: VY(1.9), stroke: 'var(--fig-soft)', 'stroke-width': 1.3 }, gE);
    text(gE, 'lbl-m', 'n', W - 12, VY(1.9) - 8);
    const hline = (v, lbl, cls, dash) => {
      line({ x1: NX(1) - 20, y1: VY(v), x2: NX(1000) + 10, y2: VY(v), stroke: cls === 'lbl-c' ? 'var(--fig-c)' : 'var(--fig-soft)', 'stroke-width': 1.4, 'stroke-dasharray': dash }, gE);
      text(gE, cls, lbl, 6, VY(v) + 5);
    };
    hline(2, '2', 'lbl-m', '4 5');
    hline(Math.E, 'e', 'lbl-c', '8 5');
    hline(3, '3', 'lbl-m', '4 5');

    // оценка сверху S_n = 1 + 1 + 1/2! + … + 1/n!
    const Sn = (n) => { let s = 1, t = 1; for (let k = 1; k <= Math.min(n, 30); k++) { t /= k; s += t; } return s; };
    const xn = (n) => Math.pow(1 + 1 / n, n);
    let dS = '', dX = '';
    for (let n = 1; n <= 1000; n++) {
      dS += `${n > 1 ? 'L' : 'M'}${NX(n).toFixed(1)},${VY(Sn(n)).toFixed(1)}`;
      dX += `${n > 1 ? 'L' : 'M'}${NX(n).toFixed(1)},${VY(xn(n)).toFixed(1)}`;
    }
    K.s('path', { d: dS, fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 2, 'stroke-dasharray': '3 4' }, gE);
    K.s('path', { d: dX, fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 2.4 }, gE);
    for (let n = 1; n <= 6; n++) K.s('circle', { cx: NX(n), cy: VY(xn(n)), r: 3.5, fill: 'var(--fig-a)' }, gE);
    text(gE, 'lbl-b', '1 + 1 + 1/2! + … + 1/n!', NX(2.2), VY(2.88));
    text(gE, 'lbl-a', 'xₙ = (1 + 1/n)ⁿ', NX(5), VY(2.3));
    const cursor = line({ stroke: 'var(--fig-ink)', 'stroke-width': 1.2, 'stroke-dasharray': '3 4' }, gE);
    const dotE = K.s('circle', { r: 7, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, gE);

    const stE = { s: 0.7 };
    const nOf = (s) => Math.max(1, Math.round(Math.pow(10, s)));
    function drawE() {
      const n = nOf(stE.s), v = xn(n);
      cursor.setAttribute('x1', NX(n)); cursor.setAttribute('x2', NX(n));
      cursor.setAttribute('y1', VY(1.9)); cursor.setAttribute('y2', VY(3.08));
      dotE.setAttribute('cx', NX(n)); dotE.setAttribute('cy', VY(v));
      showE({
        n: String(n),
        xn: f(v, 5),
        next: `${f(xn(n + 1), 5)}, больше xₙ`,
        sum: f(Sn(n), 5),
        gap: f(Math.E - v, 5),
        bank: `${f(100 * v, 2)} ₽`,
      });
    }

    // ---------- переключение режимов ----------
    const rowSin = K.readout(read, {
      x: 'угол x =', tri: '', cos: 'cos x =', ratio: 'sin x / x =', gap: '1 − sin x / x =',
    });
    const rowE = K.readout(read, {
      n: 'n =', xn: 'xₙ = (1 + 1/n)ⁿ =', next: 'xₙ₊₁ =', sum: 'оценка сверху 1 + 1 + 1/2! + … + 1/n! =', gap: 'e − xₙ =', bank: '100 ₽ под 100 % годовых, проценты n раз в год →',
    });
    const showSin = rowSin, showE = rowE;
    const sinCells = [...read.children].slice(0, 6), eCells = [...read.children].slice(6);

    const slX = K.slider(controls, { label: 'угол x, радианы', min: 0.02, max: 1, step: 0.01, value: stS.x, show: (v) => f(v) }, (v) => { stS.x = v; drawSin(); });
    const slN = K.slider(controls, { label: 'n (шкала логарифмическая)', min: 0, max: 3, step: 0.01, value: stE.s, show: (v) => String(nOf(v)) }, (v) => { stE.s = v; drawE(); });

    let stop = () => {};
    let mode = el.getAttribute('data-mode') === 'e' ? 'e' : 'sin';
    const bSin = K.button(buttons, 'Режим sin x / x', () => setMode('sin'));
    const bE = K.button(buttons, 'Режим (1 + 1/n)ⁿ', () => setMode('e'));
    K.button(buttons, 'Пуск', () => {
      stop();
      if (mode === 'sin') {
        const from = stS.x;
        stop = K.animate(3000, (k) => { stS.x = from + (0.02 - from) * k; slX.set(stS.x.toFixed(2)); drawSin(); });
      } else {
        stop = K.animate(4500, (k) => { stE.s = 3 * k; slN.set(stE.s.toFixed(2)); drawE(); });
      }
    });

    function setMode(m) {
      stop();
      mode = m;
      const isSin = m === 'sin';
      gSin.setAttribute('display', isSin ? 'inline' : 'none');
      gE.setAttribute('display', isSin ? 'none' : 'inline');
      slX.input.closest('label').style.display = isSin ? '' : 'none';
      slN.input.closest('label').style.display = isSin ? 'none' : '';
      sinCells.forEach((c) => { c.style.display = isSin ? '' : 'none'; });
      eCells.forEach((c) => { c.style.display = isSin ? 'none' : ''; });
      bSin.setAttribute('aria-pressed', String(isSin));
      bE.setAttribute('aria-pressed', String(!isSin));
      // точка на скрытом графике не должна ловить палец
      dotE.setAttribute('visibility', isSin ? 'hidden' : 'visible');
      el.querySelector('.demo-grab').style.display = isSin ? 'none' : '';
      if (isSin) drawSin(); else drawE();
    }

    K.grab(svg, dotE, [slN]);
    drawSin();
    drawE();
    setMode(mode);
  };
})(window);

// Теоремы Ролля и Лагранжа: график на [a, b], хорда AB и точки c, где касательная параллельна хорде.
// Ползунки двигают концы отрезка. В режиме Ролля конец b ставится сам так, чтобы f(b) = f(a).
// Пример |x| показывает, что без дифференцируемости точки c может не быть.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // Функции: формула, производная, окно просмотра, точка излома (где производной нет).
  const FUNCS = [
    { name: 'x³ − 3x', f: (x) => x * x * x - 3 * x, df: (x) => 3 * x * x - 3, view: [-2.6, 2.6, -4.2, 4.2], a: -1.8, b: 2 },
    { name: 'sin x', f: Math.sin, df: Math.cos, view: [-0.5, 9.8, -1.8, 1.8], a: 0.6, b: 8 },
    { name: 'eˣ', f: Math.exp, df: Math.exp, view: [-3, 2.3, -1, 9.5], a: -2, b: 2 },
    { name: '|x| (условие нарушено)', f: Math.abs, df: (x) => Math.sign(x), view: [-3, 3, -0.8, 3.2], a: -1, b: 2, kink: 0 },
  ];

  const num = (v, d = 2) => (Math.abs(v) < 5e-10 ? '0' : v.toFixed(d).replace('-', '−').replace('.', ','));

  // Все корни h(x) = 0 на (a, b): смена знака на сетке, уточнение делением пополам.
  function roots(h, a, b, kink) {
    const N = 600, out = [];
    let x0 = a + 1e-7, h0 = h(x0);
    for (let i = 1; i <= N; i++) {
      const x1 = a + ((b - a) * i) / N - (i === N ? 1e-7 : 0), h1 = h(x1);
      const jump = kink !== undefined && (x0 - kink) * (x1 - kink) <= 0;
      if (!jump && h0 * h1 <= 0 && !(h0 === 0 && out.length && Math.abs(out[out.length - 1] - x0) < 1e-6)) {
        let l = x0, r = x1, hl = h0;
        for (let k = 0; k < 50; k++) {
          const m = (l + r) / 2, hm = h(m);
          if (hl * hm <= 0) r = m; else { l = m; hl = hm; }
        }
        const c = (l + r) / 2;
        if (!out.length || Math.abs(out[out.length - 1] - c) > 1e-4) out.push(c);
      }
      x0 = x1; h0 = h1;
    }
    return out;
  }

  // Ближайшая точка b > a + 0,15 в окне, где f(b) = f(a). Нужна для режима Ролля.
  function rolleB(F, a) {
    const fa = F.f(a), xmax = F.view[1];
    const h = (x) => F.f(x) - fa;
    const lo = Math.min(a + 0.15, xmax);
    const r = roots(h, lo, xmax, undefined);
    // точка, где график только касается уровня f(a) (h не меняет знак): ищем минимум |h| с нулевым значением
    const N = 1200, dx = (xmax - lo) / N;
    for (let i = 1; i < N; i++) {
      const x = lo + i * dx, v = Math.abs(h(x));
      if (v <= Math.abs(h(x - dx)) && v <= Math.abs(h(x + dx)) && v < 0.05) {
        let l = x - dx, rr = x + dx;
        for (let k = 0; k < 60; k++) {
          const m1 = l + (rr - l) / 3, m2 = rr - (rr - l) / 3;
          if (Math.abs(h(m1)) < Math.abs(h(m2))) rr = m2; else l = m1;
        }
        const t = (l + rr) / 2;
        if (Math.abs(h(t)) < 1e-6 && !r.some((q) => Math.abs(q - t) < 1e-3)) r.push(t);
      }
    }
    r.sort((p, q) => p - q);
    return r.length ? r[0] : null;
  }

  g.DEMOS['rolle-lagrange'] = function (el) {
    const W = 560, H = 380, PAD = 18;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Касательная, параллельная хорде',
      note: 'Двигай концы a и b. Оранжевые касательные проходят через точки c, где f′(c) равна наклону хорды AB. Кнопка «режим Ролля» ставит b так, чтобы f(b) = f(a): хорда становится горизонтальной, касательные тоже. Пример |x| показывает, что без производной в нуле точки c может не найтись.',
      w: W, h: H, aria: 'График функции на отрезке от a до b, хорда между концами графика и касательные, параллельные хорде',
    });

    const clipId = 'rl-clip-' + Math.random().toString(36).slice(2, 8);
    K.s('rect', { x: 0, y: 0, width: W, height: H }, K.s('clipPath', { id: clipId }, K.s('defs', {}, svg)));
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.3 }, plot);
    const band = K.s('rect', { fill: 'var(--fig-a)', opacity: '.08' }, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 2, opacity: '.55' }, plot);
    const arc = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 3.2, 'stroke-linejoin': 'round' }, plot);
    const chord = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 2.4, 'stroke-dasharray': '9 6' }, plot);
    const tang = K.s('g', { stroke: 'var(--fig-c)', 'stroke-width': 2.2 }, plot);
    const marks = K.s('g', {}, plot);
    const ptA = K.s('circle', { r: 7, fill: 'var(--fig-b)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const ptB = K.s('circle', { r: 7, fill: 'var(--fig-b)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const lA = K.label(svg, 'lbl-b', 'A'), lB = K.label(svg, 'lbl-b', 'B');
    for (const t of [lA, lB]) t.setAttribute('font-weight', '700');

    const st = { fi: 0, a: FUNCS[0].a, b: FUNCS[0].b, rolle: false };
    const show = K.readout(read, { fa: 'f(a) =', fb: 'f(b) =', k: 'наклон хорды k =', c: 'точки c:' });
    const say = K.readout(read, { msg: '' });

    function draw() {
      const F = FUNCS[st.fi];
      const [x0, x1, y0, y1] = F.view;
      const X = (u) => PAD + ((u - x0) / (x1 - x0)) * (W - 2 * PAD);
      const Y = (v) => H - PAD - ((v - y0) / (y1 - y0)) * (H - 2 * PAD);

      axes.textContent = '';
      if (y0 < 0 && y1 > 0) K.s('line', { x1: 0, y1: Y(0), x2: W, y2: Y(0) }, axes);
      if (x0 < 0 && x1 > 0) K.s('line', { x1: X(0), y1: 0, x2: X(0), y2: H }, axes);

      let a = st.a, b = st.b, msgRolle = '';
      if (st.rolle) {
        const rb = rolleB(F, a);
        if (rb === null) msgRolle = 'Для этого a на экране нет точки b, где f(b) = f(a). Сдвинь a.';
        else { b = rb; st.b = rb; slB.set(rb); }
      }
      const ok = b > a + 0.05;

      const path = (u1, u2, n) => {
        let d = '';
        for (let i = 0; i <= n; i++) {
          const u = u1 + ((u2 - u1) * i) / n;
          d += `${i ? 'L' : 'M'}${X(u).toFixed(1)},${Y(F.f(u)).toFixed(1)}`;
        }
        return d;
      };
      curve.setAttribute('d', path(x0, x1, 500));
      arc.setAttribute('d', ok ? path(a, b, 300) : '');
      band.setAttribute('x', X(Math.min(a, b))); band.setAttribute('width', Math.abs(X(b) - X(a)));
      band.setAttribute('y', 0); band.setAttribute('height', H);

      const fa = F.f(a), fb = F.f(b);
      ptA.setAttribute('cx', X(a)); ptA.setAttribute('cy', Y(fa));
      ptB.setAttribute('cx', X(b)); ptB.setAttribute('cy', Y(fb));
      lA.setAttribute('x', X(a) - 18); lA.setAttribute('y', Y(fa) - 10);
      lB.setAttribute('x', X(b) + 8); lB.setAttribute('y', Y(fb) - 10);

      tang.textContent = ''; marks.textContent = '';
      if (!ok) {
        chord.setAttribute('visibility', 'hidden');
        show({ fa: num(fa), fb: num(fb), k: '—', c: '—' });
        say({ msg: msgRolle || 'Нужно a < b: раздвинь концы отрезка.' });
        return;
      }
      chord.setAttribute('visibility', 'visible');
      const k = (fb - fa) / (b - a);
      // хорду продлеваем на всё окно, чтобы было видно параллельность
      chord.setAttribute('x1', X(x0)); chord.setAttribute('y1', Y(fa + k * (x0 - a)));
      chord.setAttribute('x2', X(x1)); chord.setAttribute('y2', Y(fa + k * (x1 - a)));

      // |x| на отрезке одного знака — прямая: подходит любая c
      const linear = F.kink !== undefined && (a >= F.kink || b <= F.kink);
      const cs = linear ? [] : roots((x) => F.df(x) - k, a, b, F.kink);
      const half = (x1 - x0) * 0.22;
      for (const c of cs) {
        const fc = F.f(c);
        K.s('line', { x1: X(c - half), y1: Y(fc - k * half), x2: X(c + half), y2: Y(fc + k * half) }, tang);
        K.s('line', { x1: X(c), y1: Y(fc), x2: X(c), y2: H, stroke: 'var(--fig-c)', 'stroke-width': 1.2, 'stroke-dasharray': '4 4' }, marks);
        K.s('circle', { cx: X(c), cy: Y(fc), r: 5.5, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, marks);
        const t = K.label(marks, 'lbl-c', 'c'); t.setAttribute('x', X(c) + 5); t.setAttribute('y', H - 6); t.setAttribute('font-weight', '700');
      }

      show({
        fa: num(fa), fb: num(fb), k: num(k, 3),
        c: linear ? 'любая точка отрезка' : cs.length ? cs.map((c) => `${num(c)} (f′ = ${num(F.df(c), 3)})`).join('; ') : 'нет',
      });
      let msg;
      if (msgRolle) msg = msgRolle;
      else if (linear) msg = 'На этом отрезке |x| — отрезок прямой: касательная совпадает с хордой в каждой точке.';
      else if (!cs.length) msg = 'Точки c нет: наклоны касательных у |x| только +1 и −1, а у хорды другой наклон. В нуле нет производной, условие f ∈ D(a, b) нарушено.';
      else if (st.rolle) msg = `Режим Ролля: f(a) = f(b), хорда горизонтальна, в найденных точках f′(c) = 0. Точек: ${cs.length}.`;
      else msg = cs.length > 1 ? `Теорема гарантирует хотя бы одну точку, здесь их ${cs.length}.` : 'Касательная в точке c параллельна хорде: f′(c) = (f(b) − f(a))/(b − a).';
      say({ msg });
    }

    const F0 = FUNCS[0];
    const slA = K.slider(controls, { label: 'левый конец a', min: F0.view[0], max: F0.view[1], step: 0.01, value: st.a, show: (v) => num(v) }, (v) => { st.a = v; draw(); });
    const slB = K.slider(controls, { label: 'правый конец b', min: F0.view[0], max: F0.view[1], step: 0.01, value: st.b, show: (v) => num(v) }, (v) => { st.b = v; draw(); });

    function setRange(F) {
      for (const s of [slA, slB]) { s.input.min = F.view[0]; s.input.max = F.view[1]; }
    }

    const fbtn = FUNCS.map((F, i) => {
      const btn = K.button(buttons, F.name, () => {
        st.fi = i; st.a = F.a; st.b = F.b;
        setRange(F); slA.set(st.a); slB.set(st.b);
        fbtn.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        draw();
      });
      btn.setAttribute('aria-pressed', String(i === 0));
      return btn;
    });
    const rb = K.button(buttons, 'режим Ролля', () => {
      st.rolle = !st.rolle;
      rb.setAttribute('aria-pressed', String(st.rolle));
      slB.input.disabled = st.rolle;
      if (!st.rolle) { const F = FUNCS[st.fi]; st.b = F.b; slB.set(st.b); }
      draw();
    });
    rb.setAttribute('aria-pressed', 'false');
    K.grab(svg, ptA, [slA]); K.grab(svg, ptB, [slB]);
    draw();
  };
})(window);

// Экстремум функции двух переменных на контурной карте.
// Режим «точка»: курсор на карте, табло A = f″xx, B = f″xy, C = f″yy, Δ = AC − B² и вывод о типе точки.
// Режим «область»: треугольник, эллипс или прямоугольник; по этапам отмечаются кандидаты
// (стационарные точки внутри, экстремумы на сторонах, вершины) и выбираются наибольшее и наименьшее.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // Функции режима «точка»: f, первые и вторые частные, стационарные точки, окно, уровни линий.
  const FUNCS = [
    {
      name: 'x² + y²', f: (x, y) => x * x + y * y, fx: (x) => 2 * x, fy: (x, y) => 2 * y,
      fxx: () => 2, fxy: () => 0, fyy: () => 2, st: [[0, 0]], win: [-2, 2, -2, 2],
      levels: [0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7],
      about: 'Линии уровня — окружности вокруг начала координат, значения растут наружу. В центре дно чаши.',
    },
    {
      name: '2 − x² − xy − y²', f: (x, y) => 2 - x * x - x * y - y * y, fx: (x, y) => -2 * x - y, fy: (x, y) => -x - 2 * y,
      fxx: () => -2, fxy: () => -1, fyy: () => -2, st: [[0, 0]], win: [-2, 2, -2, 2],
      levels: [-8, -6, -4, -3, -2, -1, 0, 1, 1.5, 1.9],
      about: 'Эллипсы повёрнуты из-за слагаемого xy, поэтому B ≠ 0. Значения растут к центру: вершина холма.',
    },
    {
      name: 'x² − y² (доска, p50-4)', f: (x, y) => x * x - y * y, fx: (x) => 2 * x, fy: (x, y) => -2 * y,
      fxx: () => 2, fxy: () => 0, fyy: () => -2, st: [[0, 0]], win: [-2, 2, -2, 2],
      levels: [-3, -2, -1, -0.4, 0, 0.4, 1, 2, 3],
      about: 'Гиперболический параболоид. Вдоль оси x функция растёт от центра, вдоль оси y убывает. Через центр проходят две прямые уровня 0.',
    },
    {
      name: 'xy (доска, p56-2)', f: (x, y) => x * y, fx: (x, y) => y, fy: (x) => x,
      fxx: () => 0, fxy: () => 1, fyy: () => 0, st: [[0, 0]], win: [-2, 2, -2, 2],
      levels: [-3, -2, -1, -0.4, 0, 0.4, 1, 2, 3],
      about: 'То же седло, повёрнутое на 45°: A = C = 0, всё решает B. Δ = −1 < 0.',
    },
    {
      name: 'x³ + y³ − 3xy', f: (x, y) => x ** 3 + y ** 3 - 3 * x * y, fx: (x, y) => 3 * x * x - 3 * y, fy: (x, y) => 3 * y * y - 3 * x,
      fxx: (x) => 6 * x, fxy: () => -3, fyy: (x, y) => 6 * y, st: [[0, 0], [1, 1]], win: [-1.5, 2, -1.5, 2],
      levels: [-4, -2, -0.9, -0.5, 0, 0.5, 1, 2, 4],
      about: 'Две стационарные точки разного типа: в (0; 0) седло, в (1; 1) минимум −1. Кнопка «В стационарную точку» перебирает их.',
    },
    {
      name: 'x⁴ + y⁴', f: (x, y) => x ** 4 + y ** 4, fx: (x) => 4 * x ** 3, fy: (x, y) => 4 * y ** 3,
      fxx: (x) => 12 * x * x, fxy: () => 0, fyy: (x, y) => 12 * y * y, st: [[0, 0]], win: [-1.6, 1.6, -1.6, 1.6],
      levels: [0.02, 0.1, 0.3, 0.6, 1, 2, 3, 5],
      zero: 'Признак молчит, но x⁴ + y⁴ > 0 = f(0; 0) при (x; y) ≠ (0; 0): по определению это строгий минимум.',
      about: 'В нуле все вторые производные равны нулю. Линии похожи на скруглённые квадраты, минимум есть.',
    },
    {
      name: 'x⁴ − y⁴', f: (x, y) => x ** 4 - y ** 4, fx: (x) => 4 * x ** 3, fy: (x, y) => -4 * y ** 3,
      fxx: (x) => 12 * x * x, fxy: () => 0, fyy: (x, y) => -12 * y * y, st: [[0, 0]], win: [-1.6, 1.6, -1.6, 1.6],
      levels: [-3, -1.5, -0.5, -0.1, 0, 0.1, 0.5, 1.5, 3],
      zero: 'Признак молчит. На оси x функция x⁴ > 0, на оси y −y⁴ < 0: рядом с нулём есть значения обоих знаков, экстремума нет.',
      about: 'Тот же нулевой гессиан, что у x⁴ + y⁴, а ответ другой. Поэтому при Δ = 0 смотрят на саму функцию.',
    },
  ];

  // Области режима «область». Граница — куски, каждый задан функцией t ∈ [0, 1] → точка.
  const seg = (P, Q) => (t) => [P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])];
  const REGIONS = [
    {
      name: 'треугольник (доска, p57-1)', fname: 'x² + y² − 12x − 2y + 3',
      f: (x, y) => x * x + y * y - 12 * x - 2 * y + 3, st: [[6, 1]],
      verts: [[0, 0], [4, 0], [0, -6]], win: [-1.5, 7.5, -7, 2], levels: [-30, -25, -20, -10, 0, 10, 20, 30, 50],
    },
    {
      name: 'эллипс (доска, p56-2)', fname: 'xy в x²/4 + y²/9 ≤ 1',
      f: (x, y) => x * y, st: [[0, 0]], ellipse: [2, 3], win: [-3.6, 3.6, -3.6, 3.6], levels: [-4, -3, -2, -1, 0, 1, 2, 3, 4],
    },
    {
      name: 'прямоугольник', fname: 'x² + xy + y² − 3x',
      f: (x, y) => x * x + x * y + y * y - 3 * x, st: [[2, -1]],
      verts: [[0, -2], [3, -2], [3, 2], [0, 2]], win: [-1, 4, -2.5, 2.5], levels: [-2.9, -2.5, -2, -1, 0, 2, 4, 6, 8, 10],
    },
  ];

  const nf = (v) => {
    const r = Math.round(v * 100) / 100;
    return (Math.abs(r) < 1e-9 ? '0' : String(r)).replace('-', '−').replace('.', ',');
  };
  const pt = (p) => `(${nf(p[0])}; ${nf(p[1])})`;

  // Линии уровня методом «марширующих квадратов»: для каждого уровня — список отрезков.
  function contours(f, win, levels, N) {
    const [x0, x1, y0, y1] = win;
    const xs = [], ys = [], v = [];
    for (let i = 0; i <= N; i++) { xs.push(x0 + ((x1 - x0) * i) / N); ys.push(y0 + ((y1 - y0) * i) / N); }
    for (let i = 0; i <= N; i++) { v.push([]); for (let j = 0; j <= N; j++) v[i].push(f(xs[i], ys[j])); }
    return levels.map((L) => {
      const out = [];
      const cut = (xa, ya, va, xb, yb, vb) => { const k = (L - va) / (vb - va); return [xa + k * (xb - xa), ya + k * (yb - ya)]; };
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          const c = [[xs[i], ys[j], v[i][j]], [xs[i + 1], ys[j], v[i + 1][j]], [xs[i + 1], ys[j + 1], v[i + 1][j + 1]], [xs[i], ys[j + 1], v[i][j + 1]]];
          const p = [];
          for (let e = 0; e < 4; e++) {
            const a = c[e], b = c[(e + 1) % 4];
            if ((a[2] - L) * (b[2] - L) < 0 || (a[2] === L && b[2] !== L)) p.push(cut(a[0], a[1], a[2], b[0], b[1], b[2]));
          }
          if (p.length === 2) out.push([p[0], p[1]]);
          else if (p.length === 4) {
            const mid = f((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
            if ((mid - L) * (c[0][2] - L) > 0) { out.push([p[0], p[1]], [p[2], p[3]]); } else { out.push([p[3], p[0]], [p[1], p[2]]); }
          }
        }
      }
      return out;
    });
  }

  // Экстремумы f вдоль куска границы: дискретный поиск и уточнение золотым сечением.
  function pieceExtrema(f, piece, closed) {
    const n = 720, val = (t) => { const q = piece(t); return f(q[0], q[1]); };
    const vs = [];
    for (let i = 0; i <= n; i++) vs.push(val(i / n));
    const found = [];
    const from = closed ? 0 : 1, to = closed ? n : n - 1;
    for (let i = from; i < to; i++) {
      const a = vs[(i - 1 + n) % n], b = vs[i], c = vs[(i + 1) % n];
      const isMax = b > a && b >= c, isMin = b < a && b <= c;
      if (!isMax && !isMin) continue;
      let lo = (i - 1) / n, hi = (i + 1) / n;
      const sgn = isMax ? -1 : 1, R = (Math.sqrt(5) - 1) / 2;
      for (let k = 0; k < 60; k++) {
        const m1 = hi - R * (hi - lo), m2 = lo + R * (hi - lo);
        if (sgn * val(m1) < sgn * val(m2)) hi = m2; else lo = m1;
      }
      const t = (lo + hi) / 2;
      const q = piece(t);
      if (!found.some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3)) found.push(q);
    }
    return found;
  }

  g.DEMOS['saddle-extremum'] = function (el) {
    const W = 460, H = 460, PL = 30, PR = 450, PT = 10, PB = 430;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Экстремум функции двух переменных на карте линий уровня',
      note: 'Щёлкни по карте или двигай ползунки: табло покажет градиент, A, B, C и Δ = AC − B². Около стационарной точки курсор прилипает к ней. Кнопка «Область» включает поиск наибольшего и наименьшего значений по этапам.',
      w: W, h: H, aria: 'Карта линий уровня функции двух переменных с точкой-курсором, стрелкой градиента и отмеченными стационарными точками',
    });
    const clipId = 'sx-clip-' + Math.random().toString(36).slice(2, 8);
    K.s('rect', { x: PL, y: PT, width: PR - PL, height: PB - PT }, K.s('clipPath', { id: clipId }, K.s('defs', {}, svg)));
    K.s('rect', { x: PL, y: PT, width: PR - PL, height: PB - PT, fill: 'none', stroke: 'var(--line)' }, svg);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.2 }, plot);
    const region = K.s('g', {}, plot);
    const lines = K.s('g', { fill: 'none', 'stroke-width': 1.6 }, plot);
    const tags = K.s('g', { class: 'small-lbl', 'font-size': 12, 'paint-order': 'stroke', stroke: 'var(--bg)', 'stroke-width': 4 }, plot);
    const marks = K.s('g', {}, plot);
    const grad = K.arrow(plot, 'vec-u', 2.6);
    const cur = K.s('circle', { r: 6.5, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const ticks = K.s('g', { 'font-size': 12 }, svg);

    const st = { mode: 'point', fi: 0, ri: 0, x: 1, y: 0.6, stage: 0 };
    const cfg = () => (st.mode === 'point' ? FUNCS[st.fi] : REGIONS[st.ri]);
    const X = (u) => { const w = cfg().win; return PL + ((u - w[0]) / (w[1] - w[0])) * (PR - PL); };
    const Y = (v) => { const w = cfg().win; return PB - ((v - w[2]) / (w[3] - w[2])) * (PB - PT); };

    const show = K.readout(read, { fn: 'f(x, y) =', p: 'точка', val: 'f =', g: 'grad f =', abc: 'A, B, C =', d: 'Δ = AC − B² =', res: 'вывод:' });
    const say = K.readout(read, { msg: '' });

    function drawMap() {
      const c = cfg();
      const [x0, x1, y0, y1] = c.win;
      axes.textContent = ''; ticks.textContent = '';
      if (y0 < 0 && y1 > 0) K.s('line', { x1: PL, y1: Y(0), x2: PR, y2: Y(0) }, axes);
      if (x0 < 0 && x1 > 0) K.s('line', { x1: X(0), y1: PT, x2: X(0), y2: PB }, axes);
      const lx = K.label(ticks, 'lbl-m', 'x'); lx.setAttribute('x', PR - 14); lx.setAttribute('y', (y0 < 0 && y1 > 0 ? Y(0) : PB) - 6);
      const ly = K.label(ticks, 'lbl-m', 'y'); ly.setAttribute('x', (x0 < 0 && x1 > 0 ? X(0) : PL) + 6); ly.setAttribute('y', PT + 14);
      const tx = K.label(ticks, 'lbl-m', `x от ${nf(x0)} до ${nf(x1)}, y от ${nf(y0)} до ${nf(y1)}`); tx.setAttribute('x', PL); tx.setAttribute('y', PB + 22);

      lines.textContent = ''; tags.textContent = '';
      const segs = contours(c.f, c.win, c.levels, 90);
      const mid = c.levels.length / 2;
      const placed = [];   // где уже стоят подписи уровней
      segs.forEach((list, k) => {
        if (!list.length) return;
        const color = k < mid ? 'var(--fig-b)' : 'var(--fig-a)';
        let d = '';
        for (const [a, b] of list) d += `M${X(a[0]).toFixed(1)},${Y(a[1]).toFixed(1)}L${X(b[0]).toFixed(1)},${Y(b[1]).toFixed(1)}`;
        K.s('path', { d, stroke: color, 'stroke-opacity': c.levels[k] === 0 ? 1 : 0.8 }, lines);
        // подпись уровня: у каждого уровня свой луч из центра карты, чтобы подписи не налезали друг на друга
        const ang = -0.9 + 0.32 * k, cx = (PL + PR) / 2, cy = (PT + PB) / 2;
        let best = null, score = -Infinity;
        for (const [a, b] of list) {
          const sx = (X(a[0]) + X(b[0])) / 2, sy = (Y(a[1]) + Y(b[1])) / 2;
          if (sx < PL + 20 || sx > PR - 30 || sy < PT + 16 || sy > PB - 10) continue;
          let dA = Math.abs(Math.atan2(sy - cy, sx - cx) - ang);
          if (dA > Math.PI) dA = 2 * Math.PI - dA;
          if (-dA > score) { score = -dA; best = [sx, sy]; }
        }
        if (best && !placed.some(([x, y]) => Math.abs(x - best[0]) < 44 && Math.abs(y - best[1]) < 20)) {
          placed.push(best);
          const t = K.label(tags, k < mid ? 'lbl-b' : 'lbl-a', nf(c.levels[k]));
          t.setAttribute('x', best[0] + 2); t.setAttribute('y', best[1] - 3);
        }
      });
    }

    // ---------- режим «точка» ----------
    function verdict(F, A, B, C, D, stat) {
      if (!stat) return 'grad f ≠ 0: точка не стационарная, экстремума здесь нет';
      if (Math.abs(D) < 1e-9) return 'Δ = 0: признак не работает, нужно дополнительное исследование';
      if (D < 0) return 'Δ < 0: седло, экстремума нет';
      return A > 0 ? 'Δ > 0, A > 0: строгий минимум' : 'Δ > 0, A < 0: строгий максимум';
    }

    function drawPoint() {
      const F = FUNCS[st.fi];
      marks.textContent = '';
      for (const s of F.st) K.s('circle', { cx: X(s[0]), cy: Y(s[1]), r: 4.5, fill: 'var(--fig-d)' }, marks);
      // прилипание к стационарной точке
      let stat = null;
      for (const s of F.st) if (Math.hypot(X(s[0]) - X(st.x), Y(s[1]) - Y(st.y)) < 12) stat = s;
      const x = stat ? stat[0] : st.x, y = stat ? stat[1] : st.y;
      cur.setAttribute('cx', X(x)); cur.setAttribute('cy', Y(y)); cur.setAttribute('visibility', 'visible');
      const gx = F.fx(x, y), gy = F.fy(x, y), gl = Math.hypot(gx, gy);
      if (stat || gl < 1e-9) grad.hide();
      else {
        const L = Math.min(70, 18 + 14 * gl);
        grad.set(X(x), Y(y), X(x) + (L * gx) / gl, Y(y) - (L * gy) / gl);
      }
      const A = F.fxx(x, y), B = F.fxy(x, y), C = F.fyy(x, y), D = A * C - B * B;
      show({
        fn: F.name.replace(/ \(доска.*\)/, ''), p: pt([x, y]) + (stat ? ' — стационарная' : ''), val: nf(F.f(x, y)),
        g: `(${nf(gx)}; ${nf(gy)})`, abc: `${nf(A)}; ${nf(B)}; ${nf(C)}`, d: nf(D), res: verdict(F, A, B, C, D, stat),
      });
      let msg = F.about;
      if (stat && Math.abs(D) < 1e-9 && F.zero) msg = F.zero;
      else if (!stat) msg = `${F.about} Стрелка — градиент: он перпендикулярен линии уровня и смотрит в сторону роста. В стационарной точке он нулевой.`;
      say({ msg });
    }

    // ---------- режим «область» ----------
    function regionData(R) {
      const pieces = R.ellipse
        ? [{ fn: (t) => [R.ellipse[0] * Math.cos(2 * Math.PI * t), R.ellipse[1] * Math.sin(2 * Math.PI * t)], closed: true }]
        : R.verts.map((P, i) => ({ fn: seg(P, R.verts[(i + 1) % R.verts.length]), closed: false }));
      const inside = (p) => {
        if (R.ellipse) return (p[0] / R.ellipse[0]) ** 2 + (p[1] / R.ellipse[1]) ** 2 < 1 - 1e-9;
        const v = R.verts, n = v.length;
        let sgn = 0;
        for (let i = 0; i < n; i++) {
          const a = v[i], b = v[(i + 1) % n];
          const cr = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
          if (Math.abs(cr) < 1e-9) return false;
          if (sgn && Math.sign(cr) !== sgn) return false;
          sgn = Math.sign(cr);
        }
        return true;
      };
      const inner = R.st.map((p) => ({ p, ok: inside(p) }));
      const edge = [];
      pieces.forEach((pc) => edge.push(...pieceExtrema(R.f, pc.fn, pc.closed)));
      const verts = R.verts || [];
      const all = [...inner.filter((c) => c.ok).map((c) => c.p), ...edge, ...verts];
      const vals = all.map((p) => R.f(p[0], p[1]));
      const M = Math.max(...vals), m = Math.min(...vals);
      return { pieces, inner, edge, verts, all, vals, M, m };
    }

    function drawRegion() {
      const R = REGIONS[st.ri];
      const D = regionData(R);
      region.textContent = ''; marks.textContent = '';
      grad.hide(); cur.setAttribute('visibility', 'hidden');
      const style = { fill: 'var(--fig-d)', 'fill-opacity': 0.12, stroke: 'var(--fig-d)', 'stroke-width': 2.4 };
      if (R.ellipse) K.s('ellipse', Object.assign({ cx: X(0), cy: Y(0), rx: X(R.ellipse[0]) - X(0), ry: Y(0) - Y(R.ellipse[1]) }, style), region);
      else K.s('polygon', Object.assign({ points: R.verts.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ') }, style), region);

      const dot = (p, fill, ring) => K.s('circle', { cx: X(p[0]), cy: Y(p[1]), r: 5.5, fill: ring ? 'var(--bg)' : fill, stroke: fill, 'stroke-width': 2.2 }, marks);
      const tag = (p, cls, text, dy) => { const t = K.label(marks, cls, text); const right = X(p[0]) > PR - 90; t.setAttribute('x', X(p[0]) + (right ? -8 : 8)); if (right) t.setAttribute('text-anchor', 'end'); t.setAttribute('y', Y(p[1]) + (dy || -8)); t.setAttribute('font-weight', '700'); t.setAttribute('paint-order', 'stroke'); t.setAttribute('stroke', 'var(--bg)'); t.setAttribute('stroke-width', 4); };
      const s = st.stage;
      if (s >= 1) D.inner.forEach((c) => { dot(c.p, 'var(--fig-c)', !c.ok); if (!c.ok) tag(c.p, 'lbl-c', 'вне области'); });
      if (s >= 2) D.edge.forEach((p) => dot(p, 'var(--fig-b)'));
      if (s >= 3) D.verts.forEach((p) => dot(p, 'var(--fig-a)'));
      if (s >= 4) {
        D.all.forEach((p, i) => { if (Math.abs(D.vals[i] - D.M) < 1e-6) tag(p, 'lbl-d', `max ${nf(D.M)}`); else if (Math.abs(D.vals[i] - D.m) < 1e-6) tag(p, 'lbl-d', `min ${nf(D.m)}`, 18); });
      }

      const list = (ps) => ps.map((p) => `${pt(p)}: ${nf(R.f(p[0], p[1]))}`).join(', ');
      const txt = [
        `Область: ${R.name}. Функция непрерывна, область замкнута и ограничена, поэтому по теореме Вейерштрасса наибольшее и наименьшее значения есть. Жми «Следующий этап».`,
        `Этап I, внутри: grad f = 0 даёт ${D.inner.map((c) => `${pt(c.p)} — ${c.ok ? `внутри, f = ${nf(R.f(c.p[0], c.p[1]))}` : 'вне области, не годится'}`).join('; ')}.`,
        D.edge.length ? `Этап II, граница: экстремумы f на ${R.ellipse ? 'эллипсе' : 'сторонах'} — ${list(D.edge)}.` : 'Этап II, граница: на каждой стороне f — функция одной переменной, но её стационарные точки не попали внутрь сторон.',
        D.verts.length ? `Вершины (концы сторон): ${list(D.verts)}.` : 'Вершин нет: граница гладкая, этап II уже всё проверил.',
        `Сравниваем всех кандидатов: наибольшее ${nf(D.M)}, наименьшее ${nf(D.m)}.`,
      ];
      show({ fn: R.fname, p: '—', val: '—', g: '—', abc: '—', d: '—', res: s >= 4 ? `max = ${nf(D.M)}, min = ${nf(D.m)}` : s === 0 ? 'нажимай «Следующий этап»' : `этап ${s} из 4` });
      say({ msg: txt[s] });
    }

    function draw() {
      drawMap();
      region.textContent = '';
      if (st.mode === 'point') drawPoint(); else drawRegion();
    }

    // ---------- управление ----------
    const sx = K.slider(controls, { label: 'x', min: -2, max: 2, step: 0.02, value: st.x, show: (v) => nf(v) }, (v) => { st.x = v; if (st.mode === 'point') drawPoint(); });
    const sy = K.slider(controls, { label: 'y', min: -2, max: 2, step: 0.02, value: st.y, show: (v) => nf(v) }, (v) => { st.y = v; if (st.mode === 'point') drawPoint(); });
    const fitSliders = () => {
      const w = FUNCS[st.fi].win;
      [[sx, w[0], w[1], st.x], [sy, w[2], w[3], st.y]].forEach(([s, a, b, v]) => {
        s.input.min = a; s.input.max = b; s.input.step = (b - a) / 200; s.set(v);
      });
    };
    const toPoint = (e) => {
      const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
      const q = p.matrixTransform(svg.getScreenCTM().inverse());
      const w = FUNCS[st.fi].win;
      st.x = Math.min(w[1], Math.max(w[0], w[0] + ((q.x - PL) / (PR - PL)) * (w[1] - w[0])));
      st.y = Math.min(w[3], Math.max(w[2], w[2] + ((PB - q.y) / (PB - PT)) * (w[3] - w[2])));
      sx.set(st.x); sy.set(st.y); drawPoint();
    };
    let dragging = false;
    svg.addEventListener('pointerdown', (e) => { if (st.mode !== 'point') return; dragging = e.pointerType === 'mouse'; toPoint(e); });
    svg.addEventListener('pointermove', (e) => { if (dragging && st.mode === 'point') toPoint(e); });
    g.addEventListener('pointerup', () => { dragging = false; });

    const press = (list, i) => list.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    const fRow = document.createElement('div'); fRow.className = 'demo-buttons';
    const rRow = document.createElement('div'); rRow.className = 'demo-buttons';
    const mRow = document.createElement('div'); mRow.className = 'demo-buttons';
    buttons.append(mRow, fRow, rRow);

    const fBtns = FUNCS.map((F, i) => K.button(fRow, F.name, () => {
      st.fi = i; const w = F.win; st.x = w[0] + 0.72 * (w[1] - w[0]); st.y = w[2] + 0.62 * (w[3] - w[2]);
      press(fBtns, i); fitSliders(); draw();
    }));
    let jump = 0;
    K.button(fRow, 'В стационарную точку', () => {
      const S = FUNCS[st.fi].st; jump = (jump + 1) % S.length;
      [st.x, st.y] = S[jump % S.length]; sx.set(st.x); sy.set(st.y); drawPoint();
    });
    const rBtns = REGIONS.map((R, i) => K.button(rRow, R.name, () => { st.ri = i; st.stage = 0; press(rBtns, i); draw(); }));
    K.button(rRow, 'Следующий этап', () => { st.stage = (st.stage + 1) % 5; drawRegion(); });
    K.button(rRow, 'Все этапы сразу', () => { st.stage = 4; drawRegion(); });

    const setMode = (m) => {
      st.mode = m;
      press(mBtns, m === 'point' ? 0 : 1);
      fRow.hidden = m !== 'point'; rRow.hidden = m === 'point'; controls.hidden = m !== 'point';
      draw();
    };
    const mBtns = [K.button(mRow, 'Точка: тип по Δ', () => setMode('point')), K.button(mRow, 'Область: наибольшее и наименьшее', () => setMode('region'))];
    press(fBtns, 0); press(rBtns, 0);
    fitSliders();
    setMode('point');
  };
})(window);

// Производная как предел наклона секущей (вопрос 35).
// Секущая проходит через M0(x0, f(x0)) и M1(x0 + Δx, f(x0 + Δx)). Ползунок и кнопки сжимают Δx к нулю,
// табло показывает Δy, наклон секущей Δy/Δx и f'(x0). Для |x| и ∛x в нуле производной нет.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  // Окно по x: [x1, x2], центр по y: yc. Масштаб по осям одинаковый, чтобы наклоны были честными.
  const FUNCS = [
    {
      name: 'x²', f: (x) => x * x, d: (x) => 2 * x, x1: -2.2, x2: 2.8, yc: 1.5, lo: -1.5, hi: 1.5, x0: 1,
      about: 'Δy = 2x₀Δx + Δx², поэтому Δy/Δx = 2x₀ + Δx: наклон секущей отличается от f′(x₀) = 2x₀ ровно на Δx.',
    },
    {
      name: 'sin x', f: Math.sin, d: Math.cos, x1: -3.5, x2: 3.5, yc: 0, lo: -3, hi: 3, x0: 0.5,
      about: 'Наклон секущей стремится к cos x₀. В нуле это первый замечательный предел: sin Δx/Δx → 1.',
    },
    {
      name: 'eˣ', f: Math.exp, d: Math.exp, x1: -3, x2: 2, yc: 1.6, lo: -2, hi: 1, x0: 0,
      about: 'Δy/Δx = e^{x₀}·(e^{Δx} − 1)/Δx, а дробь стремится к 1. Поэтому (eˣ)′ = eˣ: наклон равен высоте точки.',
    },
    {
      name: '|x|', f: Math.abs, d: (x) => (Math.abs(x) < 1e-9 ? NaN : Math.sign(x)), x1: -2.5, x2: 2.5, yc: 1.2, lo: -1.5, hi: 1.5, x0: 0,
      about: 'В нуле справа наклон секущей всегда 1, слева всегда −1. Пределы разные, производной нет, хотя функция непрерывна.',
    },
    {
      name: '∛x', f: Math.cbrt, d: (x) => (Math.abs(x) < 1e-9 ? NaN : 1 / (3 * Math.cbrt(x * x))), x1: -2.5, x2: 2.5, yc: 0, lo: -1.5, hi: 1.5, x0: 0,
      about: 'В нуле Δy/Δx = Δx^(−2/3) → +∞: секущая встаёт вертикально. Касательная есть (ось y), а конечной производной нет.',
    },
  ];

  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function num(v) {
    if (!isFinite(v)) return v > 0 ? '+∞' : v < 0 ? '−∞' : '—';
    if (Math.abs(v) < 1e-12) return '0';
    const a = Math.abs(v);
    let s;
    if (a >= 1000) s = v.toFixed(0);
    else if (a >= 1e-3) s = String(Number(v.toPrecision(4)));
    else {
      const e = Math.floor(Math.log10(a));
      const m = (v / Math.pow(10, e)).toFixed(2);
      s = m + '·10' + String(e).split('').map((c) => SUP[c]).join('');
    }
    return s.replace('-', '−').replace('.', ',');
  }

  // Ползунок t ∈ [−1, 1] → Δx = 1,5·t·|t|: у нуля шаг мелкий, Δx можно сделать очень маленьким.
  const dxOf = (t) => 1.5 * t * Math.abs(t);

  g.DEMOS['secant-tangent'] = function (el) {
    const W = 560, H = 400;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Секущая превращается в касательную',
      note: 'Красная секущая идёт через M₀ и M₁. Двигай Δx к нулю ползунком или кнопками: M₁ съезжает к M₀, а наклон секущей Δy/Δx приближается к наклону пунктирной касательной f′(x₀). Выбери |x| или ∛x и поставь x₀ = 0: там предела нет.',
      w: W, h: H, aria: 'График функции, секущая через точки M0 и M1, касательная в точке M0 и прямоугольный треугольник с катетами дельта x и дельта y',
    });

    const clipId = 'st-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: 0, y: 0, width: W, height: H }, clip);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1, opacity: '.6' }, plot);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, plot);
    const ticks = K.s('g', {}, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, plot);
    const tan = K.s('line', { stroke: 'var(--fig-b)', 'stroke-width': 2, 'stroke-dasharray': '9 6' }, plot);
    const sec = K.s('line', { stroke: 'var(--fig-c)', 'stroke-width': 2.4 }, plot);
    const legDx = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2.4 }, plot);
    const legDy = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2.4 }, plot);
    const p0 = K.s('circle', { r: 6, fill: 'var(--fig-ink)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const p1 = K.s('circle', { r: 6, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const l0 = K.label(svg, '', 'M₀'), l1 = K.label(svg, 'lbl-c', 'M₁');
    const lDx = K.label(svg, 'lbl-d', 'Δx'), lDy = K.label(svg, 'lbl-d', 'Δy');
    for (const t of [l0, l1, lDx, lDy]) t.setAttribute('font-weight', '700');

    const st = { fi: 0, x0: FUNCS[0].x0, t: 0.6 };
    const show = K.readout(read, {
      fn: 'f(x) =', x0: 'x₀ =', dx: 'Δx =', dy: 'Δy = f(x₀ + Δx) − f(x₀) =', k: 'наклон секущей Δy/Δx =', d: 'f′(x₀) =',
    });
    const say = K.readout(read, { msg: '' });
    const vis = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');

    function draw() {
      const F = FUNCS[st.fi];
      const S = W / (F.x2 - F.x1);
      const X = (u) => (u - F.x1) * S, Y = (v) => H / 2 - (v - F.yc) * S;
      const y1 = F.yc - H / 2 / S, y2 = F.yc + H / 2 / S;

      grid.textContent = ''; ticks.textContent = ''; axes.textContent = '';
      for (let u = Math.ceil(F.x1); u <= F.x2; u++) {
        K.s('line', { x1: X(u), y1: 0, x2: X(u), y2: H }, grid);
        if (u !== 0) { const t = K.label(ticks, 'lbl-m', num(u)); t.setAttribute('x', X(u) + 3); t.setAttribute('y', Math.min(H - 4, Math.max(14, Y(0) + 16))); t.setAttribute('font-size', '12'); }
      }
      for (let v = Math.ceil(y1); v <= y2; v++) K.s('line', { x1: 0, y1: Y(v), x2: W, y2: Y(v) }, grid);
      K.s('line', { x1: 0, y1: Y(0), x2: W, y2: Y(0) }, axes);
      K.s('line', { x1: X(0), y1: 0, x2: X(0), y2: H }, axes);

      let d = '';
      const N = 600;
      for (let i = 0; i <= N; i++) {
        const u = F.x1 + ((F.x2 - F.x1) * i) / N;
        d += `${i ? 'L' : 'M'}${X(u).toFixed(1)},${Y(F.f(u)).toFixed(1)}`;
      }
      curve.setAttribute('d', d);

      const x0 = st.x0, dx = dxOf(st.t);
      const fx0 = F.f(x0), der = F.d(x0);
      p0.setAttribute('cx', X(x0)); p0.setAttribute('cy', Y(fx0));
      l0.setAttribute('x', X(x0) - 30); l0.setAttribute('y', Y(fx0) - 10);

      // касательная, если производная конечна
      vis(tan, isFinite(der));
      if (isFinite(der)) {
        tan.setAttribute('x1', X(F.x1)); tan.setAttribute('y1', Y(fx0 + der * (F.x1 - x0)));
        tan.setAttribute('x2', X(F.x2)); tan.setAttribute('y2', Y(fx0 + der * (F.x2 - x0)));
      }

      const has = Math.abs(dx) > 1e-12;
      for (const n of [sec, p1, l1, legDx, legDy, lDx, lDy]) vis(n, has);
      let dy = NaN, k = NaN;
      if (has) {
        const x1 = x0 + dx, fx1 = F.f(x1);
        dy = fx1 - fx0; k = dy / dx;
        // секущая через весь кадр; почти вертикальную рисуем по y
        if (Math.abs(k) < 1e4) {
          sec.setAttribute('x1', X(F.x1)); sec.setAttribute('y1', Y(fx0 + k * (F.x1 - x0)));
          sec.setAttribute('x2', X(F.x2)); sec.setAttribute('y2', Y(fx0 + k * (F.x2 - x0)));
        } else {
          sec.setAttribute('x1', X(x0 + (y1 - fx0) / k)); sec.setAttribute('y1', Y(y1));
          sec.setAttribute('x2', X(x0 + (y2 - fx0) / k)); sec.setAttribute('y2', Y(y2));
        }
        p1.setAttribute('cx', X(x1)); p1.setAttribute('cy', Y(fx1));
        l1.setAttribute('x', X(x1) + 9); l1.setAttribute('y', Y(fx1) + (dy >= 0 ? -10 : 20));
        legDx.setAttribute('x1', X(x0)); legDx.setAttribute('y1', Y(fx0)); legDx.setAttribute('x2', X(x1)); legDx.setAttribute('y2', Y(fx0));
        legDy.setAttribute('x1', X(x1)); legDy.setAttribute('y1', Y(fx0)); legDy.setAttribute('x2', X(x1)); legDy.setAttribute('y2', Y(fx1));
        const big = Math.abs(dx) * S > 34;
        vis(lDx, big); vis(lDy, big && Math.abs(dy) * S > 26);
        lDx.setAttribute('x', (X(x0) + X(x1)) / 2 - 10); lDx.setAttribute('y', Y(fx0) + (dy >= 0 ? 20 : -8));
        lDy.setAttribute('x', X(x1) + (dx > 0 ? 6 : -30)); lDy.setAttribute('y', (Y(fx0) + Y(fx1)) / 2 + 5);
      }

      let dtxt;
      if (isFinite(der)) dtxt = num(der);
      else if (F.name === '|x|') dtxt = 'нет: справа 1, слева −1';
      else dtxt = 'нет (бесконечна)';
      show({
        fn: F.name, x0: num(x0), dx: has ? num(dx) : '0', dy: has ? num(dy) : '—',
        k: has ? num(k) : 'секущей нет', d: dtxt,
      });

      let msg = F.about;
      const corner = !isFinite(F.d(0)); // |x| и ∛x: производной нет только в нуле
      if (!has) msg = 'При Δx = 0 точки M₀ и M₁ совпадают и секущую провести нельзя. Производная — предел наклона при Δx → 0, а не значение при Δx = 0.';
      else if (corner && Math.abs(x0) > 1e-9) msg = `Вне нуля ${F.name} дифференцируема: f′(x₀) = ${num(der)}. Поставь x₀ = 0, чтобы увидеть точку, где производной нет.`;
      else if (isFinite(der) && Math.abs(dx) < 0.01) msg = `Δx = ${num(dx)}: секущая и касательная на рисунке слились, наклоны отличаются на ${num(k - der)}. ${F.about}`;
      say({ msg });
    }

    const x0sl = K.slider(controls, { label: 'точка x₀', min: FUNCS[0].lo, max: FUNCS[0].hi, step: 0.05, value: st.x0, show: (v) => num(v) }, (v) => { stop(); st.x0 = v; draw(); });
    const dxsl = K.slider(controls, { label: 'приращение Δx', min: -1, max: 1, step: 0.001, value: st.t, show: (v) => num(dxOf(v)) }, (v) => { stop(); st.t = v; draw(); });

    let stop = () => {};
    // Δx убывает в геометрической прогрессии: на каждом отрезке времени секущая подходит к касательной во столько же раз.
    const squeeze = (sign) => {
      stop();
      let from = st.t;
      if (Math.sign(from) !== sign || Math.abs(from) < 0.05) from = sign * 0.75;
      const to = sign * 0.012;
      stop = K.animate(3200, (k) => { st.t = from * Math.pow(to / from, k); dxsl.set(st.t); draw(); });
    };

    const fbtn = FUNCS.map((F, i) => {
      const b = K.button(buttons, F.name, () => {
        stop(); st.fi = i; st.x0 = F.x0; st.t = 0.75;
        x0sl.input.min = F.lo; x0sl.input.max = F.hi; x0sl.set(st.x0); dxsl.set(st.t);
        fbtn.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        draw();
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    K.button(buttons, 'Δx → 0 справа', () => squeeze(1));
    K.button(buttons, 'Δx → 0 слева', () => squeeze(-1));
    K.grab(svg, p0, [x0sl]); K.grab(svg, p1, [dxsl]);
    draw();
  };
})(window);

// Предел последовательности на картинке: точки (n, x_n), коридор α ± ε и номер n_ε,
// начиная с которого все точки внутри коридора. Ползунок ε, выбор последовательности,
// кнопка «Сжимать ε» показывает, как номер уходит вправо при сужении коридора.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const CHECK_N = 20000; // до какого номера проверяем, что точки больше не выходят из коридора
  const EPS_MIN = -1.7, EPS_MAX = 0; // ε = 10^t: от 0,02 до 1

  const SEQS = [
    { name: '(2n + 1)/(n + 3)', f: (n) => (2 * n + 1) / (n + 3), a: 2, y: [0.5, 2.7], note: 'растёт к 2' },
    { name: '1 + (−1)ⁿ/n', f: (n) => 1 + (n % 2 ? -1 : 1) / n, a: 1, y: [-0.2, 1.8], note: 'скачет вокруг 1' },
    { name: 'sin n / n', f: (n) => Math.sin(n) / n, a: 0, y: [-0.5, 1], note: 'б. м. на ограниченную' },
    { name: '(−1)ⁿ', f: (n) => (n % 2 ? -1 : 1), a: 1, y: [-1.6, 1.6], note: 'кандидат α = 1, предела нет', diverge: true },
  ];

  g.DEMOS['seq-corridor'] = function (el) {
    const W = 580, H = 360, L = 52, R = 560, T = 18, B = 318;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Коридор α ± ε и номер n_ε',
      note: 'Двигай ε: коридор сужается, и номер n_ε, после которого все точки внутри, уходит вправо. Красные точки вне коридора. У (−1)ⁿ при любом ε ≤ 1 (и вообще при ε ≤ 2) такого номера нет, поэтому 1 не предел.',
      w: W, h: H, aria: 'Точки последовательности на плоскости номер — значение, горизонтальная полоса шириной два эпсилон вокруг предела и вертикальная линия на номере n эпсилон',
    });

    const band = K.s('rect', { x: L, width: R - L, fill: 'var(--fig-b)', 'fill-opacity': '.16' }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-ink)', 'stroke-width': 1.2 }, svg);
    K.s('line', { x1: L, y1: B, x2: R, y2: B }, axes);
    K.s('line', { x1: L, y1: T, x2: L, y2: B }, axes);
    const ticks = K.s('g', {}, svg);
    const lineA = K.s('line', { x1: L, x2: R, stroke: 'var(--fig-b)', 'stroke-width': 1.6 }, svg);
    const lineUp = K.s('line', { x1: L, x2: R, stroke: 'var(--fig-b)', 'stroke-width': 1.2, 'stroke-dasharray': '6 5' }, svg);
    const lineDn = K.s('line', { x1: L, x2: R, stroke: 'var(--fig-b)', 'stroke-width': 1.2, 'stroke-dasharray': '6 5' }, svg);
    const vline = K.s('line', { y1: T, y2: B, stroke: 'var(--fig-c)', 'stroke-width': 1.6, 'stroke-dasharray': '4 4' }, svg);
    const vlab = K.label(svg, 'lbl-c', 'n_ε');
    const dots = K.s('g', {}, svg);
    const ring = K.s('circle', { r: 8, fill: 'none', stroke: 'var(--fig-c)', 'stroke-width': 2 }, svg);
    const labA = K.label(svg, 'lbl-b', 'α');

    const st = { k: 0, t: -1 };
    const show = K.readout(read, { seq: 'xₙ =', eps: 'ε =', ne: 'n_ε =', out: 'вне коридора:' });

    // Последний номер, где точка ещё вне коридора; n_ε — следующий за ним.
    function findNeps(s, eps) {
      let last = 0;
      for (let n = 1; n <= CHECK_N; n++) if (Math.abs(s.f(n) - s.a) >= eps) last = n;
      return last > CHECK_N - 10 ? null : last + 1;
    }

    function draw() {
      const s = SEQS[st.k], eps = Math.pow(10, st.t);
      const ne = findNeps(s, eps);
      const nMax = ne === null ? 40 : Math.min(300, Math.max(30, Math.ceil((ne + 12) / 10) * 10));
      const X = (n) => L + ((n - 0.5) / (nMax + 0.5)) * (R - L);
      const Y = (v) => B - ((v - s.y[0]) / (s.y[1] - s.y[0])) * (B - T);
      const clampY = (v) => Math.max(T, Math.min(B, Y(v)));

      band.setAttribute('y', clampY(s.a + eps));
      band.setAttribute('height', clampY(s.a - eps) - clampY(s.a + eps));
      for (const [ln, v] of [[lineA, s.a], [lineUp, s.a + eps], [lineDn, s.a - eps]]) {
        ln.setAttribute('y1', clampY(v)); ln.setAttribute('y2', clampY(v));
      }
      labA.setAttribute('x', 30); labA.setAttribute('y', Y(s.a) + 5);

      ticks.replaceChildren();
      const step = nMax <= 40 ? 5 : nMax <= 120 ? 20 : 50;
      for (let n = step; n <= nMax; n += step) {
        K.s('line', { x1: X(n), y1: B, x2: X(n), y2: B + 5, stroke: 'var(--fig-ink)' }, ticks);
        const tx = K.label(ticks, '', String(n));
        tx.setAttribute('x', X(n) - 8); tx.setAttribute('y', B + 22);
      }
      const nl = K.label(ticks, '', 'n'); nl.setAttribute('x', R - 6); nl.setAttribute('y', B - 8);

      dots.replaceChildren();
      const r = nMax <= 60 ? 4 : nMax <= 150 ? 3 : 2.2;
      let outside = 0;
      for (let n = 1; n <= nMax; n++) {
        const v = s.f(n);
        const inside = Math.abs(v - s.a) < eps;
        if (!inside) outside++;
        K.s('circle', { cx: X(n), cy: clampY(v), r, fill: inside ? 'var(--fig-a)' : 'var(--fig-d)' }, dots);
      }

      if (ne === null) {
        vline.setAttribute('visibility', 'hidden'); vlab.setAttribute('visibility', 'hidden'); ring.setAttribute('visibility', 'hidden');
      } else {
        vline.setAttribute('visibility', 'visible'); vlab.setAttribute('visibility', 'visible'); ring.setAttribute('visibility', 'visible');
        vline.setAttribute('x1', X(ne)); vline.setAttribute('x2', X(ne));
        vlab.setAttribute('x', X(ne) + 6); vlab.setAttribute('y', T + 16);
        ring.setAttribute('cx', X(ne)); ring.setAttribute('cy', clampY(s.f(ne)));
      }

      show({
        seq: `${s.name} (${s.note})`,
        eps: K.f(eps, 3),
        ne: ne === null ? 'не существует: точки −1 всегда вне коридора' : String(ne),
        out: ne === null ? 'бесконечно много' : outside === 0 ? 'нет ни одной' : `${outside} шт., все с номерами меньше n_ε`,
      });
    }

    const epsSlider = K.slider(controls, { label: 'ширина ε (шкала логарифмическая)', min: EPS_MIN, max: EPS_MAX, step: 0.01, value: st.t, show: (v) => K.f(Math.pow(10, v), 3) }, (v) => { st.t = v; draw(); });
    let stop = () => {};
    SEQS.forEach((s, i) => K.button(buttons, s.name, () => { stop(); st.k = i; draw(); }));
    K.button(buttons, 'Сжимать ε', () => {
      stop();
      stop = K.animate(5000, (q) => { st.t = EPS_MAX + (EPS_MIN - EPS_MAX) * q; epsSlider.set(st.t); draw(); });
    });
    draw();
  };
})(window);

// Формула Тейлора для функции двух переменных: линии уровня f (сплошные) и её многочлена Тейлора
// степени 1 или 2 в точке (x0, y0) (пунктир) с одинаковыми уровнями. Закрашена зона, где |f − P| < 0,05.
// Точка M = (x0 + Δx, y0 + Δy) ставится щелчком по карте или ползунками; на табло ошибка и отношение |f − P|/ρⁿ.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const W = 560, H = 440, SC = 100;          // 100 px на единицу, карта x ∈ [−2,8; 2,8], y ∈ [−2,2; 2,2]
  const XL = -W / 2 / SC, YT = H / 2 / SC;
  const CELL = 10;                            // шаг сетки для линий уровня, px
  const EPS = 0.05;                           // порог ошибки для закрашенной зоны

  const FUNCS = [
    { name: 'sin x · cos y', f: (x, y) => Math.sin(x) * Math.cos(y) },
    { name: 'eˣ · sin y', f: (x, y) => Math.exp(x) * Math.sin(y) },
    { name: 'ln(1 + x² + y²)', f: (x, y) => Math.log(1 + x * x + y * y) },
    { name: 'x³y² − 2xy² (с доски)', f: (x, y) => x * x * x * y * y - 2 * x * y * y },
  ];

  // Значение, градиент и вторые производные численно (центральные разности).
  function jet(f, x, y) {
    const e = 1e-3;
    const f0 = f(x, y);
    const fx = (f(x + e, y) - f(x - e, y)) / (2 * e);
    const fy = (f(x, y + e) - f(x, y - e)) / (2 * e);
    const fxx = (f(x + e, y) - 2 * f0 + f(x - e, y)) / (e * e);
    const fyy = (f(x, y + e) - 2 * f0 + f(x, y - e)) / (e * e);
    const fxy = (f(x + e, y + e) - f(x + e, y - e) - f(x - e, y + e) + f(x - e, y - e)) / (4 * e * e);
    return { f0, fx, fy, fxx, fxy, fyy };
  }

  function taylor(j, x0, y0, n) {
    return (x, y) => {
      const dx = x - x0, dy = y - y0;
      let v = j.f0 + j.fx * dx + j.fy * dy;
      if (n === 2) v += 0.5 * (j.fxx * dx * dx + 2 * j.fxy * dx * dy + j.fyy * dy * dy);
      return v;
    };
  }

  const niceStep = (span) => {
    const raw = span / 12, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / p;
    return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  };

  // Значения функции в узлах сетки (в пикселях).
  function sample(fn) {
    const nx = W / CELL, ny = H / CELL, v = [];
    for (let j = 0; j <= ny; j++) {
      const row = [];
      for (let i = 0; i <= nx; i++) row.push(fn(XL + (i * CELL) / SC, YT - (j * CELL) / SC));
      v.push(row);
    }
    return v;
  }

  // Квадратики (marching squares): отрезки линии уровня c по сетке значений v.
  function contour(v, c) {
    const segs = [];
    const lerp = (a, b) => (c - a) / (b - a);
    for (let j = 0; j < v.length - 1; j++) {
      for (let i = 0; i < v[0].length - 1; i++) {
        const a = v[j][i], b = v[j][i + 1], d = v[j + 1][i + 1], e = v[j + 1][i];
        if (![a, b, d, e].every(isFinite)) continue;
        const x = i * CELL, y = j * CELL;
        const pts = [];
        if ((a < c) !== (b < c)) pts.push([x + CELL * lerp(a, b), y]);
        if ((b < c) !== (d < c)) pts.push([x + CELL, y + CELL * lerp(b, d)]);
        if ((e < c) !== (d < c)) pts.push([x + CELL * lerp(e, d), y + CELL]);
        if ((a < c) !== (e < c)) pts.push([x, y + CELL * lerp(a, e)]);
        if (pts.length === 2) segs.push([pts[0], pts[1]]);
        if (pts.length === 4) { segs.push([pts[0], pts[1]]); segs.push([pts[2], pts[3]]); }
      }
    }
    return segs;
  }

  const pathOf = (segs) => segs.map(([p, q]) => `M${p[0].toFixed(1)},${p[1].toFixed(1)}L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('');

  const num = (v, d = 3) => {
    if (!isFinite(v)) return '—';
    if (Math.abs(v) < 5e-7) return '0';
    const a = Math.abs(v);
    const s = a >= 1e4 || a < 1e-3 ? v.toExponential(1).replace(/e([+-]?)(\d+)/, (_, sg, e) => '·10' + (sg === '-' ? '⁻' : '') + e.split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('')) : String(Number(v.toPrecision(d)));
    return s.replace('-', '−').replace('.', ',');
  };

  // Запись многочлена: P = f0 + a·Δx + b·Δy [+ ½(A·Δx² + 2B·ΔxΔy + C·Δy²)], нулевые члены пропускаем.
  function join(terms) {
    let s = '';
    for (const [c, body] of terms) {
      if (Math.abs(c) < 5e-4) continue;
      const m = num(Math.abs(c));
      const t = body ? (m === '1' ? '' : m + '·') + body : m;
      s += s ? (c < 0 ? ' − ' : ' + ') + t : (c < 0 ? '−' : '') + t;
    }
    return s;
  }
  function polyText(j, n) {
    let s = join([[j.f0, ''], [j.fx, 'Δx'], [j.fy, 'Δy']]);
    if (n === 2) {
      const q = join([[j.fxx / 2, 'Δx²'], [j.fxy, 'ΔxΔy'], [j.fyy / 2, 'Δy²']]);
      if (q) s += (s ? ' + ' : '') + '(' + q + ')';
    }
    return s || '0';
  }

  g.DEMOS['taylor-2d'] = function (el) {
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Функция и её многочлен Тейлора на контурной карте',
      note: 'Сплошные линии — линии уровня f, пунктир — линии уровня многочлена Тейлора с теми же уровнями (числа — значения уровней). Около точки (x₀, y₀) они почти совпадают, закрашена зона, где ошибка меньше 0,05. Переключай степень 1 и 2 и щёлкай по карте, чтобы поставить точку M; на табло ошибка в M.',
      w: W, h: H, aria: 'Контурная карта функции двух переменных и её многочлена Тейлора, точка разложения и точка M',
    });
    const X = (u) => (u - XL) * SC, Y = (v) => (YT - v) * SC;

    const zone = K.s('g', { fill: 'var(--fig-c)', opacity: '.3' }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.2 }, svg);
    K.s('line', { x1: 0, y1: Y(0), x2: W, y2: Y(0) }, axes);
    K.s('line', { x1: X(0), y1: 0, x2: X(0), y2: H }, axes);
    const pLines = K.s('path', { fill: 'none', stroke: 'var(--fig-c)', 'stroke-width': 1.8, 'stroke-dasharray': '6 4' }, svg);
    const fLines = K.s('path', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 1.6 }, svg);
    const tags = K.s('g', {}, svg);
    const seg = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 2, 'stroke-dasharray': '3 3' }, svg);
    const p0 = K.s('circle', { r: 6, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const pm = K.s('circle', { r: 6, fill: 'var(--fig-d)', stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
    const l0 = K.label(svg, 'lbl-a', '(x₀, y₀)');
    const lm = K.label(svg, 'lbl-d', 'M');
    for (const t of [l0, lm]) t.setAttribute('font-weight', '700');

    const st = { fi: 0, n: 1, x0: 0.5, y0: 0.4, dx: 0.8, dy: -0.6 };
    const show = K.readout(read, {
      poly: 'Pₙ =', fm: 'f(M) =', pmv: 'Pₙ(M) =', err: 'ошибка f(M) − Pₙ(M):', rho: 'ρ = |M − M₀| =', ratio: '|ошибка| / ρⁿ =',
    });
    const say = K.readout(read, { msg: '' });

    function draw() {
      const Fn = FUNCS[st.fi];
      const j = jet(Fn.f, st.x0, st.y0);
      const P = taylor(j, st.x0, st.y0, st.n);
      const vf = sample(Fn.f), vp = sample(P);

      // Уровни подбираем по диапазону f в средней части карты, чтобы у точки было на что смотреть.
      let lo = Infinity, hi = -Infinity;
      const r0 = Math.floor(vf.length * 0.2), r1 = Math.ceil(vf.length * 0.8);
      const c0 = Math.floor(vf[0].length * 0.2), c1 = Math.ceil(vf[0].length * 0.8);
      for (let r = r0; r < r1; r++) for (let i = c0; i < c1; i++) { const v = vf[r][i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      const step = niceStep(hi - lo);
      const levels = [];
      for (let c = Math.ceil(lo / step) * step; c < hi; c += step) levels.push(Math.abs(c) < step * 1e-6 ? 0 : c);

      let dF = '', dP = '';
      tags.textContent = '';
      levels.forEach((c, k) => {
        const sf = contour(vf, c);
        dF += pathOf(sf);
        dP += pathOf(contour(vp, c));
        if (k % 2 === 0 && sf.length > 3) {
          const [a] = sf[Math.floor(sf.length * (0.15 + 0.7 * ((k * 0.618) % 1)))]; // подписи в разных местах карты
          const t = K.label(tags, 'lbl-b', num(c, 2));
          t.setAttribute('x', a[0] + 3); t.setAttribute('y', a[1] - 3); t.setAttribute('font-size', '11');
          t.setAttribute('paint-order', 'stroke'); t.setAttribute('stroke', 'var(--bg)'); t.setAttribute('stroke-width', '3');
        }
      });
      fLines.setAttribute('d', dF);
      pLines.setAttribute('d', dP);

      // Зона |f − P| < EPS: склеиваем соседние клетки строки в один прямоугольник.
      zone.textContent = '';
      for (let r = 0; r < vf.length - 1; r++) {
        let start = -1;
        for (let i = 0; i <= vf[0].length - 1; i++) {
          const ok = i < vf[0].length - 1 && Math.abs(vf[r][i] - vp[r][i]) < EPS && Math.abs(vf[r + 1][i + 1] - vp[r + 1][i + 1]) < EPS;
          if (ok && start < 0) start = i;
          if (!ok && start >= 0) { K.s('rect', { x: start * CELL, y: r * CELL, width: (i - start) * CELL, height: CELL }, zone); start = -1; }
        }
      }

      const mx = st.x0 + st.dx, my = st.y0 + st.dy;
      p0.setAttribute('cx', X(st.x0)); p0.setAttribute('cy', Y(st.y0));
      pm.setAttribute('cx', X(mx)); pm.setAttribute('cy', Y(my));
      seg.setAttribute('x1', X(st.x0)); seg.setAttribute('y1', Y(st.y0));
      seg.setAttribute('x2', X(mx)); seg.setAttribute('y2', Y(my));
      l0.setAttribute('x', X(st.x0) + 8); l0.setAttribute('y', Y(st.y0) + 18);
      lm.setAttribute('x', X(mx) + 8); lm.setAttribute('y', Y(my) - 8);

      const fv = Fn.f(mx, my), pv = P(mx, my), err = fv - pv, rho = Math.hypot(st.dx, st.dy);
      show({
        poly: polyText(j, st.n),
        fm: num(fv, 4), pmv: num(pv, 4), err: num(err), rho: num(rho),
        ratio: rho < 1e-9 ? '—' : num(Math.abs(err) / Math.pow(rho, st.n)),
      });
      let msg;
      if (rho < 1e-9) msg = 'M совпала с точкой разложения: ошибка ноль. Отодвинь M.';
      else if (st.n === 1 && Math.hypot(j.fx, j.fy) < 1e-9) msg = 'Здесь grad f = 0: P₁ постоянна (касательная плоскость горизонтальна), линий уровня у неё нет. Включи степень 2.';
      else if (st.n === 1) msg = 'P₁ — касательная плоскость: её линии уровня — параллельные прямые. Включи степень 2 и сравни ширину закрашенной зоны.';
      else msg = 'P₂ учитывает и вторые производные: линии уровня изгибаются вместе с f. Нажми «M → M₀»: отношение |ошибка|/ρ² стремится к нулю, это остаток o(ρ²).';
      say({ msg });
    }

    let stop = () => {};
    const sx0 = K.slider(controls, { label: 'x₀', min: -1.5, max: 1.5, step: 0.1, value: st.x0, show: (v) => num(v, 2) }, (v) => { st.x0 = v; draw(); });
    const sy0 = K.slider(controls, { label: 'y₀', min: -1.5, max: 1.5, step: 0.1, value: st.y0, show: (v) => num(v, 2) }, (v) => { st.y0 = v; draw(); });
    const sdx = K.slider(controls, { label: 'Δx (точка M)', min: -1.2, max: 1.2, step: 0.02, value: st.dx, show: (v) => num(v, 2) }, (v) => { stop(); st.dx = v; draw(); });
    const sdy = K.slider(controls, { label: 'Δy (точка M)', min: -1.2, max: 1.2, step: 0.02, value: st.dy, show: (v) => num(v, 2) }, (v) => { stop(); st.dy = v; draw(); });

    const fbtn = FUNCS.map((Fn, i) => {
      const b = K.button(buttons, Fn.name, () => {
        st.fi = i;
        fbtn.forEach((x, k) => x.setAttribute('aria-pressed', String(k === i)));
        draw();
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    const nbtn = [1, 2].map((n) => {
      const b = K.button(buttons, `степень ${n}`, () => {
        st.n = n;
        nbtn.forEach((x, k) => x.setAttribute('aria-pressed', String(k + 1 === n)));
        draw();
      });
      b.setAttribute('aria-pressed', String(n === st.n));
      return b;
    });
    K.button(buttons, 'M → M₀', () => {
      stop();
      const ax = st.dx, ay = st.dy;
      stop = K.animate(3000, (k) => {
        const s = Math.pow(0.03, k);
        st.dx = ax * s; st.dy = ay * s;
        sdx.set(st.dx); sdy.set(st.dy);
        draw();
      });
    });

    K.grab(svg, pm, [sdx, sdy]); K.grab(svg, p0, [sx0, sy0]);
    // после перетаскивания браузер шлёт ещё и щелчок, его пропускаем
    let held = null;
    svg.addEventListener('pointerdown', (ev) => { held = svg.classList.contains('is-held') ? [ev.clientX, ev.clientY] : null; });

    // Щелчок по карте ставит точку M.
    svg.addEventListener('click', (e) => {
      if (held && Math.hypot(e.clientX - held[0], e.clientY - held[1]) > 4) return;
      const r = svg.getBoundingClientRect();
      const u = XL + ((e.clientX - r.left) / r.width) * W / SC;
      const v = YT - ((e.clientY - r.top) / r.height) * H / SC;
      stop();
      st.dx = Math.max(-1.2, Math.min(1.2, u - st.x0));
      st.dy = Math.max(-1.2, Math.min(1.2, v - st.y0));
      sdx.set(st.dx); sdy.set(st.dy);
      draw();
    });
    svg.style.cursor = 'crosshair';
    draw();
  };
})(window);

// Многочлены Тейлора: функция и её многочлены степени 1…10 в точке x0.
// Ползунки: степень n, точка разложения x0 и точка x, где на табло считается ошибка f(x) − Pn(x).
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const NMAX = 10;

  // Коэффициенты ряда 1/(a0 + a1·t + a2·t²) по степеням t (деление степенных рядов).
  function invQuad(a0, a1, a2, n) {
    const b = [];
    for (let k = 0; k <= n; k++) {
      const s = (k >= 1 ? a1 * b[k - 1] : 0) + (k >= 2 ? a2 * b[k - 2] : 0);
      b.push(((k === 0 ? 1 : 0) - s) / a0);
    }
    return b;
  }
  const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));

  // Для каждой функции: значение, коэффициенты c_k = f^(k)(x0)/k! при k = 0…NMAX, окно по y, допустимые x0.
  const FUNCS = [
    {
      name: 'eˣ', f: Math.exp, y: [-1.5, 8], x0: [-2, 2],
      coef: (x0) => Array.from({ length: NMAX + 1 }, (_, k) => Math.exp(x0) / fact(k)),
      about: 'Все производные eˣ равны eˣ, поэтому коэффициенты e^{x0}/k!. Ряд сходится при любом x: с ростом n многочлен прилипает к графику всё дальше от x0.',
    },
    {
      name: 'sin x', f: Math.sin, y: [-2.5, 2.5], x0: [-2, 2],
      coef: (x0) => Array.from({ length: NMAX + 1 }, (_, k) => Math.sin(x0 + (k * Math.PI) / 2) / fact(k)),
      about: 'Производные синуса идут по кругу: sin, cos, −sin, −cos. При x0 = 0 чётные коэффициенты нулевые, поэтому P1 = P2, P3 = P4 и т. д.',
    },
    {
      name: 'cos x', f: Math.cos, y: [-2.5, 2.5], x0: [-2, 2],
      coef: (x0) => Array.from({ length: NMAX + 1 }, (_, k) => Math.cos(x0 + (k * Math.PI) / 2) / fact(k)),
      about: 'У косинуса при x0 = 0 только чётные степени: 1 − x²/2 + x⁴/24 − …',
    },
    {
      name: 'ln(1 + x)', f: (x) => (x > -1 ? Math.log(1 + x) : NaN), y: [-4, 2.5], x0: [-0.5, 2],
      coef: (x0) => Array.from({ length: NMAX + 1 }, (_, k) => (k === 0 ? Math.log(1 + x0) : ((k % 2 ? 1 : -1) / k) / Math.pow(1 + x0, k))),
      about: 'Многочлены приближают ln(1 + x) только на расстоянии меньше 1 + x0 от точки x0 (при x0 = 0 — на (−1; 1]). Дальше с ростом n они разбегаются: поставь x = 2 и двигай n.',
    },
    {
      name: 'arctg x', f: Math.atan, y: [-2.5, 2.5], x0: [-2, 2],
      coef: (x0) => {
        // arctg' = 1/(1 + x²) = 1/((1 + x0²) + 2x0·t + t²), t = x − x0
        const b = invQuad(1 + x0 * x0, 2 * x0, 1, NMAX);
        return [Math.atan(x0), ...b.slice(0, NMAX).map((v, k) => v / (k + 1))];
      },
      about: 'Пример с доски: при x0 = 0 arctg x = x − x³/3 + x⁵/5 − … Функция гладкая на всей оси, но ряд в нуле работает только при |x| ≤ 1.',
    },
  ];

  const num = (v, d = 4) => {
    if (!isFinite(v)) return '—';
    if (Math.abs(v) < 5e-11) return '0';
    const a = Math.abs(v);
    let s;
    if (a >= 1e4 || a < 1e-3) s = v.toExponential(2).replace(/e([+-]?)(\d+)/, (_, sg, e) => '·10' + (sg === '-' ? '⁻' : '') + e.split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join(''));
    else s = String(Number(v.toPrecision(d)));
    return s.replace('-', '−').replace('.', ',');
  };

  // Запись многочлена: первые ненулевые члены, остальное многоточием.
  function polyText(c, n, x0) {
    const base = Math.abs(x0) < 1e-9 ? 'x' : `(x ${x0 > 0 ? '−' : '+'} ${num(Math.abs(x0), 3)})`;
    const sup = (k) => (k === 1 ? '' : String(k).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join(''));
    const parts = [];
    let shown = 0;
    for (let k = 0; k <= n; k++) {
      if (Math.abs(c[k]) < 1e-12) continue;
      if (shown === 4) { parts.push(' + …'); break; }
      const abs = Math.abs(c[k]);
      const cf = k === 0 ? num(abs, 3) : Math.abs(abs - 1) < 1e-12 ? '' : num(abs, 3) + '·';
      const term = k === 0 ? cf : cf + base + sup(k);
      parts.push(shown === 0 ? (c[k] < 0 ? '−' : '') + term : (c[k] < 0 ? ' − ' : ' + ') + term);
      shown++;
    }
    return parts.length ? parts.join('') : '0';
  }

  g.DEMOS['taylor-poly'] = function (el) {
    const W = 560, H = 380, XL = -4, XR = 4;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Многочлены Тейлора прижимаются к графику',
      note: 'Сплошная линия — функция, пунктир — её многочлен Тейлора степени n в точке x0. Увеличивай n и смотри, как растёт участок, где они совпадают. Над точкой x отрезок между двумя графиками — ошибка f(x) − Pₙ(x), её значение на табло. Кнопка «n: 1 → 10» прогоняет степени по очереди.',
      w: W, h: H, aria: 'График функции и её многочлена Тейлора степени n в точке x0, точка x и отрезок ошибки между графиками',
    });

    const clipId = 'tp-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: 0, y: 0, width: W, height: H }, clip);
    const plot = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1, opacity: '.6' }, plot);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, plot);
    const ticks = K.s('g', { class: 'small-lbl' }, plot);
    const curve = K.s('path', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 3.2, 'stroke-linejoin': 'round' }, plot);
    const poly = K.s('path', { fill: 'none', stroke: 'var(--fig-c)', 'stroke-width': 2.6, 'stroke-dasharray': '8 5', 'stroke-linejoin': 'round' }, plot);
    const gap = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 3, 'stroke-linecap': 'round' }, plot);
    const vx0 = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.2, 'stroke-dasharray': '3 4' }, plot);
    const pt0 = K.s('circle', { r: 6, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const ptF = K.s('circle', { r: 7, fill: 'var(--fig-b)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const ptP = K.s('circle', { r: 7, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 2 }, plot);
    const l0 = K.label(svg, 'lbl-a', 'x0');
    const lx = K.label(svg, 'lbl-d', 'x');
    for (const t of [l0, lx]) t.setAttribute('font-weight', '700');

    const st = { fi: 0, n: 1, x0: 0, x: 1.5 };
    const show = K.readout(read, { fn: 'f(x) =', pn: 'многочлен:', fx: 'f в точке x:', px: 'Pₙ в точке x:', err: 'ошибка f(x) − Pₙ(x):' });
    const say = K.readout(read, { msg: '' });

    function draw() {
      const Fn = FUNCS[st.fi];
      const [YB, YT] = Fn.y;
      const X = (u) => ((u - XL) / (XR - XL)) * W;
      const Y = (v) => H - ((v - YB) / (YT - YB)) * H;
      const c = Fn.coef(st.x0);
      const P = (u) => { let s = 0, p = 1; for (let k = 0; k <= st.n; k++) { s += c[k] * p; p *= u - st.x0; } return s; };

      grid.textContent = ''; axes.textContent = ''; ticks.textContent = '';
      for (let u = Math.ceil(XL); u <= XR; u++) {
        K.s('line', { x1: X(u), y1: 0, x2: X(u), y2: H }, grid);
        if (u) { const t = K.label(ticks, 'lbl-m', String(u).replace('-', '−')); t.setAttribute('x', X(u) + 3); t.setAttribute('y', Y(0) + 15); t.setAttribute('font-size', '12'); }
      }
      for (let v = Math.ceil(YB); v <= YT; v++) {
        K.s('line', { x1: 0, y1: Y(v), x2: W, y2: Y(v) }, grid);
        if (v && Y(v) < H - 34) { const t = K.label(ticks, 'lbl-m', String(v).replace('-', '−')); t.setAttribute('x', X(0) + 4); t.setAttribute('y', Y(v) - 3); t.setAttribute('font-size', '12'); }
      }
      K.s('line', { x1: 0, y1: Y(0), x2: W, y2: Y(0) }, axes);
      K.s('line', { x1: X(0), y1: 0, x2: X(0), y2: H }, axes);

      const path = (fn) => {
        let d = '', pen = false;
        for (let i = 0; i <= 640; i++) {
          const u = XL + ((XR - XL) * i) / 640;
          const v = fn(u);
          if (!isFinite(v) || v < YB - 20 || v > YT + 20) { pen = false; continue; }
          d += `${pen ? 'L' : 'M'}${X(u).toFixed(1)},${Y(v).toFixed(1)}`;
          pen = true;
        }
        return d;
      };
      curve.setAttribute('d', path(Fn.f));
      poly.setAttribute('d', path(P));

      const clampY = (v) => Math.max(-10, Math.min(H + 10, Y(v)));
      const f0 = Fn.f(st.x0);
      pt0.setAttribute('cx', X(st.x0)); pt0.setAttribute('cy', clampY(f0));
      vx0.setAttribute('x1', X(st.x0)); vx0.setAttribute('x2', X(st.x0)); vx0.setAttribute('y1', 0); vx0.setAttribute('y2', H);
      l0.setAttribute('x', X(st.x0) + 6); l0.setAttribute('y', H - 8);

      const fx = Fn.f(st.x), px = P(st.x);
      const okF = isFinite(fx);
      ptF.setAttribute('visibility', okF ? 'visible' : 'hidden');
      gap.setAttribute('visibility', okF ? 'visible' : 'hidden');
      ptF.setAttribute('cx', X(st.x)); ptF.setAttribute('cy', clampY(okF ? fx : 0));
      ptP.setAttribute('cx', X(st.x)); ptP.setAttribute('cy', clampY(px));
      gap.setAttribute('x1', X(st.x)); gap.setAttribute('x2', X(st.x));
      gap.setAttribute('y1', clampY(okF ? fx : 0)); gap.setAttribute('y2', clampY(px));
      lx.setAttribute('x', X(st.x) + 6); lx.setAttribute('y', 16);

      show({
        fn: Fn.name + `, x0 = ${num(st.x0, 3)}`,
        pn: `P${String(st.n).split('').map((d) => '₀₁₂₃₄₅₆₇₈₉'[d]).join('')}(x) = ${polyText(c, st.n, st.x0)}`,
        fx: okF ? num(fx) : 'не определена',
        px: num(px),
        err: okF ? num(fx - px) : '—',
      });
      let msg = Fn.about;
      if (!okF) msg = 'При x ≤ −1 логарифм не определён, сравнивать не с чем. Сдвинь x.';
      else if (Math.abs(st.x - st.x0) < 0.05) msg = 'x почти совпал с x0: ошибка близка к нулю при любом n. Так и говорит остаток Пеано.';
      else if (st.n === 1) msg = 'P₁ — касательная: совпадают только значение и наклон. Увеличь n.';
      say({ msg });
    }

    let stop = () => {};
    const sn = K.slider(controls, { label: 'степень n', min: 1, max: NMAX, step: 1, value: st.n }, (v) => { stop(); st.n = v; draw(); });
    const s0 = K.slider(controls, { label: 'точка разложения x0', min: -2, max: 2, step: 0.1, value: st.x0, show: (v) => num(v, 3) }, (v) => {
      const [lo, hi] = FUNCS[st.fi].x0;
      st.x0 = Math.max(lo, Math.min(hi, v));
      if (st.x0 !== v) s0.set(st.x0);
      draw();
    });
    const sx = K.slider(controls, { label: 'точка x для ошибки', min: -4, max: 4, step: 0.05, value: st.x, show: (v) => num(v, 3) }, (v) => { st.x = v; draw(); });
    const fbtn = FUNCS.map((Fn, i) => {
      const b = K.button(buttons, Fn.name, () => {
        stop(); st.fi = i;
        const [lo, hi] = Fn.x0;
        st.x0 = Math.max(lo, Math.min(hi, st.x0)); s0.set(st.x0);
        fbtn.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        draw();
      });
      b.setAttribute('aria-pressed', String(i === 0));
      return b;
    });
    K.button(buttons, 'n: 1 → 10', () => {
      stop();
      stop = K.animate(5000, (k) => {
        const n = Math.min(NMAX, 1 + Math.floor(k * NMAX));
        if (n !== st.n) { st.n = n; sn.set(n); draw(); }
      });
    });
    sx.set(st.x);
    K.grab(svg, pt0, [s0]); K.grab(svg, ptF, [sx]); K.grab(svg, ptP, [sx]);
    draw();
  };
})(window);

// Полный дифференциал на карте линий уровня: точка (x0, y0), вектор приращения (Δx, Δy) заданного направления и длины ρ.
// Табло сравнивает Δz и dz = f′x·Δx + f′y·Δy; отношение (Δz − dz)/ρ уходит в ноль при ρ → 0.
// Лупа держит окрестность размера ~ρ во весь экран: линии уровня выпрямляются (поверхность ≈ плоскость).
// Последняя функция √|xy| в нуле не дифференцируема: там отношение не уходит в ноль.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  const FUNCS = [
    { name: 'x² + y²', f: (x, y) => x * x + y * y, d: (x, y) => [2 * x, 2 * y], win: 2.5, maxR: 1,
      pts: [[1, 0.5], [-0.8, 1.2], [1.4, -1]],
      about: 'Линии уровня — окружности. Включи лупу: вблизи точки они почти прямые и идут через равные промежутки.' },
    { name: 'x·y', f: (x, y) => x * y, d: (x, y) => [y, x], win: 2.5, maxR: 1,
      pts: [[1, 1], [1.5, -0.5], [-1, 0.6]],
      about: 'Здесь Δz − dz = Δx·Δy ровно. Это порядка ρ², поэтому отношение к ρ уходит в ноль.' },
    { name: 'sin x · cos y', f: (x, y) => Math.sin(x) * Math.cos(y), d: (x, y) => [Math.cos(x) * Math.cos(y), -Math.sin(x) * Math.sin(y)], win: 3.2, maxR: 1.2,
      pts: [[0.6, 0.4], [1.2, -1], [-0.5, 2]],
      about: 'Покрути направление: при любом угле отношение (Δz − dz)/ρ стремится к нулю.' },
    { name: '√|xy|', f: (x, y) => Math.sqrt(Math.abs(x * y)), d: () => [0, 0], win: 2, maxR: 1, locked: true,
      pts: [[0, 0]],
      about: 'В нуле обе частные равны 0, значит, dz = 0. Но Δz = ρ·√|cos φ · sin φ|, и отношение не уходит в ноль: функция не дифференцируема. Ноль только вдоль осей.' },
  ];

  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function num(v) {
    if (!isFinite(v)) return '—';
    if (Math.abs(v) < 1e-13) return '0';
    const a = Math.abs(v);
    let s;
    if (a >= 1e-3) s = String(Number(v.toPrecision(4)));
    else {
      const e = Math.floor(Math.log10(a));
      s = (v / Math.pow(10, e)).toFixed(2) + '·10' + String(e).split('').map((c) => SUP[c]).join('');
    }
    return s.replace('-', '−').replace('.', ',');
  }

  // «Круглый» шаг уровней: 1, 2 или 5 на степень десяти.
  function niceStep(span) {
    const raw = span / 9;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : 5) * p;
  }

  // Линии уровня методом квадратов: возвращает отрезки [[x1, y1, x2, y2], …] в координатах сетки.
  function contour(V, n, level) {
    const segs = [];
    const lerp = (a, b) => (level - a) / (b - a);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = V[j][i], b = V[j][i + 1], c = V[j + 1][i + 1], d = V[j + 1][i];
        const pts = [];
        if ((a < level) !== (b < level)) pts.push([i + lerp(a, b), j]);
        if ((b < level) !== (c < level)) pts.push([i + 1, j + lerp(b, c)]);
        if ((c < level) !== (d < level)) pts.push([i + 1 - lerp(c, d), j + 1]);
        if ((d < level) !== (a < level)) pts.push([i, j + 1 - lerp(d, a)]);
        if (pts.length >= 2) segs.push([...pts[0], ...pts[1]]);
        if (pts.length === 4) segs.push([...pts[2], ...pts[3]]);
      }
    }
    return segs;
  }

  g.DEMOS['total-differential'] = function (el) {
    const W = 600, H = 400, M = 10, S = 380; // карта: квадрат S×S с отступом M
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Полное приращение Δz и полный дифференциал dz',
      note: 'Стрелка — шаг (Δx, Δy) из точки. Справа столбики: dz (по касательной плоскости), Δz (по поверхности) и их разность. Уменьшай шаг или нажми «ρ → 0»: красный столбик тает быстрее остальных. Щёлкни по карте, чтобы перенести точку.',
      w: W, h: H, aria: 'Карта линий уровня функции двух переменных с подписанными значениями, точка, стрелка приращения и три столбика: dz, Δz и Δz − dz',
    });

    const clipId = 'tdf-clip-' + Math.random().toString(36).slice(2, 8);
    const clip = K.s('clipPath', { id: clipId }, K.s('defs', {}, svg));
    K.s('rect', { x: M, y: M, width: S, height: S }, clip);
    K.s('rect', { x: M, y: M, width: S, height: S, fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1 }, svg);
    const map = K.s('g', { 'clip-path': `url(#${clipId})` }, svg);
    const axes = K.s('g', { stroke: 'var(--fig-soft)', 'stroke-width': 1, 'stroke-dasharray': '3 4' }, map);
    const lines = K.s('g', { fill: 'none', stroke: 'var(--fig-b)', 'stroke-width': 1.3, 'stroke-opacity': 0.75 }, map);
    const own = K.s('path', { fill: 'none', stroke: 'var(--fig-a)', 'stroke-width': 2.6 }, map);
    const tang = K.s('line', { stroke: 'var(--fig-d)', 'stroke-width': 1.8, 'stroke-dasharray': '8 6' }, map);
    const labels = K.s('g', {}, map);
    const vec = K.arrow(map, 'vec-a', 2.8);
    const dot = K.s('circle', { r: 6, fill: 'var(--fig-a)', stroke: 'var(--bg)', 'stroke-width': 2 }, map);
    const end = K.s('circle', { r: 4, fill: 'var(--fig-c)', stroke: 'var(--bg)', 'stroke-width': 1.5 }, map);
    const halo = 'paint-order:stroke;stroke:var(--bg);stroke-width:4px;stroke-linejoin:round;font-size:12px';

    // столбики справа
    const BX = 420, BW = 44, BASE = H / 2, BH = 150;
    K.s('line', { x1: BX - 8, y1: BASE, x2: W - 6, y2: BASE, stroke: 'var(--fig-soft)', 'stroke-width': 1.2 }, svg);
    const bars = [['dz', 'var(--fig-d)'], ['Δz', 'var(--fig-b)'], ['Δz − dz', 'var(--fig-c)']].map(([t, col], i) => {
      const r = K.s('rect', { x: BX + i * (BW + 18), width: BW, fill: col, 'fill-opacity': 0.85 }, svg);
      const lb = K.label(svg, '', t);
      lb.setAttribute('x', BX + i * (BW + 18) + BW / 2); lb.setAttribute('y', H - 14); lb.setAttribute('text-anchor', 'middle');
      lb.setAttribute('style', 'font-size:13px');
      return r;
    });

    const st = { fi: 0, pi: 0, x0: 1, y0: 0.5, phi: 30, s: 85, zoom: false };
    const rhoOf = () => FUNCS[st.fi].maxR * Math.pow(10, -3 * (1 - st.s / 100));

    const show = K.readout(read, {
      fn: 'f(x, y) =', pt: '(x₀, y₀) =', h: '(Δx, Δy) =', rho: 'ρ =', dz: 'dz = f′x·Δx + f′y·Δy =', Dz: 'Δz =', gap: 'Δz − dz =', ratio: '(Δz − dz)/ρ =',
    });
    const say = K.readout(read, { msg: '' });

    let win = null; // текущее окно карты [xa, xb, ya, yb]
    function draw() {
      const Fn = FUNCS[st.fi];
      const rho = rhoOf(), a = (st.phi * Math.PI) / 180;
      const dx = rho * Math.cos(a), dy = rho * Math.sin(a);
      const x0 = st.x0, y0 = st.y0, f0 = Fn.f(x0, y0);
      const [fx, fy] = Fn.d(x0, y0);
      const Dz = Fn.f(x0 + dx, y0 + dy) - f0, dz = fx * dx + fy * dy, gap = Dz - dz;

      const half = st.zoom ? 2.4 * rho : Fn.win;
      const cx = st.zoom ? x0 : 0, cy = st.zoom ? y0 : 0;
      win = [cx - half, cx + half, cy - half, cy + half];
      const X = (u) => M + ((u - win[0]) / (2 * half)) * S;
      const Y = (v) => M + S - ((v - win[2]) / (2 * half)) * S;

      axes.textContent = '';
      if (win[0] < 0 && win[1] > 0) K.s('line', { x1: X(0), y1: M, x2: X(0), y2: M + S }, axes);
      if (win[2] < 0 && win[3] > 0) K.s('line', { x1: M, y1: Y(0), x2: M + S, y2: Y(0) }, axes);

      // сетка значений и линии уровня
      const n = 64, V = [];
      let lo = Infinity, hi = -Infinity;
      for (let j = 0; j <= n; j++) {
        const row = [];
        for (let i = 0; i <= n; i++) {
          const v = Fn.f(win[0] + (2 * half * i) / n, win[3] - (2 * half * j) / n);
          row.push(v); lo = Math.min(lo, v); hi = Math.max(hi, v);
        }
        V.push(row);
      }
      const gx = (i) => M + (i / n) * S, gy = (j) => M + (j / n) * S;
      const toPath = (segs) => segs.map((q) => `M${gx(q[0]).toFixed(1)},${gy(q[1]).toFixed(1)}L${gx(q[2]).toFixed(1)},${gy(q[3]).toFixed(1)}`).join('');
      lines.textContent = ''; labels.textContent = '';
      if (hi - lo > 1e-14) {
        const step = niceStep(hi - lo);
        const levels = [];
        for (let L = Math.ceil(lo / step) * step; L < hi; L += step) levels.push(Number(L.toPrecision(12)));
        levels.forEach((L, k) => {
          const segs = contour(V, n, L);
          if (!segs.length) return;
          K.s('path', { d: toPath(segs) }, lines);
          if (levels.length > 8 && k % 2) return;
          const q = segs[Math.floor(segs.length * 0.3)];
          const t = K.label(labels, 'lbl-b', num(L));
          t.setAttribute('x', ((gx(q[0]) + gx(q[2])) / 2).toFixed(1));
          t.setAttribute('y', ((gy(q[1]) + gy(q[3])) / 2 + 4).toFixed(1));
          t.setAttribute('text-anchor', 'middle');
          t.setAttribute('style', halo);
        });
        own.setAttribute('d', toPath(contour(V, n, f0)));
      } else own.setAttribute('d', '');

      // касательная к линии уровня через точку: там dz = 0
      const gl = Math.hypot(fx, fy);
      if (gl > 1e-9) {
        const tx = -fy / gl, ty = fx / gl, R = 3 * half;
        tang.setAttribute('x1', X(x0 - R * tx)); tang.setAttribute('y1', Y(y0 - R * ty));
        tang.setAttribute('x2', X(x0 + R * tx)); tang.setAttribute('y2', Y(y0 + R * ty));
        tang.setAttribute('visibility', 'visible');
      } else tang.setAttribute('visibility', 'hidden');

      vec.set(X(x0), Y(y0), X(x0 + dx), Y(y0 + dy));
      dot.setAttribute('cx', X(x0)); dot.setAttribute('cy', Y(y0));
      end.setAttribute('cx', X(x0 + dx)); end.setAttribute('cy', Y(y0 + dy));

      // столбики в общем масштабе: видно, что разность много меньше самих приращений
      const top = Math.max(Math.abs(dz), Math.abs(Dz), 1e-300);
      [dz, Dz, gap].forEach((v, i) => {
        const h = (Math.abs(v) / top) * BH;
        bars[i].setAttribute('height', Math.max(h, 0.5).toFixed(2));
        bars[i].setAttribute('y', (v >= 0 ? BASE - h : BASE).toFixed(2));
      });

      show({
        fn: Fn.name, pt: `(${num(x0)}; ${num(y0)})`, h: `(${num(dx)}; ${num(dy)})`, rho: num(rho),
        dz: num(dz), Dz: num(Dz), gap: num(gap), ratio: num(gap / rho),
      });
      let msg = Fn.about;
      if (!Fn.locked && rho < 0.01 && Math.abs(gap) < 1e-12) msg = `Шаг ρ = ${num(rho)}. Здесь Δz − dz = 0 (до машинного округления): при таком направлении шага дифференциал совпадает с приращением точно. Это тоже o(ρ).`;
      else if (!Fn.locked && rho < 0.01) msg = `Шаг ρ = ${num(rho)}. Разность Δz − dz = ${num(gap)} меньше ρ в ${num(Math.abs(rho / gap))} раз: это и есть o(ρ). Поэтому f(x₀ + Δx, y₀ + Δy) ≈ f(x₀, y₀) + dz.`;
      else if (!Fn.locked && gl < 1e-9) msg = 'Здесь обе частные равны нулю и dz = 0: точка стационарная, всё приращение — разность Δz − dz.';
      say({ msg });
    }

    const slA = K.slider(controls, { label: 'направление шага φ', min: 0, max: 359, step: 1, value: st.phi, show: (v) => `${v}°` }, (v) => { st.phi = v; draw(); });
    const slR = K.slider(controls, { label: 'длина шага ρ', min: 0, max: 100, step: 1, value: st.s, show: (v) => num(FUNCS[st.fi].maxR * Math.pow(10, -3 * (1 - v / 100))) }, (v) => { stop(); st.s = v; draw(); });

    let stop = () => {};
    K.button(buttons, 'ρ → 0', () => {
      stop();
      const from = st.s;
      stop = K.animate(3000, (q) => { st.s = from * (1 - q); slR.set(st.s); draw(); });
    });
    const zb = K.button(buttons, 'лупа: выкл', () => {
      st.zoom = !st.zoom; zb.textContent = st.zoom ? 'лупа: вкл' : 'лупа: выкл';
      zb.setAttribute('aria-pressed', String(st.zoom)); draw();
    });
    zb.setAttribute('aria-pressed', 'false');
    function setPoint() { [st.x0, st.y0] = FUNCS[st.fi].pts[st.pi]; }
    K.button(buttons, 'другая функция', () => {
      stop();
      st.fi = (st.fi + 1) % FUNCS.length; st.pi = 0; st.s = 85; setPoint();
      slR.set(st.s); draw();
    });
    K.button(buttons, 'другая точка', () => {
      const P = FUNCS[st.fi].pts;
      st.pi = (st.pi + 1) % P.length; setPoint(); draw();
    });

    svg.addEventListener('click', (ev) => {
      if (held && Math.hypot(ev.clientX - held[0], ev.clientY - held[1]) > 4) return;
      if (FUNCS[st.fi].locked || !win || !svg.getScreenCTM()) return;
      const pt = svg.createSVGPoint();
      pt.x = ev.clientX; pt.y = ev.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      if (p.x < M || p.x > M + S || p.y < M || p.y > M + S) return;
      st.x0 = win[0] + ((p.x - M) / S) * (win[1] - win[0]);
      st.y0 = win[3] - ((p.y - M) / S) * (win[3] - win[2]);
      draw();
    });

    // конец стрелки: направление и длина шага
    K.grab(svg, vec, [slA, slR], { wrap: [true, false] });
    // после перетаскивания браузер шлёт ещё и щелчок, точку на карте он переносить не должен
    let held = null;
    svg.addEventListener('pointerdown', (ev) => { held = svg.classList.contains('is-held') ? [ev.clientX, ev.clientY] : null; });

    setPoint();
    slA.set(st.phi);
    draw();
  };
})(window);

// Сложение векторов по правилу параллелограмма и умножение вектора на число λ.
// Ползунки задают координаты a и b и число λ; табло считает координаты и длины.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R = 8; // сетка от −8 до 8

  g.DEMOS['vec-add'] = function (el) {
    const W = 520, H = 520, S = 30, C = W / 2;
    const X = (x) => C + x * S, Y = (y) => C - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Сумма векторов и умножение на число',
      note: 'Ползунки меняют координаты векторов a и b. Зелёная стрелка — сумма a + b, диагональ параллелограмма. Красная — вектор λa: при λ &lt; 0 она разворачивается в другую сторону.',
      w: W, h: H, aria: 'Векторы a и b на клетчатой плоскости, параллелограмм на них, их сумма и вектор лямбда a',
    });

    // сетка и оси
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -R; k <= R; k++) {
      K.s('line', { x1: X(k), y1: Y(-R), x2: X(k), y2: Y(R) }, grid);
      K.s('line', { x1: X(-R), y1: Y(k), x2: X(R), y2: Y(k) }, grid);
    }
    K.s('line', { x1: X(-R), y1: C, x2: X(R), y2: C, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: C, y1: Y(-R), x2: C, y2: Y(R), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    const lx = K.label(svg, 'lbl-m', 'x'); lx.setAttribute('x', X(R) - 12); lx.setAttribute('y', C - 8);
    const ly = K.label(svg, 'lbl-m', 'y'); ly.setAttribute('x', C + 8); ly.setAttribute('y', Y(R) + 16);

    // параллелограмм: заливка и пунктирные стороны
    const poly = K.s('polygon', { fill: 'var(--fig-d)', 'fill-opacity': '.12', stroke: 'none' }, svg);
    const side1 = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.6, 'stroke-dasharray': '6 5' }, svg);
    const side2 = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.6, 'stroke-dasharray': '6 5' }, svg);

    // λa рисуем толстой полупрозрачной стрелкой под a, чтобы a было видно поверх
    const vl = K.arrow(svg, 'vec-a', 7);
    vl.el.setAttribute('opacity', '.55');
    const vs = K.arrow(svg, 'vec-n', 3.2);
    const va = K.arrow(svg, 'vec-u', 3.2);
    const vb = K.arrow(svg, 'vec-t', 3.2);

    const mk = (cls, text) => {
      const t = K.label(svg, cls, text);
      t.setAttribute('font-weight', '700');
      t.setAttribute('font-style', 'italic');
      t.setAttribute('style', 'paint-order:stroke;stroke:var(--bg);stroke-width:5px;stroke-linejoin:round');
      return t;
    };
    const la = mk('lbl-a', 'a'), lb = mk('lbl-b', 'b'), ls = mk('lbl-d', 'a + b'), ll = mk('lbl-c', 'λa');

    const st = { ax: 3, ay: 1, bx: 1, by: 3, lam: 1.5 };
    const num = (v) => {
      const r = Math.round(v * 100) / 100;
      return Number.isInteger(r) ? String(r).replace('-', '−') : String(r).replace('-', '−').replace('.', ',');
    };
    const len = (x, y) => {
      const n = x * x + y * y;
      const r = Math.sqrt(n);
      return Number.isInteger(r) ? String(r) : `√${num(n)} ≈ ${num(r)}`;
    };
    const show = K.readout(read, { a: 'a =', b: 'b =', s: 'a + b =', l: 'λa =', dir: 'направление λa:' });

    function place(t, x, y) {
      const n = Math.hypot(x, y);
      t.setAttribute('visibility', n < 1e-9 ? 'hidden' : 'visible');
      if (n < 1e-9) return;
      t.setAttribute('x', X(x) + (x / n) * 16 - 6);
      t.setAttribute('y', Y(y) - (y / n) * 16 + 6);
    }

    function draw() {
      const { ax, ay, bx, by, lam } = st;
      const sx = ax + bx, sy = ay + by, lxv = lam * ax, lyv = lam * ay;
      poly.setAttribute('points', `${C},${C} ${X(ax)},${Y(ay)} ${X(sx)},${Y(sy)} ${X(bx)},${Y(by)}`);
      side1.setAttribute('x1', X(ax)); side1.setAttribute('y1', Y(ay)); side1.setAttribute('x2', X(sx)); side1.setAttribute('y2', Y(sy));
      side2.setAttribute('x1', X(bx)); side2.setAttribute('y1', Y(by)); side2.setAttribute('x2', X(sx)); side2.setAttribute('y2', Y(sy));
      vl.set(C, C, X(lxv), Y(lyv));
      vs.set(C, C, X(sx), Y(sy));
      va.set(C, C, X(ax), Y(ay));
      vb.set(C, C, X(bx), Y(by));
      place(la, ax, ay); place(lb, bx, by); place(ls, sx, sy);
      // подпись λa ставим сбоку от стрелки, чтобы не наезжала на подпись a
      const n = Math.hypot(lxv, lyv);
      ll.setAttribute('visibility', n < 1e-9 ? 'hidden' : 'visible');
      if (n > 1e-9) {
        ll.setAttribute('x', X(lxv / 2) - (lyv / n) * 18 - 8);
        ll.setAttribute('y', Y(lyv / 2) - (lxv / n) * 18 + 5);
      }
      const zeroA = ax === 0 && ay === 0;
      show({
        a: `(${num(ax)}; ${num(ay)}), |a| = ${len(ax, ay)}`,
        b: `(${num(bx)}; ${num(by)}), |b| = ${len(bx, by)}`,
        s: `(${num(sx)}; ${num(sy)}), |a + b| = ${len(sx, sy)}`,
        l: `(${num(lxv)}; ${num(lyv)}), |λa| = |λ|·|a| = ${len(lxv, lyv)}`,
        dir: zeroA || lam === 0 ? 'нулевой вектор, направления нет'
          : lam > 0 ? 'λ > 0, λa ↑↑ a' : 'λ < 0, λa ↑↓ a',
      });
    }

    const sl = {};
    const add = (key, text, min, max, step) => {
      sl[key] = K.slider(controls, { label: text, min, max, step, value: st[key], show: num }, (v) => { st[key] = v; draw(); });
    };
    add('ax', 'a<sub>x</sub>', -4, 4, 1);
    add('ay', 'a<sub>y</sub>', -4, 4, 1);
    add('bx', 'b<sub>x</sub>', -4, 4, 1);
    add('by', 'b<sub>y</sub>', -4, 4, 1);
    add('lam', 'λ', -2, 2, 0.5);

    const setAll = (vals) => { Object.assign(st, vals); for (const k of Object.keys(vals)) sl[k].set(vals[k]); draw(); };
    K.button(buttons, 'λ = −1: противоположный вектор', () => setAll({ lam: -1 }));
    K.button(buttons, 'b = −a: сумма равна нулю', () => setAll({ bx: -st.ax, by: -st.ay }));
    K.button(buttons, 'b коллинеарен a', () => {
      // b = 2a или b = −a, смотря что помещается в ползунки
      const fits = Math.abs(2 * st.ax) <= 4 && Math.abs(2 * st.ay) <= 4;
      setAll(fits ? { bx: 2 * st.ax, by: 2 * st.ay } : { bx: -st.ax, by: -st.ay });
    });
    K.grab(svg, va, [sl.ax, sl.ay]); K.grab(svg, vb, [sl.bx, sl.by]); K.grab(svg, vl, [sl.lam]);
    draw();
  };
})(window);

// Разложение вектора x по базису e1, e2 на плоскости: x = α e1 + β e2.
// Ползунки поворачивают и растягивают e1, e2; конец x тянется мышью. Пунктир — параллелограмм разложения.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const R = 6; // сетка от −6 до 6

  g.DEMOS['vec-basis'] = function (el) {
    const W = 480, H = 480, S = 38, C = W / 2;
    const X = (x) => C + x * S, Y = (y) => C - y * S;
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Разложение вектора по базису',
      note: 'Поворачивай и растягивай e₁ и e₂ ползунками, тяни конец вектора x. Пунктир показывает, сколько шагов нужно пройти вдоль e₁ и вдоль e₂, чтобы попасть в конец x. Попробуй поставить e₁ и e₂ на одну прямую.',
      w: W, h: H, aria: 'Два базисных вектора на клетчатой плоскости, вектор x и параллелограмм его разложения',
    });

    // сетка и оси
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -R; k <= R; k++) {
      K.s('line', { x1: X(k), y1: Y(-R), x2: X(k), y2: Y(R) }, grid);
      K.s('line', { x1: X(-R), y1: Y(k), x2: X(R), y2: Y(k) }, grid);
    }
    K.s('line', { x1: X(-R), y1: C, x2: X(R), y2: C, stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);
    K.s('line', { x1: C, y1: Y(-R), x2: C, y2: Y(R), stroke: 'var(--fig-soft)', 'stroke-width': 1.4 }, svg);

    // прямая, на которой лежат e1 и e2, когда они коллинеарны
    const span = K.s('line', { stroke: 'var(--fig-c)', 'stroke-width': 2, 'stroke-dasharray': '2 6', 'stroke-linecap': 'round' }, svg);
    // пунктир параллелограмма
    const dash = (col) => K.s('line', { stroke: col, 'stroke-width': 1.6, 'stroke-dasharray': '6 5' }, svg);
    const d1 = dash('var(--fig-b)'), d2 = dash('var(--fig-a)');
    // компоненты α e1 и β e2
    const ca = K.arrow(svg, 'vec-u', 2.2), cb = K.arrow(svg, 'vec-t', 2.2);
    ca.el.setAttribute('opacity', '.45'); cb.el.setAttribute('opacity', '.45');
    // базис и сам вектор
    const ve1 = K.arrow(svg, 'vec-u', 3.4), ve2 = K.arrow(svg, 'vec-t', 3.4), vx = K.arrow(svg, 'vec-n', 3.2);
    const lab = (cls, text) => { const t = K.label(svg, cls, text); t.setAttribute('font-weight', '700'); t.setAttribute('font-style', 'italic'); return t; };
    const l1 = lab('lbl-a', 'e₁'), l2 = lab('lbl-b', 'e₂'), lx = lab('lbl-d', 'x');
    const la = lab('lbl-a', ''), lb = lab('lbl-b', '');
    const hx = K.s('circle', { r: 13, class: 'det-handle', fill: 'transparent', stroke: 'var(--fig-d)', 'stroke-width': 2.4, tabindex: '0' }, svg);

    const st = { r1: 1.5, t1: 15, r2: 2, t2: 80, x: [4, 3] };
    const vec = (r, t) => [r * Math.cos((t * Math.PI) / 180), r * Math.sin((t * Math.PI) / 180)];
    const f = (v) => K.f(v, 2);
    const show = K.readout(read, { e1: 'e₁ =', e2: 'e₂ =', x: 'x =', det: 'определитель из координат', ab: 'разложение' });

    const place = (t, v, dx, dy) => {
      const n = Math.hypot(v[0], v[1]) || 1;
      t.setAttribute('x', X(v[0]) + (v[0] / n) * 16 - 5 + (dx || 0));
      t.setAttribute('y', Y(v[1]) - (v[1] / n) * 16 + 6 + (dy || 0));
    };

    function draw() {
      const e1 = vec(st.r1, st.t1), e2 = vec(st.r2, st.t2), x = st.x;
      ve1.set(C, C, X(e1[0]), Y(e1[1]));
      ve2.set(C, C, X(e2[0]), Y(e2[1]));
      vx.set(C, C, X(x[0]), Y(x[1]));
      hx.setAttribute('cx', X(x[0])); hx.setAttribute('cy', Y(x[1]));
      hx.setAttribute('aria-label', `Конец вектора x, сейчас (${f(x[0])}; ${f(x[1])}). Стрелки двигают его по сетке`);
      place(l1, e1); place(l2, e2); place(lx, x);

      const D = e1[0] * e2[1] - e1[1] * e2[0];
      const base = {
        e1: `(${f(e1[0])}; ${f(e1[1])})`,
        e2: `(${f(e2[0])}; ${f(e2[1])})`,
        x: `(${f(x[0])}; ${f(x[1])})`,
        det: `${f(e1[0])}·${f(e2[1])} − ${f(e1[1])}·${f(e2[0])} = ${f(D)}`,
      };

      // e1 ∥ e2: определитель ноль (с поправкой на округление синуса и косинуса)
      if (Math.abs(D) < 1e-6 * st.r1 * st.r2) {
        [d1, d2].forEach((l) => l.setAttribute('visibility', 'hidden'));
        ca.hide(); cb.hide(); la.textContent = ''; lb.textContent = '';
        const u = [e1[0] / st.r1, e1[1] / st.r1];
        span.setAttribute('visibility', 'visible');
        span.setAttribute('x1', X(-20 * u[0])); span.setAttribute('y1', Y(-20 * u[1]));
        span.setAttribute('x2', X(20 * u[0])); span.setAttribute('y2', Y(20 * u[1]));
        const onLine = Math.abs(x[0] * u[1] - x[1] * u[0]) < 1e-9;
        show(Object.assign(base, {
          ab: onLine
            ? 'e₁ ∥ e₂, базиса нет. x лежит на той же прямой, и разложений бесконечно много'
            : 'e₁ ∥ e₂: векторы коллинеарны, значит линейно зависимы, базиса нет. Разложить x по ним нельзя',
        }));
        return;
      }
      span.setAttribute('visibility', 'hidden');
      const a = (x[0] * e2[1] - x[1] * e2[0]) / D;
      const b = (e1[0] * x[1] - e1[1] * x[0]) / D;
      const pa = [a * e1[0], a * e1[1]], pb = [b * e2[0], b * e2[1]];
      ca.set(C, C, X(pa[0]), Y(pa[1]));
      cb.set(C, C, X(pb[0]), Y(pb[1]));
      [[d1, pa], [d2, pb]].forEach(([l, p]) => {
        l.setAttribute('visibility', 'visible');
        l.setAttribute('x1', X(p[0])); l.setAttribute('y1', Y(p[1]));
        l.setAttribute('x2', X(x[0])); l.setAttribute('y2', Y(x[1]));
      });
      la.textContent = `${f(a)}·e₁`; lb.textContent = `${f(b)}·e₂`;
      // подпись у угла параллелограмма, снаружи от него: по направлению от конца x к углу
      const corner = (t, p) => {
        const dx = p[0] - x[0], dy = p[1] - x[1], n = Math.hypot(dx, dy) || 1;
        const px = X(p[0]) + (dx / n) * 22, py = Y(p[1]) - (dy / n) * 22;
        t.setAttribute('x', px); t.setAttribute('y', py + 5);
        t.setAttribute('text-anchor', dx < -0.2 * n ? 'end' : dx > 0.2 * n ? 'start' : 'middle');
      };
      corner(la, pa); corner(lb, pb);
      la.setAttribute('visibility', Math.abs(a) > 0.15 ? 'visible' : 'hidden');
      lb.setAttribute('visibility', Math.abs(b) > 0.15 ? 'visible' : 'hidden');
      show(Object.assign(base, { ab: `x = ${f(a)}·e₁ + ${f(b)}·e₂, то есть α = ${f(a)}, β = ${f(b)}` }));
    }

    const deg = (v) => `${v}°`;
    const len = (v) => K.f(v, 2);
    const sl = {
      r1: K.slider(controls, { label: 'длина e₁', min: 0.5, max: 3, step: 0.25, value: st.r1, show: len }, (v) => { st.r1 = v; draw(); }),
      t1: K.slider(controls, { label: 'угол e₁', min: -180, max: 180, step: 5, value: st.t1, show: deg }, (v) => { st.t1 = v; draw(); }),
      r2: K.slider(controls, { label: 'длина e₂', min: 0.5, max: 3, step: 0.25, value: st.r2, show: len }, (v) => { st.r2 = v; draw(); }),
      t2: K.slider(controls, { label: 'угол e₂', min: -180, max: 180, step: 5, value: st.t2, show: deg }, (v) => { st.t2 = v; draw(); }),
    };
    const setAll = (vals) => { Object.assign(st, vals); for (const k of Object.keys(sl)) sl[k].set(st[k]); draw(); };

    // перетаскивание конца x по сетке с шагом 0,5
    const clamp = (v) => Math.max(-R, Math.min(R, v));
    const snap = (v) => Math.round(v * 2) / 2;
    hx.addEventListener('pointerdown', (e) => {
      hx.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const pt = svg.createSVGPoint();
        pt.x = ev.clientX; pt.y = ev.clientY;
        const q = pt.matrixTransform(svg.getScreenCTM().inverse());
        const v = [clamp(snap((q.x - C) / S)), clamp(snap((C - q.y) / S))];
        if (v[0] !== st.x[0] || v[1] !== st.x[1]) { st.x = v; draw(); }
      };
      const up = () => { hx.removeEventListener('pointermove', move); hx.removeEventListener('pointerup', up); hx.removeEventListener('pointercancel', up); };
      hx.addEventListener('pointermove', move);
      hx.addEventListener('pointerup', up);
      hx.addEventListener('pointercancel', up);
      e.preventDefault();
    });
    hx.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, 0.5], ArrowDown: [0, -0.5] }[e.key];
      if (!step) return;
      st.x = [clamp(st.x[0] + step[0]), clamp(st.x[1] + step[1])];
      draw();
      e.preventDefault();
    });

    const say = K.readout(read, { msg: '' });
    K.button(buttons, 'Декартов базис i, j', () => {
      setAll({ r1: 1, t1: 0, r2: 1, t2: 90 });
      say({ msg: 'e₁ = i, e₂ = j: коэффициенты разложения совпали с обычными координатами x.' });
    });
    K.button(buttons, 'Сделать e₂ ∥ e₁', () => {
      setAll({ t2: st.t1 + (st.t1 > 0 ? -180 : 180) });
      say({ msg: 'e₂ направлен против e₁ и лежит с ним на одной прямой. Определитель 0, система зависима.' });
    });
    K.button(buttons, 'Вернуть пример', () => {
      st.x = [4, 3];
      setAll({ r1: 1.5, t1: 15, r2: 2, t2: 80 });
      say({ msg: 'Косоугольный базис: e₁ и e₂ не перпендикулярны и разной длины, а разложение всё равно одно.' });
    });
    draw();
  };
})(window);

// Векторное произведение на картинке: a и b лежат в горизонтальной плоскости,
// [a, b] торчит вверх или вниз, его длина равна площади параллелограмма.
// Плоскость нарисована в косоугольной проекции: ось y уходит вглубь под 30°.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const ZS = 0.35; // стрелку [a, b] рисуем в масштабе 0,35, чтобы она помещалась

  g.DEMOS['vec-cross'] = function (el) {
    const W = 520, H = 440, S = 52, CX = 250, CY = 225;
    const cy = Math.cos(Math.PI / 6) * 0.6, sy = Math.sin(Math.PI / 6) * 0.6;
    // точка (x, y, z) → экран
    const P = (x, y, z) => [CX + S * (x + y * cy), CY - S * (y * sy + z)];
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Векторное произведение: площадь и правая рука',
      note: 'Меняй угол от a к b. Закрашенный параллелограмм — площадь, она же длина [a, b]. Отрицательный угол означает поворот по часовой стрелке: стрелка уходит вниз. Кнопка меняет множители местами.',
      w: W, h: H, aria: 'Параллелограмм на векторах a и b в плоскости и перпендикулярный ему вектор их векторного произведения',
    });

    // сетка плоскости xOy
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -3; k <= 3; k++) {
      const [x1, y1] = P(k, -3, 0), [x2, y2] = P(k, 3, 0);
      K.s('line', { x1, y1, x2, y2 }, grid);
      const [u1, v1] = P(-3, k, 0), [u2, v2] = P(3.5, k, 0);
      K.s('line', { x1: u1, y1: v1, x2: u2, y2: v2 }, grid);
    }
    const par = K.s('polygon', { 'stroke-width': 1.4, 'fill-opacity': '.25' }, svg);
    const down = K.arrow(svg, 'vec-n', 3); // стрелка вниз рисуется под плоскостью
    const va = K.arrow(svg, 'vec-u', 3), vb = K.arrow(svg, 'vec-t', 3);
    const up = K.arrow(svg, 'vec-n', 3);
    const la = K.label(svg, 'lbl-a', 'a'), lb = K.label(svg, 'lbl-b', 'b'), lc = K.label(svg, 'lbl-d', '[a, b]');

    const st = { la: 2.5, lb: 2, phi: 60, swap: false };
    const show = K.readout(read, { phi: 'угол от a к b:', s: 'S = |a|·|b|·|sin φ| =', dir: '[a, b] смотрит' });

    function draw() {
      const r = (st.phi * Math.PI) / 180;
      let A = [st.la, 0], B = [st.lb * Math.cos(r), st.lb * Math.sin(r)];
      if (st.swap) [A, B] = [B, A];
      // z-компонента [A, B] для векторов в плоскости
      const z = A[0] * B[1] - A[1] * B[0];
      const O = P(0, 0, 0), pa = P(A[0], A[1], 0), pb = P(B[0], B[1], 0), pab = P(A[0] + B[0], A[1] + B[1], 0);
      par.setAttribute('points', [O, pa, pab, pb].map((q) => q.join(',')).join(' '));
      const col = Math.abs(z) < 1e-9 ? 'var(--fig-soft)' : 'var(--fig-d)';
      par.setAttribute('fill', col); par.setAttribute('stroke', col);
      va.set(O[0], O[1], pa[0], pa[1]);
      vb.set(O[0], O[1], pb[0], pb[1]);
      const tip = P(0, 0, z * ZS);
      if (z >= 0) { up.set(O[0], O[1], tip[0], tip[1]); down.hide(); } else { down.set(O[0], O[1], tip[0], tip[1]); up.hide(); }
      la.setAttribute('x', pa[0] + 8); la.setAttribute('y', pa[1] + 18);
      lb.setAttribute('x', pb[0] + 8); lb.setAttribute('y', pb[1] - 6);
      lc.setAttribute('x', tip[0] + 10); lc.setAttribute('y', tip[1] + (z >= 0 ? 4 : 14));
      lc.setAttribute('visibility', Math.abs(z) < 1e-9 ? 'hidden' : 'visible');
      la.textContent = st.swap ? 'b' : 'a'; lb.textContent = st.swap ? 'a' : 'b';
      lc.textContent = st.swap ? '[b, a]' : '[a, b]';
      // подписи: A — первый множитель
      la.setAttribute('class', st.swap ? 'lbl-b' : 'lbl-a'); lb.setAttribute('class', st.swap ? 'lbl-a' : 'lbl-b');
      show({
        phi: `${st.phi}°${st.swap ? ' (множители переставлены)' : ''}`,
        s: K.f(Math.abs(z)),
        dir: Math.abs(z) < 1e-9 ? 'никуда: векторы коллинеарны, произведение нулевое'
          : z > 0 ? 'вверх, тройка правая' : 'вниз: поворот от первого множителя ко второму идёт по часовой',
      });
    }

    const slPhi = K.slider(controls, { label: 'угол φ от a к b', min: -180, max: 180, step: 5, value: st.phi, show: (v) => `${v}°` }, (v) => { st.phi = v; draw(); });
    const slA = K.slider(controls, { label: '|a|', min: 0.5, max: 3, step: 0.5, value: st.la, show: (v) => K.f(v, 1) }, (v) => { st.la = v; draw(); });
    const slB = K.slider(controls, { label: '|b|', min: 0.5, max: 3, step: 0.5, value: st.lb, show: (v) => K.f(v, 1) }, (v) => { st.lb = v; draw(); });
    K.button(buttons, 'Поменять a и b местами', () => { st.swap = !st.swap; draw(); });
    // после перестановки стрелками управляют другие ползунки, поэтому даём все три: лишние ничего не сдвинут
    for (const v of [va, vb]) K.grab(svg, v, [slPhi, slA, slB], { wrap: [true] });
    draw();
  };
})(window);

// Скалярное произведение на картинке: два вектора, угол между ними и проекция a на b.
// Знак произведения виден по цвету проекции: по ходу b — плюс, против — минус, точка — ноль.
(function (g) {
  'use strict';
  const K = g.DemoKit;

  g.DEMOS['vec-dot'] = function (el) {
    const W = 520, H = 400, S = 42, CX = 260, CY = 230;
    const X = (x) => CX + x * S, Y = (y) => CY - y * S;
    const { svg, controls, read } = K.frame(el, {
      title: 'Проекция и знак скалярного произведения',
      note: 'Поворачивай вектор a ползунком угла. Синий отрезок на прямой b — проекция a. Заметь, когда она пропадает и когда смотрит назад.',
      w: W, h: H, aria: 'Два вектора из одной точки, угол между ними и проекция одного на прямую другого',
    });

    // прямая, по которой лежит b
    K.s('line', { x1: 10, y1: CY, x2: W - 10, y2: CY, stroke: 'var(--line)', 'stroke-width': 1.4, 'stroke-dasharray': '6 5' }, svg);
    const arc = K.s('path', { fill: 'none', stroke: 'var(--fig-soft)', 'stroke-width': 1.6 }, svg);
    const drop = K.s('line', { stroke: 'var(--fig-soft)', 'stroke-width': 1.4, 'stroke-dasharray': '4 4' }, svg);
    const proj = K.s('line', { 'stroke-width': 7, 'stroke-linecap': 'round', opacity: '.55' }, svg);
    const vb = K.arrow(svg, 'vec-t', 3), va = K.arrow(svg, 'vec-u', 3);
    const la = K.label(svg, 'lbl-a', 'a'), lb = K.label(svg, 'lbl-b', 'b'), lphi = K.label(svg, 'lbl-m', 'φ');

    const st = { la: 4, lb: 3, phi: 50 };
    const show = K.readout(read, { phi: 'угол φ =', cos: 'cos φ =', pr: 'Пр_b a = |a|·cos φ =', dot: '(a, b) = |b|·Пр_b a =' });
    const say = K.readout(read, { msg: '' });

    function draw() {
      const r = (st.phi * Math.PI) / 180, c = Math.cos(r);
      const ax = st.la * c, ay = st.la * Math.sin(r);
      vb.set(X(0), Y(0), X(st.lb), Y(0));
      va.set(X(0), Y(0), X(ax), Y(ay));
      la.setAttribute('x', X(ax) + 8); la.setAttribute('y', Y(ay) - 6);
      lb.setAttribute('x', X(st.lb) + 6); lb.setAttribute('y', Y(0) + 22);
      // дуга угла
      const R = 0.9 * S;
      arc.setAttribute('d', `M ${CX + R} ${CY} A ${R} ${R} 0 0 0 ${CX + R * c} ${CY - R * Math.sin(r)}`);
      lphi.setAttribute('x', CX + 1.25 * S * Math.cos(r / 2) - 4); lphi.setAttribute('y', CY - 1.25 * S * Math.sin(r / 2) + 5);
      // перпендикуляр и проекция
      drop.setAttribute('x1', X(ax)); drop.setAttribute('y1', Y(ay)); drop.setAttribute('x2', X(ax)); drop.setAttribute('y2', Y(0));
      const pr = st.la * c, dot = st.lb * pr;
      const col = Math.abs(pr) < 1e-6 ? 'var(--fig-soft)' : pr > 0 ? 'var(--fig-a)' : 'var(--fig-c)';
      proj.setAttribute('x1', X(0)); proj.setAttribute('y1', Y(0)); proj.setAttribute('x2', X(pr)); proj.setAttribute('y2', Y(0));
      proj.setAttribute('stroke', col);
      show({ phi: `${st.phi}°`, cos: K.f(c), pr: K.f(pr), dot: K.f(dot) });
      say({ msg: st.phi === 0 ? 'Векторы сонаправлены: проекция равна |a|, произведение наибольшее, |a|·|b|.'
        : st.phi === 180 ? 'Векторы противоположно направлены: проекция равна −|a|, произведение наименьшее, −|a|·|b|.'
        : Math.abs(dot) < 1e-6 ? 'Угол прямой: проекция сжалась в точку, (a, b) = 0, векторы ортогональны.'
        : dot > 0 ? 'Угол острый: проекция идёт по ходу b, произведение положительное.'
          : 'Угол тупой: проекция смотрит назад, произведение отрицательное.' });
    }

    const slPhi = K.slider(controls, { label: 'угол φ', min: 0, max: 180, step: 5, value: st.phi, show: (v) => `${v}°` }, (v) => { st.phi = v; draw(); });
    const slA = K.slider(controls, { label: '|a|', min: 1, max: 5, step: 0.5, value: st.la, show: (v) => K.f(v, 1) }, (v) => { st.la = v; draw(); });
    const slB = K.slider(controls, { label: '|b|', min: 1, max: 5, step: 0.5, value: st.lb, show: (v) => K.f(v, 1) }, (v) => { st.lb = v; draw(); });
    K.grab(svg, va, [slPhi, slA]); K.grab(svg, vb, [slB]);
    draw();
  };
})(window);

// Смешанное произведение как объём параллелепипеда со знаком.
// a и b лежат в горизонтальной плоскости (дно), c поднимается над ней или уходит вниз.
// Проекция та же, что в vec-cross: ось y уходит вглубь под 30°.
(function (g) {
  'use strict';
  const K = g.DemoKit;
  const A = [3, 0, 0], B = [1, 2, 0]; // [A, B] = (0, 0, 6), площадь дна 6
  const NS = 0.3; // стрелку [a, b] рисуем в масштабе 0,3

  g.DEMOS['vec-triple'] = function (el) {
    const W = 540, H = 440, S = 48, CX = 150, CY = 235;
    const cy = Math.cos(Math.PI / 6) * 0.6, sy = Math.sin(Math.PI / 6) * 0.6;
    const P = (v) => [CX + S * (v[0] + v[1] * cy), CY - S * (v[1] * sy + v[2])];
    const add = (...vs) => vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
    const { svg, controls, buttons, read } = K.frame(el, {
      title: 'Смешанное произведение — объём со знаком',
      note: 'Векторы a и b лежат на дне, c поднимается над ним. Ползунок «высота» двигает конец c вверх и вниз, «наклон» сдвигает его вбок. Объём зависит только от высоты. Когда c ложится на дно, объём 0.',
      w: W, h: H, aria: 'Параллелепипед на векторах a, b, c, вектор [a, b] перпендикулярно дну и высота h',
    });

    // сетка плоскости дна
    const grid = K.s('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    for (let k = -1; k <= 5; k++) {
      const [x1, y1] = P([k, -1, 0]), [x2, y2] = P([k, 3, 0]);
      K.s('line', { x1, y1, x2, y2 }, grid);
    }
    for (let k = -1; k <= 3; k++) {
      const [x1, y1] = P([-1, k, 0]), [x2, y2] = P([5, k, 0]);
      K.s('line', { x1, y1, x2, y2 }, grid);
    }
    const faces = [0, 1, 2, 3, 4, 5].map(() => K.s('polygon', { 'stroke-width': 1.2, 'stroke-linejoin': 'round' }, svg));
    const hLine = K.s('line', { 'stroke-width': 2, 'stroke-dasharray': '5 4', stroke: 'var(--fig-ink)' }, svg);
    const vn = K.arrow(svg, 'vec-n', 3);
    const va = K.arrow(svg, 'vec-u', 3), vb = K.arrow(svg, 'vec-t', 3), vc = K.arrow(svg, 'vec-a', 3);
    const la = K.label(svg, 'lbl-a', 'a'), lb = K.label(svg, 'lbl-b', 'b'), lc = K.label(svg, 'lbl-c', 'c');
    const ln = K.label(svg, 'lbl-d', '[a, b]'), lh = K.label(svg, '', 'h');
    [la, lb, lc, lh].forEach((t) => { t.setAttribute('font-weight', '700'); t.setAttribute('font-style', 'italic'); });

    const st = { h: 2, t: 1, swap: false };
    let stopAnim = () => {};
    const f = (x) => K.f(x, Number.isInteger(x) ? 0 : 2);
    const show = K.readout(read, { s: 'S = |[a, b]| =', h: 'Пр c на [a, b] =', v: '(a, b, c) = |[a, b]|·Пр =', vol: 'объём V = |(a, b, c)| =', kind: 'тройка:' });

    const place = (t, v, dx, dy) => { const [x, y] = P(v); t.setAttribute('x', x + dx); t.setAttribute('y', y + dy); };

    function draw() {
      const a = st.swap ? B : A, b = st.swap ? A : B;
      const c = [st.t, 1, st.h];
      const sign = st.swap ? -1 : 1; // [b, a] = −[a, b] смотрит вниз
      const V = sign * 6 * st.h;
      const proj = sign * st.h;
      const O = [0, 0, 0];
      const quad = (p, q, r, s) => [p, q, r, s].map((v) => P(v).join(',')).join(' ');
      const ab = add(a, b), ac = add(a, c), bc = add(b, c), abc = add(a, b, c);
      const polys = [
        [O, a, ab, b], [c, ac, abc, bc], [O, a, ac, c], [b, ab, abc, bc], [O, b, bc, c], [a, ab, abc, ac],
      ];
      const zero = Math.abs(V) < 1e-9;
      const col = zero ? 'var(--fig-soft)' : V > 0 ? 'var(--fig-d)' : 'var(--fig-c)';
      faces.forEach((fc, i) => {
        fc.setAttribute('points', quad(...polys[i]));
        fc.setAttribute('fill', i === 0 ? 'var(--fig-soft)' : col);
        fc.setAttribute('fill-opacity', i === 0 ? '.25' : zero ? '0' : '.12');
        fc.setAttribute('stroke', i === 0 ? 'var(--fig-soft)' : col);
      });
      // [a, b] из центра дна
      const mid = [2, 1, 0], tip = [2, 1, sign * 6 * NS];
      vn.set(...P(mid), ...P(tip));
      place(ln, tip, 8, sign > 0 ? -4 : 16);
      va.set(...P(O), ...P(a)); vb.set(...P(O), ...P(b)); vc.set(...P(O), ...P(c));
      place(la, a, 6, 18); place(lb, b, 6, -6); place(lc, c, -16, st.h >= 0 ? -6 : 18);
      // высота: от конца c до дна
      const foot = [c[0], c[1], 0];
      const [x1, y1] = P(c), [x2, y2] = P(foot);
      hLine.setAttribute('x1', x1); hLine.setAttribute('y1', y1); hLine.setAttribute('x2', x2); hLine.setAttribute('y2', y2);
      hLine.setAttribute('visibility', zero ? 'hidden' : 'visible');
      lh.setAttribute('visibility', zero ? 'hidden' : 'visible');
      place(lh, [c[0], c[1], c[2] / 2], 8, 5);
      la.textContent = 'a'; lb.textContent = 'b';
      show({
        s: '6',
        h: f(proj),
        v: `${f(6)}·${proj < 0 ? `(${f(proj)})` : f(proj)} = ${f(V)}`,
        vol: f(Math.abs(V)),
        kind: zero ? 'компланарны, объём 0' : V > 0 ? 'правая, знак «+»' : 'левая, знак «−»',
      });
    }

    const sh = K.slider(controls, { label: 'высота конца c над дном', min: -3, max: 3, step: 0.25, value: st.h, show: f }, (v) => { stopAnim(); st.h = v; draw(); });
    const stt = K.slider(controls, { label: 'наклон c вбок', min: -2, max: 2, step: 0.5, value: st.t, show: f }, (v) => { stopAnim(); st.t = v; draw(); });
    const say = K.readout(read, { msg: '' });

    function moveH(target, msg) {
      stopAnim();
      const from = st.h;
      stopAnim = K.animate(600, (k) => { st.h = from + (target - from) * k; draw(); }, () => { st.h = target; sh.set(target); draw(); say({ msg }); });
    }
    K.button(buttons, 'Положить c на дно', () => moveH(0, 'c лёг в плоскость a, b: коробка сплющилась, (a, b, c) = 0, векторы компланарны.'));
    K.button(buttons, 'Перевернуть c через дно', () => moveH(-st.h || -2, 'c перешёл на другую сторону дна: тройка сменила ориентацию, знак произведения сменился.'));
    K.button(buttons, 'Поменять a и b', () => {
      stopAnim(); st.swap = !st.swap; draw();
      say({ msg: '[b, a] = −[a, b] смотрит в другую сторону. Объём тот же, знак сменился: перестановка двух векторов.' });
    });
    K.button(buttons, 'Наклонить c', () => {
      stopAnim(); st.t = st.t >= 2 ? -2 : st.t + 1; stt.set(st.t); draw();
      say({ msg: 'Конец c сдвинулся параллельно дну. Высота та же, объём не изменился.' });
    });
    K.grab(svg, vc, [sh, stt]);
    draw();
  };
})(window);
