// Assembles README.md from docs/README.template.md + docs/cards/*.md, and one
// page per card in cards/ from the same docs.
//
// The README once carried every card's full documentation and outgrew what
// GitHub renders (512 KiB): past 2.16 it was cut off mid-page. It is now the
// overview — the category tables and one short entry per card under its old
// heading, so deep links still land — and each card's page in cards/ holds
// the rest.
// Pure mechanical merge, no LLM involved — run after editing any card doc.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync } from 'node:fs';
import { posix } from 'node:path';

const CATEGORY_HEADINGS = {
  energy: '🔌 Energy & power',
  climate: '🌡️ Climate & weather',
  light: '💡 Light, media & control',
  presence: '🚪 Presence & safety',
  household: '🧺 Household & planning',
  system: '🛠️ System & maintenance',
  special: '🐠 Special',
  layout: '🧱 Layout',
};
const TABLE_HEADER = '| Card | Type | What it does |';
const CATEGORY_ORDER = Object.keys(CATEGORY_HEADINGS);

function parseFrontmatter(content, file) {
  const m = content.match(/^---\n([\s\S]+?)\n---\n\n?([\s\S]*)$/);
  if (!m) throw new Error(`docs/cards/${file}: missing frontmatter`);
  const fm = {};
  for (const line of m[1].split('\n')) {
    const idx = line.indexOf(': ');
    if (idx === -1) continue;
    fm[line.slice(0, idx)] = line.slice(idx + 2);
  }
  return { fm, body: m[2] };
}

function anchor(title) {
  return title.toLowerCase().replace(/[^a-z0-9\s/-]/g, '').trim().replace(/\s*\/\s*/g, '--').replace(/\s+/g, '-');
}

// --- load every card doc ---
const cardFiles = readdirSync('docs/cards').filter((f) => f.endsWith('.md'));
const cards = cardFiles.map((f) => {
  const { fm, body } = parseFrontmatter(readFileSync(`docs/cards/${f}`, 'utf8'), f);
  return { ...fm, file: f, body };
});

// --- the card count is only honest if the docs and the source agree ---
// Everything downstream — the count in the README, the one in package.json,
// the category tables — is derived from the files in docs/cards. That makes
// the number reproducible, not correct: a card added to src/ with no doc
// written for it would keep the count at whatever it was and CI would pass.
// So the set of documented types is compared against the set the bundle
// actually registers, by name rather than by count, since a card added in the
// same run as one removed would otherwise cancel out.
const registeredTypes = new Set();
for (const f of readdirSync('src').filter((f) => f.endsWith('.ts'))) {
  const src = readFileSync(`src/${f}`, 'utf8');
  // Badges register in their own list; a doc with `kind: badge` stands for one.
  for (const list of ['customCards.push(', 'customBadges.push(']) {
    const at = src.indexOf(list);
    if (at === -1) continue;
    const m = src.slice(at).match(/type:\s*["']([^"']+)["']/);
    if (m) registeredTypes.add(m[1]);
  }
}
const documentedTypes = new Set(cards.flatMap((c) => [c.type, c.also_type].filter(Boolean)));
const undocumented = [...registeredTypes].filter((t) => !documentedTypes.has(t)).sort();
const unregistered = [...documentedTypes].filter((t) => !registeredTypes.has(t)).sort();
if (undocumented.length || unregistered.length) {
  const lines = ['docs/cards is out of step with the cards src/ registers:'];
  if (undocumented.length) {
    lines.push(`  registered but undocumented: ${undocumented.join(', ')}`);
    lines.push('    -> write docs/cards/<name>.md for it (copy an existing one for the frontmatter)');
  }
  if (unregistered.length) {
    lines.push(`  documented but not registered: ${unregistered.join(', ')}`);
    lines.push('    -> the card was renamed or removed; fix the doc\'s `type:` or delete it');
  }
  throw new Error(lines.join('\n'));
}

