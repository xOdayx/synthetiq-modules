"use strict";
/*
Project Gutenberg (community) for Synthetiq Books
Maintainer: xOdayx (https://github.com/xOdayx)
Module code: MIT License, Copyright (c) 2026 xOdayx (full text in the repository LICENSE)

Content: free ebooks from Project Gutenberg (https://www.gutenberg.org), most
of them in the public domain in the USA. Each book's rights statement is shown
on its details page, and the Project Gutenberg license that comes with every
ebook is kept as the book's last section. This module stores no books; it
reads them from gutenberg.org when you open them.

Sources (official public interfaces, no scraping):
  - Search, popular and new books: Project Gutenberg's OPDS catalog.
  - Book details: the book's OPDS entry.
  - Text: the book's plain-text file (gutenberg.org/cache/epub/N/pgN.txt).
*/

(() => {
  const ORIGIN = "https://www.gutenberg.org";
  const PAGE_SIZE = 25;
  const MAX_TEXT_BYTES = 12 * 1024 * 1024;
  const MAX_DESCRIPTION = 4000;
  const CACHE_MS = 30 * 60 * 1000;
  const MAX_CACHED_BOOKS = 3;
  const PART_TARGET = 40000;
  const MIN_SECTION = 400;
  const FEEDS = {
    popular: { title: "Most downloaded", sort: "downloads" },
    latest: { title: "Newly added", sort: "release_date" },
  };
  const HEADING = /^(?:(?:chapter|book|part|letter|stave|canto|volume|act|section|chap\.)\s+(?:[0-9]+|[ivxlcdm]+|the\s+\w+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last)\b|(?:prologue|epilogue|preface|introduction|conclusion|afterword|appendix)\b)[^\n]{0,80}$/i;
  const metaCache = new Map();
  const textCache = new Map();
  const loads = new Map();

  function decode(value) {
    const named = { amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: "\"" };
    return String(value == null ? "" : value)
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
      .replace(/&#([0-9]+);/g, (_, d) => safeChar(Number(d)))
      .replace(/&([a-z]+);/gi, (m, n) => named[n.toLowerCase()] ?? m);
  }

  function safeChar(code) {
    return Number.isInteger(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
  }

  function clean(value) {
    return decode(String(value == null ? "" : value)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li)>/gi, "\n")
      .replace(/<[^>]*>/g, ""))
      .replace(/[ \t]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function bookNumber(value) {
    const input = String(value == null ? "" : value).trim();
    const match = /^(?:(?:https:\/\/(?:www\.)?gutenberg\.org)?\/ebooks\/)?([1-9][0-9]{0,6})(?:\.opds)?\/?$/.exec(input);
    if (!match) throw new Error("Unknown Project Gutenberg book reference.");
    return match[1];
  }

  function bookURL(n) {
    return ORIGIN + "/ebooks/" + n;
  }

  function coverURL(n) {
    return ORIGIN + "/cache/epub/" + n + "/pg" + n + ".cover.medium.jpg";
  }

  function partRef(n, part) {
    return "gutenberg.book-" + n + ".part-" + part;
  }

  function parsePartRef(value) {
    const match = /^gutenberg\.book-([1-9][0-9]{0,6})\.part-([1-9][0-9]{0,4})$/.exec(String(value == null ? "" : value).trim());
    if (!match) throw new Error("Unknown Project Gutenberg section reference.");
    return { n: match[1], part: Number(match[2]) };
  }

  async function request(url, accept, maxBytes) {
    if (typeof globalThis.fetchv2 !== "function") throw new Error("Project Gutenberg requires the fetchv2 bridge.");
    const response = await globalThis.fetchv2(url, { Accept: accept }, "GET", null, {
      followRedirects: true,
      maxBytesHint: maxBytes,
    });
    const status = Number(response && response.status);
    if (!response || status === 0) throw new Error("Project Gutenberg could not be reached.");
    if (status === 404) return null;
    if (status === 429) throw new Error("Source rate limited (HTTP 429); wait before retrying.");
    if (!response.ok) throw new Error("Project Gutenberg request failed with HTTP " + status + ".");
    if (response.bodyDropped) throw new Error("Project Gutenberg response was too large.");
    const body = typeof response.text === "function" ? await response.text() : response.body;
    return String(body == null ? "" : body);
  }

  function tag(xml, name) {
    const match = new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i").exec(xml);
    return match ? match[1] : "";
  }

  function tags(xml, name) {
    return [...xml.matchAll(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "gi"))].map((m) => m[1]);
  }

  function entries(xml) {
    return [...String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);
  }

  function cardFor(entry) {
    const id = /<id>https?:\/\/www\.gutenberg\.org\/ebooks\/([1-9][0-9]{0,6})\.opds<\/id>/.exec(entry);
    if (!id) return null;
    const n = id[1];
    const url = bookURL(n);
    return {
      id: n,
      href: url,
      url,
      title: clean(tag(entry, "title")) || "Project Gutenberg ebook " + n,
      image: coverURL(n),
      description: "",
      author: clean(tag(entry, "content")),
    };
  }

  async function catalogPage(params, page) {
    const requested = Math.max(1, Math.floor(Number(page)) || 1);
    let url = ORIGIN + "/ebooks/search.opds/?" + params;
    if (requested > 1) url += (params ? "&" : "") + "start_index=" + ((requested - 1) * PAGE_SIZE + 1);
    const xml = await request(url, "application/atom+xml", 2 * 1024 * 1024);
    if (xml == null || !/<feed[\s>]/.test(xml)) throw new Error("Unexpected Project Gutenberg catalog response.");
    const seen = new Set();
    const items = [];
    for (const entry of entries(xml)) {
      const item = cardFor(entry);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
    }
    return { items, hasMore: /<link[^>]*rel="next"/.test(xml) };
  }

  function searchQuery(query) {
    return String(query || "")
      .replace(/[^\p{L}\p{N}'\- ]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
  }

  async function searchResults(query, page = 1) {
    const raw = typeof query === "string" ? query : String((query && (query.text || query.query)) || "");
    const value = raw.trim();
    if (!value) return discoveryFeed("popular", page);
    if (value.toLowerCase().startsWith("__feed:")) return discoveryFeed(value.slice(7), page);
    const q = searchQuery(value);
    if (!q) return { items: [], hasMore: false };
    return catalogPage("query=" + encodeURIComponent(q).replace(/%20/g, "+"), page);
  }

  function remember(cache, key, value, limit) {
    cache.set(key, { value, expires: Date.now() + CACHE_MS });
    while (cache.size > limit) cache.delete(cache.keys().next().value);
    return value;
  }

  function cached(cache, key) {
    const hit = cache.get(key);
    return hit && hit.expires > Date.now() ? hit.value : undefined;
  }

  async function once(key, load) {
    if (loads.has(key)) return loads.get(key);
    const promise = load();
    loads.set(key, promise);
    try { return await promise; } finally { loads.delete(key); }
  }

  async function fetchMeta(ref) {
    const n = bookNumber(ref);
    const hit = cached(metaCache, n);
    if (hit) return hit;
    return once("meta:" + n, async () => {
      const xml = await request(ORIGIN + "/ebooks/" + n + ".opds", "application/atom+xml", 1024 * 1024);
      const entry = xml && entries(xml)[0];
      if (!entry || !new RegExp("urn:gutenberg:" + n + "\\b").test(entry)) throw new Error("Project Gutenberg ebook " + n + " was not found.");
      const content = tag(entry, "content");
      const field = (label) => {
        const m = new RegExp("<p>\\s*" + label + ":\\s*([\\s\\S]*?)</p>", "i").exec(content);
        return m ? clean(m[1]) : "";
      };
      const authors = tags(entry, "author").map((a) => clean(tag(a, "name"))).filter(Boolean).map((name) => {
        const parts = name.split(/,\s*/);
        return parts.length === 2 ? parts[1] + " " + parts[0] : name;
      });
      const subjects = [...entry.matchAll(/<category[^>]*scheme="http:\/\/purl\.org\/dc\/terms\/LCSH"[^>]*term="([^"]*)"/g)].map((m) => clean(m[1])).filter(Boolean);
      const meta = {
        n,
        title: clean(tag(entry, "title")) || "Project Gutenberg ebook " + n,
        authors,
        summary: field("Summary"),
        rights: clean(tag(entry, "rights")),
        language: clean(tag(entry, "dcterms:language")) || "und",
        published: clean(tag(entry, "published")).slice(0, 10),
        subjects,
      };
      return remember(metaCache, n, meta, 16);
    });
  }

  // Plain text, split into readable sections. Chapter headings are used when
  // the book has them; otherwise the text is cut into parts at paragraph
  // breaks. The Project Gutenberg license stays as the last section.
  function splitBook(raw) {
    const text = String(raw).replace(/^﻿/, "").replace(/\r\n?/g, "\n");
    const start = /^\*{3}\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*$/im.exec(text);
    const end = /^\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*$/im.exec(text);
    const bodyStart = start ? start.index + start[0].length : 0;
    const bodyEnd = end && end.index > bodyStart ? end.index : text.length;
    const body = text.slice(bodyStart, bodyEnd).replace(/^\n+|\s+$/g, "");
    const license = [text.slice(0, start ? start.index : 0), end ? text.slice(end.index) : ""].join("\n\n").trim();
    const lines = body.replace(/^[ \t]*\[Illustration\][ \t]*$/gim, "").split("\n");

    const found = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || !HEADING.test(line)) continue;
      if (i >= 2 && (lines[i - 1].trim() || lines[i - 2].trim())) continue;
      if (i + 1 < lines.length && lines[i + 1].trim() && HEADING.test(lines[i + 1].trim())) continue;
      found.push(i);
    }
    // A table of contents lists the same headings with almost nothing between
    // them; such entries stay in the opening section when the heading appears
    // again later. (Numbering that restarts in each volume is kept.)
    const key = (i) => lines[i].trim().toLowerCase().split(/[\s.:—–-]+/).slice(0, 2).join(" ");
    const headings = found.filter((i, k) => {
      const stop = k + 1 < found.length ? found[k + 1] : lines.length;
      const filled = lines.slice(i + 1, stop).filter((l) => l.trim());
      const looksLikeContents = filled.length < 3 || filled.slice(0, 4).some((l) => HEADING.test(l.trim().slice(0, 30)));
      return !looksLikeContents || !found.slice(k + 1).some((j) => key(j) === key(i));
    });

    let sections = [];
    if (headings.length >= 3) {
      if (headings[0] > 0) sections.push({ title: "Opening", lines: lines.slice(0, headings[0]) });
      headings.forEach((at, k) => {
        const stop = k + 1 < headings.length ? headings[k + 1] : lines.length;
        let title = headingText(lines[at]);
        let from = at + 1;
        while (from < stop && !lines[from].trim()) from++;
        const next = from < stop ? lines[from].trim() : "";
        const standsAlone = from + 1 >= stop || !lines[from + 1].trim();
        const shouting = /[A-Z]/.test(next) && next === next.toUpperCase();
        if (next && next.length <= 70 && standsAlone && (shouting || !/[.!?,;]$/.test(next))) {
          title += ": " + headingText(next);
          from++;
        }
        sections.push({ title, lines: lines.slice(from, stop) });
      });
      const merged = [];
      for (const s of sections) {
        const size = s.lines.join("\n").trim().length;
        if (size < MIN_SECTION && merged.length && s.title === "Opening") continue;
        if (size < MIN_SECTION && merged.length && merged[merged.length - 1].small) {
          merged[merged.length - 1].lines.push("", s.title, "", ...s.lines);
          continue;
        }
        merged.push({ title: s.title, lines: s.lines.slice(), small: size < MIN_SECTION });
      }
      sections = merged.filter((s) => s.lines.join("").trim());
    }
    if (sections.length < 3) {
      sections = [];
      let current = [];
      let size = 0;
      for (const line of lines) {
        current.push(line);
        size += line.length + 1;
        if (size >= PART_TARGET && !line.trim()) {
          sections.push({ title: "Part " + (sections.length + 1), lines: current });
          current = [];
          size = 0;
        }
      }
      if (current.join("").trim()) sections.push({ title: "Part " + (sections.length + 1), lines: current });
      if (sections.length === 1) sections[0].title = "Full text";
    }
    const out = sections.map((s) => ({ title: s.title, content: paragraphs(s.lines.join("\n")) })).filter((s) => s.content);
    if (license) out.push({ title: "About this ebook (Project Gutenberg license)", content: paragraphs(license) });
    return out;
  }

  function headingText(line) {
    return String(line).replace(/[\[\]_*]/g, "").trim().replace(/[.:]+$/, "").trim();
  }

  // Joins hard-wrapped lines into paragraphs, but keeps line breaks in short
  // lines such as verse, letters and tables.
  function paragraphs(text) {
    return String(text)
      .split(/\n[ \t]*\n+/)
      .map((block) => {
        const rows = block.split("\n").map((r) => r.replace(/\s+$/, ""));
        const filled = rows.filter((r) => r.trim());
        if (!filled.length) return "";
        const verse = filled.length > 1 && (filled.every((r) => r.trim().length < 50) || filled.some((r) => /^\s{2,}/.test(r)));
        return verse ? filled.map((r) => r.trim()).join("\n") : filled.map((r) => r.trim()).join(" ");
      })
      .filter(Boolean)
      .join("\n\n");
  }

  async function fetchBook(ref) {
    const n = bookNumber(ref);
    const hit = cached(textCache, n);
    if (hit) return hit;
    return once("text:" + n, async () => {
      let raw = await request(ORIGIN + "/cache/epub/" + n + "/pg" + n + ".txt", "text/plain", MAX_TEXT_BYTES);
      if (raw == null) raw = await request(ORIGIN + "/ebooks/" + n + ".txt.utf-8", "text/plain", MAX_TEXT_BYTES);
      if (raw == null || !raw.trim()) throw new Error("This Project Gutenberg ebook has no plain-text edition.");
      if (/^\s*<(?:!doctype|html)/i.test(raw)) throw new Error("Project Gutenberg returned a web page instead of the book text.");
      return remember(textCache, n, splitBook(raw), MAX_CACHED_BOOKS);
    });
  }

  async function extractDetails(ref) {
    const meta = await fetchMeta(ref);
    const url = bookURL(meta.n);
    let summary = meta.summary.replace(/\s*\(This is an automatically generated summary\.\)\s*$/i, "");
    if (summary.length > MAX_DESCRIPTION) summary = summary.slice(0, MAX_DESCRIPTION).trim() + "…";
    const facts = [
      meta.published ? "Added to Project Gutenberg: " + meta.published : "",
      meta.rights ? "Rights: " + meta.rights : "",
      "Project Gutenberg ebook #" + meta.n + ": " + url,
    ].filter(Boolean).join("\n");
    return {
      id: meta.n,
      href: url,
      url,
      title: meta.title,
      image: coverURL(meta.n),
      cover: coverURL(meta.n),
      description: [summary, facts].filter(Boolean).join("\n\n"),
      author: meta.authors.join(", "),
      authors: meta.authors,
      genres: meta.subjects.slice(0, 12),
      status: "Completed",
      language: meta.language,
      licenseURL: ORIGIN + "/policy/license.html",
    };
  }

  async function extractChapters(ref) {
    const n = bookNumber(ref);
    const sections = await fetchBook(n);
    if (!sections.length) throw new Error("This Project Gutenberg ebook has no readable text.");
    const meta = cached(metaCache, n);
    return sections.map((s, index) => {
      const id = partRef(n, index + 1);
      return { id, href: id, url: id, title: s.title, number: index + 1, language: meta ? meta.language : "und" };
    });
  }

  async function extractText(chapterRef) {
    const ref = parsePartRef(chapterRef);
    const sections = await fetchBook(ref.n);
    const section = sections[ref.part - 1];
    if (!section) throw new Error("This Project Gutenberg section is not available.");
    return { title: section.title, content: section.content };
  }

  async function discoveryHome() {
    const sections = [];
    for (const [id, feed] of Object.entries(FEEDS)) {
      const page = await catalogPage("sort_order=" + feed.sort, 1);
      if (page.items.length) sections.push({ id, title: feed.title, items: page.items });
    }
    if (!sections.length) throw new Error("Project Gutenberg home feeds are empty.");
    return { sections };
  }

  async function discoveryFeed(feedID, page = 1) {
    const key = String(feedID || "").toLowerCase();
    const feed = FEEDS[key === "catalogue" ? "popular" : key];
    if (!feed) throw new Error("Unknown Project Gutenberg feed.");
    return catalogPage("sort_order=" + feed.sort, page);
  }

  const handlers = { searchResults, extractDetails, extractChapters, extractText, discoveryHome, discoveryFeed };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers);
})();
