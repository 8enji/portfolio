import assert from "node:assert/strict";
import { test } from "node:test";
import { PublishedContentReader } from "../src/lib/content/published.js";
import type { EntryKind, PublicEntry, ListInput } from "../src/lib/content/validation.js";

function entry(slug = "note"): PublicEntry {
    return { id: "fixture", kind: "garden_note", slug, path: `/garden/${slug}/`, title: "Published", summary: "Summary", body: "Body",
        metadata: { maturity: "seedling" }, tags: ["topic"], createdAt: new Date(0), publishedAt: new Date(1), updatedAt: new Date(2) };
}
function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
}
class Source {
    generation = "9007199254740993"; // Beyond Number's exact integer range.
    generations = 0;
    loads = 0;
    value: PublicEntry | null = entry();
    unavailable = false;
    gate?: ReturnType<typeof deferred<void>>;
    async getPublicationGeneration() { this.generations++; if (this.unavailable) throw new Error("Unavailable"); return this.generation; }
    async getPublishedEntry(_kind: EntryKind, slug: string) {
        this.loads++;
        const snapshot = this.value ? { entry: { ...structuredClone(this.value), slug, path: `/garden/${slug}/` }, redirect: false } : null;
        if (this.gate) await this.gate.promise;
        return snapshot;
    }
    async getBacklinks() { this.loads++; return []; }
    async getOutgoingLinks() { this.loads++; return []; }
    async listPublishedEntries(_input: ListInput = {}) { this.loads++; return { items: this.value ? [structuredClone(this.value)] : [], nextOffset: null }; }
    async listPublishedLocations() { this.loads++; return this.value ? [{ kind: this.value.kind, slug: this.value.slug, path: this.value.path, updatedAt: structuredClone(this.value.updatedAt) }] : []; }
    async listPublishedTags() { this.loads++; return [{ slug: "topic", count: 1 }]; }
    advance() { this.generation = String(BigInt(this.generation) + BigInt(1)); }
}

test("warm detail executes one generation query and zero loaders; keys normalize and snapshots cannot be mutated", async () => {
    const source = new Source();
    const reader = new PublishedContentReader(source);
    const first = await reader.getDocument("garden_note", "note");
    assert.equal(source.loads, 3);
    source.loads = source.generations = 0;
    first!.entry.tags.push("caller-mutation");
    first!.entry.updatedAt.setFullYear(2040);
    const warm = await reader.getDocument("garden_note", "note");
    assert.equal(source.generations, 1);
    assert.equal(source.loads, 0);
    assert.deepEqual(warm!.entry.tags, ["topic"]);
    assert.equal(warm!.entry.updatedAt.getTime(), 2);
    await reader.listPublishedEntries({ q: "  search  " });
    source.loads = source.generations = 0;
    await reader.listPublishedEntries({ q: "search", offset: 0, limit: 20 });
    assert.equal(source.generations, 1);
    assert.equal(source.loads, 0);
    assert.throws(() => reader.getDocument("garden_note", "INVALID"));
    assert.equal(source.generations, 1, "invalid inputs never reach the database");
});

test("negative results invalidate across readers and concurrent misses use one loader bundle", async () => {
    const source = new Source();
    source.value = null;
    const readers = [new PublishedContentReader(source), new PublishedContentReader(source)];
    for (const reader of readers) assert.equal(await reader.getDocument("garden_note", "note"), null);
    source.value = entry(); source.advance();
    for (const reader of readers) assert.equal((await reader.getDocument("garden_note", "note"))!.entry.body, "Body");
    source.advance(); source.loads = 0;
    source.gate = deferred<void>();
    const requests = Array.from({ length: 10 }, () => readers[0].getDocument("garden_note", "note"));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(source.loads, 1);
    source.gate.resolve();
    await Promise.all(requests);
    assert.equal(source.loads, 3);
});

test("a late older-generation load retries and cannot displace a newer cached snapshot", async () => {
    const source = new Source();
    const reader = new PublishedContentReader(source);
    const oldGate = deferred<void>(); source.gate = oldGate;
    const oldRequest = reader.getDocument("garden_note", "note");
    await new Promise(resolve => setImmediate(resolve));
    source.advance(); source.value = { ...entry(), body: "New revision" }; source.gate = undefined;
    assert.equal((await reader.getDocument("garden_note", "note"))!.entry.body, "New revision");
    oldGate.resolve();
    assert.equal((await oldRequest)!.entry.body, "New revision");
    source.loads = source.generations = 0;
    assert.equal((await reader.getDocument("garden_note", "note"))!.entry.body, "New revision");
    assert.equal(source.loads, 0); assert.equal(source.generations, 1);
});