// --- section order: each card doc carries its own `section_order`
// (position of its `## Title` heading in the README), independent of
// src/index.ts export order — which upstream does not keep in sync with
// the README's hand-curated section order.
const orderedCards = [...cards].sort((a, b) => Number(a.section_order) - Number(b.section_order));
// A badge is documented with the cards but is not one, and is not counted.
const countedCards = cards.filter((c) => c.kind !== 'badge');
const cardCount = countedCards.length + countedCards.filter((c) => c.also_type).length;

// --- one page per card ---
// A combined entry (two docs under one title) shares the first doc's page.
const pageOf = new Map();
for (const card of [...cards].sort((a, b) => Number(a.section_order) - Number(b.section_order))) {
  if (!pageOf.has(card.title)) pageOf.set(card.title, card.file);
}
const pagePath = (card) => `cards/${pageOf.get(card.title)}`;

const headingsIn = (md) => new Set([...md.matchAll(/^#{2,6} (.+)$/gm)].map((m) => anchor(m[1].trim())));
const templateHeadings = headingsIn(readFileSync('docs/README.template.md', 'utf8'));
const cardByAnchor = new Map(cards.map((c) => [anchor(c.title), c]));

/**
 * A card's pictures and links are relative to its source in docs/cards, so
 * they also work when the source is read on GitHub (#182), and `#anchor`
 * links may point at another card's section or at the README's own. On its
 * own page in cards/ each has to point where that now lives.
 */
function pageBody(card, body) {
  const own = headingsIn(body);
  const fixAnchor = (a) => {
    if (own.has(a)) return `#${a}`;
    const other = cardByAnchor.get(a);
    if (other) return pageOf.get(other.title);
    if (templateHeadings.has(a)) return `../README.md#${a}`;
    for (const c of cards) if (c.title !== card.title && headingsIn(c.body).has(a)) return `${pageOf.get(c.title)}#${a}`;
    return `#${a}`;
  };
  const fixPath = (u) => {
    if (/^(https?:|mailto:|\/)/.test(u)) return u;
    const [path, hash = ''] = u.split(/(?=#)/);
    const target = posix.normalize(posix.join('docs/cards', path));
    // Another card's source: link its generated page instead.
    const source = target.startsWith('docs/cards/') && cards.find((c) => `docs/cards/${c.file}` === target);
    if (source) return `${pageOf.get(source.title)}${hash}`;
    return `${posix.relative('cards', target)}${hash}`;
  };
  // Paths first: the anchors rewritten after them are already page-relative.
  return body
    .replace(/\]\((?!#)([^)\s]+)\)/g, (_, u) => `](${fixPath(u)})`)
    .replace(/(src|href)="(?!#)([^"]+)"/g, (_, k, u) => `${k}="${fixPath(u)}"`)
    .replace(/\]\(#([^)\s]+)\)/g, (_, a) => `](${fixAnchor(a)})`)
    .replace(/href="#([^"]+)"/g, (_, a) => `href="${fixAnchor(a)}"`);
}

// --- category tables (row order follows each card's own `table_order`) ---
const categoryTables = CATEGORY_ORDER.map((key) => ({ key, heading: CATEGORY_HEADINGS[key], entries: [] }));
const tableByKey = new Map(categoryTables.map((t) => [t.key, t]));
for (const card of cards) {
  if (!tableByKey.has(card.category)) {
    throw new Error(
      `docs/cards/${card.file}: unknown category "${card.category}" — expected one of ${CATEGORY_ORDER.join(', ')}`,
    );
  }
  tableByKey.get(card.category).entries.push({
    order: Number(card.table_order),
    row: `| [${card.display}](${pagePath(card)}) | \`${card.type}\` | ${card.summary} |`,
  });
  if (card.also_type) {
    tableByKey.get(card.category).entries.push({
      order: Number(card.also_table_order),
      row: `| [${card.also_display}](${pagePath(card)}) | \`${card.also_type}\` | ${card.also_summary} |`,
    });
  }
}
for (const table of categoryTables) {
  table.entries.sort((a, b) => a.order - b.order);
  table.rows = table.entries.map((e) => e.row);
}

const categoryTablesMd = categoryTables
  .filter((t) => t.rows.length > 0)
  .map((t) => `### ${t.heading}\n\n${TABLE_HEADER}\n| --- | --- | --- |\n${t.rows.join('\n')}`)
  .join('\n\n');

// --- card sections, in section_order, de-duplicating combined entries ---
// The README keeps a short entry under each card's old heading, so a link to
// README#m3-vacuum-card still lands; the documentation is on the card's page.
const seenSlugs = new Set();
const sections = orderedCards.filter((card) => {
  if (seenSlugs.has(card.title)) return false;
  seenSlugs.add(card.title);
  return true;
});
const sectionsMd = [
  '## Card documentation',
  '',
  'Every card has its own page with its options, examples and pictures.',
  '',
  ...sections.map((card) => {
    const also = cards.filter((c) => c.title === card.title);
    const summary = also.map((c) => c.summary).join(' ');
    return `### ${card.title}\n\n${summary} → [Documentation](${pagePath(card)})\n`;
  }),
].join('\n').trimEnd();

rmSync('cards', { recursive: true, force: true });
mkdirSync('cards');
for (const card of sections) {
  const parts = cards
    .filter((c) => c.title === card.title)
    .sort((a, b) => Number(a.section_order) - Number(b.section_order));
  const page = [
    `<!-- Generated by \`npm run docs\` from docs/cards/${parts.map((p) => p.file).join(', docs/cards/')}; edit those, not this file. -->`,
    '',
    `# ${card.title}`,
    '',
    `[← All cards](../README.md#the-cards)`,
    '',
    parts.map((p) => pageBody(card, p.body)).join('\n').trimEnd(),
    '',
  ].join('\n');
  writeFileSync(`cards/${pageOf.get(card.title)}`, page);
}
console.log(`cards/: ${sections.length} card pages.`);

// --- assemble ---
// Note: replacement must be a function, not a string — a literal "$`"/"$&"/
// "$'" inside a card doc's body (e.g. a regex example ending in `$`, right
// before a closing backtick) is otherwise interpreted by String.replace as
// a special substitution pattern instead of literal text.
let readme = readFileSync('docs/README.template.md', 'utf8');
readme = readme.replace('{{CARD_COUNT}}', () => String(cardCount));
readme = readme.replace('{{CATEGORY_TABLES}}', () => categoryTablesMd);
readme = readme.replace('{{CARD_SECTIONS}}', () => sectionsMd);

writeFileSync('README.md', readme);
console.log(`README.md generated (${cardCount} cards).`);

// --- keep package.json's card count in sync ---
const pkgRaw = readFileSync('package.json', 'utf8');
const pkgPatched = pkgRaw.replace(/(\d+) cards across/, `${cardCount} cards across`);
if (pkgPatched !== pkgRaw) writeFileSync('package.json', pkgPatched);

// --- keep the bug report's card dropdown in sync ---
// It was a hand-kept list and fell behind (17 of 52 cards); now every
// registered card is an option, alphabetically, with its type so a reporter
// can match it against their YAML.
const BUG_TEMPLATE = '.github/ISSUE_TEMPLATE/bug_report.yml';
const OTHER = 'Not card-specific / other';
const cardOptions = cards
  .flatMap((c) => [[c.display, c.type], c.also_type ? [c.also_display, c.also_type] : null])
  .filter(Boolean)
  .sort(([a], [b]) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
  .map(([display, type]) => `        - ${display} (${type})`);
const bugRaw = readFileSync(BUG_TEMPLATE, 'utf8');
const optionsBlock = /(      label: Affected card\n      options:\n)[\s\S]*?(        - Not card-specific \/ other\n)/;
if (!optionsBlock.test(bugRaw)) throw new Error(`${BUG_TEMPLATE}: card dropdown not found (label "Affected card", last option "${OTHER}")`);
const bugPatched = bugRaw.replace(optionsBlock, (_, head, tail) => `${head}${cardOptions.join('\n')}\n${tail}`);
if (bugPatched !== bugRaw) writeFileSync(BUG_TEMPLATE, bugPatched);
console.log(`${BUG_TEMPLATE}: ${cardOptions.length} cards in the dropdown.`);
