// Offline test of the Internet Archive Audio (Community) module with fixtures
// shaped like real Internet Archive search and metadata responses.
// Node vm is not a security sandbox; run only this reviewed module.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'modules/internet-archive-audio/manifest.json'), 'utf8'));
const requests = [];
let n = 0;
const eq = (...a) => { n++; assert.equal(...a); };
const ok = (...a) => { n++; assert.ok(...a); };
const de = (...a) => { n++; assert.deepEqual(JSON.parse(JSON.stringify(a[0])), a[1]); };
const rj = async (...a) => { n++; await assert.rejects(...a); };

const PD = 'http://creativecommons.org/publicdomain/mark/1.0/';
const docs = [
  { identifier: 'sherlockholmes_otr', title: 'Sherlock Holmes OTR', creator: ['Basil Rathbone', 'Nigel Bruce'], licenseurl: PD },
  { identifier: 'sherlockholmes_otr', title: 'duplicate', licenseurl: PD },
  { identifier: 'no_license_item', title: 'No license' },
  { identifier: 'bad id!', title: 'Bad identifier', licenseurl: PD },
  { identifier: 'MadameBovary', title: ['Madame &amp; Bovary'], creator: 'Gustave Flaubert', licenseurl: 'http://creativecommons.org/licenses/by-nc-sa/2.0/fr/' },
];
const otr = {
  metadata: { identifier: 'sherlockholmes_otr', mediatype: 'audio', title: 'Sherlock Holmes OTR', creator: 'Basil Rathbone', date: '1939',
    description: '<p>52 shows from the <b>Mutual</b> radio program.</p>', language: 'eng', licenseurl: PD, subject: ['sherlock holmes', 'old time radio; OTR'] },
  files: [
    { name: '400311 Retired Colourman.mp3', source: 'original', format: 'VBR MP3', length: '1779.5', title: 'The Case of the Retired Colourman' },
    { name: '391106 Submarine Plans.mp3', source: 'original', format: 'VBR MP3', length: '1763.9', title: 'The Missing Submarine Plans' },
    { name: '391106 Submarine Plans.ogg', source: 'derivative', format: 'Ogg Vorbis', original: '391106 Submarine Plans.mp3' },
    { name: 'show.flac', source: 'original', format: 'Flac', length: '60' },
    { name: 'show_64kb.mp3', source: 'derivative', format: '64Kbps MP3', original: 'show.flac', length: '01:00' },
    { name: 'show_vbr.mp3', source: 'derivative', format: 'VBR MP3', original: 'show.flac', length: '01:00' },
    { name: '../escape.mp3', source: 'original', format: 'VBR MP3' },
    { name: 'cover.jpg', source: 'original', format: 'JPEG' },
  ],
};
const bovary = {
  metadata: { identifier: 'MadameBovary', mediatype: 'audio', title: 'Madame Bovary', creator: 'Gustave Flaubert', licenseurl: 'http://creativecommons.org/licenses/by-nc-sa/2.0/fr/' },
  files: [
    { name: 'Bovary_Chap10.mp3', source: 'original', format: 'VBR MP3', title: 'Madame Bovary', length: '100' },
    { name: 'Bovary_Chap02.mp3', source: 'original', format: 'VBR MP3', title: 'Madame Bovary', length: '200' },
  ],
};
const items = {
  sherlockholmes_otr: otr,
  MadameBovary: bovary,
  closed_item: { metadata: { identifier: 'closed_item', mediatype: 'audio', title: 'All rights reserved' }, files: [] },
  a_video: { metadata: { identifier: 'a_video', mediatype: 'movies', licenseurl: PD }, files: [] },
};

