"use strict";
/*
Internet Archive Audio (community) for Synthetiq Books
Maintainer: xOdayx (https://github.com/xOdayx)
Module code: MIT License, Copyright (c) 2026 xOdayx (full text in the repository LICENSE)

Content: openly licensed audiobooks, poetry and old-time radio on the Internet
Archive. Only items whose rights field is a public-domain mark or a Creative
Commons license are listed or played. LibriVox items are left out because a
separate LibriVox source already covers them. This module stores no media; it
only links to the files on archive.org, and shows each item's creator and
license.

Sources (official public interfaces, no scraping):
  - Search and home feeds: Internet Archive advanced search.
  - Details and tracks: Internet Archive metadata API (archive.org/metadata/ID).
  - Audio: the item's MP3 files (archive.org/download/ID/FILE).
*/

(() => {
  const ORIGIN = "https://archive.org";
  const IA_SEARCH = ORIGIN + "/advancedsearch.php";
  const PAGE_SIZE = 24;
  const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
  const MAX_TRACKS = 2000;
  const MAX_DESCRIPTION = 4000;
  const CACHE_MS = 15 * 60 * 1000;
  const MAX_CACHED_ITEMS = 8;
  const OPEN_LICENSE = "licenseurl:(*publicdomain* OR *creativecommons.org*)";
  const BASE_QUERY = "mediatype:audio AND -collection:librivoxaudio AND -creator:librivox AND -subject:librivox AND " + OPEN_LICENSE;
  const ALL = "collection:(audio_bookspoetry OR oldtimeradio)";
  const FEEDS = {
    popular: { title: "Most listened", scope: ALL, sort: "downloads desc" },
    radio: { title: "Old-time radio", scope: "collection:oldtimeradio", sort: "downloads desc" },
    books: { title: "Audiobooks & poetry", scope: "collection:audio_bookspoetry", sort: "downloads desc" },
    latest: { title: "Newly added", scope: ALL, sort: "publicdate desc" },
  };
  const MP3_PREFERENCE = ["VBR MP3", "128Kbps MP3", "64Kbps MP3", "96Kbps MP3", "160Kbps MP3", "192Kbps MP3", "256Kbps MP3", "320Kbps MP3"];
  const itemCache = new Map();
  const itemLoads = new Map();

  function clean(value) {
    return String(value == null ? "" : value)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li)>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&quot;/gi, "\"")
      .replace(/&#0?39;|&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&amp;/gi, "&")
      .replace(/[ \t]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function list(value) {
    if (value == null) return [];
    return (Array.isArray(value) ? value : [value]).map(clean).filter(Boolean);
  }

  function first(value) {
    return list(value)[0] || "";
  }

  function identifierOf(value) {
    const input = String(value == null ? "" : value).trim();
    const match = /^(?:https:\/\/(?:www\.)?archive\.org\/details\/)?([A-Za-z0-9][A-Za-z0-9._-]{0,99})\/?$/.exec(input);
    if (!match) throw new Error("Unknown Internet Archive item reference.");
    return match[1];
  }

  function itemURL(id) {
    return ORIGIN + "/details/" + id;
  }

  function cover(id) {
    return ORIGIN + "/services/img/" + id;
  }

  // Chapter IDs use lowercase dot/hyphen segments only: the item identifier
  // in hex plus a short hash of the file name, so IDs stay stable even if the
  // item gains or loses other files.
  function hex(text) {
    let out = "";
    for (const ch of String(text)) out += ch.charCodeAt(0).toString(16).padStart(2, "0");
    return out;
  }

  function unhex(value) {
    let out = "";
    for (let i = 0; i < value.length; i += 2) out += String.fromCharCode(parseInt(value.slice(i, i + 2), 16));
    return out;
  }

  function nameHash(name) {
    let h = 0x811c9dc5;
    for (let i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }

  function trackRef(id, name) {
    return "iaaudio.item-" + hex(id) + ".file-" + nameHash(name);
  }

  function parseTrackRef(value) {
    const match = /^iaaudio\.item-((?:[0-9a-f]{2}){1,100})\.file-([0-9a-f]{8})$/.exec(String(value == null ? "" : value).trim());
    if (!match) throw new Error("Unknown Internet Archive track reference.");
    return { id: identifierOf(unhex(match[1])), hash: match[2] };
  }

  function downloadURL(id, name) {
    return ORIGIN + "/download/" + id + "/" + name.split("/").map(encodeURIComponent).join("/");
  }

  function isOpenLicense(url) {
    return /^https?:\/\/(?:www\.)?creativecommons\.org\/(?:licenses|publicdomain)\//i.test(String(url || "").trim());
  }

  function licenseName(url) {
    const value = String(url || "").trim();
    if (/\/publicdomain\/zero\//i.test(value)) return "CC0 (public domain)";
    if (/\/publicdomain\//i.test(value)) return "Public domain";
    const match = /\/licenses\/([a-z-]+)\/([0-9.]+)/i.exec(value);
    if (!match) return "Creative Commons";
    if (match[1].toLowerCase() === "publicdomain") return "Public domain";
    return "CC " + match[1].toUpperCase() + " " + match[2];
  }

  async function getJSON(url) {
    if (typeof globalThis.fetchv2 !== "function") throw new Error("Internet Archive Audio requires the fetchv2 bridge.");
    const response = await globalThis.fetchv2(url, { Accept: "application/json" }, "GET", null, {
      followRedirects: true,
      maxBytesHint: MAX_RESPONSE_BYTES,
    });
    const status = Number(response && response.status);
    if (!response || status === 0) throw new Error("The Internet Archive could not be reached.");
    if (status === 429) throw new Error("Source rate limited (HTTP 429); wait before retrying.");
    if (!response.ok) throw new Error("Internet Archive request failed with HTTP " + status + ".");
    if (response.bodyDropped) throw new Error("Internet Archive response was too large.");
    if (typeof response.json === "function") {
      try { return await response.json(); } catch (_) { /* fall back to text */ }
    }
    const body = typeof response.text === "function" ? await response.text() : response.body;
    try { return JSON.parse(body); } catch (_) { throw new Error("Internet Archive returned invalid JSON."); }
  }

  function searchTerms(query) {
    return String(query || "")
      .toLowerCase()
      .replace(/'/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(" ")
      .filter((t) => t && !["and", "or", "not", "to"].includes(t))
      .slice(0, 8);
  }

  function cardFor(doc) {
    let id;
    try { id = identifierOf(doc && doc.identifier); } catch (_) { return null; }
    if (!isOpenLicense(doc.licenseurl)) return null;
    const url = itemURL(id);
    return {
      id,
      href: url,
      url,
      title: first(doc.title) || id,
      image: cover(id),
      description: "",
      author: list(doc.creator).join(", "),
    };
  }

  async function iaPage(scope, terms, sort, page) {
    const requested = Math.max(1, Math.floor(Number(page)) || 1);
    let q = scope + " AND " + BASE_QUERY;
    for (const term of terms) q += " AND (title:" + term + " OR creator:" + term + " OR subject:" + term + ")";
    let url = IA_SEARCH + "?q=" + encodeURIComponent(q) + "&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=licenseurl";
    if (sort) url += "&sort%5B%5D=" + encodeURIComponent(sort);
    url += "&rows=" + PAGE_SIZE + "&page=" + requested + "&output=json";
    const data = await getJSON(url);
    const result = data && data.response;
    if (!result || !Array.isArray(result.docs)) throw new Error("Unexpected Internet Archive search response.");
    const seen = new Set();
    const items = [];
    for (const doc of result.docs) {
      const item = cardFor(doc);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
    }
    const total = Number(result.numFound);
    return { items, hasMore: Number.isFinite(total) && total > requested * PAGE_SIZE };
  }

  async function searchResults(query, page = 1) {
    const raw = typeof query === "string" ? query : String((query && (query.text || query.query)) || "");
    const value = raw.trim().toLowerCase();
    if (!value) return discoveryFeed("popular", page);
    if (value.startsWith("__feed:")) return discoveryFeed(value.slice(7), page);
    const terms = searchTerms(raw);
    if (!terms.length) return { items: [], hasMore: false };
    return iaPage(ALL, terms, null, page);
  }

  function seconds(value) {
    const parts = String(value == null ? "" : value).trim().split(":");
    if (!parts[0] || parts.length > 3 || parts.some((p) => !/^\d+(?:\.\d+)?$/.test(p))) return null;
    const total = parts.reduce((sum, p) => sum * 60 + Number(p), 0);
    return total > 0 ? Math.round(total) : null;
  }

  function natural(a, b) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  }

  function safeName(name) {
    return typeof name === "string" && name.length > 0 && name.length <= 400 &&
      !/(?:^|\/)\.\.?(?:\/|$)|[\\?#\u0000-\u001f]/.test(name) && !name.startsWith("/");
  }

  // One MP3 per recording: an original MP3 if there is one, otherwise the best
  // MP3 the Archive derived from the original (FLAC, WAV, Ogg and so on).
  function playableTracks(item) {
    const files = Array.isArray(item.files) ? item.files : [];
    const isMP3 = (f) => f && safeName(f.name) && /\.mp3$/i.test(f.name) && /mp3/i.test(String(f.format || "mp3"));
    const chosen = new Map();
    const rank = (f) => {
      const i = MP3_PREFERENCE.indexOf(String(f.format || ""));
      return i < 0 ? MP3_PREFERENCE.length : i;
    };
    for (const f of files) {
      if (!isMP3(f)) continue;
      const key = f.source === "derivative" && f.original ? String(f.original) : f.name;
      const current = chosen.get(key);
      const better = !current ||
        (f.source !== "derivative" && current.source === "derivative") ||
        (f.source === current.source && rank(f) < rank(current));
      if (better) chosen.set(key, f);
    }
    const tracks = [...chosen.values()];
    const numbers = tracks.map((f) => parseInt(String(f.track || "").split("/")[0], 10));
    const useNumbers = tracks.length > 1 && numbers.every((n) => Number.isInteger(n) && n > 0) && new Set(numbers).size === numbers.length;
    tracks.sort((a, b) => useNumbers
      ? parseInt(a.track, 10) - parseInt(b.track, 10)
      : natural(a.name, b.name));
    return tracks.slice(0, MAX_TRACKS);
  }

  function fileTitle(file) {
    const base = file.name.split("/").pop().replace(/\.mp3$/i, "").replace(/_(?:64kb|128kb|vbr)$/i, "");
    return clean(base.replace(/_/g, " ")) || "Track";
  }

  // Use each file's own title tag unless several tracks share it (many items
  // tag every file with the album title); then fall back to the file name.
  function trackTitles(tracks) {
    const counts = new Map();
    for (const f of tracks) {
      const t = clean(f.title).toLowerCase();
      if (t) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return tracks.map((f) => {
      const t = clean(f.title);
      return t && counts.get(t.toLowerCase()) === 1 ? t : fileTitle(f);
    });
  }

  async function fetchItem(ref) {
    const id = identifierOf(ref);
    const cached = itemCache.get(id);
    if (cached && cached.expires > Date.now()) return cached.item;
    if (itemLoads.has(id)) return itemLoads.get(id);
    const load = (async () => {
      const data = await getJSON(ORIGIN + "/metadata/" + id);
      const metadata = data && data.metadata;
      if (!metadata || String(metadata.identifier) !== id) throw new Error("Internet Archive item " + id + " was not found.");
      if (data.is_dark || metadata.access_restricted_item) throw new Error("This Internet Archive item is not available.");
      if (String(first(metadata.mediatype)).toLowerCase() !== "audio") throw new Error("This Internet Archive item is not audio.");
      if (!isOpenLicense(first(metadata.licenseurl))) throw new Error("This item has no public-domain or Creative Commons license, so it is not offered.");
      const item = { id, metadata, files: data.files };
      itemCache.set(id, { item, expires: Date.now() + CACHE_MS });
      while (itemCache.size > MAX_CACHED_ITEMS) itemCache.delete(itemCache.keys().next().value);
      return item;
    })();
    itemLoads.set(id, load);
    try { return await load; } finally { itemLoads.delete(id); }
  }

  async function extractDetails(ref) {
    const item = await fetchItem(ref);
    const md = item.metadata;
    const url = itemURL(item.id);
    const creators = list(md.creator);
    const tracks = playableTracks(item);
    const duration = tracks.reduce((sum, f) => sum + (seconds(f.length) || 0), 0);
    const license = first(md.licenseurl);
    let description = clean(Array.isArray(md.description) ? md.description.join("\n\n") : md.description);
    if (description.length > MAX_DESCRIPTION) description = description.slice(0, MAX_DESCRIPTION).trim() + "…";
    const facts = [
      creators.length ? "Creator: " + creators.join(", ") : "",
      md.date ? "Date: " + first(md.date) : "",
      "License: " + licenseName(license) + " (" + license + ")",
      "From the Internet Archive: " + url,
    ].filter(Boolean).join("\n");
    return {
      id: item.id,
      href: url,
      url,
      title: first(md.title) || item.id,
      image: cover(item.id),
      cover: cover(item.id),
      description: [description, facts].filter(Boolean).join("\n\n"),
      author: creators.join(", "),
      authors: creators,
      genres: list(md.subject).flatMap((s) => s.split(/\s*;\s*/)).filter(Boolean).slice(0, 12),
      status: "Completed",
      language: first(md.language) || "und",
      license: licenseName(license),
      licenseURL: license,
      chapterCount: tracks.length,
      duration: duration > 0 ? Math.round(duration) : null,
    };
  }

  async function extractChapters(ref) {
    const item = await fetchItem(ref);
    const tracks = playableTracks(item);
    if (!tracks.length) throw new Error("This Internet Archive item has no playable MP3 audio.");
    const language = first(item.metadata.language) || "und";
    const titles = trackTitles(tracks);
    return tracks.map((file, index) => {
      const chapterID = trackRef(item.id, file.name);
      return {
        id: chapterID,
        href: chapterID,
        url: chapterID,
        title: titles[index],
        number: index + 1,
        language,
        duration: seconds(file.length),
      };
    });
  }

  async function extractAudio(chapterRef) {
    const ref = parseTrackRef(chapterRef);
    const item = await fetchItem(ref.id);
    const tracks = playableTracks(item);
    const index = tracks.findIndex((f) => nameHash(f.name) === ref.hash);
    if (index < 0) throw new Error("This Internet Archive track is not available.");
    const file = tracks[index];
    return {
      tracks: [{
        id: trackRef(item.id, file.name),
        title: trackTitles(tracks)[index],
        url: downloadURL(item.id, file.name),
        format: "mp3",
        fileName: (item.id + "-" + (index + 1) + ".mp3"),
        duration: seconds(file.length),
        part: index + 1,
        track: index + 1,
        language: first(item.metadata.language) || "und",
      }],
    };
  }

  async function discoveryHome() {
    const sections = [];
    for (const [id, feed] of Object.entries(FEEDS)) {
      const page = await iaPage(feed.scope, [], feed.sort, 1);
      if (page.items.length) sections.push({ id, title: feed.title, items: page.items });
    }
    if (!sections.length) throw new Error("Internet Archive Audio home feeds are empty.");
    return { sections };
  }

  async function discoveryFeed(feedID, page = 1) {
    const key = String(feedID || "").toLowerCase();
    const feed = FEEDS[key === "catalogue" ? "popular" : key];
    if (!feed) throw new Error("Unknown Internet Archive Audio feed.");
    return iaPage(feed.scope, [], feed.sort, page);
  }

  const handlers = { searchResults, extractDetails, extractChapters, extractAudio, discoveryHome, discoveryFeed };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers);
})();
