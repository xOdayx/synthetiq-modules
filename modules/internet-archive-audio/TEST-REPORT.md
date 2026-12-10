# Test report: Internet Archive Audio (Community) 0.1.0

Date: 2026-12-10. Minimum app version: Synthetiq Books 2.5.55.

| File | SHA-256 |
|---|---|
| index.js | `d01c079a110457cf06199da8d40a25d65ba48ca5ca4a4892dc60e1a69e930351` |
| manifest.json | `2e9564c6e1dd134ffb5a4e0a79d51782ccdefbada6c07f1c26fb78e4f0dde6bd` |

| Stage | Result |
|---|---|
| Syntax (`node --check`) | PASS |
| Catalogue check (`node scripts/validate.mjs`) | PASS |
| Synthetiq-HQ public catalogue checks (from synthetiq-manga-sources, catalogue part only) | PASS |
| Offline module test (71 assertions, fixtures, no network) | PASS |
| Module running against the live Internet Archive (in a desktop browser, with a plain `fetch` bridge) | PASS: search, all four home feeds, details, tracks and audio URLs for three items (public domain, CC BY-NC-SA, CC BY-NC-ND with 487 tracks); every audio URL answered HTTP 200 `audio/mpeg` |
| Native Books validator | UNVERIFIED, tool not available |
| Install in Synthetiq Books (iOS / Android) | UNVERIFIED |
| Playback, download, offline reopen | UNVERIFIED |

## Known limits
- Track titles come from each file's title tag; when many files share one tag
  (often the album title), the file name is used instead.
- Track order follows track numbers when every file has a unique one,
  otherwise file names in natural order.
- Items with more than 2,000 MP3 files show the first 2,000.
- Search matches whole words in the title, creator and subject.
