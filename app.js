/* ==========================================================================
   AXIOMVALUES // ETHOSSCALES
   app.js : state machine, scoring engine, visualizations, share + export
   --------------------------------------------------------------------------
   Depends on globals from questions.js (QUESTIONS, RESPONSES) and
   ideologies.js (AXES, IDEOLOGIES). No build step, no backend.
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 0. CONFIG + STATE                                                   */
  /* ------------------------------------------------------------------ */

  const CONFIG = {
    brand: 'ETHOSSCALES',
    brandUrl: 'ethoscales.github.io/ethoscales',
    plotlyUrl: 'https://cdn.plot.ly/plotly-2.35.2.min.js',
    // Where shared survey rows are sent. Paste the web app URL from tools/collector.gs
    // here to switch collection on. While it is empty nothing is ever sent.
    collectUrl: '',
    // An anonymous tally of how the site is used. Each event adds one to a named number and
    // nothing else: no cookie, no id, nothing about the person. Set to '' to switch it off.
    counterUrl: 'https://abacus.jasoncameron.dev/hit/ethoscales/',
    fadeMs: 180,
    card: { width: 1080, height: 1350 }
  };

  const AXIS_KEYS = AXES.map((a) => a.key);
  const AXIS_BY_KEY = Object.fromEntries(AXES.map((a) => [a.key, a]));

  // Poster palette, shared by the 3D chart and the result card.
  const THEME = { paper: '#EEE6D3', paper2: '#F7F1E1', ink: '#111111', red: '#C42318' };

  // One color per ideology family, used to tell clusters apart on the 3D chart.
  const FAMILY_COLORS = {
    'Radical Left': '#C42318', 'Left': '#E5457D', 'Liberal': '#6FB7E8', 'Libertarian': '#F5B700',
    'Anarchist': '#111111', 'Autonomist': '#B0307A', 'Conservative': '#1D3FBB', 'Nationalist': '#EE6C1B',
    'Religious': '#F7F1E1', 'Reactionary': '#6F45D0', 'Third Position': '#6B3A1E', 'Green': '#10743F',
    'Technological': '#0B6C75', 'Classical': '#9A9A8E', 'Meme': '#C2A46B'
  };


  // Size of the marker on each answer button: big at the strong ends, small in the middle.
  const ANSWER_MARK_SIZES = [22, 16, 10, 16, 22];

  // The three lengths of test. Each one covers every axis evenly.
  const MODES = {
    quick: { label: 'Quick test', time: 'About 4 minutes', questions: () => QUESTIONS.filter((q) => q.quick) },
    full: { label: 'Full test', time: 'About 9 minutes', questions: () => QUESTIONS.slice() },
    deep: { label: 'Deep test', time: 'About 18 minutes', questions: () => QUESTIONS_DEEP.slice() }
  };

  // Seven 2D compasses. Between them they show every axis.
  const COMPASSES = [
    { id: 'classic', title: 'Economy and government', x: 'econ', y: 'rule' },
    { id: 'property', title: 'Property and rights', x: 'own', y: 'rights' },
    { id: 'state', title: 'State and nation', x: 'struct', y: 'nation' },
    { id: 'culture', title: 'Immigration and values', x: 'ident', y: 'cult' },
    { id: 'future', title: 'Tech and environment', x: 'tech', y: 'eco' },
    { id: 'spirit', title: 'Faith and military', x: 'relig', y: 'force' },
    { id: 'trade', title: 'Trade and economy', x: 'trade', y: 'econ' }
  ];

  // Portrait credits, loaded from figures/credits.json. An ideology whose id
  // is missing here has no portrait yet and gets a name plate instead.
  let FIGURE_CREDITS = {};

  const state = {
    view: 'landing',     // 'landing' | 'quiz' | 'survey' | 'results'
    mode: 'full',        // 'quick' (26) | 'full' (65) | 'deep' (130)
    questions: [],       // active question bank for this run
    index: 0,            // current question index
    answers: [],         // response weight per question (null = unanswered)
    scores: null,        // one value per axis key, each 0..100
    matches: [],         // ideologies sorted by distance, ascending
    plotAxes: null,      // the 3 axis keys shown in the 3D chart (null = auto)
    // 'dodeca' = the twelve faced map, which opens first. 'map' = all axes squeezed into 3D,
    // 'flat' = the same in 2D, 'axes' = pick 3 raw axes.
    plotMode: 'dodeca',
    friend: null,        // { scores, matches } for a pasted friend link
    storyFile: null,     // the story sized share image, built ahead of the tap
    baseScores: null,    // scores from the statements alone, before the survey nudges
    survey: null,        // { beliefs, about, changes } once the end survey is answered
    startedAt: 0,        // when this run of the test began
    partyGroup: 'all',   // which tab of the party list is open
    partyCountry: '',    // show only parties from this country ('' = any)
    partyShowAll: false, // long party lists are cut short until asked for
    // A challenge from a friend's link: their scores to compare with, or an ideology to imitate.
    challenge: { vs: null, target: null, best: null },
    busy: false          // true while a question transition is animating
  };

  /**
   * Add one to a named tally. Only on the real site, and never for automated browsers,
   * so local work and test runs do not inflate the numbers.
   */
  function count(key) {
    if (!CONFIG.counterUrl || window.location.hostname !== 'ethoscales.github.io' || navigator.webdriver) return;
    try { fetch(CONFIG.counterUrl + key, { mode: 'no-cors', keepalive: true }).catch(() => {}); } catch (err) { /* never matters */ }
  }

  /** Tallies that should only move once per person or once per sitting. */
  function countOnce(key, storage, flag) {
    try {
      if (storage.getItem(flag)) return;
      storage.setItem(flag, '1');
    } catch (err) { return; }
    count(key);
  }

  const $ = (sel) => document.querySelector(sel);
  const el = {};

  /* ------------------------------------------------------------------ */
  /* 1. MATH ENGINE                                                      */
  /* ------------------------------------------------------------------ */

  /**
   * Maximum and minimum raw score each axis can reach for a question bank.
   * A question with effect E can contribute anywhere in [-|E|, +|E|], so
   * Max = sum of |E| and Min = -Max.
   */
  function computeBounds(questions) {
    const bounds = {};
    AXIS_KEYS.forEach((k) => { bounds[k] = { min: 0, max: 0 }; });
    questions.forEach((q) => {
      Object.entries(q.effects).forEach(([axis, effect]) => {
        if (!bounds[axis]) return;
        bounds[axis].max += Math.abs(effect);
        bounds[axis].min -= Math.abs(effect);
      });
    });
    return bounds;
  }

  /** Step 1: raw accumulation. S_a += m * effect_a for every answered question. */
  function computeRawScores(questions, answers) {
    const raw = {};
    AXIS_KEYS.forEach((k) => { raw[k] = 0; });
    questions.forEach((q, i) => {
      const m = answers[i];
      if (m === null || m === undefined) return;
      Object.entries(q.effects).forEach(([axis, effect]) => {
        if (axis in raw) raw[axis] += m * effect;
      });
    });
    return raw;
  }

  /** Step 2: normalization. Percentage_a = (S_a - Min_a) / (Max_a - Min_a) * 100 */
  function normalizeScores(raw, bounds) {
    const pct = {};
    AXIS_KEYS.forEach((k) => {
      const span = bounds[k].max - bounds[k].min;
      pct[k] = span === 0 ? 50 : ((raw[k] - bounds[k].min) / span) * 100;
      pct[k] = round1(clamp(pct[k], 0, 100));
    });
    return pct;
  }

  /**
   * Step 3: Euclidean distance across every axis, sorted ascending.
   * The match score is 100 - D/2 for six axes. With more axes the largest
   * possible distance grows by sqrt(axes / 6), so the divisor grows with it
   * and the score keeps the same meaning.
   */
  function matchIdeologies(scores) {
    return IDEOLOGIES.map((ideo) => {
      const sumSq = AXIS_KEYS.reduce((acc, k) => acc + Math.pow(scores[k] - ideo.coords[k], 2), 0);
      const distance = Math.sqrt(sumSq);
      return {
        ideology: ideo,
        distance: distance,
        compatibility: Math.max(0, 100 - distance / (2 * Math.sqrt(AXIS_KEYS.length / 6)))
      };
    }).sort((a, b) => a.distance - b.distance);
  }

  /** The three axes furthest from the 50% midpoint, most polarized first. */
  function mostPolarizedAxes(scores, count) {
    return AXIS_KEYS
      .map((k, order) => ({ key: k, order: order, spread: Math.abs(scores[k] - 50) }))
      .sort((a, b) => (b.spread - a.spread) || (a.order - b.order))
      .slice(0, count)
      .map((item) => item.key);
  }

  /**
   * A best fit map of all the axes in 3 dimensions (principal component analysis).
   * It finds the 3 directions along which the ideologies differ the most, so dots
   * that are close on the map are close across every axis, as far as 3D allows.
   */
  const MAP = (function buildMap() {
    const n = AXIS_KEYS.length;
    const rows = IDEOLOGIES.map((i) => AXIS_KEYS.map((k) => i.coords[k]));
    const mean = AXIS_KEYS.map((_, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length);
    const cov = Array.from({ length: n }, () => new Array(n).fill(0));
    rows.forEach((r) => {
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) cov[a][b] += ((r[a] - mean[a]) * (r[b] - mean[b])) / rows.length;
    });
    const total = cov.reduce((s, r, a) => s + r[a], 0);
    const dims = [];
    const work = cov.map((r) => r.slice());
    for (let d = 0; d < 3; d++) {
      // Power iteration finds the strongest remaining direction.
      let v = new Array(n).fill(0).map((_, j) => 1 / (j + 1 + d));
      let value = 0;
      for (let it = 0; it < 300; it++) {
        const w = work.map((r) => r.reduce((s, x, j) => s + x * v[j], 0));
        value = Math.hypot(...w) || 1;
        v = w.map((x) => x / value);
      }
      // Fix the sign so the map never flips between page loads.
      const biggest = v.reduce((best, x, j) => (Math.abs(x) > Math.abs(v[best]) ? j : best), 0);
      if (v[biggest] < 0) v = v.map((x) => -x);
      dims.push({ vector: v, share: value / total });
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) work[a][b] -= value * v[a] * v[b];
    }
    const project = (coords) => dims.map((dim) => AXIS_KEYS.reduce((s, k, j) => s + (coords[k] - mean[j]) * dim.vector[j], 0));
    // Describe each dimension by the two axes that drive it most, and say which
    // pole of each lies at the low end and which at the high end.
    const ends = dims.map((dim) => {
      const top = dim.vector.map((x, j) => ({ j, x })).sort((p, q) => Math.abs(q.x) - Math.abs(p.x)).slice(0, 2);
      return {
        low: top.map((p) => (p.x > 0 ? AXES[p.j].low.short : AXES[p.j].high.short)).join(', '),
        high: top.map((p) => (p.x > 0 ? AXES[p.j].high.short : AXES[p.j].low.short)).join(', ')
      };
    });
    const centre = {};
    AXIS_KEYS.forEach((k) => { centre[k] = 50; });
    return {
      project, ends, centre: project(centre),
      captured: Math.round(dims.reduce((s, d) => s + d.share, 0) * 100),
      capturedFlat: Math.round((dims[0].share + dims[1].share) * 100)
    };
  })();

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function round1(n) { return Math.round(n * 10) / 10; }
  function fmt(n) { return (Math.round(n * 10) / 10).toFixed(1); }

  /* ------------------------------------------------------------------ */
  /* 2. URL STATE (share links)                                          */
  /* ------------------------------------------------------------------ */

  function writeScoresToUrl(scores, replace) {
    const params = new URLSearchParams();
    AXES.forEach((a) => params.set(a.param, scores[a.key]));
    if (state.challenge.target) {
      params.set('target', state.challenge.target.id);
      if (state.challenge.best !== null) params.set('best', state.challenge.best);
    }
    try {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', '?' + params.toString());
    } catch (err) {
      // Some browsers block pushState on file:// pages. The app still works.
      console.warn('Could not update URL:', err);
    }
  }

  /** Returns a scores object if every axis param is present and numeric, else null. */
  function readScoresFromUrl(search) {
    const params = new URLSearchParams(search === undefined ? window.location.search : search);
    const scores = {};
    for (const axis of AXES) {
      const rawValue = params.get(axis.param);
      // Links made before the Trade axis existed have no value for it. They still open, with Trade at the midpoint.
      if (rawValue === null && axis.key === 'trade') { scores.trade = 50; continue; }
      if (rawValue === null || rawValue.trim() === '') return null;
      const n = Number(rawValue);
      if (!Number.isFinite(n)) return null;
      scores[axis.key] = round1(clamp(n, 0, 100));
    }
    return scores;
  }

  function clearUrl() {
    try {
      window.history.pushState({}, '', window.location.pathname);
    } catch (err) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ */
  /* 3. VIEW ROUTER                                                      */
  /* ------------------------------------------------------------------ */

  function showView(name) {
    state.view = name;
    ['landing', 'quiz', 'survey', 'results'].forEach((v) => {
      const node = el.views[v];
      if (v === name) {
        node.classList.remove('is-hidden');
        node.classList.add('is-fading');
        // Two frames so the browser registers the starting opacity.
        requestAnimationFrame(() => requestAnimationFrame(() => node.classList.remove('is-fading')));
      } else {
        node.classList.add('is-hidden');
      }
    });
    // Drop focus from a button in the view that just closed, so Enter works on the next one.
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    el.progress.classList.toggle('is-off', name !== 'quiz');
    window.scrollTo(0, 0);
  }

  /** A question's lead axis is the first one listed in its effects. It sets the color and shape. */
  function leadAxis(question) {
    return AXIS_BY_KEY[Object.keys(question.effects)[0]];
  }

  /** Segmented progress: one block per question, filled in that question's color. */
  function renderProgress(doneCount) {
    const total = state.questions.length;
    el.progress.innerHTML = state.questions.map((q, i) => {
      if (i < doneCount) return `<span${i === doneCount - 1 ? ' class="is-fresh"' : ''} style="background:${leadAxis(q).color}"></span>`;
      if (i === doneCount) return '<span class="is-now"></span>';
      return '<span></span>';
    }).join('');
    el.progress.setAttribute('aria-valuenow', String(Math.round((doneCount / total) * 100)));
  }

  /** Decide what to show based on the URL. Runs on load and on back/forward. */
  /** Hateful and violent extremist ideologies are described on the site but are never offered as a game. */
  function canDare(ideology) {
    return !ideology.restricted && ideology.id !== 'national-socialism';
  }

  /** Read a challenge out of the link: ?vs=their,scores or ?target=ideology-id&best=score. */
  function readChallenge() {
    const params = new URLSearchParams(window.location.search);
    const target = IDEOLOGIES.find((i) => i.id === params.get('target') && canDare(i)) || null;
    const best = Number(params.get('best'));
    let vs = null;
    const list = (params.get('vs') || '').split(',').map(Number);
    if (params.get('vs') && list.length >= AXES.length - 1 && list.every((n) => Number.isFinite(n))) {
      vs = {};
      // Links made before Trade existed are one number short. Trade then sits at the midpoint.
      AXES.forEach((a, i) => { vs[a.key] = round1(clamp(list[i] === undefined ? 50 : list[i], 0, 100)); });
    }
    return { vs, target, best: target && params.get('best') !== null && Number.isFinite(best) ? round1(clamp(best, 0, 100)) : null };
  }

  function renderChallengeBanner() {
    const c = state.challenge;
    const box = el.challengeBanner;
    box.hidden = !c.target && !c.vs;
    $('#btn-start').textContent = c.target ? 'Accept the dare' : c.vs ? 'Accept the challenge' : 'Take the test';
    if (c.target) {
      box.innerHTML = `<b>Your friend dared you</b>Try answering the way a true believer in <em>${c.target.name}</em> would, and see how close you can get.${c.best !== null ? ` They got ${fmt(c.best)}%, so that is the number to beat.` : ''}
        <p class="what">${c.target.desc}</p><button type="button" data-drop>I would rather just take the test</button>`;
    } else if (c.vs) {
      box.innerHTML = `<b>Your friend challenged you</b>They got <em>${matchIdeologies(c.vs)[0].ideology.name}</em>. Take the test yourself and you will see how alike the two of you really are.
        <br /><button type="button" data-drop>I would rather just take the test</button>`;
    }
  }

  function dropChallenge() {
    state.challenge = { vs: null, target: null, best: null };
    clearUrl();
    renderChallengeBanner();
  }

  function route() {
    const fromLink = readChallenge();
    // A challenge already under way is kept when the link no longer carries it.
    if (fromLink.target || fromLink.vs || !state.answers.length) state.challenge = fromLink;
    renderChallengeBanner();
    const shared = readScoresFromUrl();
    if (shared) {
      state.scores = shared;
      state.matches = matchIdeologies(shared);
      // A result this browser made comes back with its answers, so it can still be explained and edited.
      if (!state.answers.length && !fromLink.target) restoreRun(shared);
      showView('results');
      renderResults(state.answers.length ? 'From your answers' : 'Loaded from a share link');
    } else {
      showView('landing');
      renderLastResult();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 4. LANDING                                                          */
  /* ------------------------------------------------------------------ */

  function renderLanding() {
    el.axisChips.innerHTML = AXES.map((a) => `
      <div class="axis-tile" style="--c:${a.color};--k:${a.ink}">
        <div class="shape shape-${a.shape}"></div>
        <h3>${a.name}</h3>
        <p>${a.low.label} vs ${a.high.label}</p>
        <p class="about">${a.about}</p>
      </div>`).join('');
    renderCatalog();
    setMode(state.mode);
  }

  /** Every ideology, grouped by family, each folding open to its definition and source. */
  function renderCatalog() {
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    el.catalogCount.textContent = IDEOLOGIES.length;
    const siteCount = $('#site-count');
    if (siteCount) siteCount.textContent = `${AXES.length} axes / ${IDEOLOGIES.length} ideologies`;
    el.catalog.innerHTML = Object.keys(FAMILY_COLORS).map((family) => {
      const members = IDEOLOGIES.filter((i) => i.family === family);
      if (!members.length) return '';
      return `
        <section class="family" style="--fc:${FAMILY_COLORS[family]}">
          <h3><i></i>${family}<small>${members.length}</small></h3>
          <div class="family-grid">
            ${members.map((i) => `
              <details class="ideo">
                <summary><span class="sym">${SYMBOLS.svg(i)}</span><b>${esc(i.name)}<small>${esc(i.figure.name)}</small></b></summary>
                <div class="body">
                  <div class="tag">${esc(i.tagline)}</div>
                  <p>${esc(i.desc)}</p>
                  <p class="src">${esc(i.source.note || `Defined from: ${i.source.author}, ${i.source.work} (${i.source.year})`)}</p>
                  ${canDare(i) ? `<a class="page-link" href="ideology/${i.id}.html">Full page on ${esc(i.name)}</a>` : ''}
                </div>
              </details>`).join('')}
          </div>
        </section>`;
    }).join('');
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });
    el.duration.textContent = MODES[mode].time;
  }

  /* ------------------------------------------------------------------ */
  /* 5. QUIZ                                                             */
  /* ------------------------------------------------------------------ */

  /* Progress is kept in this browser only, so closing the tab does not lose your answers. */
  const PROGRESS_KEY = 'ethoscales.progress.v1';
  function saveProgress() {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify({ mode: state.mode, answers: state.answers, index: state.index })); } catch (err) { /* storage unavailable */ }
  }
  function loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null');
      const total = saved && MODES[saved.mode] ? MODES[saved.mode].questions().length : 0;
      const ok = saved && Boolean(MODES[saved.mode]) && Array.isArray(saved.answers) &&
        saved.answers.length === total && Number.isInteger(saved.index) && saved.index > 0 && saved.index < total &&
        saved.answers.every((a) => a === null || RESPONSES.some((r) => r.weight === a));
      return ok ? saved : null;
    } catch (err) { return null; }
  }
  function clearProgress() {
    try { localStorage.removeItem(PROGRESS_KEY); } catch (err) { /* storage unavailable */ }
  }

  /* The last finished test and a short history of results are kept in this browser only.
     Nothing here is ever sent anywhere, and Forget my history removes both. */
  const LAST_KEY = 'ethoscales.last.v1';
  const HISTORY_KEY = 'ethoscales.history.v1';
  const HISTORY_MAX = 30;
  const sameScores = (a, b) => Boolean(a && b) && AXIS_KEYS.every((k) => Number(a[k]) === Number(b[k]));
  const validScores = (s) => Boolean(s) && typeof s === 'object' && AXIS_KEYS.every((k) => Number.isFinite(s[k]) && s[k] >= 0 && s[k] <= 100);

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (err) { return null; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (err) { return false; }
  }

  /** Keep the answers behind the result on screen, so a reload can still explain and edit it. */
  function saveRun() {
    if (state.challenge.target || !state.answers.length) return;
    writeJson(LAST_KEY, {
      mode: state.mode, answers: state.answers, base: state.baseScores, scores: state.scores,
      beliefs: state.survey ? state.survey.beliefs : null, about: state.survey ? state.survey.about : null
    });
  }

  /** Bring the saved run back when the scores in the address are the ones it produced. */
  function restoreRun(scores) {
    const saved = readJson(LAST_KEY);
    if (!saved || !MODES[saved.mode] || !Array.isArray(saved.answers) || !validScores(saved.scores) || !sameScores(saved.scores, scores)) return false;
    const questions = MODES[saved.mode].questions();
    if (saved.answers.length !== questions.length || !saved.answers.every((a) => RESPONSES.some((r) => r.weight === a))) return false;
    const base = normalizeScores(computeRawScores(questions, saved.answers), computeBounds(questions));
    const beliefs = saved.beliefs && typeof saved.beliefs === 'object' ? saved.beliefs : null;
    const applied = beliefs ? applyBeliefs(base, beliefs) : { scores: base, changes: {} };
    // The saved answers must really lead to these scores, or the explanation would be wrong.
    if (!sameScores(applied.scores, scores)) return false;
    state.mode = saved.mode;
    state.questions = questions;
    state.answers = saved.answers;
    state.baseScores = base;
    state.survey = beliefs ? { beliefs, about: saved.about && typeof saved.about === 'object' ? saved.about : {}, changes: applied.changes } : null;
    return true;
  }

  function readHistory() {
    const list = readJson(HISTORY_KEY);
    if (!Array.isArray(list)) return [];
    return list.filter((h) => h && validScores(h.scores) && MODES[h.mode] && Number.isFinite(Date.parse(h.t)));
  }

  /** Add the result on screen to the history. update: true rewrites the newest entry after an edit. */
  function recordHistory(update) {
    if (state.challenge.target || !state.answers.length) return;
    const list = readHistory();
    const entry = { t: new Date().toISOString(), mode: state.mode, scores: state.scores, match: state.matches[0].ideology.id };
    const newest = list[list.length - 1];
    if (update && newest) { entry.t = newest.t; list[list.length - 1] = entry; }
    else if (!newest || !sameScores(newest.scores, entry.scores)) list.push(entry);
    writeJson(HISTORY_KEY, list.slice(-HISTORY_MAX));
  }

  function forgetHistory() {
    try { localStorage.removeItem(HISTORY_KEY); localStorage.removeItem(LAST_KEY); } catch (err) { /* storage unavailable */ }
    renderHistory();
    renderLastResult();
    toast('Your saved results were removed from this browser');
  }

  const resultLink = (scores) => '?' + AXES.map((a) => `${a.param}=${scores[a.key]}`).join('&');
  const dayLabel = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  function startQuiz() {
    state.questions = MODES[state.mode].questions();
    state.answers = new Array(state.questions.length).fill(null);
    state.index = 0;
    state.friend = null;
    // A dare always starts fresh: answers saved from a real test must not leak into role play.
    const saved = state.challenge.target ? null : loadProgress();
    if (saved && saved.mode === state.mode) {
      state.answers = saved.answers;
      state.index = saved.index;
      toast('Picked up where you left off');
    }
    state.busy = false;
    state.plotAxes = null;
    state.survey = null;
    state.startedAt = Date.now();
    acceptTerms();
    count(state.challenge.target ? 'dares-started' : state.challenge.vs ? 'challenges-started' : 'tests-started');
    el.quizModeLabel.textContent = state.challenge.target ? 'Dare: answer as ' + state.challenge.target.name : MODES[state.mode].label;
    showView('quiz');
    renderQuestion();
  }

  function renderQuestion() {
    const total = state.questions.length;
    const q = state.questions[state.index];
    const axis = leadAxis(q);
    const pad = (n) => String(n).padStart(2, '0');

    // Each question wears the color and shape of the axis it moves most.
    el.questionCard.style.setProperty('--qbg', axis.color);
    el.questionCard.style.setProperty('--qink', axis.ink);
    el.qShapes.forEach((node, i) => { node.className = `s${i + 1} shape-${axis.shape}`; });

    el.counter.textContent = `${pad(state.index + 1)} / ${pad(total)}`;
    el.questionAxis.textContent = axis.name;
    el.questionText.textContent = q.text;
    el.btnBack.disabled = state.index === 0;
    renderProgress(state.index);
    if (state.index >= total - 6) preloadPlotly();

    const previous = state.answers[state.index];
    el.answerList.innerHTML = '';
    RESPONSES.forEach((r, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const side = r.weight > 0 ? ' agree' : r.weight < 0 ? ' disagree' : '';
      btn.className = 'answer-btn' + side + (previous === r.weight ? ' is-selected' : '');
      btn.style.setProperty('--sz', ANSWER_MARK_SIZES[i] + 'px');
      btn.innerHTML = `<span class="mark">${r.label}</span><kbd>${r.key}</kbd>`;
      btn.addEventListener('click', () => answer(r.weight, btn));
      el.answerList.appendChild(btn);
    });
  }

  /** Slide the card out, run the change, slide it back in. */
  function transitionQuestion(change) {
    state.busy = true;
    el.questionCard.classList.add('is-fading');
    setTimeout(() => {
      change();
      el.questionCard.classList.remove('is-fading');
      state.busy = false;
    }, CONFIG.fadeMs);
  }

  function answer(weight, btn) {
    if (state.busy || state.view !== 'quiz') return;
    state.answers[state.index] = weight;

    if (btn) {
      el.answerList.querySelectorAll('.answer-btn').forEach((b) => b.classList.remove('is-selected'));
      btn.classList.add('is-selected');
    }

    const isLast = state.index === state.questions.length - 1;
    if (isLast) {
      state.busy = true;
      renderProgress(state.questions.length);
      setTimeout(finishQuiz, 320);
    } else {
      transitionQuestion(() => {
        state.index += 1;
        saveProgress();
        renderQuestion();
      });
    }
  }

  function goBack() {
    if (state.busy || state.view !== 'quiz' || state.index === 0) return;
    transitionQuestion(() => {
      state.index -= 1;
      renderQuestion();
    });
  }

  function finishQuiz() {
    const bounds = computeBounds(state.questions);
    const raw = computeRawScores(state.questions, state.answers);
    state.baseScores = normalizeScores(raw, bounds);
    state.scores = state.baseScores;
    state.matches = matchIdeologies(state.scores);
    state.busy = false;
    if (state.challenge.target) {
      // A dare is role play, so there is no survey and nothing is ever added to the statistics.
      state.survey = null;
      clearProgress();
      writeScoresToUrl(state.scores);
      showView('results');
      renderResults('You answered this one in character');
      count('dares-finished');
      return;
    }
    showView('survey');
    renderSurvey();
    el.surveyReview.open = false;
    renderAnswerReview(el.surveyReviewList);
  }

  /* ------------------------------------------------------------------ */
  /* 5b. THE END SURVEY                                                  */
  /* ------------------------------------------------------------------ */

  const TERMS_KEY = 'ethoscales.terms.v1';
  const SHARED_KEY = 'ethoscales.shared.v1';

  function store(key, value) {
    try {
      if (value === undefined) return window.localStorage.getItem(key);
      window.localStorage.setItem(key, value);
    } catch (err) { /* private windows can block storage; nothing depends on it */ }
    return null;
  }

  function acceptTerms() {
    store(TERMS_KEY, '1');
    el.termsBar.hidden = true;
  }

  function countryOptions() {
    let names = null;
    try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (err) { /* old browser */ }
    return SURVEY_COUNTRIES
      .map((code) => ({ code, name: names ? names.of(code) : code }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => `<option value="${c.code}">${c.name}</option>`).join('') + '<option value="other">Somewhere else</option>';
  }

  function renderSurvey() {
    const collecting = Boolean(CONFIG.collectUrl);
    el.surveyTitle.textContent = collecting ? 'Want to help out?' : 'One last thing';
    el.surveyPitch.textContent = collecting
      ? 'Your result is ready. Before you see it, would you mind answering a few quick questions? They are all optional. If you share them, they go into our statistics with no name attached, and they help us see how views differ by country, age and belief.'
      : 'Your result is ready. Before you see it, here are a few quick questions. They are all optional, and what you say you believe counts a little toward where you land.';
    el.surveyShare.hidden = !collecting;
    el.surveyKeep.textContent = collecting ? 'See my result without sharing' : 'See my result';
    el.surveyKeep.className = collecting ? 'btn is-paper' : 'btn is-red is-big';
    el.surveySmall.innerHTML = (collecting
      ? 'Pressing Share saves your scores and these answers as one anonymous row, which may include your political and religious views. '
      : '') + 'The five belief questions shift your scores slightly. The rest never change your result. <a href="legal.html#privacy" target="_blank" rel="noopener">How this is handled</a>';

    el.surveyBeliefs.innerHTML = SURVEY_BELIEFS.map((q) => `
      <fieldset>
        <legend>${q.text}</legend>
        <div class="opts">${q.options.map((o) => `<label><input type="radio" name="b-${q.id}" value="${o.v}" /> ${o.label}</label>`).join('')}</div>
      </fieldset>`).join('');

    const select = (id, label, options) => `
      <label class="field"><span>${label}</span>
        <select id="s-${id}"><option value="">Prefer not to say</option>${options}</select>
      </label>`;
    el.surveyAbout.innerHTML = select('country', 'Country', countryOptions()) +
      SURVEY_ABOUT.map((q) => select(q.id, q.label, q.options.map((o) => `<option>${o}</option>`).join(''))).join('');
    el.surveyWebsite.value = '';
  }

  /** Read the form into { beliefs, about }. Unanswered questions are left out. */
  function readSurvey() {
    const beliefs = {};
    SURVEY_BELIEFS.forEach((q) => {
      const picked = el.surveyForm.querySelector(`input[name="b-${q.id}"]:checked`);
      if (picked) beliefs[q.id] = picked.value;
    });
    const about = {};
    ['country'].concat(SURVEY_ABOUT.map((q) => q.id)).forEach((id) => {
      const value = $('#s-' + id).value;
      if (value) about[id] = value;
    });
    return { beliefs, about };
  }

  /** Scores after the belief answers are added. Returns { scores, changes }. */
  function applyBeliefs(base, beliefs) {
    const delta = {};
    SURVEY_BELIEFS.forEach((q) => {
      const option = q.options.find((o) => o.v === beliefs[q.id]);
      if (!option) return;
      Object.keys(option.nudge).forEach((k) => { delta[k] = (delta[k] || 0) + option.nudge[k]; });
    });
    const scores = {};
    const changes = {};
    AXIS_KEYS.forEach((k) => {
      scores[k] = round1(clamp(base[k] + (delta[k] || 0), 0, 100));
      if (scores[k] !== base[k]) changes[k] = round1(scores[k] - base[k]);
    });
    return { scores, changes };
  }

  /**
   * Send one anonymous row. Only ever called from the Share button, and only
   * for a test this browser actually finished, which keeps bots and repeat
   * sends out of the numbers. The collector checks the same things again.
   */
  function sendSurvey(survey) {
    if (!CONFIG.collectUrl) return false;
    if (el.surveyWebsite.value) return false;                       // hidden field only bots fill in
    if (survey.about.age === 'Under 13') return false;               // never collected
    if (state.answers.length === 0 || state.answers.some((a) => a === null)) return false;
    const signature = AXIS_KEYS.map((k) => state.baseScores[k]).join(',');
    if (store(SHARED_KEY) === signature) return false;               // this result was already counted

    const row = Object.assign({
      mode: state.mode,
      match: matchIdeologies(state.baseScores)[0].ideology.id,
      seconds: Math.round((Date.now() - state.startedAt) / 1000),
      website: ''
    }, survey.about, survey.beliefs, state.baseScores);
    try {
      // text/plain keeps this a simple request, so no preflight is needed.
      fetch(CONFIG.collectUrl, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(row) }).catch(() => {});
    } catch (err) { return false; }
    store(SHARED_KEY, signature);
    return true;
  }

  /** kind: 'share' sends and applies, 'keep' applies without sending, 'skip' ignores the form. */
  function completeSurvey(kind) {
    if (state.view !== 'survey') return;
    let sent = false;
    if (kind === 'skip') {
      state.survey = null;
      state.scores = state.baseScores;
    } else {
      const answers = readSurvey();
      const applied = applyBeliefs(state.baseScores, answers.beliefs);
      state.survey = { beliefs: answers.beliefs, about: answers.about, changes: applied.changes };
      state.scores = applied.scores;
      if (kind === 'share') sent = sendSurvey(state.survey);
    }
    state.matches = matchIdeologies(state.scores);
    const home = state.survey ? state.survey.about.country : '';
    state.partyGroup = home === 'GB' ? 'uk' : home === 'US' ? 'us' : 'all';
    // Anyone else who names their country starts on that country's parties, when the list has some.
    let homeName = '';
    try { homeName = home && home !== 'other' ? new Intl.DisplayNames(['en'], { type: 'region' }).of(home) : ''; } catch (err) { /* old browser */ }
    state.partyCountry = state.partyGroup === 'all' && PARTY_COUNTRIES.includes(homeName) ? homeName : '';
    state.partyShowAll = false;
    clearProgress();
    writeScoresToUrl(state.scores);
    saveRun();
    recordHistory(false);
    showView('results');
    renderResults(state.survey && Object.keys(state.survey.changes).length ? 'From your answers and beliefs' : 'From your answers');
    if (sent) toast('Thanks. Your anonymous result was added.');
    count('tests-finished');
    count('finished-' + state.mode);
    if (state.challenge.vs) count('challenges-finished');
  }

  /* ------------------------------------------------------------------ */
  /* 6. RESULTS                                                          */
  /* ------------------------------------------------------------------ */

  function renderResults(sourceLabel, quiet) {
    const scores = state.scores;
    const top = state.matches[0];

    el.resultVector.textContent = AXES.map((a) => `${a.key} ${fmt(scores[a.key])}`).join(' / ');
    el.resultSource.textContent = sourceLabel || '';
    el.shareUrl.value = window.location.href;
    // A friend who challenged you is added to the comparison without you pasting anything.
    if (state.challenge.vs && !state.friend && state.answers.length) {
      state.friend = { scores: state.challenge.vs, matches: matchIdeologies(state.challenge.vs) };
    }
    renderChallenge();

    renderMatchCard(top);
    renderHighlights(scores);
    // quiet: an answer was just edited, so the page updates in place with no entrance animation.
    if (!quiet) {
      countUpHighlights();
      revealVerdict();
      revealSectionsOnScroll();
    }
    renderFullRanking();
    renderCompare();
    renderFigure(top.ideology);
    renderAxisBars(scores);
    renderSaid();
    renderAnswersPanel();
    renderHistory();
    renderShelf();
    renderClassic(scores, top.ideology);
    renderParties();
    // A link ending in #dodecahedron opens straight on that view.
    const toDodeca = window.location.hash === '#dodecahedron';
    if (toDodeca) state.plotMode = 'dodeca';
    renderPlotPickers(scores);
    renderCompasses(scores, top.ideology);

    // Plotly needs a visible container with a real width, so wait a frame.
    requestAnimationFrame(() => {
      renderPlot3D(scores);
      if (toDodeca) setTimeout(() => el.plotCaption.scrollIntoView({ block: 'start' }), 400);
    });

    // The card preview draws after web fonts are ready so text measures right.
    buildResultCard().then((canvas) => {
      el.cardPreview.src = canvas.toDataURL('image/png');
    }).catch((err) => console.warn('Card preview failed:', err));
    if (navigator.share) prepareStoryFile();
  }

  const REDUCED_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Count a percentage up from zero. Skipped for people who ask for less motion. */
  function countUp(node, value) {
    const final = fmt(value) + '%';
    if (REDUCED_MOTION || !window.requestAnimationFrame) { node.textContent = final; return; }
    const start = performance.now();
    const duration = 700;
    const token = (node.dataset.count = String(start)); // a newer count cancels an older one
    function frame(now) {
      if (node.dataset.count !== token) return;
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      node.textContent = t < 1 ? fmt(value * eased) + '%' : final;
      if (t < 1) requestAnimationFrame(frame);
    }
    node.textContent = '0.0%';
    requestAnimationFrame(frame);
  }

  /** Replay the verdict's entrance: each line rises in a beat after the one above. */
  function revealVerdict() {
    const verdict = el.matchName.closest('.verdict');
    Array.from(el.matchName.parentElement.children).forEach((child, i) => child.style.setProperty('--i', i));
    verdict.classList.remove('is-revealing');
    void verdict.offsetWidth; // restart the animation
    verdict.classList.add('is-revealing');
  }

  /** Shrink the big match name until its longest word fits the column. */
  function fitMatchName() {
    const node = el.matchName;
    node.style.fontSize = '';
    let size = parseFloat(getComputedStyle(node).fontSize);
    while (node.scrollWidth > node.clientWidth + 1 && size > 30) {
      size -= 4;
      node.style.fontSize = size + 'px';
    }
  }

  function renderMatchCard(top) {
    el.matchName.textContent = top.ideology.name;
    fitMatchName();
    el.matchSymbol.innerHTML = SYMBOLS.svg(top.ideology);
    el.matchFamily.textContent = top.ideology.family ? top.ideology.family + ' family' : '';
    const src = top.ideology.source;
    // Meme ideologies have no founding text, so they carry a note instead.
    el.matchSource.textContent = src.note || `Defined from: ${src.author}, ${src.work} (${src.year})`;
    countUp(el.matchScore, top.compatibility);
    el.matchDistance.textContent = 'Distance ' + top.distance.toFixed(2);
    el.matchTagline.textContent = top.ideology.tagline;
    el.matchDesc.textContent = top.ideology.desc;
    el.matchPage.hidden = !canDare(top.ideology);
    el.matchPage.href = `ideology/${top.ideology.id}.html`;
    el.matchPage.textContent = `Read the full page on ${top.ideology.name}`;

    el.matchList.innerHTML = state.matches.slice(0, 5).map((m, i) => `
      <li style="--i:${i}">
        <span class="rk">${i + 1}</span>
        <span class="sym">${SYMBOLS.svg(m.ideology)}</span>
        <span class="nm">${m.ideology.name}<small>${m.ideology.figure.name}</small></span>
        <span class="pc num">${fmt(m.compatibility)}%</span>
      </li>`).join('');

    const far = state.matches[state.matches.length - 1];
    el.matchOpposite.innerHTML = `${far.ideology.name}<small>${fmt(far.compatibility)}% match / distance ${far.distance.toFixed(2)}</small>`;
  }

  /** The three axes where this person sits furthest from the middle. */
  function renderHighlights(scores) {
    const ranked = AXES.map((a) => ({ a, v: scores[a.key], spread: Math.abs(scores[a.key] - 50) })).sort((p, q) => q.spread - p.spread);
    if (ranked[0].spread < 8) {
      el.highlights.innerHTML = '<div class="hl-flat"><b>Dead centre</b><span>You sit close to the middle on all thirteen axes, so there are no strong positions to report.</span></div>';
      return;
    }
    el.highlights.innerHTML = ranked.slice(0, 3).map(({ a, v }) => {
      const high = v >= 50;
      const pole = high ? a.high : a.low;
      return `
        <div class="hl" style="--c:${a.color};--k:${a.ink}">
          <div class="shape shape-${a.shape}" aria-hidden="true"></div>
          <span class="label">${a.name}</span>
          <b class="num" data-to="${Math.round(high ? v : 100 - v)}">${Math.round(high ? v : 100 - v)}%</b>
          <strong>${pole.label}</strong>
        </div>`;
    }).join('');
  }

  /** Count the big numbers in the strongest positions strip up from zero. */
  function countUpHighlights() {
    if (REDUCED_MOTION || !window.requestAnimationFrame) return;
    el.highlights.querySelectorAll('b[data-to]').forEach((node, n) => {
      const target = Number(node.dataset.to);
      const start = performance.now() + n * 90;
      node.textContent = '0%';
      (function frame(now) {
        const t = Math.max(0, Math.min(1, (now - start) / 650));
        node.textContent = Math.round(target * (1 - Math.pow(1 - t, 3))) + '%';
        if (t < 1) requestAnimationFrame(frame);
      })(performance.now());
    });
  }

  /** Let each section of the results rise in once, the first time it scrolls into view. */
  let revealObserver = null;
  function revealSectionsOnScroll() {
    const sections = Array.from(document.querySelectorAll('#view-results .board > *'));
    sections.forEach((node) => node.classList.remove('will-reveal', 'is-in'));
    if (REDUCED_MOTION || !('IntersectionObserver' in window)) return;
    if (revealObserver) revealObserver.disconnect();
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        revealObserver.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    sections.forEach((node) => { node.classList.add('will-reveal'); revealObserver.observe(node); });
    // Safety net: never leave anything hidden if the observer does not fire.
    setTimeout(() => sections.forEach((node) => {
      const box = node.getBoundingClientRect();
      if (box.top < window.innerHeight && box.bottom > 0) node.classList.add('is-in');
    }), 1200);
  }

  /** Every ideology in order of closeness, tucked inside a fold out. */
  function renderFullRanking() {
    el.rankSummary.textContent = `See all ${state.matches.length} ranked`;
    el.rankAll.innerHTML = state.matches.map((m, i) => `
      <li>
        <span class="rk num">${i + 1}</span>
        <span class="sym">${SYMBOLS.svg(m.ideology)}</span>
        <span class="nm">${m.ideology.name}<small>${m.ideology.family}</small></span>
        <span class="pc num">${fmt(m.compatibility)}%</span>
      </li>`).join('');
  }

  /* ------------------------------- compare -------------------------------- */

  /** How alike two people are, on the same scale as the ideology match score. */
  /* ------------------------------ Challenges ------------------------------ */

  function ordinal(n) {
    const tail = n % 100;
    if (tail >= 11 && tail <= 13) return n + 'th';
    return n + (['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  }

  function renderChallenge() {
    const c = state.challenge;
    const mine = state.answers.length > 0;
    const top = state.matches[0].ideology;
    const options = IDEOLOGIES.filter(canDare).sort((a, b) => a.name.localeCompare(b.name));
    // Daring someone to be your opposite is the most fun, so that is what the list opens on.
    const opposite = state.matches.slice().reverse().find((m) => canDare(m.ideology));
    const preset = c.target ? c.target.id : (opposite ? opposite.ideology.id : options[0].id);
    el.chIdeology.innerHTML = options.map((i) => `<option value="${i.id}"${i.id === preset ? ' selected' : ''}>${i.name}</option>`).join('');

    renderDareNumber();
    // Someone looking at a result they were sent has nothing of their own to send yet,
    // so for them the button becomes an invitation to take the test and compare.
    $('#challenge').hidden = !mine;
    $('#hero-challenge').textContent = mine ? 'Challenge a friend' : 'Take the test and compare';
    $('#hero-challenge-note').textContent = mine
      ? 'Send a link and see how alike you two are.'
      : 'Answer it yourself and see how alike you are to this result.';
    $('#share-challenge').hidden = !mine;
    $('#ch-compare-done').hidden = true;
    $('#ch-dare-done').hidden = true;

    const box = el.challengeResult;
    box.hidden = !(c.target || (c.vs && state.friend && mine));
    if (c.target) {
      const close = similarity(state.scores, c.target.coords);
      const place = state.matches.findIndex((m) => m.ideology.id === c.target.id) + 1;
      let verdict = '';
      if (c.best !== null) {
        const who = mine ? 'you' : 'they';
        verdict = close > c.best ? ` The number to beat was ${fmt(c.best)}%, so ${who} won this one.` : ` The number to beat was ${fmt(c.best)}%, so ${who} fell a little short.`;
      }
      box.innerHTML = `
        <div>
          <div class="label">${mine ? 'How the dare went' : 'Someone tried a dare'}</div>
          <h2 class="display">Become ${c.target.name}</h2>
          <p>${mine ? 'You' : 'They'} got ${fmt(close)}% of the way there. Out of ${IDEOLOGIES.length} ideologies it was ${mine ? 'your' : 'their'} ${ordinal(place)} closest.${verdict}</p>
        </div>
        <div class="big">${fmt(close)}%</div>
        <div class="acts">
          ${mine ? '<button type="button" class="btn is-paper" data-ch="pass">Pass the dare on</button><button type="button" class="btn is-paper" data-ch="again">Try again</button>'
                 : '<button type="button" class="btn is-paper" data-ch="take">Try it yourself</button>'}
        </div>`;
    } else if (!box.hidden) {
      const alike = similarity(state.scores, state.friend.scores);
      box.innerHTML = `
        <div>
          <div class="label">How alike you are</div>
          <h2 class="display">You and your friend</h2>
          <p>They got ${state.friend.matches[0].ideology.name} and you got ${top.name}. Scroll down to see what you agree on and where you clash. Their dot is on the maps too.</p>
        </div>
        <div class="big">${fmt(alike)}%</div>
        <div class="acts"><button type="button" class="btn is-paper" data-ch="back">Show them your result</button></div>`;
    }
  }

  const pageBase = () => window.location.origin + window.location.pathname;

  /** Hand a link to the phone's share sheet, or copy it where there is none. */
  /**
   * Hand a link to the phone's share sheet, or copy it where there is none.
   * Resolves to 'shared', 'copied', 'cancelled' or 'failed' so the page can say what happened.
   */
  async function sendLink(url, text) {
    try {
      if (navigator.share) { await navigator.share({ title: 'EthosScales', text, url }); return 'shared'; }
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
    }
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(url);
      else legacyCopy(url);
      toast('Challenge link copied');
      return 'copied';
    } catch (err) {
      toast('Copy failed. Try again.');
      return 'failed';
    }
  }

  /** Say what just happened right beside the button, since a toast is easy to miss. */
  function showSent(node, outcome) {
    if (!node || outcome === 'cancelled') return;
    node.hidden = false;
    node.textContent = outcome === 'shared' ? 'Sent. You will see how you compare once they finish.'
      : outcome === 'copied' ? 'Link copied. Now paste it to a friend.'
      : 'That did not work. Try again.';
  }

  async function sendCompareChallenge(doneNode) {
    count('challenges-sent');
    const url = pageBase() + '?vs=' + AXES.map((a) => state.scores[a.key]).join(',');
    const outcome = await sendLink(url, `I got ${state.matches[0].ideology.name} on EthosScales. Take it and let us see how alike we actually are.`);
    showSent(doneNode, outcome);
  }

  async function sendDare(id, doneNode) {
    const target = IDEOLOGIES.find((i) => i.id === id && canDare(i));
    if (!target) return;
    count('dares-sent');
    // The score to beat is how close the sender is. In a dare they answered, that is their attempt.
    const best = fmt(Math.max(similarity(state.scores, target.coords), state.challenge.target && state.challenge.target.id === id && state.challenge.best !== null ? state.challenge.best : 0));
    const url = `${pageBase()}?target=${target.id}&best=${best}`;
    const outcome = await sendLink(url, `Bet you cannot answer like a true believer in ${target.name}. I got ${best}%. Think you can beat that?`);
    showSent(doneNode, outcome);
  }

  /** The line under the dare: how close the sender is to the ideology picked, which is the number to beat. */
  function renderDareNumber() {
    const target = IDEOLOGIES.find((i) => i.id === el.chIdeology.value);
    if (!target || !state.scores) return;
    el.chBeat.textContent = `You are ${fmt(similarity(state.scores, target.coords))}% close to ${target.name}, so that is the number they have to beat.`;
  }

  function startDare(id, best) {
    const target = IDEOLOGIES.find((i) => i.id === id && canDare(i));
    if (!target) return;
    retake();
    state.challenge = { vs: null, target, best };
    try { window.history.pushState({}, '', `${window.location.pathname}?target=${target.id}${best !== null ? '&best=' + best : ''}`); } catch (err) { /* ignore */ }
    renderChallengeBanner();
  }

  function onChallengeAction(kind) {
    const c = state.challenge;
    if (kind === 'pass') sendDare(c.target.id, null);
    else if (kind === 'again') startDare(c.target.id, c.best);
    else if (kind === 'take') startDare(c.target.id, round1(similarity(state.scores, c.target.coords)));
    else if (kind === 'back') sendLink(window.location.href, `I got ${state.matches[0].ideology.name} on EthosScales. Here is my result.`);
  }

  function similarity(a, b) {
    const d = Math.sqrt(AXIS_KEYS.reduce((s, k) => s + Math.pow(a[k] - b[k], 2), 0));
    return Math.max(0, 100 - d / (2 * Math.sqrt(AXIS_KEYS.length / 6)));
  }

  function compareWithLink(text) {
    let search = '';
    try { search = new URL(text.trim()).search; } catch (err) { search = text.trim().replace(/^[^?]*\?/, '?'); }
    const scores = readScoresFromUrl(search);
    if (!scores) {
      toast('That does not look like a result link');
      return;
    }
    state.friend = { scores, matches: matchIdeologies(scores) };
    renderCompare();
    renderCompasses(state.scores, state.matches[0].ideology);
    toast('Friend added to your compasses');
  }

  function renderCompare() {
    const friend = state.friend;
    if (!friend) { el.compareOut.innerHTML = ''; return; }
    const diffs = AXES.map((a) => ({ a, you: state.scores[a.key], them: friend.scores[a.key], gap: Math.abs(state.scores[a.key] - friend.scores[a.key]) }))
      .sort((p, q) => q.gap - p.gap);
    const side = (a, v) => (v >= 50 ? a.high.short : a.low.short);
    const row = (d) => `<li><b>${d.a.name}</b><span>You: ${side(d.a, d.you)} ${Math.round(Math.max(d.you, 100 - d.you))}%</span><span>Them: ${side(d.a, d.them)} ${Math.round(Math.max(d.them, 100 - d.them))}%</span></li>`;
    el.compareOut.innerHTML = `
      <div class="cmp-head">
        <span class="cmp-score num">${fmt(similarity(state.scores, friend.scores))}%</span>
        <span class="label">alike<br />Their closest match: ${friend.matches[0].ideology.name}</span>
      </div>
      <div class="cmp-cols">
        <div><div class="label">Where you clash most</div><ul>${diffs.slice(0, 3).map(row).join('')}</ul></div>
        <div><div class="label">Where you agree most</div><ul>${diffs.slice(-3).reverse().map(row).join('')}</ul></div>
      </div>`;
  }

  /* ------------------------------ portraits ------------------------------ */

  function figureSrc(ideology) {
    if (ideology.restricted) return null; // no portrait for hateful or violent extremist entries
    return FIGURE_CREDITS[ideology.id] ? `figures/${ideology.id}.jpg` : null;
  }

  /** First and last initial only, so long names never spell an unintended word. */
  function initials(name) {
    const words = name.split(/\s+/).filter((w) => /^[A-Za-zÀ-ÿ]/.test(w));
    if (!words.length) return '?';
    const first = words[0][0];
    const last = words.length > 1 ? words[words.length - 1][0] : '';
    return (first + last).toUpperCase();
  }

  function figureCreditLine(ideology) {
    const c = FIGURE_CREDITS[ideology.id];
    return c ? `Portrait: ${c.author}, ${c.license}, via Wikimedia Commons` : '';
  }

  /** The thinker behind the closest ideology: a portrait, or a name plate if there is none. */
  function renderFigure(ideology) {
    const src = figureSrc(ideology);
    const fig = ideology.figure;
    el.figure.innerHTML = `
      ${src
        ? `<img src="${src}" alt="Portrait of ${fig.name}" />`
        : `<div class="plate" aria-hidden="true">${initials(fig.name)}</div>`}
      <div class="cap">
        <div class="label">The thinker behind it</div>
        <b>${fig.name}</b>
        <span>${fig.years}</span>
      </div>`;
    el.figureCredit.textContent = figureCreditLine(ideology);
  }

  async function loadFigureCredits() {
    try {
      const res = await fetch('figures/credits.json', { cache: 'no-cache' });
      if (res.ok) FIGURE_CREDITS = await res.json();
    } catch (err) { /* no portraits available, name plates are used */ }
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      if (!src) { resolve(null); return; }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function renderAxisBars(scores) {
    el.axisBars.innerHTML = AXES.map((a) => {
      const high = scores[a.key];
      const low = round1(100 - high);
      const lowWins = low >= high;
      return `
        <div class="axis-row">
          <div class="label">${a.name}</div>
          <div class="poles">
            <div class="pole${lowWins ? ' is-win' : ''}"><b class="num">${fmt(low)}%</b><span>${a.low.label}</span></div>
            <div class="pole${lowWins ? '' : ' is-win'}"><b class="num">${fmt(high)}%</b><span>${a.high.label}</span></div>
          </div>
          <div class="dual-bar" role="img" aria-label="${a.name}: ${fmt(low)}% ${a.low.label}, ${fmt(high)}% ${a.high.label}">
            <span data-w="${low}" style="width:50%;background:${a.color}"></span>
          </div>
          ${renderWhy(a)}
        </div>`;
    }).join('');

    // Animate from the 50/50 midpoint to the real split.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.axisBars.querySelectorAll('.dual-bar > span').forEach((span) => {
        span.style.width = span.dataset.w + '%';
      });
    }));
  }

  /* ------------------------ Why you got each score ------------------------ */

  const hasOwnAnswers = () => state.answers.length > 0 && state.questions.length === state.answers.length && !state.answers.some((a) => a === null || a === undefined);
  const escapeHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const responseFor = (weight) => RESPONSES.find((r) => r.weight === weight);

  /**
   * How far each answer moved one axis, in points on its 0 to 100 scale.
   * A score is 50 + raw / (2 * max) * 100, so one answer moves it by weight * effect / (2 * max) * 100.
   */
  function axisMoves(axisKey) {
    const max = computeBounds(state.questions)[axisKey].max;
    if (!max) return [];
    return state.questions
      .map((q, i) => ({ q, i, weight: state.answers[i], points: ((state.answers[i] || 0) * (q.effects[axisKey] || 0)) / (2 * max) * 100 }))
      .filter((m) => Math.abs(m.points) >= 0.05)
      .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  }

  /** The fold under each axis bar: the answers that moved that score the most. Only for a test taken in this browser. */
  function renderWhy(axis) {
    if (!hasOwnAnswers()) return '';
    const moves = axisMoves(axis.key);
    const nudge = state.survey && state.survey.changes[axis.key];
    if (!moves.length && !nudge) return '';
    const toward = (points) => `${fmt(Math.abs(points))} toward ${(points > 0 ? axis.high : axis.low).short}`;
    const rows = moves.slice(0, 5).map((m) => `
      <li><span class="st">${escapeHtml(m.q.text)}</span><span class="mv"><b>${responseFor(m.weight).label}</b> ${toward(m.points)}</span></li>`).join('');
    const rest = moves.length > 5 ? `<li class="more">${moves.length - 5} more answers moved this axis by smaller amounts. Every one is listed under Your answers.</li>` : '';
    const belief = nudge ? `<li class="more">Your belief answers at the end added ${toward(nudge)}.</li>` : '';
    return `
      <details class="why">
        <summary>What moved this</summary>
        <ul>${rows}${rest}${belief}</ul>
      </details>`;
  }

  /** What one statement moves, in words: "Economy toward Market, Structure toward Decentralised". */
  function effectLine(q, weight) {
    return Object.keys(q.effects).filter((k) => AXIS_BY_KEY[k]).map((k) => {
      const axis = AXIS_BY_KEY[k];
      const sign = q.effects[k] * (weight || 1);
      return `${axis.name} toward ${(sign > 0 ? axis.high : axis.low).short}`;
    }).join(', ');
  }

  /** Every statement with the answer given, each one a row of five buttons that can change it. */
  function renderAnswerReview(container) {
    if (!container) return;
    if (!hasOwnAnswers()) { container.innerHTML = ''; return; }
    container.innerHTML = state.questions.map((q, i) => {
      const axis = leadAxis(q);
      const weight = state.answers[i];
      const moved = weight === 0 ? 'Neutral, so it moved nothing' : (weight > 0 ? 'Agreeing' : 'Disagreeing') + ' moved ' + effectLine(q, weight);
      return `
        <li>
          <div class="rv-q"><span class="rv-n num" style="--c:${axis.color};--k:${axis.ink}">${i + 1}</span><p>${escapeHtml(q.text)}<small>${moved}</small></p></div>
          <div class="rv-a" role="group" aria-label="Your answer to statement ${i + 1}">
            ${RESPONSES.map((r) => `<button type="button" data-q="${i}" data-w="${r.weight}" aria-pressed="${r.weight === weight}"${r.weight === weight ? ' class="is-on"' : ''}>${r.label.replace(' / Unsure', '')}</button>`).join('')}
          </div>
        </li>`;
    }).join('');
  }

  function renderAnswersPanel() {
    const mine = hasOwnAnswers() && !state.challenge.target;
    el.answersWrap.hidden = !mine;
    renderAnswerReview(mine ? el.answersList : null);
    if (!mine) el.answersList.innerHTML = '';
  }

  /** Change one answer from a review list and work the result out again. */
  function editAnswer(button) {
    const index = Number(button.dataset.q);
    const weight = Number(button.dataset.w);
    if (!hasOwnAnswers() || !state.questions[index] || !responseFor(weight) || state.answers[index] === weight) return;
    const list = button.closest('ol');
    const before = button.getBoundingClientRect().top;
    state.answers[index] = weight;
    state.baseScores = normalizeScores(computeRawScores(state.questions, state.answers), computeBounds(state.questions));

    if (state.view === 'survey') {
      // Before the result: only the list needs redrawing.
      state.scores = state.baseScores;
      state.matches = matchIdeologies(state.scores);
      renderAnswerReview(list);
    } else {
      const applied = state.survey ? applyBeliefs(state.baseScores, state.survey.beliefs) : { scores: state.baseScores, changes: {} };
      if (state.survey) state.survey.changes = applied.changes;
      state.scores = applied.scores;
      state.matches = matchIdeologies(state.scores);
      writeScoresToUrl(state.scores, true);
      saveRun();
      recordHistory(true);
      renderResults('From your edited answers', true);
      toast(`Updated. Your closest match is ${state.matches[0].ideology.name}.`);
    }
    // Keep the edited row where it was on screen, and keep the keyboard on it.
    const again = list.querySelector(`button[data-q="${index}"][data-w="${weight}"]`);
    if (again) {
      window.scrollBy(0, again.getBoundingClientRect().top - before);
      again.focus({ preventScroll: true });
    }
  }

  /* ------------------------- Your results over time ------------------------ */

  function renderHistory() {
    const list = readHistory();
    const mine = hasOwnAnswers() && !state.challenge.target;
    const at = list.findIndex((h) => sameScores(h.scores, state.scores));
    el.historyWrap.hidden = !(mine && list.length);
    if (el.historyWrap.hidden) { el.history.innerHTML = ''; return; }

    const name = (id) => { const found = IDEOLOGIES.find((i) => i.id === id); return found ? found.name : 'Unknown'; };
    const previous = at > 0 ? list[at - 1] : null;
    let since = '<p class="hi-note">This is the first result saved in this browser. Take the test again another day and you will see here what changed.</p>';
    if (previous) {
      const moves = AXES.map((a) => ({ a, d: round1(state.scores[a.key] - previous.scores[a.key]) })).filter((m) => m.d !== 0)
        .sort((p, q) => Math.abs(q.d) - Math.abs(p.d));
      const matchLine = previous.match === state.matches[0].ideology.id
        ? `Your closest match is still <b>${escapeHtml(name(previous.match))}</b>.`
        : `Your closest match went from <b>${escapeHtml(name(previous.match))}</b> to <b>${escapeHtml(state.matches[0].ideology.name)}</b>.`;
      since = `<p class="hi-note">Since your result on ${dayLabel(previous.t)}, you are ${fmt(similarity(state.scores, previous.scores))}% alike to who you were then. ${matchLine}</p>` +
        (moves.length ? `<ul class="changes">${moves.slice(0, 5).map((m) => `<li><span>${m.a.name}</span><span>${fmt(Math.abs(m.d))} toward ${(m.d > 0 ? m.a.high : m.a.low).short}</span></li>`).join('')}</ul>` : '');
    }
    const rows = list.slice().reverse().map((h) => {
      const current = sameScores(h.scores, state.scores);
      return `<li${current ? ' class="is-now"' : ''}><span class="when num">${dayLabel(h.t)}</span><span class="what">${escapeHtml(name(h.match))}<small>${MODES[h.mode].label}</small></span>${current ? '<span class="open">On screen</span>' : `<a class="open" href="${resultLink(h.scores)}">Open</a>`}</li>`;
    }).join('');
    el.history.innerHTML = `${since}
      <ol class="hi-list">${rows}</ol>
      <p class="hi-foot">Kept in this browser only, up to ${HISTORY_MAX} results. <button type="button" class="link-btn" data-forget>Forget my history</button></p>`;
  }

  /** On the start page: a line pointing back at the newest saved result. */
  function renderLastResult() {
    const node = el.lastResult;
    if (!node) return;
    const list = readHistory();
    const newest = list[list.length - 1];
    const found = newest && IDEOLOGIES.find((i) => i.id === newest.match);
    node.hidden = !found;
    node.innerHTML = found ? `Last time, on ${dayLabel(newest.t)}, you got <b>${escapeHtml(found.name)}</b>. <a href="${resultLink(newest.scores)}">Open that result</a>` : '';
  }

  /* ------------------- What you said vs what you scored ------------------- */

  function renderSaid() {
    const survey = state.survey;
    const base = state.baseScores;
    const has = survey && base && (survey.beliefs.label || Object.keys(survey.changes).length);
    el.saidWrap.hidden = !has;
    if (!has) return;

    let line = '';
    const question = SURVEY_BELIEFS.find((q) => q.id === 'label');
    const option = question.options.find((o) => o.v === survey.beliefs.label);
    if (option && option.check) {
      const axis = AXIS_BY_KEY[option.check.axis];
      const score = base[axis.key];
      const fits = (score >= 50) === option.check.high;
      line = `You call yourself <b>${option.label}</b>. On ${axis.name} your answers scored ${fmt(score)}, which leans <b>${(score >= 50 ? axis.high : axis.low).short}</b>. ${fits ? 'The label fits.' : 'That does not match the label. It is common, and worth a think.'}`;
    } else if (option && option.v === 'centrist') {
      const far = AXIS_BY_KEY[mostPolarizedAxes(base, 1)[0]];
      const gap = Math.abs(base[far.key] - 50);
      line = `You call yourself a <b>Centrist</b>. Your furthest score from the middle is ${far.name} at ${fmt(base[far.key])}. ${gap <= 20 ? 'The label fits.' : 'That is a long way from the centre on that one.'}`;
    } else if (option) {
      line = 'You did not pick a label. Fair enough, your result comes from your answers either way.';
    }

    const changed = Object.keys(survey.changes);
    const list = changed.length
      ? `<p${line ? ' style="margin-top:14px"' : ''}>Your belief answers moved these scores:</p><ul class="changes">${changed.map((k) => `<li><span>${AXIS_BY_KEY[k].name}</span><span>${fmt(base[k])} to ${fmt(state.scores[k])}</span></li>`).join('')}</ul>`
      : '';
    el.said.innerHTML = (line ? `<p>${line}</p>` : '') + list;
  }

  /* --------------------------- Read and watch ---------------------------- */

  function renderShelf() {
    const top = state.matches[0].ideology;
    const q = encodeURIComponent;
    const textCard = (label, ideo, first) => {
      const src = ideo.source;
      if (src.note || ideo.restricted) {
        return `<div class="book${first ? ' first' : ''}"><span class="label">${label}</span><b>${src.note ? ideo.name : src.work}</b><small>${src.note || `${src.author}, ${src.year}`}</small></div>`;
      }
      return `<a class="${first ? 'first' : ''}" href="https://archive.org/search?query=${q(src.work + ' ' + src.author)}" target="_blank" rel="noopener">
        <span class="label">${label}</span><b>${src.work}</b><small>${src.author}, ${src.year}</small><span class="go">Find a free copy</span></a>`;
    };

    const cards = [textCard('Start here: the founding text', top, true)];
    cards.push(`<a href="https://en.wikipedia.org/w/index.php?search=${q(top.name)}" target="_blank" rel="noopener">
      <span class="label">The short introduction</span><b>${top.name} in ten minutes</b><small>An encyclopedia overview to get your bearings</small><span class="go">Read the overview</span></a>`);
    if (!top.restricted) {
      cards.push(`<a href="https://www.youtube.com/results?search_query=${q(top.name + ' explained')}" target="_blank" rel="noopener">
        <span class="label">Watch</span><b>${top.name} explained</b><small>Pick from the best videos people have made on this</small><span class="go">See the videos</span></a>`);
    }
    if (top.listen) {
      cards.push(`<a href="${top.listen.url}" target="_blank" rel="noopener">
        <span class="label">Listen</span><b>${top.listen.title}</b><small>${top.listen.by}. ${top.listen.note}</small><span class="go">Play it</span></a>`);
    }
    state.matches.slice(1).filter((m) => !m.ideology.restricted && !m.ideology.source.note).slice(0, 2)
      .forEach((m) => cards.push(textCard('Close to you: ' + m.ideology.name, m.ideology, false)));
    const far = state.matches.slice().reverse().find((m) => !m.ideology.restricted && !m.ideology.source.note);
    if (far) cards.push(textCard('Know the other side: ' + far.ideology.name, far.ideology, false));
    el.shelf.innerHTML = cards.join('');
  }

  /* --------------------------- Classic compass --------------------------- */

  /** The familiar two axis compass: economic left to right, libertarian to authoritarian. */
  function classicPoint(c) {
    return {
      x: 100 - (c.econ * 0.6 + c.own * 0.4),
      y: c.rule * 0.45 + c.rights * 0.35 + c.struct * 0.2
    };
  }

  function renderClassic(scores, matchIdeology) {
    const you = classicPoint(scores);
    const right = you.x >= 50;
    const up = you.y >= 50;
    const quads = [
      { name: 'Authoritarian Left', color: '#F0867C', css: 'left:0;top:0', on: !right && up },
      { name: 'Authoritarian Right', color: '#7FB2EA', css: 'right:0;top:0', on: right && up },
      { name: 'Libertarian Left', color: '#8FD19E', css: 'left:0;bottom:0', on: !right && !up },
      { name: 'Libertarian Right', color: '#C4A1E8', css: 'right:0;bottom:0', on: right && !up }
    ];
    const ghosts = IDEOLOGIES.map((ideo) => {
      const p = classicPoint(ideo.coords);
      return `<span class="ghost${ideo.id === matchIdeology.id ? ' is-match' : ''}" title="${ideo.name}" style="left:${p.x.toFixed(1)}%;top:${(100 - p.y).toFixed(1)}%"></span>`;
    }).join('');
    const friend = state.friend ? classicPoint(state.friend.scores) : null;
    // Shown on the same scale the original test uses: minus ten to plus ten.
    const tenX = ((you.x - 50) / 5).toFixed(1);
    const tenY = ((you.y - 50) / 5).toFixed(1);

    el.classic.innerHTML = `
      <div class="edge">Authoritarian</div>
      <div class="compass" style="--dot:#111111">
        ${quads.map((qd) => `<span class="quad${qd.on ? ' is-you' : ''}" style="${qd.css};background:${qd.color}"></span>`).join('')}
        <span class="axis-line" style="left:0;right:0;top:calc(50% - 1px);height:2px"></span>
        <span class="axis-line" style="top:0;bottom:0;left:calc(50% - 1px);width:2px"></span>
        ${ghosts}
        ${friend ? `<span class="friend-dot" title="Your friend" style="left:${friend.x}%;top:${100 - friend.y}%"></span>` : ''}
        <span class="user-dot" title="You" style="left:${you.x}%;top:${100 - you.y}%"></span>
      </div>
      <div class="lr"><span>Left</span><span>Libertarian</span><span>Right</span></div>
      <p class="where">You are in <b>${quads.find((qd) => qd.on).name}</b>. Economic ${tenX}, social ${tenY}, on the usual scale of minus ten to ten.</p>`;
  }

  /* ------------------------------- Parties ------------------------------- */

  function partyInitials(name) {
    return name.replace(/\b(of|the|and|for)\b/gi, '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 3).join('').toUpperCase();
  }

  const PARTY_COUNTRIES = Array.from(new Set(PARTIES.map((p) => p.where))).sort((a, b) => a.localeCompare(b));
  const PARTY_SHORT_LIST = 10;

  /** A small tag for a party or movement that was the first to carry one of the ideologies. */
  function pioneerTag(party) {
    const ideology = party.pioneer && IDEOLOGIES.find((i) => i.id === party.pioneer);
    return ideology ? `<em class="pioneer">Pioneered ${ideology.name}</em>` : '';
  }

  function renderParties() {
    const scores = state.scores;
    el.partyTabs.innerHTML = PARTY_GROUPS.map((g) =>
      `<button type="button" data-group="${g.id}" aria-pressed="${g.id === state.partyGroup}">${g.label}</button>`).join('') +
      `<label class="party-country">Country
        <select id="party-country" aria-label="Show parties from one country">
          <option value="">Any</option>
          ${PARTY_COUNTRIES.map((c) => `<option${c === state.partyCountry ? ' selected' : ''}>${c}</option>`).join('')}
        </select>
      </label>`;

    const all = PARTIES
      .filter((p) => (state.partyGroup === 'all' || p.group === state.partyGroup || (state.partyGroup === 'pioneer' && p.pioneer)) && (!state.partyCountry || p.where === state.partyCountry))
      .map((p) => {
        const distance = Math.sqrt(AXIS_KEYS.reduce((acc, k) => acc + Math.pow(scores[k] - p.coords[k], 2), 0));
        return { party: p, match: Math.max(0, 100 - distance / (2 * Math.sqrt(AXIS_KEYS.length / 6))) };
      })
      .sort((a, b) => b.match - a.match);
    const ranked = state.partyShowAll ? all : all.slice(0, PARTY_SHORT_LIST);

    const rows = ranked.map((r, i) => {
      const p = r.party;
      const emblem = p.restricted
        ? '<span class="em is-plain" aria-hidden="true"></span>'
        : `<span class="em" style="background:${p.color}${p.ink ? ';color:' + p.ink : ''}" aria-hidden="true">${partyInitials(p.name)}</span>`;
      return `<div class="party"><span class="rk">${i + 1}</span>${emblem}
        <span class="nm">${p.name}${pioneerTag(p)}<small>${p.where}. Placed from ${p.doc}${p.year ? ` (${p.year})` : ''}</small></span>
        <span class="pc num">${fmt(r.match)}%</span></div>`;
    }).join('');
    const more = all.length > ranked.length
      ? `<button type="button" class="party-more" data-more>Show all ${all.length}</button>`
      : '';
    el.partyList.innerHTML = (rows || '<p class="party-none">No parties match that yet. Try another tab or country.</p>') + more;
  }

  /* ----------------------------- 2D compasses ----------------------------- */

  function renderCompasses(scores, matchIdeology) {
    el.compassGrid.innerHTML = COMPASSES.map((c) => {
      const ax = AXIS_BY_KEY[c.x];
      const ay = AXIS_BY_KEY[c.y];
      const ux = scores[c.x];
      const uy = scores[c.y];

      // Tint the quadrant the user sits in.
      const tintStyle = `${ux >= 50 ? 'right:0' : 'left:0'};${uy >= 50 ? 'top:0' : 'bottom:0'}`;

      const ghosts = IDEOLOGIES.map((ideo) => {
        const isMatch = ideo.id === matchIdeology.id;
        return `<span class="ghost${isMatch ? ' is-match' : ''}" title="${ideo.name}" style="left:${ideo.coords[c.x]}%;top:${100 - ideo.coords[c.y]}%"></span>`;
      }).join('');

      return `
        <div class="panel compass-card" style="--dot:${ax.color}">
          <h3>${c.title}</h3>
          <div class="xy num">${ax.name} ${fmt(ux)} / ${ay.name} ${fmt(uy)}</div>
          <div class="edge">&uarr; ${ay.high.short}</div>
          <div class="compass-mid">
            <div class="edge v l">${ax.low.short}</div>
            <div class="compass">
              <span class="tint" style="${tintStyle}"></span>
              ${ghosts}
              ${state.friend ? `<span class="friend-dot" title="Your friend" style="left:${state.friend.scores[c.x]}%;top:${100 - state.friend.scores[c.y]}%"></span>` : ''}
              <span class="user-dot" title="You" style="left:${ux}%;top:${100 - uy}%"></span>
            </div>
            <div class="edge v">${ax.high.short}</div>
          </div>
          <div class="edge">&darr; ${ay.low.short}</div>
          <div class="legend">
            <span><i style="width:14px;height:14px;border-radius:50%;background:${ax.color};border:3px solid #111"></i>You</span>
            ${state.friend ? '<span><i style="width:13px;height:13px;background:#F5B700;border:3px solid #111;transform:rotate(45deg)"></i>Friend</span>' : ''}
            <span><i style="width:12px;height:12px;border:3px solid #111"></i>Match</span>
            <span><i style="width:8px;height:8px;background:#111;opacity:.4"></i>Others</span>
          </div>
        </div>`;
    }).join('');
  }

  /* ------------------------------- 3D plot ------------------------------- */

  /** Controls for the 3D chart: the all axes map, or any three axes you pick. */
  function renderPlotPickers(scores) {
    const chosen = state.plotAxes || mostPolarizedAxes(scores, 3);
    const mode = `
      <label>View
        <select id="plot-mode" aria-label="3D chart view">
          <option value="dodeca"${state.plotMode === 'dodeca' ? ' selected' : ''}>Your Dodecahedron</option>
          <option value="map"${state.plotMode === 'map' ? ' selected' : ''}>3D map of all ${AXES.length} axes</option>
          <option value="flat"${state.plotMode === 'flat' ? ' selected' : ''}>Flat map of all ${AXES.length} axes</option>
          <option value="axes"${state.plotMode === 'axes' ? ' selected' : ''}>Pick 3 axes</option>
        </select>
      </label>`;
    const axes = state.plotMode !== 'axes' ? '' : ['X', 'Y', 'Z'].map((letter, i) => `
      <label>${letter}
        <select data-slot="${i}" aria-label="${letter} axis">
          ${AXES.map((a) => `<option value="${a.key}"${a.key === chosen[i] ? ' selected' : ''}>${a.name}</option>`).join('')}
        </select>
      </label>`).join('');
    el.plotPickers.innerHTML = mode + axes;

    el.plotPickers.querySelector('#plot-mode').addEventListener('change', (e) => {
      state.plotMode = e.target.value;
      renderPlotPickers(state.scores);
      renderPlot3D(state.scores);
    });
    el.plotPickers.querySelectorAll('select[data-slot]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const next = (state.plotAxes || mostPolarizedAxes(state.scores, 3)).slice();
        const slot = Number(sel.dataset.slot);
        // Picking an axis that another slot already shows swaps the two.
        const clash = next.indexOf(sel.value);
        if (clash !== -1 && clash !== slot) next[clash] = next[slot];
        next[slot] = sel.value;
        state.plotAxes = next;
        renderPlotPickers(state.scores);
        renderPlot3D(state.scores);
      });
    });
  }

  /**
   * Download the chart library ahead of time WITHOUT running it. Running a file that
   * size freezes the page for a moment, which during the test could swallow a key press.
   * So the last few statements only warm the cache, and it runs once results are showing.
   */
  let plotlyPreloaded = false;
  function preloadPlotly() {
    if (plotlyPreloaded || window.Plotly) return;
    plotlyPreloaded = true;
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'script';
    link.href = CONFIG.plotlyUrl;
    document.head.appendChild(link);
  }

  /** Fetch the chart library once, on demand. Returns the same promise to every caller. */
  let plotlyPromise = null;
  function loadPlotly() {
    if (window.Plotly) return Promise.resolve();
    if (!plotlyPromise) {
      plotlyPromise = new Promise((resolve, reject) => {
        const tag = document.createElement('script');
        tag.src = CONFIG.plotlyUrl;
        tag.async = true;
        tag.onload = resolve;
        tag.onerror = () => { plotlyPromise = null; reject(new Error('chart library failed to load')); };
        document.head.appendChild(tag);
      });
    }
    return plotlyPromise;
  }

  /* The 3D chart turns slowly until you touch it. Movement is what lets the eye read depth. */
  const spin = { on: false, timer: null, angle: 0, stopped: false };
  function stopSpin(forGood) {
    spin.on = false;
    if (forGood) spin.stopped = true;
    if (spin.timer) { clearInterval(spin.timer); spin.timer = null; }
  }
  function startSpin(eye) {
    stopSpin(false);
    if (REDUCED_MOTION || spin.stopped) return;
    const radius = Math.hypot(eye.x, eye.y);
    spin.angle = Math.atan2(eye.y, eye.x);
    spin.on = true;
    spin.timer = setInterval(() => {
      // Only turn while the chart is on screen and the page is in front.
      const box = el.plot.getBoundingClientRect();
      if (document.hidden || box.bottom < 0 || box.top > window.innerHeight || state.view !== 'results') return;
      spin.angle += 0.006; // one full turn takes about a minute
      window.Plotly.relayout(el.plot, { 'scene.camera.eye': { x: radius * Math.cos(spin.angle), y: radius * Math.sin(spin.angle), z: eye.z } });
    }, 60);
  }

  /** Says in words what each direction of the map means. Shown under the chart. */
  function renderDimensionGuide(count) {
    el.plotDims.hidden = count === 0;
    el.plotDims.innerHTML = MAP.ends.slice(0, count).map((e, i) =>
      `<li><b>${count === 2 ? (i === 0 ? 'Left to right' : 'Bottom to top') : 'Dimension ' + (i + 1)}</b><span>${e.low}</span><i aria-hidden="true">to</i><span>${e.high}</span></li>`).join('');
  }

  /** The same map with the third dimension dropped: nothing to rotate, nothing hidden behind. */
  function renderFlatMap(scores) {
    stopSpin(false);
    el.plotCaption.textContent = `All ${AXES.length} axes, flattened`;
    el.plotNote.textContent = `Every square is an ideology, colored by family. The red dot is you. This flat map keeps ${MAP.capturedFlat}% of the differences between ideologies, a little less than the 3D one, but nothing is hidden behind anything else. The lines cross at the exact centre.`;
    renderDimensionGuide(2);

    const near = state.matches.slice(0, 5).map((m) => m.ideology);
    const nearIds = new Set(near.map((i) => i.id));
    const narrow = el.plot.clientWidth < 640;
    const pts = IDEOLOGIES.map((i) => MAP.project(i.coords));
    const you = MAP.project(scores);
    const traces = [];
    Object.keys(FAMILY_COLORS).forEach((family) => {
      const members = IDEOLOGIES.map((ideo, n) => ({ ideo, p: pts[n] })).filter((m) => m.ideo.family === family);
      if (!members.length) return;
      traces.push({
        type: 'scatter', mode: 'markers', name: family,
        x: members.map((m) => m.p[0]), y: members.map((m) => m.p[1]),
        text: members.map((m) => m.ideo.name), customdata: members.map((m) => m.ideo.family),
        hovertemplate: '<b>%{text}</b><br>%{customdata}<extra></extra>',
        marker: { size: members.map((m) => (nearIds.has(m.ideo.id) ? 17 : 11)), color: FAMILY_COLORS[family], opacity: 1, symbol: 'square', line: { color: THEME.ink, width: 2 } }
      });
    });
    const named = near.slice(0, 3);
    traces.push({
      type: 'scatter', mode: 'text', hoverinfo: 'skip', showlegend: false,
      x: named.map((i) => MAP.project(i.coords)[0]), y: named.map((i) => MAP.project(i.coords)[1]),
      text: named.map((i, n) => `${n + 1}. ${i.name.replace(/\s*\(.*\)/, '')}`),
      textposition: ['top right', 'bottom left', 'top left'],
      textfont: { family: 'Archivo, Arial, sans-serif', size: 13, color: THEME.ink }
    });
    traces.push({
      type: 'scatter', mode: 'markers', name: 'You', x: [you[0]], y: [you[1]], text: ['You'], customdata: ['This is where you sit'],
      hovertemplate: '<b>%{text}</b><br>%{customdata}<extra></extra>',
      marker: { size: 24, color: THEME.red, opacity: 1, symbol: 'circle', line: { color: THEME.ink, width: 4 } }
    });
    if (state.friend) {
      const f = MAP.project(state.friend.scores);
      traces.push({
        type: 'scatter', mode: 'markers', name: 'Friend', x: [f[0]], y: [f[1]], text: ['Your friend'], customdata: [''],
        hovertemplate: '<b>%{text}</b><extra></extra>',
        marker: { size: 18, color: '#F5B700', symbol: 'diamond', line: { color: THEME.ink, width: 3 } }
      });
    }
    const axis = (i) => ({
      title: { text: narrow ? '' : `${MAP.ends[i].low.toUpperCase()}  <  >  ${MAP.ends[i].high.toUpperCase()}`, font: { size: 11, color: THEME.ink } },
      showticklabels: false, zeroline: false, gridcolor: 'rgba(17,17,17,0.14)', linecolor: THEME.ink, linewidth: 3, mirror: true
    });
    const centreLine = { type: 'line', line: { color: 'rgba(17,17,17,0.45)', width: 2 }, layer: 'below' };
    const layout = {
      paper_bgcolor: THEME.paper2, plot_bgcolor: THEME.paper,
      font: { family: 'Archivo, Helvetica Neue, Arial, sans-serif', color: THEME.ink, size: 12 },
      margin: narrow ? { l: 12, r: 12, t: 12, b: 12 } : { l: 56, r: 24, t: 20, b: 56 },
      showlegend: !narrow,
      legend: { bgcolor: THEME.paper, bordercolor: THEME.ink, borderwidth: 3, font: { size: 11, color: THEME.ink }, itemsizing: 'constant' },
      hoverlabel: { bgcolor: THEME.ink, bordercolor: THEME.ink, font: { family: 'Archivo, Arial, sans-serif', size: 12, color: THEME.paper } },
      xaxis: axis(0), yaxis: axis(1),
      shapes: [
        { ...centreLine, xref: 'x', yref: 'paper', x0: MAP.centre[0], x1: MAP.centre[0], y0: 0, y1: 1 },
        { ...centreLine, xref: 'paper', yref: 'y', x0: 0, x1: 1, y0: MAP.centre[1], y1: MAP.centre[1] }
      ]
    };
    renderPlotKey(narrow);
    if (el.plot.dataset.kind !== 'flat') window.Plotly.purge(el.plot);
    el.plot.dataset.kind = 'flat';
    window.Plotly.react(el.plot, traces, layout, { responsive: true, displaylogo: false, displayModeBar: false });
  }

  /** Phones have no room for a key inside the chart, so it is drawn underneath instead. */
  function renderPlotKey(narrow) {
    el.plotKey.hidden = !narrow;
    if (!narrow) return;
    const used = Object.keys(FAMILY_COLORS).filter((f) => IDEOLOGIES.some((i) => i.family === f));
    el.plotKey.innerHTML = `<span><i style="background:${THEME.red};border-radius:50%"></i>You</span>` +
      used.map((f) => `<span><i style="background:${FAMILY_COLORS[f]}"></i>${f}</span>`).join('');
  }

  /* --------------------------- The Dodecahedron --------------------------- */

  function renderDodecahedron(scores) {
    renderDimensionGuide(0);
    el.plotKey.hidden = true;
    el.plotCaption.textContent = 'Your Dodecahedron';
    el.plotNote.textContent = 'The shape has twelve faces, with one end of an axis on each. Every dot is an ideology, pulled toward the faces it scores high on. The red dot is you. Point near a dot to see what it is and tap it to pin its name. Opposite faces hold axes that move together, so they never cancel out. Dots are spread out so the middle is readable, and Trade is left off this view.';
    if (el.plot.dataset.kind !== 'dodeca') window.Plotly.purge(el.plot);
    el.plot.dataset.kind = 'dodeca';
    const eye = DODECA.render({
      plot: el.plot, top: el.dodecaTop, bottom: el.dodecaBottom, tip: el.dodecaTip, colors: FAMILY_COLORS,
      you: scores, friend: state.friend ? state.friend.scores : null,
      onTurn: () => stopSpin(true),
      onAction: (kind) => { if (kind === 'link') copyDodecahedronLink(); else saveDodecahedronImage(); }
    });
    startSpin(eye);
  }

  function copyDodecahedronLink() {
    const url = window.location.origin + window.location.pathname + window.location.search + '#dodecahedron';
    const done = () => toast('Link to your dodecahedron copied');
    try {
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, () => { legacyCopy(url); done(); });
      else { legacyCopy(url); done(); }
    } catch (err) { toast('Copy failed. Add #dodecahedron to the end of your link.'); }
  }

  /** A square poster of the shape at the angle it is turned to right now. */
  async function saveDodecahedronImage() {
    try {
      const shot = await window.Plotly.toImage(el.plot, { format: 'png', width: 1000, height: 1000, scale: 1 });
      const img = await loadImage(shot);
      const size = 1080;
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = THEME.paper; ctx.fillRect(0, 0, size, 1350);
      ctx.fillStyle = THEME.ink; ctx.fillRect(0, 0, size, 210);
      ctx.fillStyle = THEME.red; ctx.fillRect(0, 210, size, 10);
      ctx.fillStyle = THEME.paper; ctx.textBaseline = 'alphabetic';
      ctx.font = `900 22px ${FONT_BODY}`; ctx.fillText(spaced(CONFIG.brand + ' / MY DODECAHEDRON'), 56, 70);
      const title = state.matches[0].ideology.name.toUpperCase();
      let px = 96; do { ctx.font = `${px}px ${FONT_DISPLAY}`; px -= 4; } while (ctx.measureText(title).width > size - 112 && px > 36);
      ctx.fillText(title, 56, 170);
      ctx.drawImage(img, 40, 230, 1000, 1000);
      ctx.fillStyle = THEME.ink; ctx.fillRect(0, 1240, size, 110);
      ctx.fillStyle = THEME.paper; ctx.font = `900 26px ${FONT_BODY}`;
      ctx.fillText('The red dot is me. Where do you stand?', 56, 1290);
      ctx.font = `700 22px ${FONT_BODY}`; ctx.fillText(CONFIG.brandUrl, 56, 1326);
      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = 'ethoscales-dodecahedron.png';
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
      toast('Image saved');
    } catch (err) {
      console.error(err);
      toast('Could not make the image. Try again.');
    }
  }

  function renderPlot3D(scores) {
    const mapMode = state.plotMode === 'map';
    const dodeca = state.plotMode === 'dodeca';
    el.dodecaTop.hidden = !dodeca;
    el.dodecaBottom.hidden = !dodeca;
    if (!dodeca) DODECA.leave();
    const picked = state.plotAxes || mostPolarizedAxes(scores, 3);

    el.plotCaption.textContent = mapMode
      ? `All ${AXES.length} axes in one map`
      : `Showing 3 of ${AXES.length} axes`;
    el.plotNote.textContent = mapMode
      ? `Every square is an ideology, colored by family. The red dot is you. This map squeezes all ${AXES.length} axes into 3 dimensions, keeping ${MAP.captured}% of the differences, so squares that sit close together are close overall. The faint lines cross at the exact centre. It turns slowly so you can read the depth. Touch it to take over, then drag to spin and scroll to zoom.`
      : 'Every square is an ideology, colored by family. The red dot is you. This view shows 3 axes at a time, so two squares that look close here can be far apart on the others. The faint lines cross at 50 on each axis. Drag to spin, scroll to zoom.';

    if (typeof window.Plotly === 'undefined') {
      // The chart library is large, so it is only fetched once someone is near their results.
      el.plot.innerHTML = '<div class="plot-msg">Loading chart...</div>';
      loadPlotly().then(() => {
        if (state.view === 'results' && state.scores) {
          el.plot.innerHTML = '';
          renderPlot3D(state.scores);
        }
      }).catch(() => {
        el.plot.innerHTML = '<div class="plot-msg">The chart could not load. Check your connection and refresh.</div>';
      });
      return;
    }

    if (dodeca) { renderDodecahedron(scores); return; }
    if (state.plotMode === 'flat') { renderFlatMap(scores); return; }
    renderDimensionGuide(mapMode ? 3 : 0);

    // One function turns any set of scores into the 3 numbers this view plots.
    const point = mapMode ? (c) => MAP.project(c) : (c) => picked.map((k) => c[k]);
    const axisNames = mapMode ? ['Dimension 1', 'Dimension 2', 'Dimension 3'] : picked.map((k) => AXIS_BY_KEY[k].name);
    const narrow = el.plot.clientWidth < 640;

    const near = state.matches.slice(0, 5).map((m) => m.ideology);
    const nearIds = new Set(near.map((i) => i.id));
    const pAll = IDEOLOGIES.map((i) => point(i.coords));
    const [ux, uy, uz] = point(scores);
    const everything = [...pAll, [ux, uy, uz]];
    const lo = [0, 1, 2].map((d) => (mapMode ? Math.min(...everything.map((p) => p[d])) - 8 : 0));
    const hi = [0, 1, 2].map((d) => (mapMode ? Math.max(...everything.map((p) => p[d])) + 8 : 100));
    const mid = mapMode ? MAP.centre : [50, 50, 50];
    const floor = lo[2];
    const hoverTpl = mapMode
      ? '<b>%{text}</b><br>%{customdata}<extra></extra>'
      : `<b>%{text}</b><br>%{customdata}<br>${axisNames[0]}: %{x:.1f}<br>${axisNames[1]}: %{y:.1f}<br>${axisNames[2]}: %{z:.1f}<extra></extra>`;

    const traces = [];

    // Three faint lines through the middle of the space, so it is clear where the centre is.
    [0, 1, 2].forEach((d) => {
      const from = mid.slice(), to = mid.slice();
      from[d] = lo[d]; to[d] = hi[d];
      traces.push({
        type: 'scatter3d', mode: 'lines', hoverinfo: 'skip', showlegend: d === 0, name: 'Centre lines',
        legendgroup: 'centre',
        x: [from[0], to[0]], y: [from[1], to[1]], z: [from[2], to[2]],
        line: { color: 'rgba(17,17,17,0.38)', width: 3 }
      });
    });

    // One trace per family, so each family gets its own color and legend entry.
    Object.keys(FAMILY_COLORS).forEach((family) => {
      const members = IDEOLOGIES.map((ideo, n) => ({ ideo, p: pAll[n] })).filter((m) => m.ideo.family === family);
      if (!members.length) return;
      traces.push({
        type: 'scatter3d', mode: 'markers', name: family,
        x: members.map((m) => m.p[0]), y: members.map((m) => m.p[1]), z: members.map((m) => m.p[2]),
        text: members.map((m) => m.ideo.name),
        customdata: members.map((m) => m.ideo.family),
        hovertemplate: hoverTpl,
        marker: {
          // Your five closest are drawn larger with a heavy outline.
          size: members.map((m) => (nearIds.has(m.ideo.id) ? 11 : 6)),
          color: FAMILY_COLORS[family], opacity: 0.95, symbol: 'square',
          line: { color: THEME.ink, width: 1 }
        }
      });
    });

    // Name only the three closest, so the labels do not pile up.
    const named = near.slice(0, 3);
    const pNamed = named.map((i) => point(i.coords));
    traces.push({
      type: 'scatter3d', mode: 'text', hoverinfo: 'skip', showlegend: false,
      x: pNamed.map((p) => p[0]), y: pNamed.map((p) => p[1]), z: pNamed.map((p) => p[2]),
      text: named.map((i, n) => `${n + 1}. ${i.name.replace(/\s*\(.*\)/, '')}`),
      textposition: ['top right', 'bottom left', 'top left'],
      textfont: { family: 'Archivo, Arial, sans-serif', size: 12, color: THEME.ink }
    });

    traces.push(
      {
        // Drop line and floor shadow, so the height of your point is readable.
        type: 'scatter3d', mode: 'lines+markers', hoverinfo: 'skip', showlegend: false,
        x: [ux, ux], y: [uy, uy], z: [uz, floor],
        line: { color: THEME.red, width: 5 },
        marker: { size: [0, 6], color: THEME.red, opacity: 0.55, symbol: 'circle' }
      },
      {
        // Tether between you and your closest match.
        type: 'scatter3d', mode: 'lines', hoverinfo: 'skip', showlegend: false,
        x: [ux, pNamed[0][0]], y: [uy, pNamed[0][1]], z: [uz, pNamed[0][2]],
        line: { color: THEME.ink, width: 5, dash: 'dash' }
      },
      {
        type: 'scatter3d', mode: 'markers', name: 'You',
        x: [ux], y: [uy], z: [uz],
        text: ['You'], customdata: ['This is where you sit'],
        hovertemplate: hoverTpl,
        marker: { size: 15, color: THEME.red, opacity: 1, symbol: 'circle', line: { color: THEME.ink, width: 5 } }
      }
    );

    if (state.friend) {
      const [fx, fy, fz] = point(state.friend.scores);
      traces.push({
        type: 'scatter3d', mode: 'markers', name: 'Friend',
        x: [fx], y: [fy], z: [fz], text: ['Your friend'], customdata: [''], hovertemplate: hoverTpl,
        marker: { size: 10, color: '#F5B700', opacity: 1, symbol: 'diamond', line: { color: THEME.ink, width: 4 } }
      });
    }

    const axisLayout = (i) => {
      const a = mapMode ? null : AXIS_BY_KEY[picked[i]];
      const title = mapMode
        ? (narrow ? `DIMENSION ${i + 1}` : `${MAP.ends[i].low.toUpperCase()}  <  >  ${MAP.ends[i].high.toUpperCase()}`)
        : (narrow ? a.name.toUpperCase() : `${a.name.toUpperCase()} (${a.low.short} to ${a.high.short})`);
      return {
        title: { text: title, font: { size: 11, color: THEME.ink } },
        range: [lo[i], hi[i]],
        dtick: mapMode ? undefined : 25,
        showticklabels: !mapMode,
        gridcolor: 'rgba(17,17,17,0.28)',
        zerolinecolor: THEME.ink,
        linecolor: THEME.ink,
        linewidth: 3,
        showbackground: true,
        backgroundcolor: THEME.paper,
        tickfont: { size: 10, color: THEME.ink },
        showspikes: false
      };
    };

    const layout = {
      paper_bgcolor: THEME.paper2,
      plot_bgcolor: THEME.paper2,
      font: { family: 'Archivo, Helvetica Neue, Arial, sans-serif', color: THEME.ink, size: 12 },
      margin: { l: 0, r: 0, t: 0, b: 0 },
      // Phones have no room for a key inside the chart, so it is drawn underneath instead.
      showlegend: !narrow,
      legend: { x: 0.01, y: 0.99, bgcolor: THEME.paper, bordercolor: THEME.ink, borderwidth: 3, font: { size: 11, color: THEME.ink }, itemsizing: 'constant' },
      hoverlabel: { bgcolor: THEME.ink, bordercolor: THEME.ink, font: { family: 'Archivo, Arial, sans-serif', size: 12, color: THEME.paper } },
      scene: {
        xaxis: axisLayout(0),
        yaxis: axisLayout(1),
        zaxis: axisLayout(2),
        aspectmode: 'cube',
        camera: { eye: narrow ? { x: 2.25, y: 2.25, z: 1.2 } : (mapMode ? { x: 1.3, y: 1.3, z: 0.75 } : { x: 1.5, y: 1.5, z: 0.85 }), center: { x: 0, y: 0, z: -0.12 } },
        bgcolor: THEME.paper2
      }
    };

    renderPlotKey(narrow);
    if (el.plot.dataset.kind !== '3d') window.Plotly.purge(el.plot);
    el.plot.dataset.kind = '3d';
    window.Plotly.react(el.plot, traces, layout, { responsive: true, displaylogo: false, displayModeBar: false });
    startSpin(layout.scene.camera.eye);
  }

  /* ------------------------------------------------------------------ */
  /* 7. SHARE LINK                                                       */
  /* ------------------------------------------------------------------ */

  async function copyShareLink() {
    const url = window.location.href;
    count('results-shared');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        legacyCopy(url);
      }
      toast('Share link copied');
    } catch (err) {
      try {
        legacyCopy(url);
        toast('Share link copied');
      } catch (err2) {
        toast('Copy failed. Select the link and copy it by hand.');
      }
    }
  }

  /** A 1080 x 1920 story image: the result card framed by a headline above and the address below. */
  async function buildStoryCard() {
    const card = await buildResultCard();
    const W = 1080, H = 1920, T = THEME;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = T.ink;
    ctx.fillRect(0, 0, W, H);

    const top = Math.round((H - card.height) / 2); // 285
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = T.paper;
    ctx.font = `900 30px ${FONT_BODY}`;
    ctx.fillText(spaced(`I TOOK THE ${AXES.length} AXIS POLITICS TEST`), W / 2, 112);
    ctx.fillStyle = T.red;
    ctx.font = `120px ${FONT_DISPLAY}`;
    ctx.fillText('AND I GOT', W / 2, 232);

    ctx.drawImage(card, 0, top);

    ctx.fillStyle = '#F5B700';
    ctx.font = `104px ${FONT_DISPLAY}`;
    ctx.fillText('YOUR TURN', W / 2, top + card.height + 132);
    ctx.fillStyle = T.paper;
    ctx.font = `900 34px ${FONT_BODY}`;
    ctx.fillText(CONFIG.brandUrl, W / 2, top + card.height + 196);
    return canvas;
  }

  /** Build the story image as soon as results show, so sharing needs no wait after the tap. */
  function prepareStoryFile() {
    state.storyFile = null;
    const id = state.matches[0].ideology.id;
    buildStoryCard()
      .then((canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png')))
      .then((blob) => {
        if (blob && state.matches.length && state.matches[0].ideology.id === id) {
          state.storyFile = new File([blob], `ethoscales-${id}-story.png`, { type: 'image/png' });
        }
      })
      .catch(() => {});
  }

  /** Phones: open the system share sheet with the story image attached. */
  async function shareResult() {
    const url = window.location.href;
    count('results-shared');
    const name = state.matches[0].ideology.name;
    const text = `I got ${name} on EthosScales. Where do you stand?`;
    try {
      const file = state.storyFile;
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'EthosScales', text: text + ' ' + url });
      } else {
        await navigator.share({ title: 'EthosScales', text, url });
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return; // the person closed the share sheet
      copyShareLink();
    }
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
    if (!ok) throw new Error('execCommand copy failed');
  }

  let toastTimer = null;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('is-visible'), 2200);
  }

  /* ------------------------------------------------------------------ */
  /* 8. RESULT CARD EXPORT (1080 x 1350 PNG poster)                      */
  /* ------------------------------------------------------------------ */

  const FONT_DISPLAY = 'Anton, Impact, "Arial Narrow Bold", sans-serif';
  const FONT_BODY = 'Archivo, "Helvetica Neue", Arial, sans-serif';

  async function ensureFonts() {
    if (!document.fonts || !document.fonts.load) return;
    try {
      await Promise.all([
        document.fonts.load('120px Anton'),
        document.fonts.load('900 24px Archivo'),
        document.fonts.load('700 24px Archivo')
      ]);
    } catch (err) { /* fall back to system fonts */ }
  }

  /** Pick the largest font size that lets the title fit the given box in at most three lines. */
  function fitTitle(ctx, text, maxWidth, maxHeight) {
    const words = text.split(/\s+/);
    for (let size = 150; size >= 44; size -= 4) {
      ctx.font = `${size}px ${FONT_DISPLAY}`;
      const lines = [];
      let line = '';
      for (const word of words) {
        const attempt = line ? line + ' ' + word : word;
        if (ctx.measureText(attempt).width <= maxWidth || !line) {
          line = attempt;
        } else {
          lines.push(line);
          line = word;
        }
      }
      if (line) lines.push(line);
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      if (lines.length <= 3 && widest <= maxWidth && lines.length * size * 0.98 <= maxHeight) return { size, lines };
    }
    ctx.font = `44px ${FONT_DISPLAY}`;
    return { size: 44, lines: [text] };
  }

  async function buildResultCard() {
    const top = state.matches[0];
    const ideology = top.ideology;
    const [, portrait] = await Promise.all([ensureFonts(), loadImage(figureSrc(ideology))]);

    const W = CONFIG.card.width;
    const H = CONFIG.card.height;
    const PAD = 56;
    const scores = state.scores;
    const T = THEME;

    const canvas = document.createElement('canvas'); // off screen, never attached
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.textBaseline = 'alphabetic';

    /* Paper */
    ctx.fillStyle = T.paper;
    ctx.fillRect(0, 0, W, H);

    /* Red header block: brand, match name, score, and the thinker's portrait */
    const headH = 556;
    ctx.fillStyle = T.red;
    ctx.fillRect(0, 0, W, headH);
    ctx.fillStyle = T.ink;
    ctx.beginPath(); ctx.moveTo(W, headH - 190); ctx.lineTo(W, headH); ctx.lineTo(W - 190, headH); ctx.closePath(); ctx.fill();

    // The ideology's emblem, huge and faint, bleeding off the left edge of the header.
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, headH); ctx.clip();
    SYMBOLS.draw(ctx, ideology, -150, 90, 620, T.ink, 0.13, -10);
    ctx.restore();

    ctx.fillStyle = T.paper;
    ctx.textAlign = 'left';
    ctx.font = `56px ${FONT_DISPLAY}`;
    ctx.fillText(CONFIG.brand, PAD, 98);
    ctx.font = `900 22px ${FONT_BODY}`;
    ctx.fillText(spaced('MY CLOSEST MATCH'), PAD, 150);

    // Portrait frame on the right
    const pw = 250, ph = 312;
    const px = W - PAD - pw, py = 62;
    ctx.fillStyle = T.ink;
    ctx.fillRect(px + 12, py + 12, pw, ph);          // hard shadow
    ctx.fillRect(px - 6, py - 6, pw + 12, ph + 12);  // border
    if (portrait) {
      ctx.save();
      if ('filter' in ctx) ctx.filter = 'grayscale(1) contrast(1.15)';
      ctx.drawImage(portrait, px, py, pw, ph);
      ctx.restore();
    } else {
      ctx.fillStyle = '#F5B700';
      ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = T.ink;
      ctx.textAlign = 'center';
      ctx.font = `120px ${FONT_DISPLAY}`;
      ctx.fillText(initials(ideology.figure.name), px + pw / 2, py + ph / 2 + 44);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = T.paper;
    ctx.font = `900 16px ${FONT_BODY}`;
    ctx.fillText(spaced('THE THINKER BEHIND IT'), px + pw + 6, py + ph + 50);
    ctx.font = `900 24px ${FONT_BODY}`;
    let figName = ideology.figure.name;
    while (ctx.measureText(figName).width > 560 && figName.includes(' ')) figName = figName.split(' ').slice(1).join(' ');
    ctx.fillText(figName, px + pw + 6, py + ph + 82);

    // Match name, without any bracketed alias, to the left of the portrait
    ctx.textAlign = 'left';
    const cardName = ideology.name.replace(/\s*\(.*\)/, '').toUpperCase();
    const title = fitTitle(ctx, cardName, px - PAD - 34, 250);
    ctx.fillStyle = T.paper;
    ctx.font = `${title.size}px ${FONT_DISPLAY}`;
    let ty = 172 + title.size * 0.86;
    title.lines.forEach((line) => {
      ctx.fillText(line, PAD, ty);
      ty += title.size * 0.98;
    });

    // Score plate
    const scoreText = fmt(top.compatibility) + '%';
    ctx.font = `70px ${FONT_DISPLAY}`;
    const sw = ctx.measureText(scoreText).width;
    const sy = headH - 100;
    ctx.fillStyle = T.ink;
    ctx.fillRect(PAD, sy, sw + 40, 76);
    ctx.fillStyle = T.paper;
    ctx.fillText(scoreText, PAD + 20, sy + 63);
    ctx.font = `900 22px ${FONT_BODY}`;
    ctx.fillText(spaced('MATCH'), PAD + sw + 60, sy + 48);

    ctx.fillStyle = T.ink;
    ctx.fillRect(0, headH, W, 8);

    /* Axis bars in two columns */
    const footH = 250;
    const barsTop = headH + 30;
    const barsBottom = H - footH - 8;
    const cols = 2;
    const rows = Math.ceil(AXES.length / cols);
    const gutter = 44;
    const colW = (W - PAD * 2 - gutter * (cols - 1)) / cols;
    const rowH = (barsBottom - barsTop) / rows;
    const barH = 22;

    AXES.forEach((a, i) => {
      const col = Math.floor(i / rows);
      const x = PAD + col * (colW + gutter);
      const y = barsTop + (i % rows) * rowH;
      const high = scores[a.key];
      const low = round1(100 - high);

      ctx.font = `900 16px ${FONT_BODY}`;
      ctx.fillStyle = T.ink;
      ctx.textAlign = 'left';
      ctx.fillText(`${Math.round(low)}% ${a.low.short.toUpperCase()}`, x, y + 20);
      ctx.textAlign = 'right';
      ctx.fillText(`${a.high.short.toUpperCase()} ${Math.round(high)}%`, x + colW, y + 20);

      const by = y + 30;
      const split = (colW * low) / 100;
      ctx.fillStyle = T.ink;
      ctx.fillRect(x, by, colW, barH);
      ctx.fillStyle = a.color;
      ctx.fillRect(x + 4, by + 4, Math.max(0, split - 4), barH - 8);
    });

    /* Black footer: compass, call to action, QR */
    const fy = H - footH;
    ctx.fillStyle = T.ink;
    ctx.fillRect(0, fy, W, footH);

    const cs = 168;
    const cx = PAD;
    const cy = fy + 34;
    const xAxis = AXIS_BY_KEY[COMPASSES[0].x];
    const yAxis = AXIS_BY_KEY[COMPASSES[0].y];
    const sx = scores[xAxis.key];
    const syv = scores[yAxis.key];

    ctx.fillStyle = T.paper;
    ctx.fillRect(cx, cy, cs, cs);
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = T.red;
    ctx.fillRect(sx >= 50 ? cx + cs / 2 : cx, syv >= 50 ? cy : cy + cs / 2, cs / 2, cs / 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = T.ink;
    ctx.fillRect(cx + cs / 2 - 3, cy, 6, cs);
    ctx.fillRect(cx, cy + cs / 2 - 3, cs, 6);

    // Match marker (hollow square) and user marker (red disc)
    const mx = clamp(cx + (ideology.coords[xAxis.key] / 100) * cs, cx + 9, cx + cs - 9);
    const my = clamp(cy + (1 - ideology.coords[yAxis.key] / 100) * cs, cy + 9, cy + cs - 9);
    ctx.fillStyle = T.paper;
    ctx.fillRect(mx - 9, my - 9, 18, 18);
    ctx.lineWidth = 5; ctx.strokeStyle = T.ink;
    ctx.strokeRect(mx - 9, my - 9, 18, 18);

    const ux = clamp(cx + (sx / 100) * cs, cx + 14, cx + cs - 14);
    const uy = clamp(cy + (1 - syv / 100) * cs, cy + 14, cy + cs - 14);
    ctx.fillStyle = T.red;
    ctx.beginPath(); ctx.arc(ux, uy, 13, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = T.ink; ctx.stroke();

    const tx = cx + cs + 30;
    ctx.textAlign = 'left';
    ctx.fillStyle = T.paper;
    ctx.font = `900 16px ${FONT_BODY}`;
    ctx.fillText(spaced(`${xAxis.low.short} to ${xAxis.high.short}, left to right`.toUpperCase()), tx, cy + 16);
    ctx.fillText(spaced(`${yAxis.low.short} to ${yAxis.high.short}, bottom to top`.toUpperCase()), tx, cy + 42);
    ctx.font = `60px ${FONT_DISPLAY}`;
    ctx.fillStyle = T.red;
    ctx.fillText('WHERE DO YOU STAND?', tx, cy + 112);
    ctx.fillStyle = T.paper;
    ctx.font = `900 21px ${FONT_BODY}`;
    ctx.fillText(CONFIG.brandUrl, tx, cy + 146);
    ctx.font = `700 14px ${FONT_BODY}`;
    ctx.fillStyle = '#a69f8f';
    ctx.fillText(timestamp(), tx, cy + 170);

    /* QR code that points at the live share link */
    const qrSize = 150;
    const qx = W - PAD - qrSize;
    const qy = cy + 10;
    ctx.font = `60px ${FONT_DISPLAY}`;
    const ctaRight = tx + ctx.measureText('WHERE DO YOU STAND?').width;
    if (ctaRight < qx - 16) drawQr(ctx, window.location.href, qx, qy, qrSize);

    /* Portrait credit, required by the image licences */
    const credit = figureCreditLine(ideology);
    if (credit) {
      ctx.font = `500 12px ${FONT_BODY}`;
      ctx.fillStyle = '#8f897b';
      ctx.textAlign = 'left';
      let line = credit;
      while (ctx.measureText(line).width > W - PAD * 2 && line.length > 20) line = line.slice(0, -2);
      ctx.fillText(line === credit ? line : line + '...', PAD, H - 16);
    }

    return canvas;
  }

  /** Letter spaces a short uppercase label, since canvas has no tracking control everywhere. */
  function spaced(text) {
    return text.split('').join(' ');
  }

  /** Draws a QR code using the qrcode-generator library. Returns false if unavailable. */
  function drawQr(ctx, text, x, y, size) {
    if (typeof window.qrcode !== 'function') return false;
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 8;
      const cell = (size - quiet * 2) / count;

      ctx.fillStyle = THEME.paper;
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = THEME.ink;
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(x + quiet + c * cell, y + quiet + r * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      }
      return true;
    } catch (err) {
      console.warn('QR render failed:', err);
      return false;
    }
  }

  function timestamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}`;
  }

  /** The tall 1080 x 1920 version, for stories, on devices with no share sheet. */
  async function downloadStoryCard() {
    count('cards-saved');
    try {
      const canvas = await buildStoryCard();
      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `ethoscales-${state.matches[0].ideology.id}-story.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast('Story image downloaded');
    } catch (err) {
      console.error(err);
      toast('Could not make the image. Try again.');
    }
  }

  /** Print, or save as a PDF from the print dialog. The print styles keep the result and drop the controls. */
  function printResult() {
    // Sections that have not scrolled into view yet must not print as blanks.
    document.querySelectorAll('#view-results .board > .will-reveal').forEach((node) => node.classList.add('is-in'));
    window.print();
  }

  async function downloadResultCard() {
    count('cards-saved');
    try {
      const canvas = await buildResultCard();
      const dataUrl = canvas.toDataURL('image/png');
      const slug = state.matches[0].ideology.id;
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `ethoscales-${slug}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast('Result card downloaded');
    } catch (err) {
      console.error(err);
      toast('Could not make the card. Try again.');
    }
  }

  /* ------------------------------------------------------------------ */
  /* 9. EVENTS + BOOT                                                    */
  /* ------------------------------------------------------------------ */

  function retake() {
    state.answers = [];
    state.scores = null;
    state.matches = [];
    state.plotAxes = null;
    state.friend = null;
    state.survey = null;
    state.baseScores = null;
    state.challenge = { vs: null, target: null, best: null };
    state.partyGroup = 'all';
    state.partyCountry = '';
    state.partyShowAll = false;
    stopSpin(false);
    spin.stopped = false;
    clearProgress();
    clearUrl();
    renderChallengeBanner();
    showView('landing');
    renderLastResult();
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (state.view === 'landing') {
      // Enter on a button, link or fold out should do that thing, not start the test.
      if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A' && tag !== 'SUMMARY') {
        e.preventDefault();
        startQuiz();
      }
      return;
    }

    if (state.view === 'quiz') {
      const i = RESPONSES.findIndex((r) => r.key === e.key);
      if (i !== -1) {
        e.preventDefault();
        const btn = el.answerList.querySelectorAll('.answer-btn')[i];
        answer(RESPONSES[i].weight, btn);
      } else if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
        e.preventDefault();
        goBack();
      }
    }
  }

  function cacheElements() {
    el.views = {
      landing: $('#view-landing'),
      quiz: $('#view-quiz'),
      survey: $('#view-survey'),
      results: $('#view-results')
    };
    el.termsBar = $('#terms-bar');
    el.challengeBanner = $('#challenge-banner');
    el.challengeResult = $('#challenge-result');
    el.chIdeology = $('#ch-ideology');
    el.chBeat = $('#ch-beat');
    el.surveyForm = $('#survey-form');
    el.surveyTitle = $('#survey-title');
    el.surveyPitch = $('#survey-pitch');
    el.surveyBeliefs = $('#survey-beliefs');
    el.surveyAbout = $('#survey-about');
    el.surveyWebsite = $('#survey-website');
    el.surveyShare = $('#survey-share');
    el.surveyKeep = $('#survey-keep');
    el.surveySmall = $('#survey-small');
    el.saidWrap = $('#said-wrap');
    el.said = $('#said');
    el.shelf = $('#shelf');
    el.classic = $('#classic-compass');
    el.partyTabs = $('#party-tabs');
    el.partyList = $('#party-list');
    el.progress = $('#progress-track');
    el.axisChips = $('#axis-chips');
    el.catalog = $('#catalog');
    el.catalogCount = $('#catalog-count');
    el.duration = $('#duration-estimate');
    el.counter = $('#question-counter');
    el.quizModeLabel = $('#quiz-mode-label');
    el.questionCard = $('#question-card');
    el.questionAxis = $('#question-axis');
    el.qShapes = [$('#q-shape-1'), $('#q-shape-2'), $('#q-shape-3')];
    el.questionText = $('#question-text');
    el.answerList = $('#answer-list');
    el.btnBack = $('#btn-back');
    el.resultVector = $('#result-vector');
    el.resultSource = $('#result-source');
    el.matchName = $('#match-name');
    el.matchFamily = $('#match-family');
    el.highlights = $('#highlights');
    el.matchSymbol = $('#match-symbol');
    el.matchSource = $('#match-source');
    el.matchPage = $('#match-page');
    el.figure = $('#figure');
    el.figureCredit = $('#figure-credit');
    el.plotPickers = $('#plot-pickers');
    el.plotNote = $('#plot-note');
    el.plotKey = $('#plot-key');
    el.plotDims = $('#plot-dims');
    el.dodecaTop = $('#dodeca-top');
    el.dodecaBottom = $('#dodeca-bottom');
    el.dodecaTip = $('#dodeca-tip');
    el.rankAll = $('#rank-all');
    el.rankSummary = $('#rank-summary');
    el.compareOut = $('#compare-out');
    el.compareInput = $('#compare-input');
    el.matchScore = $('#match-score');
    el.matchDistance = $('#match-distance');
    el.matchTagline = $('#match-tagline');
    el.matchDesc = $('#match-desc');
    el.matchList = $('#match-list');
    el.matchOpposite = $('#match-opposite');
    el.axisBars = $('#axis-bars');
    el.plot = $('#plotly-3d');
    el.plotCaption = $('#plot-caption');
    el.compassGrid = $('#compass-grid');
    el.shareUrl = $('#share-url');
    el.answersWrap = $('#answers-wrap');
    el.answersList = $('#answers-list');
    el.historyWrap = $('#history-wrap');
    el.history = $('#history');
    el.lastResult = $('#last-result');
    el.surveyReview = $('#survey-review');
    el.surveyReviewList = $('#survey-review-list');
    el.cardPreview = $('#card-preview');
    el.toast = $('#toast');
  }

  function bindEvents() {
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });
    $('#btn-start').addEventListener('click', startQuiz);
    $('#btn-back').addEventListener('click', goBack);
    $('#btn-quit').addEventListener('click', retake);
    $('#btn-copy').addEventListener('click', copyShareLink);
    const shareBtn = $('#btn-share');
    if (navigator.share) { shareBtn.hidden = false; shareBtn.addEventListener('click', shareResult); }
    $('#compare-form').addEventListener('submit', (e) => {
      e.preventDefault();
      compareWithLink(el.compareInput.value);
      renderClassic(state.scores, state.matches[0].ideology);
      renderPlot3D(state.scores);
    });
    $('#terms-ok').addEventListener('click', acceptTerms);
    el.challengeBanner.addEventListener('click', (e) => { if (e.target.closest('[data-drop]')) dropChallenge(); });
    el.challengeResult.addEventListener('click', (e) => { const btn = e.target.closest('[data-ch]'); if (btn) onChallengeAction(btn.dataset.ch); });
    $('#ch-compare').addEventListener('click', () => sendCompareChallenge($('#ch-compare-done')));
    $('#ch-dare').addEventListener('click', () => sendDare(el.chIdeology.value, $('#ch-dare-done')));
    el.chIdeology.addEventListener('change', renderDareNumber);
    // The same challenge is offered at the top of the result and again beside the share buttons.
    $('#hero-challenge').addEventListener('click', async () => {
      if (!state.answers.length) {
        // A visitor on someone else's result: start the test with that result as the one to compare with.
        count('compare-from-result-link');
        const vs = Object.assign({}, state.scores);
        retake();
        state.challenge = { vs, target: null, best: null };
        try { window.history.pushState({}, '', window.location.pathname + '?vs=' + AXES.map((a) => vs[a.key]).join(',')); } catch (err) { /* ignore */ }
        renderChallengeBanner();
        return;
      }
      count('challenge-button-top');
      const note = $('#hero-challenge-note');
      const url = pageBase() + '?vs=' + AXES.map((a) => state.scores[a.key]).join(',');
      count('challenges-sent');
      const outcome = await sendLink(url, `I got ${state.matches[0].ideology.name} on EthosScales. Take it and let us see how alike we actually are.`);
      if (outcome === 'copied') note.textContent = 'Link copied. Now paste it to a friend.';
      else if (outcome === 'shared') note.textContent = 'Sent. You will see how you compare once they finish.';
    });
    $('#share-challenge').addEventListener('click', () => { count('challenge-button-share'); $('#challenge').scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'center' }); });
    el.surveyForm.addEventListener('submit', (e) => { e.preventDefault(); completeSurvey(CONFIG.collectUrl ? 'share' : 'keep'); });
    el.surveyKeep.addEventListener('click', () => completeSurvey('keep'));
    $('#survey-skip').addEventListener('click', () => completeSurvey('skip'));
    el.partyTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-group]');
      if (!btn) return;
      state.partyGroup = btn.dataset.group;
      state.partyShowAll = false;
      // The UK and US tabs are countries already, so a country picked earlier would only hide them.
      if (btn.dataset.group === 'uk' || btn.dataset.group === 'us') state.partyCountry = '';
      renderParties();
    });
    el.partyTabs.addEventListener('change', (e) => {
      if (e.target.id !== 'party-country') return;
      state.partyCountry = e.target.value;
      state.partyShowAll = false;
      if (state.partyCountry) state.partyGroup = 'all';
      renderParties();
    });
    el.partyList.addEventListener('click', (e) => {
      if (!e.target.closest('[data-more]')) return;
      state.partyShowAll = true;
      renderParties();
    });
    $('#btn-download').addEventListener('click', downloadResultCard);
    $('#btn-story').addEventListener('click', downloadStoryCard);
    $('#btn-print').addEventListener('click', printResult);
    [el.answersList, el.surveyReviewList].forEach((list) => list.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-q]');
      if (btn) editAnswer(btn);
    }));
    el.history.addEventListener('click', (e) => { if (e.target.closest('[data-forget]')) forgetHistory(); });
    $('#btn-retake').addEventListener('click', retake);
    $('#brand-link').addEventListener('click', (e) => { e.preventDefault(); retake(); });
    el.shareUrl.addEventListener('focus', () => el.shareUrl.select());
    document.addEventListener('keydown', onKeyDown);
    // The first touch hands control of the 3D chart to the person and stops the slow turn for good.
    ['pointerdown', 'wheel', 'touchstart'].forEach((type) => el.plot.addEventListener(type, () => stopSpin(true), { passive: true }));
    window.addEventListener('popstate', route);
    window.addEventListener('resize', () => { if (state.view === 'results') fitMatchName(); });
  }

  function boot() {
    cacheElements();
    bindEvents();
    renderLanding();
    countOnce('people', window.localStorage, 'ethoscales.seen.v1');
    countOnce('visits', window.sessionStorage, 'ethoscales.visit');
    if (readScoresFromUrl()) countOnce('result-links-opened', window.sessionStorage, 'ethoscales.opened');
    el.termsBar.hidden = store(TERMS_KEY) === '1';
    route();
    // The portrait list loads in the background. Nothing waits on it, so a fast
    // key press can never be undone by it. Results just redraw once it arrives.
    loadFigureCredits().then(() => {
      if (state.view !== 'results' || !state.matches.length) return;
      renderFigure(state.matches[0].ideology);
      buildResultCard().then((canvas) => { el.cardPreview.src = canvas.toDataURL('image/png'); }).catch(() => {});
      if (navigator.share) prepareStoryFile();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // Small debug surface so you can poke at the engine from the browser console.
  window.AxiomValues = {
    state,
    config: CONFIG,
    computeBounds,
    computeRawScores,
    normalizeScores,
    matchIdeologies,
    mostPolarizedAxes,
    buildStoryCard
  };
})();
