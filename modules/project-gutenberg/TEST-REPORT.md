# Test report: Project Gutenberg (Community) 0.1.0

Date: 2026-12-10. Minimum app version: Synthetiq Books 1.0.0 (same as the official text sources).

| File | SHA-256 |
|---|---|
| index.js | `1b92bf4dfbee27b35ea249690466110110156515733e8f15eece6c8e227039aa` |
| manifest.json | `245c9990770a1ee4d989016fb0153a00adf430651302beb9f976252b51d9c894` |

| Stage | Result |
|---|---|
| Syntax (`node --check`) | PASS |
| Catalogue check (`node scripts/validate.mjs`) | PASS |
| Synthetiq-HQ public catalogue checks (from synthetiq-manga-sources, catalogue part only) | PASS |
| Offline module test (73 assertions, fixtures, no network) | PASS |
| Module running against live gutenberg.org (in a desktop browser, with a plain `fetch` bridge) | PASS: search with paging, both home feeds, details, and chapters plus text for Tom Sawyer, Pride and Prejudice and Frankenstein |
| Chapter splitting on real books | PASS: Moby Dick (135 chapters and epilogue), War and Peace (book and chapter headings), Romeo and Juliet (acts), Frankenstein (letters and chapters), The Raven (no headings, one section) |
| Native Books validator | UNVERIFIED, tool not available |
| Install and reading in Synthetiq Books | PASS (checked by the maintainer on a phone, 2026-12-10) |

## Known limits
- Chapter detection is a heuristic. Unusual layouts can give extra short
  sections or one long section; the text itself is always complete.
- Books with only HTML or EPUB editions (no plain text) are not supported.
- Illustrations are not shown; empty `[Illustration]` markers are removed.
