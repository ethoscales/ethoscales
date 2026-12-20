/* ------------------------------------------------------------------ */
/* Builds the plain HTML pages that search engines and answer engines   */
/* read: one page per ideology, an index of them, a page of parties,    */
/* the short tests page, the How it works page, llms.txt and the        */
/* sitemap.                                                             */
/*                                                                      */
/* Run from the repo root after changing ideologies.js, extras.js or    */
/* questions.js:                                                        */
/*     node tools/build_pages.js                                        */
/* ------------------------------------------------------------------ */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://ethoscales.github.io/ethoscales/';
const TODAY = new Date().toISOString().slice(0, 10);

const data = (0, eval)(
  fs.readFileSync(path.join(ROOT, 'ideologies.js'), 'utf8') +
  fs.readFileSync(path.join(ROOT, 'extras.js'), 'utf8') +
  fs.readFileSync(path.join(ROOT, 'questions.js'), 'utf8') +
  ';({ AXES, IDEOLOGIES, PARTIES, SURVEY_BELIEFS, RESPONSES, QUESTIONS, QUESTIONS_DEEP })'
);
const { AXES, IDEOLOGIES, PARTIES, SURVEY_BELIEFS, RESPONSES, QUESTIONS, QUESTIONS_DEEP } = data;
const KEYS = AXES.map((a) => a.key);
let credits = {};
try { credits = JSON.parse(fs.readFileSync(path.join(ROOT, 'figures', 'credits.json'), 'utf8')); } catch (err) { /* no portraits yet */ }

// Hateful and violent extremist ideologies are described in the test itself but get no page of their own.
const hasPage = (i) => !i.restricted && i.id !== 'national-socialism';
const PAGES = IDEOLOGIES.filter(hasPage);
const CHANGELOG = JSON.parse(fs.readFileSync(path.join(__dirname, 'changelog.json'), 'utf8'));
const ISSUES = 'https://github.com/ethoscales/ethoscales/issues/new?template=';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const distance = (a, b) => Math.sqrt(KEYS.reduce((s, k) => s + (a[k] - b[k]) ** 2, 0));
const match = (a, b) => Math.max(0, 100 - distance(a, b) / (2 * Math.sqrt(KEYS.length / 6)));
const sentence = (s) => (/[.!?]$/.test(s) ? s : s + '.');
// Many descriptions open with a bare verb ("Argues that..."). After an opening sentence that reads oddly, so give it a subject.
const VERBS = /^(Argues|Holds|Treats|Calls|Rejects|Sees|Takes|Asks|Reads|Defines|Claims|Adapts|Distinguishes|Locates|Predicts|Starts|Builds|Distrusts|Grounds|Differs|Presents|Teaches) /;
const flow = (s) => sentence(VERBS.test(s) ? 'It ' + s[0].toLowerCase() + s.slice(1) : s);

function lean(axis, score) {
  const gap = Math.abs(score - 50);
  const pole = score >= 50 ? axis.high.label : axis.low.label;
  if (gap < 8) return 'Balanced';
  if (gap < 20) return 'Leans ' + pole;
  if (gap < 35) return 'Strongly ' + pole;
  return 'Very strongly ' + pole;
}

/** The familiar four quadrant reading, worked out the same way as on the results page. */
function quadrant(c) {
  const x = 100 - (c.econ * 0.6 + c.own * 0.4);
  const y = c.rule * 0.45 + c.rights * 0.35 + c.struct * 0.2;
  const side = Math.abs(x - 50) < 8 ? 'the economic centre' : x < 50 ? 'the economic left' : 'the economic right';
  const height = Math.abs(y - 50) < 8 ? 'the middle between libertarian and authoritarian' : y < 50 ? 'the libertarian side' : 'the authoritarian side';
  const name = (y >= 50 ? 'Authoritarian ' : 'Libertarian ') + (x < 50 ? 'Left' : 'Right');
  return { name, text: `${side} and ${height}` };
}

function sourceLine(i) {
  const s = i.source;
  if (s.note) return s.note;
  return `${s.author}, ${s.work} (${s.year})`;
}

