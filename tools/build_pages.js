/* ------------------------------------------------------------------ */
/* Builds the plain HTML pages that search engines and answer engines   */
/* read: one page per ideology, an index of them, a page of parties,    */
/* llms.txt and the sitemap.                                            */
/*                                                                      */
/* Run from the repo root after changing ideologies.js or extras.js:    */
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
  fs.readFileSync(path.join(ROOT, 'countries.js'), 'utf8') +
  fs.readFileSync(path.join(ROOT, 'people.js'), 'utf8') +
  ';({ AXES, IDEOLOGIES, PARTIES, COUNTRIES, PEOPLE })'
);
const { AXES, IDEOLOGIES, PARTIES, COUNTRIES, PEOPLE } = data;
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
      <a href="${up}countries.html">Countries</a>
      <a href="${up}people.html">People</a>
      <a class="go" href="${up}./">Take the test</a>
    </nav>
  </header>
`;
}

function foot(depth = 0) {
  const up = '../'.repeat(depth);
  return `  <footer class="bottom">
    <p><a href="${up}./">Take the test</a> <a href="${up}ideologies.html">All ideologies</a> <a href="${up}parties.html">All parties</a> <a href="${up}countries.html">All countries</a> <a href="${up}people.html">All people</a> <a href="${up}changelog.html">What is new</a> <a href="${up}legal.html">Terms, privacy and cookies</a></p>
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
        <p class="cta"><a class="btn" href="../">See how close you are to ${esc(i.name)}</a> <a class="btn alt" href="../?target=${i.id}">Dare a friend to answer as one</a> <a class="btn alt" href="../#build">Build your own result</a></p>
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
      ${near.map((x) => `<li><a href="${x.o.id}.html">${esc(x.o.name)}</a>${hasPair(i.id, x.o.id) ? ` <a class="vs" href="../compare/${pairKey(i.id, x.o.id)}.html">compare</a>` : ''}<span>${x.m.toFixed(0)}% alike</span></li>`).join('\n      ')}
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

/* ------------------------------ llms.txt, sitemap ------------------------------ */

/* ------------------------ Side by side comparisons ------------------------ */

/** Pairs worth a page: each ideology against its three nearest neighbours, once. */
function comparePairs() {
  const seen = new Set(), pairs = [];
  PAGES.forEach((i) => {
    PAGES.filter((o) => o.id !== i.id).map((o) => ({ o, m: match(i.coords, o.coords) })).sort((x, y) => y.m - x.m).slice(0, 3).forEach((x) => {
      const [a, c] = [i, x.o].sort((p, q) => p.id.localeCompare(q.id));
      const key = a.id + '-vs-' + c.id;
      if (!seen.has(key)) { seen.add(key); pairs.push({ key, a, b: c, m: x.m }); }
    });
  });
  return pairs;
}
const PAIRS = comparePairs();
const pairKey = (x, y) => [x, y].sort().join('-vs-');
const hasPair = (x, y) => PAIRS.some((p) => p.key === pairKey(x, y));