let mode = 'ok';
const res = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: {}, bodyDropped: false, async json() { return body; }, async text() { return JSON.stringify(body); } });
async function fetchv2(url, headers, method) {
  requests.push(url);
  assert.equal(method, 'GET');
  if (mode === 'down') return { status: 0, ok: false, error: 'offline' };
  if (mode === '429') return res(429, {});
  const u = new URL(url);
  assert.equal(u.host, 'archive.org');
  if (u.pathname === '/advancedsearch.php') {
    const empty = u.searchParams.get('q').includes('zzqx');
    return res(200, { response: { numFound: empty ? 0 : 60, docs: empty ? [] : docs } });
  }
  const m = /^\/metadata\/([^/]+)$/.exec(u.pathname);
  if (m) return res(200, items[m[1]] || {});
  throw new Error('Unexpected path ' + u.pathname);
}
const ctx = vm.createContext({ fetchv2, URL }, { codeGeneration: { strings: false, wasm: false } });
vm.runInContext(fs.readFileSync(path.join(root, manifest.entry.path), 'utf8'), ctx, { timeout: 1000 });
const lastQuery = () => new URL(requests.at(-1)).searchParams;
const BASE = ' AND mediatype:audio AND -collection:librivoxaudio AND -creator:librivox AND -subject:librivox AND licenseurl:(*publicdomain* OR *creativecommons.org*)';
const ALL = 'collection:(audio_bookspoetry OR oldtimeradio)';

