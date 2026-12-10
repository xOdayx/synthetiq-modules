// Offline test of the Project Gutenberg (Community) module with fixtures shaped
// like real Project Gutenberg OPDS and plain-text responses.
// Node vm is not a security sandbox; run only this reviewed module.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'modules/project-gutenberg/manifest.json'), 'utf8'));
const requests = [];
let n = 0;
const eq = (...a) => { n++; assert.equal(...a); };
const ok = (...a) => { n++; assert.ok(...a); };
const de = (...a) => { n++; assert.deepEqual(JSON.parse(JSON.stringify(a[0])), a[1]); };
const rj = async (...a) => { n++; await assert.rejects(...a); };

const feed = (entries, next) => `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><id>x</id><title>Books</title>
${next ? '<link rel="next" title="Next Page" type="application/atom+xml;profile=opds-catalog" href="/ebooks/search.opds/?start_index=26"/>' : ''}
${entries.join('\n')}</feed>`;
const card = (id, title, author) => `<entry><updated>2026-12-10T00:00:00Z</updated><id>https://www.gutenberg.org/ebooks/${id}.opds</id><title>${title}</title><content type="text">${author}</content></entry>`;
const searchFeed = feed([
  '<entry><id>https://www.facebook.com/gutenberg.new</id><title>Follow new books on Facebook</title></entry>',
  card(74, 'The Adventures of Tom Sawyer, Complete', 'Mark Twain'),
  card(74, 'duplicate', 'x'),
  card(26203, 'Tom Sawyer &amp; Friends', 'Mark Twain'),
], true);
const bookFeed = `<feed><id>http://www.gutenberg.org/ebooks/74.opds</id><title>The Adventures of Tom Sawyer by Mark Twain</title>
<entry><title>The Adventures of Tom Sawyer, Complete</title>
<content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Title: x</p><p>
Summary:
"Tom Sawyer" is a novel &amp; more. (This is an automatically generated summary.)
</p><p>Rights: Public domain in the USA.</p></div></content>
<id>urn:gutenberg:74:2</id><published>2004-07-01T00:00:00+00:00</published><rights>Public domain in the USA.</rights>
<author><name>Twain, Mark</name></author>
<dcterms:language>en</dcterms:language>
<category scheme="http://purl.org/dc/terms/LCSH" term="Adventure stories"/><category scheme="http://purl.org/dc/terms/LCC" term="PS"/>
</entry></feed>`;
const para = (k) => `Paragraph ${k} line one is long enough to be a normal wrapped prose line here\nand it continues on a second line of the same paragraph.`;
const chapter = (h, t, body) => `\n\n\n${h}\n\n${t}\n\n\n${body}\n`;
const bookText = `﻿The Project Gutenberg eBook of The Adventures of Tom Sawyer\r\nThis eBook is for the use of anyone anywhere.\r\n\r\n*** START OF THE PROJECT GUTENBERG EBOOK THE ADVENTURES OF TOM SAWYER ***\r\n\r\nContents\r\n\r\n\r\nCHAPTER I. Tom Plays\r\n\r\n\r\nCHAPTER II. The Fence\r\n\r\n\r\nCHAPTER III. Busy\r\n`.replace(/\r\n/g, '\n') +
  chapter('CHAPTER I.', 'Y-O-U-U TOM', [para(1), para(2), para(3), '[Illustration]', '    Verse one\n    Verse two'].join('\n\n')) +
  chapter('CHAPTER II.', '“Tom!”', [para(4), para(5), para(6), para(60)].join('\n\n')) +
  chapter('Chapter III', '_The Glorious Whitewasher_', [para(7), para(8), para(9), para(90)].join('\n\n')) +
  '\n\n*** END OF THE PROJECT GUTENBERG EBOOK THE ADVENTURES OF TOM SAWYER ***\n\nSection 1. General Terms of Use and Redistributing Project Gutenberg-tm electronic works\n';
const plain = '*** START OF THE PROJECT GUTENBERG EBOOK X ***\n\n' + Array.from({ length: 900 }, (_, k) => para(k)).join('\n\n') + '\n\n*** END OF THE PROJECT GUTENBERG EBOOK X ***\nLicense text.';

let mode = 'ok';
const res = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: {}, bodyDropped: false, async text() { return body; } });
async function fetchv2(url, headers, method) {
  requests.push(url);
  assert.equal(method, 'GET');
  if (mode === 'down') return { status: 0, ok: false, error: 'offline' };
  if (mode === '429') return res(429, '');
  const u = new URL(url);
  assert.equal(u.host, 'www.gutenberg.org');
  if (u.pathname === '/ebooks/search.opds/') return res(200, u.searchParams.get('query') === 'zzqx' ? feed([], false) : searchFeed);
  if (u.pathname === '/ebooks/74.opds') return res(200, bookFeed);
  if (u.pathname === '/cache/epub/74/pg74.txt') return res(200, bookText);
  if (u.pathname === '/cache/epub/5/pg5.txt') return res(404, 'not found');
  if (u.pathname === '/ebooks/5.txt.utf-8') return res(200, plain);
  if (u.pathname === '/cache/epub/6/pg6.txt') return res(200, '<!DOCTYPE html><html>error</html>');
  if (/\.opds$/.test(u.pathname)) return res(404, '');
  return res(404, '');
}
const ctx = vm.createContext({ fetchv2, URL }, { codeGeneration: { strings: false, wasm: false } });
vm.runInContext(fs.readFileSync(path.join(root, manifest.entry.path), 'utf8'), ctx, { timeout: 1000 });
const last = () => new URL(requests.at(-1));

