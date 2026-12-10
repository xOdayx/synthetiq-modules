# Internet Archive Audio (Community)

Listen to openly licensed audiobooks, poetry and old-time radio from the
Internet Archive in Synthetiq Books. Each audio file plays as its own track.

| | |
|---|---|
| Version | 0.1.1 (beta) |
| Type | audio (Synthetiq Books 1.7.0 or later, same as the official audio sources) |
| Module ID | `xodayx-internet-archive-audio` (community ID, not assigned by Synthetiq) |
| Status | Testing, not released |

## What it does
- **Search by any words** in the title, creator or subject, for example
  `gunsmoke`, `sherlock holmes` or `flaubert`.
- **Home feeds:** Most listened, Old-time radio, Audiobooks & poetry, and
  Newly added.
- **Details:** cover, creator, date, language, subjects, total length and the
  item's license.
- **Tracks:** one MP3 per recording, in album order.

## What it covers
About 6,400 items from the Internet Archive's *Audio Books & Poetry* and
*Old Time Radio* collections. LibriVox recordings are left out because a
separate LibriVox source already covers them.

## Rights
Only items whose license on the Internet Archive is a public-domain mark or a
Creative Commons license are listed or played; everything else is skipped,
even if opened by a direct link. Each item's license and creator are shown on
its details page. Some recordings use non-commercial or no-derivatives Creative
Commons licenses: this module only streams them unchanged, for free, with
credit. Audio is hosted by the Internet Archive; the module stores no media.

## Sources
- Search and home feeds: Internet Archive advanced search.
- Item details and tracks: Internet Archive metadata API.
- Audio: the item's MP3 files on archive.org.

No scraping, no accounts, no API keys.

## Status
See [TEST-REPORT.md](TEST-REPORT.md).