test("TTL, entry count, byte budget, and pending work stay bounded", async () => {
    const source = new Source(); let now = 0;
    const reader = new PublishedContentReader(source, { maxEntries: 1, ttlMs: 10, maxPending: 1, now: () => now });
    await reader.getDocument("garden_note", "first");
    await reader.getDocument("garden_note", "second");
    source.loads = 0;
    await reader.getDocument("garden_note", "first");
    assert.equal(source.loads, 3, "least recently used entry was evicted");
    source.loads = 0; now = 10;
    await reader.getDocument("garden_note", "first");
    assert.equal(source.loads, 3, "expired snapshot was reloaded");
    source.gate = deferred<void>();
    const pending = reader.getDocument("garden_note", "held");
    await new Promise(resolve => setImmediate(resolve));
    await assert.rejects(reader.getDocument("garden_note", "other"), /busy/);
    source.gate.resolve(); await pending; source.gate = undefined;
    const tiny = new PublishedContentReader(source, { maxBytes: 1 });
    await tiny.getDocument("garden_note", "note"); source.loads = 0;
    await tiny.getDocument("garden_note", "note");
    assert.equal(source.loads, 3, "oversized values are returned without retention");
});

test("database failures fail closed, errors are not retained, and repeated generation races are bounded", async () => {
    const source = new Source(); const reader = new PublishedContentReader(source);
    await reader.getDocument("garden_note", "note");
    source.unavailable = true;
    await assert.rejects(reader.getDocument("garden_note", "note"), /Unavailable/);
    source.unavailable = false;
    assert.ok(await reader.getDocument("garden_note", "note"));
    source.advance();
    const original = source.getPublishedEntry.bind(source);
    source.getPublishedEntry = async () => { throw new Error("Loader failed"); };
    await assert.rejects(reader.getDocument("garden_note", "note"), /Loader failed/);
    source.getPublishedEntry = original;
    assert.ok(await reader.getDocument("garden_note", "note"));
    source.advance(); source.loads = 0;
    source.getPublishedEntry = async (kind, slug) => { const value = await original(kind, slug); source.advance(); return value; };
    await assert.rejects(reader.getDocument("garden_note", "note"), /too frequently/);
    assert.equal(source.loads, 9, "three complete attempts, then fail closed");
});

test("sitemap snapshots use the same generation fence and one-query warm cache", async () => {
    const source = new Source(); const reader = new PublishedContentReader(source);
    const first = await reader.getSitemap();
    assert.deepEqual(first.map(location => location.path), ["/garden/note/"]);
    first[0].updatedAt.setFullYear(2040);
    source.generations = source.loads = 0;
    assert.equal((await reader.getSitemap())[0].updatedAt.getTime(), 2);
    assert.equal(source.generations, 1); assert.equal(source.loads, 0);
    source.value = null; source.advance();
    assert.deepEqual(await reader.getSitemap(), []);
});

test("blog pages and figures share a fenced snapshot without loading the API link graph", async () => {
    const source = new Source();
    const reader = new PublishedContentReader(source);
    source.value = { ...entry(), kind: "blog_post", metadata: {}, body: "**Visible**" };
    assert.equal((await reader.getBlogPost("post", false))!.html, "", "a figure alone skips Markdown");
    assert.equal(source.loads, 1);
    assert.equal(source.generations, 2);
    const page = await reader.getBlogPost("post");
    assert.match(page!.html, /<strong>Visible<\/strong>/);
    page!.entry.body = "mutated";
    assert.equal((await reader.getBlogPost("post"))!.entry.body, "**Visible**");
    assert.equal(source.loads, 1);
    assert.equal(source.generations, 4);
    source.value.body = "**Revised**";
    source.advance();
    assert.match((await reader.getBlogPost("post"))!.html, /<strong>Revised<\/strong>/);
    source.unavailable = true;
    await assert.rejects(reader.getBlogPost("post"), /Unavailable/);
    source.unavailable = false;
    source.value = null;
    source.advance();
    assert.equal(await reader.getBlogPost("post"), null);
    assert.equal(await reader.getBlogPost("post", false), null);
});
