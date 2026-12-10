# Test report: Internet Archive Audio (Community) 0.1.1

Date: 2026-12-10. Minimum app version: Synthetiq Books 1.7.0 (lowered from 2.5.55 in 0.1.1 to match the official audio sources).

| File | SHA-256 |
|---|---|
| index.js | `d01c079a110457cf06199da8d40a25d65ba48ca5ca4a4892dc60e1a69e930351` |
| manifest.json | `f8855f801c7b9f392975415a536f30267f536cb1dda0180ee219417d2cdc1cbb` |

| Stage | Result |
|---|---|
| Syntax (`node --check`) | PASS |
| Catalogue check (`node scripts/validate.mjs`) | PASS |
| Synthetiq-HQ public catalogue checks (from synthetiq-manga-sources, catalogue part only) | PASS |
| Offline module test (71 assertions, fixtures, no network) | PASS |
| Module running against the live Internet Archive (in a desktop browser, with a plain `fetch` bridge) | PASS: search, all four home feeds, details, tracks and audio URLs for three items (public domain, CC BY-NC-SA, CC BY-NC-ND with 487 tracks); every audio URL answered HTTP 200 `audio/mpeg` |
| Native Books validator | UNVERIFIED, tool not available |
| Install in Synthetiq Books | PASS (checked by the maintainer on a phone, 2026-12-10) |
| Playback, seeking, next track | PASS (checked by the maintainer on a phone, 2026-12-10) |
| Download and offline reopen | UNVERIFIED |

## Known limits
- Track titles come from each file's title tag; when many files share one tag
  (often the album title), the file name is used instead.
- Track order follows track numbers when every file has a unique one,
  otherwise file names in natural order.
- Items with more than 2,000 MP3 files show the first 2,000.
- Search matches whole words in the title, creator and subject.
