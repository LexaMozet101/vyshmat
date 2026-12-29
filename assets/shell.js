/* Общее для всех страниц, и для главной тоже: поиск, очередь повторения, работа без интернета. */
(function (g) {
  'use strict';
  const doc = document, Shell = (g.Shell = {});
  const el = (tag, props, ...kids) => { const e = Object.assign(doc.createElement(tag), props); e.append(...kids); return e; };
  Shell.plural = (n, a, b, c) => { const m = n % 100, d = n % 10; return m > 10 && m < 20 ? c : d === 1 ? a : d > 1 && d < 5 ? b : c; };

  // ---------- движение ----------
  // По умолчанию слушаем систему: у кого анимации выключены, тому показываем спокойный вид и кнопку «Включить движение».
  const root = doc.documentElement, listeners = [], MOTION = 'dive.motion';
  Shell.moving = () => root.classList.contains('moving');
  Shell.onMotion = (fn) => listeners.push(fn);
  Shell.setMotion = (on) => {
    root.classList.toggle('moving', on);
    try { localStorage.setItem(MOTION, on ? 'on' : 'off'); } catch (e) { /* без сохранения */ }
    label(); listeners.forEach((fn) => fn(on));
  };
  const label = () => doc.querySelectorAll('[data-motion]').forEach((b) => { b.textContent = Shell.moving() ? 'Остановить движение' : 'Включить движение'; });
  doc.addEventListener('click', (ev) => { if (ev.target.closest('[data-motion]')) Shell.setMotion(!Shell.moving()); });
  doc.addEventListener('DOMContentLoaded', () => { label(); if (g.Glow) g.Glow.start(); });

  // ---------- без интернета и значок на экране ----------
  // Работает только на сайте в интернете: у файла, открытого с диска, браузер такого не разрешает.
  function offline() {
    const line = doc.querySelector('[data-offline]'), web = location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    if (!line || !web || !navigator.serviceWorker) return;
    doc.head.append(el('link', { rel: 'manifest', href: 'manifest.webmanifest' }));
    const text = el('span'), add = el('button', { type: 'button', hidden: true, textContent: 'Поставить значок на экран' }); line.append(text, ' ', add); line.hidden = false;
    const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, apple = /iPhone|iPad/.test(navigator.userAgent);
    const ready = () => { text.textContent = 'Сайт сохранён и открывается без интернета.' + (apple && !installed ? ' Чтобы поставить значок: «Поделиться», потом «На экран „Домой“».' : ''); };
    navigator.serviceWorker.addEventListener('message', ({ data }) => {
      if (data.saved) text.textContent = `Сохраняю сайт для работы без интернета: ${Math.round(data.saved / data.all * 100)} %.`;
      else if (data.ready) ready(); else if (data.failed) text.textContent = 'Сайт сохранился не полностью, продолжу в следующий раз.';
    });
    const save = () => navigator.serviceWorker.ready.then((r) => r.active.postMessage('save')), thrifty = () => !!(navigator.connection && navigator.connection.saveData);
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!thrifty()) save(); });   // пришла новая версия сайта: докачать изменённые темы
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(() => {
      if (!thrifty()) return save();
      const go = el('button', { type: 'button', textContent: 'Сохранить сайт для работы без интернета (около 6 МБ)', onclick: () => { go.remove(); save(); } }); line.prepend(go); return null;
    }).catch(() => { line.hidden = true; });
    addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); add.hidden = false; add.onclick = () => { add.hidden = true; ev.prompt(); }; });
  }
  addEventListener('load', offline);

  // Какие вопросы пора повторить. Без карточки ждут: «не знаю», «повторить» и «знаю», которому уже два дня.
  Shell.due = (state, today) => {
    const cards = state.cards || {}, out = [], rank = { no: 0, repeat: 1, know: 2 };
    for (const [n, e] of Object.entries(state.exam || {})) {
      const c = cards[n], fresh = !c || e.at > c.at;
      if (c && c.due <= today ? true : fresh && (e.s !== 'know' || (!c && Date.now() - e.at > 2 * 864e5))) out.push([+n, rank[e.s], c ? c.due : '']);
    }
    for (const [n, c] of Object.entries(cards)) if (!(state.exam || {})[n] && c.due <= today) out.push([+n, 1, c.due]);
    return out.sort((a, b) => a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : a[0] - b[0])).map((x) => x[0]);
  };

  // ---------- поиск ----------
  const KIND = { t: 'Тема', q: 'Вопрос', h: 'Разбор', f: 'Формула', p: 'Задача' }, WEIGHT = { t: 6, q: 4, h: 3, f: 2, p: 0 };
  const PLACES = [['index.html#plan', 'План по дням'], ['povtor.html', 'Повторение за 5 минут'], ['bilety.html', 'Билеты: все 58 вопросов'], ['trenazher.html', 'Тренажёр билета'], ['formuly.html', 'Все формулы'], ['design.html', 'Оформление']];
  const MAX = 14, LAT = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`", RUS = 'йцукенгшщзхъфывапролджэячсмитьбюё';
  const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9′]+/g, ' ').trim();
  const stem = (w) => (w.length > 5 ? w.slice(0, -2) : w.length === 5 ? w.slice(0, -1) : w);       // «Лопиталь» найдёт «Лопиталя»
  let index = null;

  function rate(item, words) {
    let sum = WEIGHT[item.k];
    for (const w of words) {
      const s = stem(w), at = (list) => list.reduce((best, x) => Math.max(best, x === w ? 3 : x.startsWith(s) ? 2 : 0), 0);
      const hit = Math.max(at(item.nt) * 6, at(item.ns) * 2.5, at(item.nd)) + (item.n && String(item.n) === w ? 40 : 0);
      if (!hit) return 0;
      sum += hit;
    }
    return sum - Math.min(4, item.nt.length / 6);
  }
  function find(text) {
    const words = norm(text).split(' ').filter(Boolean); if (!words.length) return [];
    return index.map((item) => [rate(item, words), item]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, MAX).map((x) => x[1]);
  }
  Shell.find = (text) => { const list = find(text); return list.length ? list : find([...text.toLowerCase()].map((c) => RUS[LAT.indexOf(c)] || c).join('')); };   // забыл переключить раскладку

  let dlg = null, input, list, say;
  function load() {
    if (index) return Promise.resolve();
    return new Promise((ok, bad) => {
      const s = el('script', { src: 'assets/search-index.js', onload: () => { index = g.SEARCH.map((x) => ({ ...x, nt: norm(x.t).split(' '), ns: norm(x.s || '').split(' '), nd: norm(x.d || '').split(' ') })); ok(); }, onerror: () => { s.remove(); bad(); } });
      doc.head.append(s);
    });
  }
  function row(href, title, kind, about, tex) {
    const a = el('a', { href }, el('b', { textContent: title }));
    if (tex && g.katex) { const f = el('span', { className: 'sr-tex' }); try { g.katex.render(tex, f, { throwOnError: true }); a.append(f); } catch (e) { /* покажем только слова */ } }
    if (kind) a.append(el('small', { textContent: about && about.replace(/\.$/, '') !== title ? `${kind}. ${about}` : kind }));
    return el('li', {}, a);
  }
  function render() {
    const text = input.value.trim(); list.textContent = '';
    if (!text) { say.textContent = 'Куда перейти'; PLACES.forEach(([href, t]) => list.append(row(href, t))); return; }
    if (!index) { say.textContent = 'Загружаю список…'; return; }
    const found = Shell.find(text);
    say.textContent = found.length ? '' : 'Ничего не нашлось. Попробуй одно слово: «ранг», «градиент», «Лопиталь».';
    found.forEach((x) => list.append(row(x.u, x.t, x.n ? `${KIND[x.k]} ${x.n}` : KIND[x.k], x.d, x.x)));
  }
  function build() {
    input = el('input', { type: 'search', placeholder: 'Тема, формула или номер вопроса', autocomplete: 'off', spellcheck: false, enterKeyHint: 'go' }); input.setAttribute('aria-label', 'Поиск по сайту');
    list = el('ul'); say = el('p', { className: 'sr-say' }); say.setAttribute('role', 'status');
    dlg = el('dialog', { className: 'search' }, el('div', { className: 'sr-in' }, input, el('button', { type: 'button', textContent: 'Закрыть', onclick: () => dlg.close() })), say, list); dlg.setAttribute('aria-label', 'Поиск');
    input.addEventListener('input', render);
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('a')) dlg.close(); });
    dlg.addEventListener('keydown', (ev) => {
      const links = [...list.querySelectorAll('a')], i = links.indexOf(doc.activeElement);
      if (ev.key === 'Enter' && doc.activeElement === input && input.value.trim() && links[0]) { ev.preventDefault(); links[0].click(); }
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      ev.preventDefault(); const to = ev.key === 'ArrowDown' ? i + 1 : i - 1; (to < 0 ? input : links[Math.min(to, links.length - 1)] || input).focus();
    });
    doc.body.append(dlg);
  }
  Shell.search = () => {
    if (!dlg) build(); if (dlg.open) return;
    input.value = ''; render(); dlg.showModal(); input.focus();
    load().then(render, () => { say.textContent = 'Список для поиска не загрузился. Обнови страницу.'; });
  };
  doc.addEventListener('click', (ev) => { if (ev.target.closest('[data-search]')) Shell.search(); });
  doc.addEventListener('keydown', (ev) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(doc.activeElement.tagName);
    if ((ev.code === 'KeyK' && (ev.ctrlKey || ev.metaKey)) || (ev.key === '/' && !typing)) { ev.preventDefault(); Shell.search(); }
  });
})(window);