(async () => {
  eq(manifest.contentType, 'text'); eq(manifest.contractVersion, 1);
  for (const h of ['searchResults', 'extractDetails', 'extractChapters', 'extractText', 'discoveryHome', 'discoveryFeed']) {
    eq(typeof ctx[h], 'function'); eq(ctx.SynthetiqModule[h], ctx[h]);
  }

  const search = await ctx.searchResults('Twain: "Sawyer"!');
  eq(last().searchParams.get('query'), 'Twain Sawyer'); eq(last().searchParams.get('start_index'), null);
  eq(search.items.length, 2, 'social links and duplicates are dropped'); eq(search.hasMore, true);
  de(search.items[0], { id: '74', href: 'https://www.gutenberg.org/ebooks/74', url: 'https://www.gutenberg.org/ebooks/74', title: 'The Adventures of Tom Sawyer, Complete',
    image: 'https://www.gutenberg.org/cache/epub/74/pg74.cover.medium.jpg', description: '', author: 'Mark Twain' });
  eq(search.items[1].title, 'Tom Sawyer & Friends');
  await ctx.searchResults('sawyer', 3);
  eq(last().searchParams.get('start_index'), '51');
  de(await ctx.searchResults('zzqx'), { items: [], hasMore: false });
  const before = requests.length;
  de(await ctx.searchResults('!!! :()'), { items: [], hasMore: false }); eq(requests.length, before);

  await ctx.searchResults('');
  eq(last().searchParams.get('sort_order'), 'downloads');
  const home = await ctx.discoveryHome();
  de(home.sections.map((s) => [s.id, s.title, s.items.length]), [['popular', 'Most downloaded', 2], ['latest', 'Newly added', 2]]);
  await ctx.searchResults('__feed:latest', 2);
  eq(last().searchParams.get('sort_order'), 'release_date'); eq(last().searchParams.get('start_index'), '26');
  await rj(ctx.discoveryFeed('nope'), /Unknown Project Gutenberg feed/);

  const details = await ctx.extractDetails('https://www.gutenberg.org/ebooks/74');
  eq(details.id, '74'); eq(details.title, 'The Adventures of Tom Sawyer, Complete'); eq(details.author, 'Mark Twain');
  eq(details.cover, 'https://www.gutenberg.org/cache/epub/74/pg74.cover.medium.jpg'); eq(details.language, 'en');
  ok(details.description.startsWith('"Tom Sawyer" is a novel & more.\n\n'), details.description);
  ok(details.description.includes('Rights: Public domain in the USA.'));
  ok(details.description.includes('Project Gutenberg ebook #74: https://www.gutenberg.org/ebooks/74'));
  de(details.genres, ['Adventure stories']);

  const chapters = await ctx.extractChapters('74');
  de(chapters.map((c) => [c.id, c.title]), [
    ['gutenberg.book-74.part-1', 'Opening'],
    ['gutenberg.book-74.part-2', 'CHAPTER I: Y-O-U-U TOM'],
    ['gutenberg.book-74.part-3', 'CHAPTER II: “Tom!”'],
    ['gutenberg.book-74.part-4', 'Chapter III: The Glorious Whitewasher'],
    ['gutenberg.book-74.part-5', 'About this ebook (Project Gutenberg license)']]);
  for (const c of chapters) { ok(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(c.id)); eq(c.href, c.id); eq(c.language, 'en'); }
  const count = requests.length;
  const one = await ctx.extractText(chapters[1].id);
  eq(requests.length, count, 'book text is cached');
  eq(one.title, 'CHAPTER I: Y-O-U-U TOM');
  ok(one.content.startsWith('Paragraph 1 line one is long enough to be a normal wrapped prose line here and it continues'), 'wrapped lines are joined');
  ok(one.content.endsWith('Verse one\nVerse two'), 'indented verse keeps its line breaks');
  ok(!one.content.includes('[Illustration]'));
  ok((await ctx.extractText(chapters[0].id)).content.includes('CHAPTER III. Busy'), 'contents stay in the opening');
  ok((await ctx.extractText(chapters[4].id)).content.includes('General Terms of Use'));

  const parts = await ctx.extractChapters('5');
  ok(parts.length >= 4, 'books without headings are split into parts');
  eq(parts[0].title, 'Part 1'); eq(parts.at(-1).title, 'About this ebook (Project Gutenberg license)');
  ok(requests.some((u) => u.endsWith('/ebooks/5.txt.utf-8')), 'falls back to the second text URL');

  await rj(ctx.extractChapters('6'), /web page instead of the book text/);
  await rj(ctx.extractText('gutenberg.book-74.part-99'), /section is not available/);
  await rj(ctx.extractText('https://www.gutenberg.org/cache/epub/74/pg74.txt'), /Unknown Project Gutenberg section reference/);
  await rj(ctx.extractDetails('https://evil.example.com/ebooks/74'), /Unknown Project Gutenberg book reference/);
  await rj(ctx.extractDetails('999'), /was not found/);
  mode = 'down'; await rj(ctx.searchResults('twain'), /could not be reached/);
  mode = '429'; await rj(ctx.searchResults('twain'), /HTTP 429/);
  ok(requests.every((u) => u.startsWith('https://www.gutenberg.org/')));
  console.log(JSON.stringify({ ok: true, stage: 'offline-fixture-node-test', assertions: n, requests: requests.length, liveNetwork: 'NOT_RUN', appRuntime: 'NOT_RUN' }));
})().catch((e) => { console.error(e.stack); process.exitCode = 1; });