function comparePage(pair) {
  const { a, b, m } = pair;
  const url = `${SITE}compare/${pair.key}.html`;
  const gaps = AXES.map((ax) => ({ ax, ga: a.coords[ax.key], gb: b.coords[ax.key], d: Math.abs(a.coords[ax.key] - b.coords[ax.key]) }));
  const biggest = gaps.slice().sort((x, y) => y.d - x.d).slice(0, 3);
  const closest = gaps.slice().sort((x, y) => x.d - y.d).slice(0, 2);
  const word = (x, v) => (v >= 50 ? x.ax.high.label : x.ax.low.label);
  const diffText = biggest.map((x) => `${x.ax.name}, where ${a.name} scores ${x.ga} (${word(x, x.ga)}) and ${b.name} scores ${x.gb} (${word(x, x.gb)})`).join('; ');
  const sameText = closest.map((x) => `${x.ax.name} (${x.ga} and ${x.gb})`).join(' and ');
  const answer = `${a.name} and ${b.name} are ${m.toFixed(0)}% alike on a 13 axis map. The biggest differences are on ${biggest.map((x) => x.ax.name).join(', ')}. They agree most on ${closest.map((x) => x.ax.name).join(' and ')}.`;
  const faq = [
    [`What is the difference between ${a.name} and ${b.name}?`, `${answer} In detail: ${diffText}.`],
    [`Are ${a.name} and ${b.name} similar?`, `They are close but not the same: ${m.toFixed(0)}% alike. They sit nearly together on ${sameText}.`],
    [`Where does ${a.name} come from?`, who(a)],
    [`Where does ${b.name} come from?`, who(b)]
  ];
  function who(i) {
    return i.source.note ? `${i.name} has no single founder. ${sentence(i.source.note)}` : `${i.name} is defined here from ${i.source.work} (${i.source.year}) by ${i.source.author}.`;
  }
  const rows = gaps.map((x) => `<tr><th scope="row">${esc(x.ax.name)}<small>${esc(x.ax.low.label)} to ${esc(x.ax.high.label)}</small></th><td class="n">${x.ga}</td><td class="n">${x.gb}</td><td>${x.d < 8 ? 'About the same' : `${x.ga > x.gb ? esc(a.name) : esc(b.name)} is more ${esc(word(x, x.ga > x.gb ? x.ga : x.gb))}`}</td></tr>`).join('\n          ');
  const extra =
    ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, an]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: an } })) }) +
    ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'EthosScales', item: SITE },
      { '@type': 'ListItem', position: 2, name: 'Ideologies', item: SITE + 'ideologies.html' },
      { '@type': 'ListItem', position: 3, name: `${a.name} vs ${b.name}`, item: url }] });
  return head({ title: `${a.name} vs ${b.name}: what is the difference? | EthosScales`, description: answer, url, extra, depth: 1 }) + `  <main>
    <p class="crumb"><a href="../ideologies.html">Ideologies</a> / Compared</p>
    <h1>${esc(a.name)} vs ${esc(b.name)}</h1>
    <p class="answer">${esc(answer)}</p>
    <div class="scroll">
      <table>
        <thead><tr><th scope="col">Axis</th><th scope="col">${esc(a.name)}</th><th scope="col">${esc(b.name)}</th><th scope="col">Difference</th></tr></thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>
    <h2>${esc(a.name)}</h2>
    <p>${esc(flow(a.desc))}</p>
    <p class="src"><b>Defined from:</b> ${esc(sourceLine(a))}. <a href="../ideology/${a.id}.html">Read more on ${esc(a.name)}</a></p>
    <h2>${esc(b.name)}</h2>
    <p>${esc(flow(b.desc))}</p>
    <p class="src"><b>Defined from:</b> ${esc(sourceLine(b))}. <a href="../ideology/${b.id}.html">Read more on ${esc(b.name)}</a></p>
    <p class="cta"><a class="btn" href="../">See which one you are closer to</a></p>
    <h2>Common questions</h2>
    ${faq.map(([q, an]) => `<h3>${esc(q)}</h3>\n    <p>${esc(an)}</p>`).join('\n    ')}
    <p class="note">Think this is wrong? <a href="${ISSUES}correct-placement.yml" rel="noopener">Suggest a correction</a>. The scores are editorial estimates.</p>
  </main>
` + foot(1);
}

function countriesPage() {
  const url = SITE + 'countries.html';
  const section = (title, era) => `<h2>${title}</h2>
    <ul class="links wide">
      ${COUNTRIES.filter((c) => c.era === era).sort((a, b) => a.name.localeCompare(b.name)).map((c) => `<li><span class="t">${esc(c.name)}<small>${esc(c.region)}. Placed from ${esc(c.doc)} (${c.year < 0 ? -c.year + ' BC' : c.year})</small></span></li>`).join('\n      ')}
    </ul>`;
  return head({ title: `Which country thinks like you? ${COUNTRIES.length} countries and states on 13 axes | EthosScales`, description: `${COUNTRIES.length} countries and historical states, from ancient Athens to the present day, each placed on 13 political axes from its own constitution or founding document.`, url }) + `  <main>
    <h1>Which country thinks like you?</h1>
    <p class="answer">Each country or state here is placed from one named document, such as its constitution or founding charter, as written in the year given and not as it was practised. <a href="./">Take the test</a> to see which ones you are closest to. The placements are editorial estimates.</p>
    ${section('Countries today', 'now')}
    ${section('States of the past', 'past')}
  </main>
` + foot(0);
}

