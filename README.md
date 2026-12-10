# xOdayx Community Modules

Community module catalogue for Synthetiq Books, maintained by xOdayx. It uses
the same layout as Synthetiq's public catalogues: a root `index.json`, and one
folder per module under `modules/`. This is a community repository, not an
official Synthetiq one.

Every module here uses free and legal sources only: public-domain or openly
licensed content and official public APIs. No logins, keys or paywall bypass.

| Module | Content | Source | Status |
| --- | --- | --- | --- |
| [Internet Archive Audio (Community)](modules/internet-archive-audio/) | Audiobooks, poetry, old-time radio | Internet Archive (public-domain and Creative Commons items only) | Beta, works in Books |
| [Project Gutenberg (Community)](modules/project-gutenberg/) | Ebooks (text) | Project Gutenberg catalog and plain-text ebooks | Beta, works in Books |

Website: https://xodayx.github.io/synthetiq-modules/

## Add to Synthetiq Books

1. Open **Settings**, then **Sources**, then **Add Source Link**.
2. Paste `https://github.com/xOdayx/synthetiq-modules`.
3. Open **Extensions**, choose **Check for Updates**, and install the module.

Audio modules need a Books build that supports audio. Modules marked as testing
are not released and may change. See https://synthetiq.uk/ for the apps.

## Checks

```sh
npm test
```

This validates `index.json` (every listed file exists, its SHA-256 matches, and
each manifest agrees with its index entry) and runs the offline module tests.
After changing a module file, run `npm run hashes` to update the hashes in its
manifest and in `index.json`, then run `npm test` again.

## License

Module code: MIT (see [LICENSE](LICENSE)). Content a module plays or shows
belongs to its source and keeps that source's terms.