(async () => {
  eq(manifest.contentType, 'audio'); eq(manifest.contractVersion, 1);
  for (const h of ['searchResults', 'extractDetails', 'extractChapters', 'extractAudio', 'discoveryHome', 'discoveryFeed']) {
    eq(typeof ctx[h], 'function'); eq(ctx.SynthetiqModule[h], ctx[h]);
  }

  const search = await ctx.searchResults("Sherlock's holmes!");
  eq(lastQuery().get('q'), ALL + BASE + ' AND (title:sherlocks OR creator:sherlocks OR subject:sherlocks) AND (title:holmes OR creator:holmes OR subject:holmes)');
  eq(lastQuery().get('page'), '1'); eq(lastQuery().get('rows'), '24'); eq(lastQuery().get('sort[]'), null);
  eq(search.items.length, 2, 'duplicates, unlicensed and bad identifiers are dropped'); eq(search.hasMore, true);
  de(search.items[0], { id: 'sherlockholmes_otr', href: 'https://archive.org/details/sherlockholmes_otr', url: 'https://archive.org/details/sherlockholmes_otr',
    title: 'Sherlock Holmes OTR', image: 'https://archive.org/services/img/sherlockholmes_otr', description: '', author: 'Basil Rathbone, Nigel Bruce' });
  eq(search.items[1].title, 'Madame & Bovary');

  await ctx.searchResults('holmes', 3);
  eq(lastQuery().get('page'), '3');
  eq((await ctx.searchResults('holmes', 3)).hasMore, false);
  de(await ctx.searchResults('zzqx'), { items: [], hasMore: false });
  const before = requests.length;
  de(await ctx.searchResults('!!! :() and OR'), { items: [], hasMore: false }); eq(requests.length, before);
  await ctx.searchResults('a) OR (b:c"*');
  eq(lastQuery().get('q'), ALL + BASE + ' AND (title:a OR creator:a OR subject:a) AND (title:b OR creator:b OR subject:b) AND (title:c OR creator:c OR subject:c)');
  await ctx.searchResults('');
  eq(lastQuery().get('sort[]'), 'downloads desc');

  const home = await ctx.discoveryHome();
  de(home.sections.map((s) => [s.id, s.title, s.items.length]), [
    ['popular', 'Most listened', 2], ['radio', 'Old-time radio', 2], ['books', 'Audiobooks & poetry', 2], ['latest', 'Newly added', 2]]);
  await ctx.discoveryFeed('radio', 2);
  ok(lastQuery().get('q').startsWith('collection:oldtimeradio AND ')); eq(lastQuery().get('page'), '2');
  await ctx.searchResults('__feed:latest', 2);
  eq(lastQuery().get('sort[]'), 'publicdate desc'); eq(lastQuery().get('page'), '2');
  await ctx.discoveryFeed('catalogue');
  eq(lastQuery().get('sort[]'), 'downloads desc');
  await rj(ctx.discoveryFeed('nope'), /Unknown Internet Archive Audio feed/);

  const details = await ctx.extractDetails(search.items[0].href);
  eq(requests.at(-1), 'https://archive.org/metadata/sherlockholmes_otr');
  eq(details.id, 'sherlockholmes_otr'); eq(details.title, 'Sherlock Holmes OTR'); eq(details.author, 'Basil Rathbone');
  eq(details.cover, 'https://archive.org/services/img/sherlockholmes_otr');
  ok(details.description.startsWith('52 shows from the Mutual radio program.'));
  ok(details.description.includes('License: Public domain (' + PD + ')'));
  ok(details.description.includes('From the Internet Archive: https://archive.org/details/sherlockholmes_otr'));
  de(details.genres, ['sherlock holmes', 'old time radio', 'OTR']);
  eq(details.chapterCount, 3); eq(details.duration, 1780 + 1764 + 60); eq(details.language, 'eng'); eq(details.license, 'Public domain');

  const count = requests.length;
  const chapters = await ctx.extractChapters('sherlockholmes_otr');
  eq(requests.length, count, 'item is cached');
  de(chapters.map((c) => [c.number, c.title, c.duration]), [
    [1, 'The Missing Submarine Plans', 1764], [2, 'The Case of the Retired Colourman', 1780], [3, 'show', 60]]);
  for (const c of chapters) {
    ok(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(c.id), 'chapter id uses lowercase dot/hyphen segments');
    eq(c.href, c.id);
  }

  const audio = await ctx.extractAudio(chapters[0].id);
  de(audio.tracks, [{ id: chapters[0].id, title: 'The Missing Submarine Plans', url: 'https://archive.org/download/sherlockholmes_otr/391106%20Submarine%20Plans.mp3',
    format: 'mp3', fileName: 'sherlockholmes_otr-1.mp3', duration: 1764, part: 1, track: 1, language: 'eng' }]);
  eq((await ctx.extractAudio(chapters[2].id)).tracks[0].url, 'https://archive.org/download/sherlockholmes_otr/show_vbr.mp3', 'best derivative MP3 of a FLAC original');

  const bovaryChapters = await ctx.extractChapters('MadameBovary');
  de(bovaryChapters.map((c) => c.title), ['Bovary Chap02', 'Bovary Chap10'], 'shared album tags fall back to file names, in natural order');
  eq((await ctx.extractDetails('MadameBovary')).license, 'CC BY-NC-SA 2.0');

  await rj(ctx.extractAudio('iaaudio.item-' + Buffer.from('sherlockholmes_otr').toString('hex') + '.file-00000000'), /track is not available/);
  await rj(ctx.extractAudio('https://archive.org/download/sherlockholmes_otr/show_vbr.mp3'), /Unknown Internet Archive track reference/);
  await rj(ctx.extractAudio('iaaudio.item-2e2e2f.file-00000000'), /Unknown Internet Archive item reference/);
  await rj(ctx.extractDetails('https://evil.example.com/details/x'), /Unknown Internet Archive item reference/);
  await rj(ctx.extractDetails('closed_item'), /no public-domain or Creative Commons license/);
  await rj(ctx.extractDetails('a_video'), /not audio/);
  await rj(ctx.extractDetails('missing_item'), /was not found/);
  mode = 'down'; await rj(ctx.searchResults('holmes'), /could not be reached/);
  mode = '429'; await rj(ctx.searchResults('holmes'), /HTTP 429/);
  ok(requests.every((u) => u.startsWith('https://archive.org/')));
  console.log(JSON.stringify({ ok: true, stage: 'offline-fixture-node-test', assertions: n, requests: requests.length, liveNetwork: 'NOT_RUN', appRuntime: 'NOT_RUN' }));
})().catch((e) => { console.error(e.stack); process.exitCode = 1; });
