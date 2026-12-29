/* Финал: когда все 58 вопросов отмечены «знаю», медуза загорается целиком и по экрану идёт волна света.
   И картинка для чата: медуза с твоими огнями в файле PNG. */
(function (g) {
  'use strict';
  const doc = document, Finale = (g.Finale = {}), KEY = 'dive.done', ALL = 58, { sin, cos, min, max, PI } = Math;
  const el = (tag, props, ...kids) => { const e = Object.assign(doc.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const SITE = 'lexamozet101.github.io/vyshmat';

  // Огни по разделам берём из сохранённых отметок: файл общий для главной и остальных страниц.
  // На главной COURSE — список разделов с темами, на остальных — объект с вопросами.
  function lights() {
    let exam = {}; try { exam = (JSON.parse(read('vyshmat.progress') || '{}') || {}).exam || {}; } catch (e) { /* отметок нет */ }
    const C = g.COURSE, know = (q) => !!exam[q] && exam[q].s === 'know';
    return Array.isArray(C) ? C.map((s) => s.topics.flatMap((t) => t.qs).map(know)) : C.sections.map((s) => Object.keys(C.questions).filter((n) => C.questions[n].section === s.id).map(know));
  }
  const count = (list) => list.flat().filter(Boolean).length;
  const firstLit = (list, n) => { let k = 0; return list.map((s) => s.map(() => k++ < n)); };

  // ---------- картинка ----------
  const W = 1080, H = 1350;
  async function draw(list) {
    const c = el('canvas', { width: W, height: H }), x = c.getContext('2d'), pal = g.Glow.palette(doc.body), n = count(list), head = getComputedStyle(doc.querySelector('h1')).fontFamily, body = getComputedStyle(doc.body).fontFamily;
    try { await Promise.all([doc.fonts.load(`120px ${head}`, 'Горит 58'), doc.fonts.load(`38px ${body}`, 'Вышмат')]); } catch (e) { /* напишем запасным шрифтом */ }
    x.fillStyle = getComputedStyle(doc.body).getPropertyValue('--bg') || '#05070f'; x.fillRect(0, 0, W, H);
    const light = x.createRadialGradient(W / 2, 330, 0, W / 2, 330, 900); light.addColorStop(0, pal.a); light.addColorStop(1, 'transparent'); x.globalAlpha = .2; x.fillStyle = light; x.fillRect(0, 0, W, H); x.globalAlpha = 1;
    const j = el('canvas', { width: 1000, height: 1000 }); g.Glow.jelly(j.getContext('2d'), 1000, 1000, pal, list, 2.2); x.drawImage(j, 40, 20);
    x.textAlign = 'center'; x.fillStyle = pal.ink; x.font = `124px ${head}`; x.fillText(n === ALL ? '58 из 58' : `Горит ${n} из 58`, W / 2, 1130);
    x.font = `38px ${body}`; x.fillText(n === ALL ? 'Выучены все вопросы билета' : 'Вышмат к 14 января', W / 2, 1204); x.fillStyle = pal.b; x.font = `30px ${body}`; x.fillText(SITE, W / 2, 1280);
    return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('картинка не собралась'))), 'image/png'));
  }
  Finale.picture = async () => {
    const list = lights(), say = el('p', { className: 'pic-say', textContent: 'Рисую…' }), box = el('div', { className: 'pic-go' }), img = el('img', { alt: `Медуза, на щупальцах горит ${count(list)} из 58 огней`, width: W, height: H });
    const dlg = el('dialog', { className: 'pic' }, img, say, box); dlg.setAttribute('aria-label', 'Картинка для чата'); doc.body.append(dlg);
    let url = ''; dlg.addEventListener('close', () => { URL.revokeObjectURL(url); dlg.remove(); }); dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
    const shut = el('button', { type: 'button', textContent: 'Закрыть', onclick: () => dlg.close() }); box.append(shut); dlg.showModal();
    try {
      const blob = await draw(list), file = new File([blob], 'vyshmat.png', { type: 'image/png' }); if (!dlg.open) return; url = URL.createObjectURL(blob); img.src = url;
      say.textContent = 'Можно сохранить и отправить в чат группы.';
      const save = el('a', { href: url, download: 'vyshmat.png', textContent: 'Скачать' }); box.prepend(save); save.focus();
      if (navigator.canShare && navigator.canShare({ files: [file] })) box.prepend(el('button', { type: 'button', textContent: 'Поделиться', onclick: () => navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') say.textContent = 'Поделиться не вышло. Скачай картинку и отправь как обычное фото.'; }) }));
    } catch (e) { say.textContent = 'Картинка не собралась. Обнови страницу и попробуй ещё раз.'; }
  };

  // ---------- волна света ----------
  const LIGHT = 2.4, SPARKS = 150;                            // секунд на зажигание огней по одному, искр после волны
  Finale.show = () => {
    if (doc.querySelector('.finale')) return;
    const list = lights(), cv = el('canvas', {}), title = el('h2', { textContent: '58 из 58' });
    const text = el('div', { className: 'fin-text' }, title, el('p', { textContent: 'Горят все вопросы билета. Теперь можно спать спокойно.' }), el('div', { className: 'pic-go' }, el('button', { type: 'button', textContent: 'Картинка для чата', onclick: () => Finale.picture() }), el('button', { type: 'button', textContent: 'Закрыть', onclick: () => dlg.close() })));
    const dlg = el('dialog', { className: 'finale' }, cv, text); dlg.setAttribute('aria-label', 'Выучены все 58 вопросов'); doc.body.append(dlg); dlg.showModal();
    const x = cv.getContext('2d'), pal = g.Glow.palette(doc.body), t0 = performance.now(); let raf = 0; dlg.addEventListener('close', () => { cancelAnimationFrame(raf); removeEventListener('resize', still); dlg.remove(); });
    const paint = (t) => {
      const d = min(2, devicePixelRatio || 1), w = Math.round(innerWidth * d), h = Math.round(innerHeight * d), s = min(w, h * .72), cx = w / 2, cy = h * .34; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } x.clearRect(0, 0, w, h);
      const a = max(0, t - LIGHT), wave = min(1, a / 1.5), far = Math.hypot(w, h);
      if (a > 0 && wave < 1) { const r = far * (1 - (1 - wave) ** 2), k = x.createRadialGradient(cx, cy, r * .72, cx, cy, r + 1); k.addColorStop(0, 'transparent'); k.addColorStop(.82, pal.b); k.addColorStop(1, 'transparent'); x.globalAlpha = .75 * (1 - wave); x.fillStyle = k; x.fillRect(0, 0, w, h); x.globalAlpha = 1; }
      x.save(); x.translate(cx - s / 2, cy - s * .47); g.Glow.jelly(x, s, s, pal, firstLit(list, Math.floor(t / LIGHT * ALL)), t); x.restore();
      if (a > 0 && a < 5) for (let i = 0; i < SPARKS; i++) { const q = i * 2.39996, v = .25 + .75 * ((i * 7919) % 101) / 101, r = far * .5 * v * (1 - Math.exp(-a * 1.3)), y = cy + sin(q) * r + a * a * h * .012, k = max(0, 1 - a / (2.4 + 2.4 * v)); x.globalAlpha = k * (.6 + .4 * sin(a * 9 + i)); x.fillStyle = i % 4 ? pal.b : pal.c; x.beginPath(); x.arc(cx + cos(q) * r, y, (1.2 + 2.4 * v) * d * k + .3, 0, 2 * PI); x.fill(); } x.globalAlpha = 1;
    };
    const still = () => { if (!g.Shell.moving()) paint(60); };
    addEventListener('resize', still);
    const step = (now) => { const t = (now - t0) / 1000; paint(max(0, t)); if (t > LIGHT + .5) dlg.classList.add('on'); raf = requestAnimationFrame(step); };
    if (g.Shell.moving()) raf = requestAnimationFrame(step); else { dlg.classList.add('on'); still(); }
  };
  // Один раз: в ту минуту, когда загорелся последний вопрос.
  Finale.check = () => { if (count(lights()) < ALL || read(KEY)) return; try { localStorage.setItem(KEY, '1'); } catch (e) { return; } Finale.show(); };
  doc.addEventListener('click', (ev) => { if (ev.target.closest('[data-picture]')) Finale.picture(); });
  doc.addEventListener('DOMContentLoaded', () => { if (doc.documentElement.classList.contains('embed')) return; if (g.Progress) g.Progress.onChange(Finale.check); setTimeout(Finale.check, 700); });
})(window);
