# Project Gutenberg (Community)

Read Project Gutenberg's free ebooks in Synthetiq Books: over 75,000 books,
most of them classics in the public domain.

| | |
|---|---|
| Version | 0.1.0 (beta) |
| Type | text (Synthetiq Books 1.0.0 or later) |
| Module ID | `xodayx-project-gutenberg` (community ID, not assigned by Synthetiq) |
| Status | Testing, not released |

## What it does
- **Search** by title or author, for example `twain sawyer` or `austen`.
- **Home feeds:** Most downloaded and Newly added.
- **Details:** cover, author, summary, subjects, language and the book's rights.
- **Chapters:** books are split at their own chapter, letter, act or book
  headings. A table of contents stays in the opening section. Books without
  headings are split into parts of about 40,000 characters.
- **Reading text:** wrapped lines are joined into paragraphs; verse and other
  short or indented lines keep their line breaks.

## Sources
- Search and home feeds: Project Gutenberg's official OPDS catalog.
- Book details: the book's OPDS entry.
- Text: the book's plain-text file on gutenberg.org.

No scraping, no accounts, no API keys. Each book is downloaded once when you
open it.

## Rights
Most Project Gutenberg ebooks are in the public domain in the USA; check your
own country's laws if you are elsewhere. Each book's rights statement is shown
on its details page, and the Project Gutenberg license that comes with every
ebook is kept as the book's last section. "Project Gutenberg" is a trademark of
the Project Gutenberg Literary Archive Foundation; this community module is not
made or endorsed by them.

## Status
See [TEST-REPORT.md](TEST-REPORT.md).
