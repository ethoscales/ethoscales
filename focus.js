/* ==========================================================================
   ETHOSSCALES
   focus.js : the short tests on tests.html
   --------------------------------------------------------------------------
   Each short test covers a few of the thirteen axes. It uses statements from
   questions.js and the same scoring as the main test, counted on its own axes
   only. Depends on globals from questions.js (QUESTIONS_DEEP, RESPONSES),
   ideologies.js (AXES, IDEOLOGIES) and symbols.js (SYMBOLS).
   Nothing is stored and nothing is sent. A result lives in the page address.
   ========================================================================== */

(function () {
  'use strict';

  const TESTS = [
    { id: 'economy', name: 'Economy test', axes: ['econ', 'own', 'trade'],
      blurb: 'Markets or planning, private or collective ownership, free trade or protection.' },
    { id: 'society', name: 'Society test', axes: ['cult', 'relig', 'ident', 'nation'],
      blurb: 'Tradition and reform, faith in public life, immigration, and the nation.' },
    { id: 'state', name: 'State test', axes: ['rights', 'rule', 'struct', 'force'],
      blurb: 'Liberty and security, who holds power, where decisions are made, and the place of armed force.' },
    { id: 'future', name: 'Future test', axes: ['tech', 'eco'],
      blurb: 'How fast to push new technology, and what wins when industry and nature clash.' }
  ];
  // A short test asks about twenty statements, shared evenly between its axes.
  const TARGET = 20;

  const AXIS_BY_KEY = Object.fromEntries(AXES.map((a) => [a.key, a]));
  const $ = (sel) => document.querySelector(sel);
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const round1 = (n) => Math.round(n * 10) / 10;
  const fmt = (n) => round1(n).toFixed(1);
  const leadKey = (q) => Object.keys(q.effects)[0];
  const hasPage = (i) => !i.restricted && i.id !== 'national-socialism';

  const state = { test: null, questions: [], answers: [], index: 0, scores: null, busy: false };

  /** The statements for a test: the same number led by each of its axes, taken in turn so no axis comes twice in a row. */
  function questionsFor(test) {
    const each = Math.min(10, Math.floor(TARGET / test.axes.length));
    const groups = test.axes.map((key) => QUESTIONS_DEEP.filter((q) => leadKey(q) === key).slice(0, each));
    const out = [];
    for (let round = 0; round < each; round++) groups.forEach((g) => { if (g[round]) out.push(g[round]); });
    return out;
  }

  /** The main test's scoring, kept to the axes this test covers. */
  function score(test, questions, answers) {
    const scores = {};
    test.axes.forEach((key) => {
      let raw = 0;
      let max = 0;
      questions.forEach((q, i) => {
        const effect = q.effects[key] || 0;
        raw += (answers[i] || 0) * effect;
        max += Math.abs(effect);
      });
      scores[key] = max ? round1(clamp(50 + (raw / (2 * max)) * 100, 0, 100)) : 50;
    });
    return scores;
  }

  /** How strongly a score leans, in the words the ideology pages use. */
  function lean(axis, value) {
    const gap = Math.abs(value - 50);
    const pole = value >= 50 ? axis.high.label : axis.low.label;
    if (gap < 8) return 'Balanced';
    if (gap < 20) return 'Leans ' + pole;
    if (gap < 35) return 'Strongly ' + pole;
    return 'Very strongly ' + pole;
  }

  /**
   * Closest ideologies on these axes alone, with the match score on the main test's scale.
   * Joke entries and the hateful or violent extremist entries are left out: a handful of
   * axes is too little to pin either on anyone.
   */
  function matches(test, scores) {
    return IDEOLOGIES.filter((i) => hasPage(i) && i.family !== 'Meme').map((ideology) => {
      const distance = Math.sqrt(test.axes.reduce((sum, key) => sum + Math.pow(scores[key] - ideology.coords[key], 2), 0));
      return { ideology, distance, compatibility: Math.max(0, 100 - distance / (2 * Math.sqrt(test.axes.length / 6))) };
    }).sort((a, b) => a.distance - b.distance);
  }

  function show(name) {
    ['pick', 'quiz', 'result'].forEach((v) => { $('#ft-' + v).hidden = v !== name; });
    window.scrollTo(0, 0);
  }

  function renderPicker() {
    $('#ft-cards').innerHTML = TESTS.map((t) => `
      <li>
        <button type="button" data-test="${t.id}">
          <b>${t.name}</b>
          <span>${esc(t.blurb)}</span>
          <small>${questionsFor(t).length} statements / ${t.axes.map((k) => AXIS_BY_KEY[k].name).join(', ')}</small>
        </button>
      </li>`).join('');
  }

  function start(id) {
    const test = TESTS.find((t) => t.id === id);
    if (!test) return;
    state.test = test;
    state.questions = questionsFor(test);
    state.answers = new Array(state.questions.length).fill(null);
    state.index = 0;
    state.scores = null;
    try { window.history.pushState({}, '', window.location.pathname + '?t=' + test.id); } catch (err) { /* ignore */ }
    show('quiz');
    renderQuestion(true);
  }

  function renderQuestion(focus) {
    const q = state.questions[state.index];
    const axis = AXIS_BY_KEY[leadKey(q)];
    const total = state.questions.length;
    $('#ft-name').textContent = state.test.name;
    $('#ft-count').textContent = `Statement ${state.index + 1} of ${total}`;
    $('#ft-axis').textContent = axis.name;
    $('#ft-card').style.setProperty('--c', axis.color);
    $('#ft-card').style.setProperty('--k', axis.ink);
    $('#ft-bar').style.width = (state.index / total) * 100 + '%';
    $('#ft-progress').setAttribute('aria-valuenow', String(Math.round((state.index / total) * 100)));
    $('#ft-text').textContent = q.text;
    $('#ft-back').disabled = state.index === 0;
    const previous = state.answers[state.index];
    $('#ft-answers').innerHTML = RESPONSES.map((r) => `
      <button type="button" data-w="${r.weight}"${previous === r.weight ? ' class="is-on" aria-pressed="true"' : ' aria-pressed="false"'}><span>${r.label}</span><kbd>${r.key}</kbd></button>`).join('');
    if (focus) $('#ft-text').focus({ preventScroll: true });
  }

  function answer(weight) {
    if (state.busy || $('#ft-quiz').hidden) return;
    state.answers[state.index] = weight;
    if (state.index === state.questions.length - 1) {
      state.scores = score(state.test, state.questions, state.answers);
      const params = `?t=${state.test.id}&s=${state.test.axes.map((k) => state.scores[k]).join(',')}`;
      try { window.history.pushState({}, '', window.location.pathname + params); } catch (err) { /* ignore */ }
      renderResult(true);
      return;
    }
    state.index += 1;
    renderQuestion(true);
  }

  function back() {
    if ($('#ft-quiz').hidden || state.index === 0) return;
    state.index -= 1;
    renderQuestion(true);
  }

  function renderResult(own) {
    const test = state.test;
    const scores = state.scores;
    const ranked = matches(test, scores);
    $('#ft-result-name').textContent = test.name;
    $('#ft-result-from').textContent = own ? 'From your answers' : 'Loaded from a share link';
    $('#ft-bars').innerHTML = test.axes.map((key) => {
      const a = AXIS_BY_KEY[key];
      const high = scores[key];
      const low = round1(100 - high);
      return `
        <div class="ft-axis">
          <div class="crumb">${a.name} / ${lean(a, high)}</div>
          <p class="ft-about">${esc(a.about)}</p>
          <div class="ft-poles"><span><b>${fmt(low)}%</b> ${a.low.label}</span><span><b>${fmt(high)}%</b> ${a.high.label}</span></div>
          <div class="ft-dual" role="img" aria-label="${a.name}: ${fmt(low)}% ${a.low.label}, ${fmt(high)}% ${a.high.label}"><span style="width:${low}%;background:${a.color}"></span></div>
        </div>`;
    }).join('');
    $('#ft-top').innerHTML = ranked.slice(0, 5).map((m) => `
      <li><span class="t"><span class="sym" aria-hidden="true">${SYMBOLS.svg(m.ideology)}</span><span><a href="ideology/${m.ideology.id}.html">${esc(m.ideology.name)}</a><small>${esc(m.ideology.family)}</small></span></span><span>${fmt(m.compatibility)}%</span></li>`).join('');
    const names = test.axes.map((k) => AXIS_BY_KEY[k].name);
    $('#ft-scope').textContent = `These matches look at ${names.length} of the ${AXES.length} axes only: ${names.join(', ')}. Two ideologies that agree here can be far apart everywhere else, so take the full test for a real match. Joke entries are left out here.`;
    $('#ft-share').hidden = !navigator.share;
    $('#ft-done').hidden = true;
    show('result');
    $('#ft-result-name').focus({ preventScroll: true });
  }

  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (!ok) throw new Error('copy failed');
  }

  function say(text) {
    const node = $('#ft-done');
    node.hidden = false;
    node.textContent = text;
  }

  async function copyLink() {
    const url = window.location.href;
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(url);
      else legacyCopy(url);
      say('Link copied. Anyone who opens it sees this result.');
    } catch (err) {
      say('Copy failed. Copy the address from the address bar.');
    }
  }

  async function shareLink() {
    const top = matches(state.test, state.scores)[0].ideology.name;
    try {
      await navigator.share({ title: 'EthosScales', text: `On the EthosScales ${state.test.name} I came out closest to ${top}. Where do you stand?`, url: window.location.href });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      copyLink();
    }
  }

  /** Decide what to show from the address: a result, a test about to start, or the list of tests. */
  function route() {
    const params = new URLSearchParams(window.location.search);
    const test = TESTS.find((t) => t.id === params.get('t'));
    const list = (params.get('s') || '').split(',').map(Number);
    if (test && params.get('s') && list.length === test.axes.length && list.every((n) => Number.isFinite(n))) {
      const own = state.test === test && state.answers.length > 0 && !state.answers.includes(null);
      state.test = test;
      state.scores = {};
      test.axes.forEach((key, i) => { state.scores[key] = round1(clamp(list[i], 0, 100)); });
      renderResult(own);
    } else {
      state.answers = [];
      show('pick');
    }
  }

  function boot() {
    renderPicker();
    $('#ft-cards').addEventListener('click', (e) => { const btn = e.target.closest('button[data-test]'); if (btn) start(btn.dataset.test); });
    $('#ft-answers').addEventListener('click', (e) => { const btn = e.target.closest('button[data-w]'); if (btn) answer(Number(btn.dataset.w)); });
    $('#ft-back').addEventListener('click', back);
    $('#ft-exit').addEventListener('click', () => { try { window.history.pushState({}, '', window.location.pathname); } catch (err) { /* ignore */ } route(); });
    $('#ft-copy').addEventListener('click', copyLink);
    $('#ft-share').addEventListener('click', shareLink);
    $('#ft-again').addEventListener('click', () => start(state.test.id));
    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || $('#ft-quiz').hidden) return;
      const r = RESPONSES.find((item) => item.key === e.key);
      if (r) { e.preventDefault(); answer(r.weight); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
    });
    window.addEventListener('popstate', route);
    route();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