function peoplePage() {
  const url = SITE + 'people.html';
  const yr = (y) => (y < 0 ? `${-y} BC` : String(y));
  const section = (title, test) => `<h2>${title}</h2>
    <ul class="links wide">
      ${PEOPLE.filter(test).sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<li><span class="t">${esc(p.name)}<small>${esc(p.role)}. ${esc(p.country)}. Placed from ${esc(p.doc)} (${yr(p.year)})</small></span></li>`).join('\n      ')}
    </ul>`;
  const n = PEOPLE.length;
  return head({ title: `Which famous person thinks like you? ${n} figures on 13 axes | EthosScales`, description: `${n} leaders, thinkers and activists, from Plato to the present day, each placed on 13 political axes from one document of their own. Take the free test and see which one you match.`, url }) + `  <main>
    <h1>Which famous person thinks like you?</h1>
    <p class="answer">Each person here is placed from one named document of their own, such as a book, a speech or a platform they led, in their own words and not from what critics say. <a href="./">Take the free test</a> to see which of the ${n} you match.</p>
    ${section('Leaders and officeholders', (p) => p.kind === 'leader')}
    ${section('Thinkers, writers and activists', (p) => p.kind === 'thinker')}
    <p class="note">Think a placement is wrong? <a href="${ISSUES}correct-placement.yml" rel="noopener">Suggest a correction</a>. The scores are editorial estimates, and a person can change their mind over a lifetime.</p>
  </main>
` + foot(0);
}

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
- Results show the closest ideology, the closest country or state, a classic four quadrant compass, a twelve faced 3D map called the dodecahedron, the closest parties, and reading suggestions
- People can compare results with a friend or dare a friend to answer as another ideology
- Answers are scored in the browser. Nothing is saved unless the person chooses to share it
- Positions of ideologies and parties are editorial estimates, and corrections are welcome
- Code licence: MIT

## Pages

- [Take the test](${SITE})
- [All ideologies](${SITE}ideologies.html): ${PAGES.length} pages, one per ideology, each with a definition, founder, founding text and 13 scores
- [All parties](${SITE}parties.html): ${PARTIES.length} parties by country with the document each is placed from
- [All countries](${SITE}countries.html): ${COUNTRIES.length} countries and historical states, each placed from its constitution or founding document
- [All people](${SITE}people.html): ${PEOPLE.length} leaders, thinkers and activists, each placed from one document of their own
- [What is new](${SITE}changelog.html): every change, newest first
- [Terms, privacy and cookies](${SITE}legal.html)

## Ideologies

${PAGES.map((i) => `- [${i.name}](${SITE}ideology/${i.id}.html): ${i.tagline}`).join('\n')}
`;
}

function sitemap() {
  const urls = [
    [SITE, '1.0'], [SITE + 'ideologies.html', '0.9'], [SITE + 'parties.html', '0.8'], [SITE + 'countries.html', '0.8'], [SITE + 'people.html', '0.8'],
    ...PAGES.map((i) => [`${SITE}ideology/${i.id}.html`, '0.7']),
    [SITE + 'changelog.html', '0.4'],
    ...PAIRS.map((p) => [`${SITE}compare/${p.key}.html`, '0.5']),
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
const cdir = path.join(ROOT, 'compare');
fs.rmSync(cdir, { recursive: true, force: true });
fs.mkdirSync(cdir);
PAIRS.forEach((p) => fs.writeFileSync(path.join(cdir, p.key + '.html'), comparePage(p)));
fs.writeFileSync(path.join(ROOT, 'ideologies.html'), ideologiesIndex());
fs.writeFileSync(path.join(ROOT, 'parties.html'), partiesPage());
fs.writeFileSync(path.join(ROOT, 'countries.html'), countriesPage());
fs.writeFileSync(path.join(ROOT, 'people.html'), peoplePage());
fs.writeFileSync(path.join(ROOT, 'changelog.html'), changelogPage());
fs.writeFileSync(path.join(ROOT, 'llms.txt'), llmsTxt());
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap());
console.log(`Built ${PAGES.length} ideology pages, ${PAIRS.length} comparisons, ideologies.html, parties.html, changelog.html, llms.txt and sitemap.xml`);
