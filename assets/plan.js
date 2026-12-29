/* План по дням: отмечает сегодняшний день и собирает «Сегодня» и «Повторить». Отметки приносит dive.js событием marks. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s), SITE = window.SITE, PLAN = window.PLAN, WORDS = window.WORDS;
  const EXAM = '2027-01-14', REPEAT_MAX = 6;
  const topicOf = {}; window.COURSE.forEach((s) => s.topics.forEach((t) => t.qs.forEach((q) => { topicOf[q] = t.id; })));
  const now = () => { const d = new Date(), p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const said = (qs, marks) => { const n = qs.filter((q) => marks[q] === 'know').length; return n === qs.length ? 'знаю' : n || qs.some((q) => marks[q]) ? 'начата' : 'новая'; };

  function today(marks) {
    const p = PLAN[now()], box = $('[data-today]'), line = $('[data-today-line]'); box.textContent = line.textContent = '';
    document.querySelectorAll('[data-day]').forEach((e) => { const k = e.dataset.day; e.classList.toggle('past', k < now()); e.classList.toggle('today', k === now()); if (k === now()) e.setAttribute('aria-current', 'date'); else e.removeAttribute('aria-current'); });
    if (!p) { box.append(el('p', { textContent: now() > EXAM ? 'Экзамен позади.' : 'По плану на сегодня ничего нет. Загляни в тренажёр.' })); return; }
    if (p.kind === 'rest') { box.append(el('p', { textContent: 'Сегодня по плану отдых.' })); line.textContent = 'Сегодня по плану отдых.'; return; }
    if (p.kind === 'exam') { box.append(el('p', { textContent: 'Сегодня экзамен.' })); return; }
    if (p.kind === 'review') { const a = () => el('a', { href: `${SITE}trenazher.html`, textContent: 'билеты' }); box.append(el('p', {}, 'Вытяни в тренажёре три билета и ответь на листке: ', a())); line.append('Сегодня по плану ', a(), '.'); return; }
    box.append(el('ul', { className: 'big' }, ...p.topics.map((t) => el('li', {}, el('a', { href: `${SITE}t-${t.id}.html` }, t.title, el('small', { textContent: `${t.qs.length > 1 ? 'вопросы' : 'вопрос'} ${t.qs.join(', ')}, ${said(t.qs, marks)}` }))))));
    line.append('Сегодня по плану: ', ...p.topics.flatMap((t, i) => [i ? ', ' : '', el('a', { href: `${SITE}t-${t.id}.html`, textContent: t.title })]), '.');
  }

  function repeat(marks) {
    const box = $('[data-repeat]'); box.textContent = '';
    let wait = 0; try { wait = window.Shell.due(JSON.parse(localStorage.getItem('vyshmat.progress') || '{}'), now()).length; } catch (e) { /* отметок нет */ }
    if (wait) box.append(el('a', { className: 'five', href: `${SITE}povtor.html` }, 'Повторить за 5 минут', el('small', { textContent: `${window.Shell.plural(wait, 'ждёт', 'ждут', 'ждут')} ${wait} ${window.Shell.plural(wait, 'вопрос', 'вопроса', 'вопросов')}` })));
    const weak = Object.keys(marks).filter((q) => marks[q] !== 'know').sort((a, b) => (marks[a] === 'no' ? 0 : 1) - (marks[b] === 'no' ? 0 : 1) || a - b).slice(0, REPEAT_MAX);
    if (!weak.length) { box.append(el('p', { textContent: 'Вопросов с отметкой «повторить» и «не знаю» сейчас нет.' })); return; }
    box.append(el('ul', {}, ...weak.map((q) => el('li', { className: marks[q] }, el('a', { href: `${SITE}t-${topicOf[q]}.html#q${q}` }, el('b', { textContent: q }), WORDS[q])))));
  }

  let last = {};
  const render = (marks) => { last = marks; today(marks); repeat(marks); };
  document.addEventListener('marks', (ev) => render(ev.detail));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) today(last); });      // вкладку могли не закрывать со вчера
  $('[data-more]').addEventListener('click', (ev) => { const open = $('[data-cal]').classList.toggle('open'); ev.target.setAttribute('aria-expanded', open); ev.target.textContent = open ? 'Скрыть прошедшие дни' : 'Показать прошедшие дни'; });
})();