function head({ title, description, url, extra = '', depth = 0 }) {
  const up = '../'.repeat(depth);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${url}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${url}" />
  <meta property="og:site_name" content="EthosScales" />
  <meta property="og:image" content="${SITE}og.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${SITE}og.png" />
  <meta name="theme-color" content="#C42318" />
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%23C42318'/%3E%3Cpath d='M32 10v22H10z' fill='%23111'/%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@500;700;900&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="${up}pages.css" />
${extra}</head>
<body>
  <header class="top">
    <a class="brand" href="${up}./">EthosScales</a>
    <nav aria-label="Site">
      <a href="${up}ideologies.html">Ideologies</a>
      <a href="${up}parties.html">Parties</a>
      <a href="${up}tests.html">Short tests</a>
      <a href="${up}methodology.html">How it works</a>
      <a class="go" href="${up}./">Take the test</a>
    </nav>
  </header>
`;
}

function foot(depth = 0) {
  const up = '../'.repeat(depth);
  return `  <footer class="bottom">
    <p><a href="${up}./">Take the test</a> <a href="${up}ideologies.html">All ideologies</a> <a href="${up}parties.html">All parties</a> <a href="${up}tests.html">Short tests</a> <a href="${up}methodology.html">How it works</a> <a href="${up}changelog.html">What is new</a> <a href="${up}legal.html">Terms, privacy and cookies</a></p>
    <p>Positions are editorial estimates, and describing an ideology does not endorse it.</p>
  </footer>
  <script>
    // An anonymous tally of page reads: adds one to a number, with no cookie and nothing about the reader.
    if (location.hostname === 'ethoscales.github.io' && !navigator.webdriver) {
      try { fetch('https://abacus.jasoncameron.dev/hit/ethoscales/page-reads', { mode: 'no-cors', keepalive: true }).catch(function () {}); } catch (e) {}
    }
  </script>
</body>
</html>
`;
}

const ld = (obj) => `  <script type="application/ld+json">${JSON.stringify(obj)}</script>\n`;

/* --------------------------- One page per ideology --------------------------- */

function ideologyPage(i) {
  const url = `${SITE}ideology/${i.id}.html`;
  const others = IDEOLOGIES.filter((o) => o.id !== i.id).map((o) => ({ o, m: match(i.coords, o.coords) })).sort((a, b) => b.m - a.m);
  const near = others.filter((x) => hasPage(x.o)).slice(0, 5);
  const far = others.filter((x) => hasPage(x.o)).slice(-1)[0];
  const parties = PARTIES.filter((p) => !p.restricted).map((p) => ({ p, m: match(i.coords, p.coords) })).sort((a, b) => b.m - a.m).slice(0, 4);
  const pioneer = PARTIES.find((p) => p.pioneer === i.id);
  const quad = quadrant(i.coords);
  const strongest = AXES.map((a) => ({ a, gap: Math.abs(i.coords[a.key] - 50) })).sort((x, y) => y.gap - x.gap).slice(0, 3)
    .map((x) => (i.coords[x.a.key] >= 50 ? x.a.high.label : x.a.low.label));
  const twin = near[0].o;
  const splits = AXES.map((a) => ({ a, gap: i.coords[a.key] - twin.coords[a.key] })).sort((x, y) => Math.abs(y.gap) - Math.abs(x.gap)).slice(0, 2);
  const differs = splits.map((s) => `${s.a.name}, where ${i.name} scores ${i.coords[s.a.key]} and ${twin.name} scores ${twin.coords[s.a.key]}`).join(', and ');
  const who = i.source.note
    ? `${i.name} has no single founder. ${sentence(i.source.note)}`
    : `${i.name} is defined here from ${i.source.work} (${i.source.year}) by ${i.source.author}. The thinker most tied to it is ${i.figure.name} (${i.figure.years}).`;

  const faq = [
    [`What is ${i.name}?`, `${i.name} is a political ideology in the ${i.family} family. ${flow(i.desc)}`],
    [`What does ${i.name} believe?`, `In one line: ${sentence(i.tagline)} Its strongest positions are ${strongest.join(', ')}. ${flow(i.desc)}`],
    [`Who founded ${i.name}?`, who],
    [`Is ${i.name} left wing or right wing?`, `On a classic two axis compass ${i.name} falls in the ${quad.name} quadrant, which means ${quad.text}. EthosScales also scores it on thirteen separate axes, which show more than left and right can.`],
    [`How is ${i.name} different from ${twin.name}?`, `They are close: ${match(i.coords, twin.coords).toFixed(0)}% alike. The biggest gaps are on ${differs}. On each axis, 0 is one end and 100 is the other.`]
  ];

  const portrait = credits[i.id]
    ? `<figure class="portrait"><img src="../figures/${i.id}.jpg" alt="Portrait of ${esc(i.figure.name)}" width="220" height="275" loading="lazy" /><figcaption><b>${esc(i.figure.name)}</b>${esc(i.figure.years)}<small>Portrait: ${esc(credits[i.id].author)}, ${esc(credits[i.id].license)}, via <a href="${esc(credits[i.id].source)}" rel="noopener">Wikimedia Commons</a></small></figcaption></figure>`
    : '';

  const rows = AXES.map((a) => {
    const v = i.coords[a.key];
    return `<tr><th scope="row">${esc(a.name)}<small>${esc(a.low.label)} to ${esc(a.high.label)}</small></th><td class="bar"><span style="width:${v}%;background:${a.color}"></span></td><td class="n">${v}</td><td>${esc(lean(a, v))}</td></tr>`;
  }).join('\n          ');

  const description = `${i.name} explained in plain words: what it believes, who founded it, the text it comes from, and where it stands on 13 political axes.`;
  const extra =
    ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }) +
    ld({ '@context': 'https://schema.org', '@type': 'DefinedTerm', name: i.name, description: i.desc, url, inDefinedTermSet: { '@type': 'DefinedTermSet', name: 'EthosScales political ideologies', url: SITE + 'ideologies.html' } }) +
    ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'EthosScales', item: SITE },
      { '@type': 'ListItem', position: 2, name: 'Ideologies', item: SITE + 'ideologies.html' },
      { '@type': 'ListItem', position: 3, name: i.name, item: url }] });

  return head({ title: `What is ${i.name}? Beliefs, founder and founding text | EthosScales`, description, url, extra, depth: 1 }) + `  <main>
    <p class="crumb"><a href="../ideologies.html">Ideologies</a> / ${esc(i.family)}</p>
    <h1>What is ${esc(i.name)}?</h1>
    <div class="lead">
      <div>
        <p class="answer"><b>${esc(i.name)}</b> is a political ideology in the ${esc(i.family)} family. ${esc(flow(i.desc))}</p>
        <p class="tagline">${esc(i.tagline)}</p>
        <p class="src"><b>Defined from:</b> ${esc(sourceLine(i))}</p>
        ${i.listen ? `<p class="src"><b>Listen:</b> <a href="${esc(i.listen.url)}" rel="noopener">${esc(i.listen.title)}</a> by ${esc(i.listen.by)}. ${esc(i.listen.note)}</p>` : ''}
        <p class="cta"><a class="btn" href="../">See how close you are to ${esc(i.name)}</a> <a class="btn alt" href="../?target=${i.id}">Dare a friend to answer as one</a></p>
      </div>
      ${portrait}
    </div>

    <h2>Where ${esc(i.name)} stands on 13 axes</h2>
    <p>Each axis runs from 0 to 100. A score of 50 is the middle. On a classic compass it sits in the <b>${quad.name}</b> quadrant.</p>
    <div class="scroll">
      <table>
        <thead><tr><th scope="col">Axis</th><th scope="col">Position</th><th scope="col">Score</th><th scope="col">In words</th></tr></thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>

    <h2>Ideologies closest to ${esc(i.name)}</h2>
    <ul class="links">
      ${near.map((x) => `<li><a href="${x.o.id}.html">${esc(x.o.name)}</a><span>${x.m.toFixed(0)}% alike</span></li>`).join('\n      ')}
    </ul>
    <p>Its opposite on this map is <a href="${far.o.id}.html">${esc(far.o.name)}</a>, at ${far.m.toFixed(0)}%.</p>

    <h2>Parties near ${esc(i.name)}</h2>
    ${pioneer ? `<p><b>${esc(pioneer.name)}</b> (${esc(pioneer.where)}) was the first party or movement to carry it, placed here from ${esc(pioneer.doc)}${pioneer.year ? ` (${pioneer.year})` : ''}.</p>` : ''}
    <ul class="links">
      ${parties.map((x) => `<li><span class="t">${esc(x.p.name)}<small>${esc(x.p.where)}. ${esc(x.p.doc)}${x.p.year ? ` (${x.p.year})` : ''}</small></span><span>${x.m.toFixed(0)}% alike</span></li>`).join('\n      ')}
    </ul>
    <p><a href="../parties.html">See all ${PARTIES.length} parties</a></p>

    <h2>Common questions</h2>
    ${faq.map(([q, a]) => `<h3>${esc(q)}</h3>\n    <p>${esc(a)}</p>`).join('\n    ')}

    <p class="note">Think this is wrong? <a href="${ISSUES}correct-placement.yml" rel="noopener">Suggest a correction</a>. Missing an ideology? <a href="${ISSUES}request-ideology.yml" rel="noopener">Request it</a>. The scores are editorial estimates.</p>
  </main>
` + foot(1);
}

/* ------------------------------- Index pages ------------------------------- */

function ideologiesIndex() {
  const url = SITE + 'ideologies.html';
  const families = [];
  PAGES.forEach((i) => { if (!families.includes(i.family)) families.push(i.family); });
  const extra = ld({ '@context': 'https://schema.org', '@type': 'DefinedTermSet', name: 'EthosScales political ideologies', url, hasDefinedTerm: PAGES.map((i) => ({ '@type': 'DefinedTerm', name: i.name, url: `${SITE}ideology/${i.id}.html` })) });
  return head({ title: `List of ${PAGES.length} political ideologies, each explained | EthosScales`, description: `A list of ${PAGES.length} political ideologies in ${families.length} families, from anarchism to monarchism. Each has a plain definition, its founder and the text it comes from.`, url, extra }) + `  <main>
    <h1>${PAGES.length} political ideologies, explained</h1>
    <p class="answer">Every ideology here is defined from its own founding text, not from how the word gets thrown around online. Pick one to see what it believes, who started it and where it stands on 13 axes. Or <a href="./">take the test</a> to find out which one you are closest to.</p>
    ${families.map((f) => `<h2 id="${f.toLowerCase().replace(/[^a-z]+/g, '-')}">${esc(f)}</h2>
    <ul class="links wide">
      ${PAGES.filter((i) => i.family === f).map((i) => `<li><span class="t"><a href="ideology/${i.id}.html">${esc(i.name)}</a><small>${esc(i.tagline)}</small></span></li>`).join('\n      ')}
    </ul>`).join('\n    ')}
  </main>
` + foot(0);
}

function partiesPage() {
  const url = SITE + 'parties.html';
  const countries = Array.from(new Set(PARTIES.map((p) => p.where))).sort((a, b) => a.localeCompare(b));
  const name = (id) => (IDEOLOGIES.find((i) => i.id === id) || {}).name;
  return head({ title: `${PARTIES.length} political parties placed on 13 axes, by country | EthosScales`, description: `${PARTIES.length} current and historical political parties from ${countries.length} countries, each placed on 13 axes from its own manifesto or programme.`, url }) + `  <main>
    <h1>${PARTIES.length} political parties, by country</h1>
    <p class="answer">Each party is placed from one named document, such as a manifesto or founding programme, and not from how it governed. <a href="./">Take the test</a> to see which ones you are closest to. The placements are editorial estimates.</p>
    ${countries.map((c) => `<h2>${esc(c)}</h2>
    <ul class="links wide">
      ${PARTIES.filter((p) => p.where === c).sort((a, b) => (a.year || 0) - (b.year || 0)).map((p) => `<li><span class="t">${esc(p.name)}<small>Placed from ${esc(p.doc)}${p.year ? ` (${p.year})` : ''}${p.pioneer && name(p.pioneer) && hasPage(IDEOLOGIES.find((i) => i.id === p.pioneer)) ? `. Pioneered <a href="ideology/${p.pioneer}.html">${esc(name(p.pioneer))}</a>` : ''}</small></span></li>`).join('\n      ')}
    </ul>`).join('\n    ')}
  </main>
` + foot(0);
}

/* ------------------------------- Short tests ------------------------------- */

/** The shell of the short tests. focus.js fills it in and runs the tests. */
function testsPage() {
  const url = SITE + 'tests.html';
  const title = 'Short political tests: economy, society, state and future | EthosScales';
  const description = 'Four short political tests of about twenty statements each. Find where you stand on the economy, society, the state or the future in two or three minutes, with no account.';
  const extra = ld({ '@context': 'https://schema.org', '@type': 'Quiz', name: 'EthosScales short tests', url, description, inLanguage: 'en', isAccessibleForFree: true, timeRequired: 'PT3M', isPartOf: { '@type': 'WebSite', name: 'EthosScales', url: SITE } });
  return head({ title, description, url, extra }) + `  <main>
    <section id="ft-pick">
      <p class="crumb"><a href="./">EthosScales</a> / Short tests</p>
      <h1>Short tests</h1>
      <p class="answer">Short on time, or curious about one thing? Each of these covers a few of the thirteen axes with about twenty statements, and takes two or three minutes. They use the same statements and the same scoring as the <a href="./">main test</a>.</p>
      <ul class="ft-cards" id="ft-cards"></ul>
      <noscript><p class="note">The tests need JavaScript to run. Nothing you answer leaves your browser.</p></noscript>
      <p class="note">Your answers are scored in your browser and are not stored or sent anywhere. <a href="methodology.html">How the scoring works</a></p>
    </section>

    <section id="ft-quiz" hidden>
      <p class="crumb"><span id="ft-name"></span> / <span id="ft-count"></span></p>
      <div class="ft-progress" id="ft-progress" role="progressbar" aria-label="Test progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="ft-bar"></span></div>
      <div class="ft-card" id="ft-card">
        <div class="ft-q">
          <span class="crumb" id="ft-axis"></span>
          <h1 id="ft-text" tabindex="-1" aria-live="polite"></h1>
        </div>
        <div class="ft-answers" id="ft-answers" role="group" aria-label="Your answer"></div>
      </div>
      <div class="ft-nav">
        <button type="button" class="btn alt" id="ft-back">Previous</button>
        <span class="ft-hint">Keys 1 to 5 answer, left arrow goes back</span>
        <button type="button" class="ft-link" id="ft-exit">Exit</button>
      </div>
    </section>

    <section id="ft-result" hidden>
      <p class="crumb"><a href="tests.html">Short tests</a> / <span id="ft-result-from"></span></p>
      <h1 id="ft-result-name" tabindex="-1"></h1>
      <div class="ft-bars" id="ft-bars"></div>
      <h2>Closest on these axes</h2>
      <ol class="links ft-top" id="ft-top"></ol>
      <p class="note" id="ft-scope"></p>
      <div class="cta">
        <a class="btn" href="./">Take the full test</a>
        <button type="button" class="btn alt" id="ft-copy">Copy result link</button>
        <button type="button" class="btn alt" id="ft-share" hidden>Share</button>
        <button type="button" class="btn alt" id="ft-again">Take it again</button>
        <a class="btn alt" href="tests.html">Other short tests</a>
      </div>
      <p class="ft-done" id="ft-done" role="status" hidden></p>
    </section>
  </main>
  <script src="questions.js"></script>
  <script src="ideologies.js"></script>
  <script src="symbols.js"></script>
  <script src="focus.js"></script>
` + foot(0);
}

/* ------------------------------- How it works ------------------------------ */

function methodologyPage() {
  const url = SITE + 'methodology.html';
  const title = 'How EthosScales works: the scoring, the formula and every statement';
  const description = `How the EthosScales political test turns answers into scores on 13 axes and a closest ideology. The full formula, a worked example and all ${QUESTIONS_DEEP.length} statements with the axes they move.`;
  const axis = Object.fromEntries(AXES.map((a) => [a.key, a]));
  const quick = QUESTIONS.filter((q) => q.quick);
  const num = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const pole = (a, sign) => (sign > 0 ? a.high.label : a.low.label);
  const moves = (q) => Object.keys(q.effects).map((k) => `${axis[k].name} ${num(Math.abs(q.effects[k]))} toward ${pole(axis[k], q.effects[k])}`).join('; ');
  const fullIds = new Set(QUESTIONS.map((q) => q.id));
  const lengths = (q) => (q.quick ? 'Quick, Full, Deep' : fullIds.has(q.id) ? 'Full, Deep' : 'Deep');
  const maxFor = (list, key) => list.reduce((s, q) => s + Math.abs(q.effects[key] || 0), 0);

  // A worked example from the real data: the first Quick statement and its lead axis.
  const ex = quick[0];
  const exKey = Object.keys(ex.effects)[0];
  const exAxis = axis[exKey];
  const exMax = maxFor(quick, exKey);
  const exPoints = Math.abs(ex.effects[exKey]) / (2 * exMax) * 100;

  const faqs = [
    ['How does EthosScales calculate my scores?', `Each answer has a weight from +1 for Strongly Agree to -1 for Strongly Disagree. Each statement has an effect on one or more axes. The test adds weight times effect for every answer, then rescales each axis to a number from 0 to 100 using the highest and lowest totals possible with the statements you were shown.`],
    ['How is my closest ideology chosen?', `Your ${AXES.length} scores are a point in ${AXES.length} dimensional space. The test measures the straight line distance from that point to each of the ${IDEOLOGIES.length} ideologies and the smallest distance wins.`],
    ['Is the scoring of EthosScales public?', `Yes. Every statement, the axes it moves and by how much are listed on this page, and the code is open under the MIT licence.`],
    ['Is EthosScales a scientific test?', 'No. It is a model built on editorial estimates. It has not been validated against a population sample, and it should be read as a starting point for thinking.']
  ];
  const extra = ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }) +
    ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'EthosScales', item: SITE }, { '@type': 'ListItem', position: 2, name: 'How it works', item: url }] });

  return head({ title, description, url, extra }) + `  <main>
    <p class="crumb"><a href="./">EthosScales</a> / How it works</p>
    <h1>How it works</h1>
    <p class="answer">EthosScales hides nothing about how a result is reached. This page gives the formula, a worked example, the limits of the method, and all ${QUESTIONS_DEEP.length} statements with the axes each one moves. On your own result, What moved this under each score shows the same sums with your answers in them.</p>

    <h2 id="scores">From answers to scores</h2>
    <p>Every answer has a weight.</p>
    <div class="scroll"><table>
      <thead><tr><th>Answer</th><th>Weight</th></tr></thead>
      <tbody>
        ${RESPONSES.map((r) => `<tr><th>${esc(r.label)}</th><td>${r.weight > 0 ? '+' : ''}${num(r.weight)}</td></tr>`).join('\n        ')}
      </tbody>
    </table></div>
    <p style="margin-top:16px">Every statement has an effect on one or more axes. A positive effect pushes toward the end of the axis that scores 100, and a negative one toward the end that scores 0. For each axis the test adds up weight times effect over all your answers. That total is the raw score.</p>
    <p>The raw score is then rescaled. The highest total an axis can reach is the sum of the sizes of every effect on it, and the lowest is the same number below zero. Your score is where your total falls between the two:</p>
    <p class="formula">score = (raw + max) / (2 x max) x 100</p>
    <p>So 50 means your answers cancelled out, 0 means every answer pushed as hard as it could one way, and 100 the other. Because the bounds are worked out from the statements you were actually shown, all three lengths give a clean 0 to 100 range.</p>
    <h3>A worked example</h3>
    <p>Take the statement <q>${esc(ex.text)}</q> Its effects are: ${esc(moves(ex))}. On the Quick test the effects on ${exAxis.name} add up to ${num(exMax)}, so answering Strongly Agree moves your ${exAxis.name} score by ${num(Math.abs(ex.effects[exKey]))} / (2 x ${num(exMax)}) x 100 = ${num(exPoints)} points toward ${pole(exAxis, ex.effects[exKey])}. Agree moves it half as far, Neutral not at all, and the two Disagree answers move it the other way.</p>

    <h2 id="lengths">The three lengths</h2>
    <div class="scroll"><table>
      <thead><tr><th>Test</th><th>Statements</th><th>Led by each axis</th></tr></thead>
      <tbody>
        <tr><th>Quick</th><td>${quick.length}</td><td>${quick.length / AXES.length}, one pushing each way</td></tr>
        <tr><th>Full</th><td>${QUESTIONS.length}</td><td>${QUESTIONS.length / AXES.length}</td></tr>
        <tr><th>Deep</th><td>${QUESTIONS_DEEP.length}</td><td>${QUESTIONS_DEEP.length / AXES.length}</td></tr>
      </tbody>
    </table></div>
    <p style="margin-top:16px">A statement is led by the first axis in its list of effects, and most statements move other axes too. The longer tests ask more statements per axis, so one unusual answer counts for less. The <a href="tests.html">short tests</a> use the same statements and the same sums, counted on a few axes only.</p>

    <h2 id="match">From scores to a match</h2>
    <p>Your ${AXES.length} scores are a point in ${AXES.length} dimensional space, and each of the ${IDEOLOGIES.length} ideologies is another point. The test measures the straight line distance between you and each one:</p>
    <p class="formula">distance = square root of the sum, over every axis, of (your score minus its score) squared</p>
    <p>The smallest distance is your closest match. The percentage shown beside it is:</p>
    <p class="formula">match = 100 minus distance / (2 x square root of (${AXES.length} / 6)), and never below 0</p>
    <p>Every axis counts the same. The closest parties are found the same way from the ${PARTIES.length} parties in the list.</p>

    <h2 id="beliefs">The belief questions</h2>
    <p>Before the result, five optional questions ask what you believe. Each answer adds or takes away a few points on a few axes, after the sums above. The size of every nudge is below. Skip the questions and nothing is added. The questions about country, age, gender and religion never change a result.</p>
    ${SURVEY_BELIEFS.map((q) => `<h3>${esc(q.text)}</h3>
    <ul class="links">
      ${q.options.map((o) => `<li><span class="t">${esc(o.label)}<small>${Object.keys(o.nudge || {}).length ? esc(Object.keys(o.nudge).map((k) => `${axis[k].name} ${Math.abs(o.nudge[k])} toward ${pole(axis[k], o.nudge[k])}`).join('; ')) : 'No change'}</small></span></li>`).join('\n      ')}
    </ul>`).join('\n    ')}

    <h2 id="placements">Where the ideology and party numbers come from</h2>
    <p>Each ideology is described from the text that founded it, and the text is named on its page. Each party is placed from one named document, such as a manifesto or founding programme, and not from how it governed. The ${AXES.length} numbers given to each are editorial estimates of what that text says. A change needs a reason from the text, and anyone can <a href="${ISSUES}correct-placement.yml" rel="noopener">suggest a correction</a>.</p>

    <h2 id="limits">What the test cannot tell you</h2>
    <ul class="plain">
      <li>It is a model. The effect of each statement and the position of each ideology are judgement calls made by the editors, not measurements.</li>
      <li>It has not been validated against a population sample, so it cannot say how common your views are.</li>
      <li>Agreeing with a statement is not the same as acting on it, and a five step scale cannot show how much an issue matters to you.</li>
      <li>Thirteen numbers cannot hold a whole body of thought. Two ideologies with similar scores can disagree deeply about why.</li>
      <li>The statements are written in English and lean on debates familiar in Europe and North America.</li>
      <li>Being matched with an ideology describes where your answers fall. It does not mean you would accept everything written or done in its name.</li>
    </ul>

    <h2 id="device">What stays on your device</h2>
    <p>Your answers are scored in your browser. Your place in an unfinished test, the answers behind your last result and a list of up to thirty past results are kept in your browser's own storage so the site can explain a result and show what changed over time. None of it is sent anywhere, and Forget my history on the results page removes it. The <a href="legal.html#cookies">privacy notice</a> has the full list.</p>

    <h2 id="others">How this compares with other tests</h2>
    <p>The Political Compass places people on two axes, 8values on four and 9Axes on nine. EthosScales uses ${AXES.length}, names the text each ideology is defined from, and publishes its scoring in full on this page. More axes are not automatically better: they separate people a two axis chart puts in the same corner, at the cost of a longer test and more editorial judgement.</p>

    <h2 id="statements">Every statement and what it moves</h2>
    <p>The number after each axis is the effect of Strongly Agree. The other answers scale it by their weight.</p>
    <div class="scroll"><table class="statements">
      <thead><tr><th>No.</th><th>Statement</th><th>Moves</th><th>Used in</th></tr></thead>
      <tbody>
        ${QUESTIONS_DEEP.map((q, i) => `<tr><td class="n">${i + 1}</td><th>${esc(q.text)}</th><td>${esc(moves(q))}</td><td>${lengths(q)}</td></tr>`).join('\n        ')}
      </tbody>
    </table></div>

    <div class="cta">
      <a class="btn" href="./">Take the test</a>
      <a class="btn alt" href="tests.html">Try a short test</a>
    </div>
    <p class="note">The code, the statements and the ideology data are open under the MIT licence on <a href="https://github.com/ethoscales/ethoscales" rel="noopener">GitHub</a>.</p>
  </main>
` + foot(0);
}

/* ------------------------------ llms.txt, sitemap ------------------------------ */

function changelogPage() {
  const url = SITE + 'changelog.html';
  const day = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return head({ title: 'What is new on EthosScales | Changelog', description: 'Every change to EthosScales, newest first: new axes, ideologies, parties and features.', url }) + `  <main>
    <h1>What is new</h1>
    <p class="answer">Every change to the test, newest first. Missing something? <a href="${ISSUES}request-ideology.yml" rel="noopener">Request an ideology</a> or <a href="${ISSUES}request-party.yml" rel="noopener">request a party</a>.</p>
    ${CHANGELOG.map((c) => `<h2>${esc(c.title)}</h2>
    <p class="crumb">${day(c.date)}</p>
    <ul class="plain">
      ${c.items.map((t) => `<li>${esc(t)}</li>`).join('\n      ')}
    </ul>`).join('\n    ')}
  </main>
` + foot(0);
}

function llmsTxt() {
  return `# EthosScales

> A free political values test. People answer up to 130 statements and are placed on 13 axes, then matched to the closest of ${IDEOLOGIES.length} ideologies and ${PARTIES.length} parties. Every ideology is defined from its own founding text. No account is needed.

## Facts

- Address: ${SITE}
- Cost: free, and no account is needed
- Lengths: Quick (26 statements), Full (65), Deep (130)
- The 13 axes: ${AXES.map((a) => `${a.name} (${a.low.label} to ${a.high.label})`).join('; ')}
- Results show the closest ideology, a classic four quadrant compass, a twelve faced 3D map called the dodecahedron, the closest parties, and reading suggestions
- People can compare results with a friend or dare a friend to answer as another ideology
- Every score can be explained: the result lists which answers moved each axis and by how many points, and any answer can be changed afterwards
- Past results are kept in the person's own browser so they can see how their views change over time
- Four short tests of about twenty statements each cover the economy, society, the state and the future
- The scoring is public: the formula and every statement with the axes it moves are on the How it works page
- Answers are scored in the browser and stay there unless the person chooses to share a result
- Positions of ideologies and parties are editorial estimates, and corrections are welcome
- Code licence: MIT

## Pages

- [Take the test](${SITE})
- [All ideologies](${SITE}ideologies.html): ${PAGES.length} pages, one per ideology, each with a definition, founder, founding text and 13 scores
- [All parties](${SITE}parties.html): ${PARTIES.length} parties by country with the document each is placed from
- [Short tests](${SITE}tests.html): four tests of about twenty statements each, on the economy, society, the state and the future
- [How it works](${SITE}methodology.html): the scoring formula, a worked example, the limits of the method and all ${QUESTIONS_DEEP.length} statements with the axes they move
- [What is new](${SITE}changelog.html): every change, newest first
- [Terms, privacy and cookies](${SITE}legal.html)

## Ideologies

${PAGES.map((i) => `- [${i.name}](${SITE}ideology/${i.id}.html): ${i.tagline}`).join('\n')}
`;
}

function sitemap() {
  const urls = [
    [SITE, '1.0'], [SITE + 'ideologies.html', '0.9'], [SITE + 'parties.html', '0.8'],
    [SITE + 'tests.html', '0.8'], [SITE + 'methodology.html', '0.6'],
    ...PAGES.map((i) => [`${SITE}ideology/${i.id}.html`, '0.7']),
    [SITE + 'changelog.html', '0.4'],
    [SITE + 'legal.html', '0.2']
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, p]) => `  <url><loc>${u}</loc><lastmod>${TODAY}</lastmod><priority>${p}</priority></url>`).join('\n')}
</urlset>
`;
}

/* ---------------------------------- Write ---------------------------------- */

const dir = path.join(ROOT, 'ideology');
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir);
PAGES.forEach((i) => fs.writeFileSync(path.join(dir, i.id + '.html'), ideologyPage(i)));
fs.writeFileSync(path.join(ROOT, 'ideologies.html'), ideologiesIndex());
fs.writeFileSync(path.join(ROOT, 'parties.html'), partiesPage());
fs.writeFileSync(path.join(ROOT, 'tests.html'), testsPage());
fs.writeFileSync(path.join(ROOT, 'methodology.html'), methodologyPage());
fs.writeFileSync(path.join(ROOT, 'changelog.html'), changelogPage());
fs.writeFileSync(path.join(ROOT, 'llms.txt'), llmsTxt());
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap());
console.log(`Built ${PAGES.length} ideology pages, ideologies.html, parties.html, tests.html, methodology.html, changelog.html, llms.txt and sitemap.xml`);
