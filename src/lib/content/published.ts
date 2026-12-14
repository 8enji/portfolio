import "../server-only.js";
import { renderMarkdown } from "./markdown.js";
import type { ContentRepository } from "./repository.js";
import { entryKindSchema, listSchema, slugSchema, type EntryKind, type ListInput } from "./validation.js";

type Source = Pick<ContentRepository, "getPublicationGeneration" | "listPublishedEntries" | "getPublishedEntry" |
    "getBacklinks" | "getOutgoingLinks" | "listPublishedTags" | "listPublishedLocations">;
interface CacheOptions {
    maxEntries?: number;
    maxBytes?: number;
    ttlMs?: number;
    maxPending?: number;
    now?: () => number;
}
interface Cached { value: unknown; bytes: number; expires: number }
const changed = Symbol("Publication changed during read");

/** One instance belongs to one repository/database. The database fence, not local
 * eviction, makes publication immediately visible across processes/instances. */
export class PublishedContentReader {
    private readonly values = new Map<string, Cached>();
    private readonly pending = new Map<string, Promise<unknown>>();
    private bytes = 0;
    private latest = BigInt(0);
    private readonly options: Required<CacheOptions>;

    constructor(private readonly source: Source, options: CacheOptions = {}) {
        this.options = { maxEntries: 128, maxBytes: 8 * 1024 * 1024, ttlMs: 15 * 60_000, maxPending: 16, now: Date.now, ...options };
        for (const value of [this.options.maxEntries, this.options.maxBytes, this.options.ttlMs, this.options.maxPending]) {
            if (!Number.isSafeInteger(value) || value < 1) throw new Error("Invalid published cache limit");
        }
    }

    private observe(generation: string): boolean {
        if (!/^[1-9][0-9]*$/.test(generation)) throw new Error("Publication state is unavailable");
        const current = BigInt(generation);
        if (current < this.latest) return false;
        if (current > this.latest) {
            this.values.clear();
            this.bytes = 0;
            this.latest = current;
        }
        return true;
    }

    private remove(key: string): void {
        const item = this.values.get(key);
        if (item) this.bytes -= item.bytes;
        this.values.delete(key);
    }

    private retain(key: string, generation: string, value: unknown): void {
        if (BigInt(generation) !== this.latest) return;
        const snapshot = structuredClone(value);
        const bytes = Buffer.byteLength(JSON.stringify(snapshot), "utf8");
        if (bytes > this.options.maxBytes) return;
        const now = this.options.now();
        for (const [oldKey, item] of this.values) if (item.expires <= now) this.remove(oldKey);
        this.remove(key);
        while (this.values.size >= this.options.maxEntries || this.bytes + bytes > this.options.maxBytes) {
            this.remove(this.values.keys().next().value!);
        }
        this.values.set(key, { value: snapshot, bytes, expires: now + this.options.ttlMs });
        this.bytes += bytes;
    }

    private async read<T>(operation: string, args: unknown, load: (generation: string) => Promise<T>): Promise<T> {
        // A warm read performs exactly this single cheap database query. A miss
        // checks again after its complete load, rejecting mixed publication data.
        for (let attempt = 0; attempt < 3; attempt++) {
            const generation = await this.source.getPublicationGeneration();
            if (!this.observe(generation)) continue;
            const key = JSON.stringify([generation, operation, args]);
            const cached = this.values.get(key);
            if (cached && cached.expires > this.options.now()) {
                this.values.delete(key);
                this.values.set(key, cached);
                return structuredClone(cached.value) as T;
            }
            if (cached) this.remove(key);
            let promise = this.pending.get(key);
            if (!promise) {
                if (this.pending.size >= this.options.maxPending) throw new Error("Published reader is busy");
                promise = (async () => {
                    const value = await load(generation);
                    const after = await this.source.getPublicationGeneration();
                    if (!this.observe(after) || after !== generation) throw changed;
                    // Cache failure cannot make a successfully read snapshot unavailable.
                    try { this.retain(key, generation, value); } catch { /* Uncached result remains valid. */ }
                    return value;
                })();
                this.pending.set(key, promise);
            }
            try { return structuredClone(await promise) as T; }
            catch (error) { if (error !== changed) throw error; }
            finally { if (this.pending.get(key) === promise) this.pending.delete(key); }
        }
        throw new Error("Publication changed too frequently to read safely");
    }

    listPublishedEntries(input: ListInput = {}) {
        const query = listSchema.parse(input);
        return this.read("entries", query, () => this.source.listPublishedEntries(query));
    }

    listPublishedTags(kind?: EntryKind) {
        if (kind !== undefined) entryKindSchema.parse(kind);
        return this.read("tags", kind ?? null, () => this.source.listPublishedTags(kind));
    }

    getSitemap() {
        return this.read("sitemap", null, () => this.source.listPublishedLocations());
    }

    getIndex(input: ListInput = {}) {
        const query = listSchema.parse(input);
        return this.read("index", query, async () => {
            const [entries, tags] = await Promise.all([this.source.listPublishedEntries(query), this.source.listPublishedTags(query.kind)]);
            return { ...entries, tags };
        });
    }

    // Blog pages and their figures share one snapshot. The JSON API still
    // loads its link graph separately. Never key rendered HTML by slug alone.
    async getBlogPost(slug: string, render = true) {
        slugSchema.parse(slug);
        const snapshot = await this.read("blog", slug, async generation => {
            const result = await this.source.getPublishedEntry("blog_post", slug);
            if (!result) return null;
            const html = render && !result.redirect ? renderMarkdown(result.entry.body) : undefined;
            return { ...result, generation, html };
        });
        if (!snapshot) return null;
        const { entry, redirect, generation } = snapshot;
        // A cold figure or slash redirect may have populated only the raw entry.
        // Upgrade that snapshot under the same fence and byte limit on first use.
        if (render && !redirect && snapshot.html === undefined) {
            snapshot.html = renderMarkdown(entry.body);
            this.retain(JSON.stringify([generation, "blog", slug]), generation, snapshot);
        }
        return { entry, redirect, html: snapshot.html ?? "" };
    }

    getDocument(kind: EntryKind, slug: string) {
        entryKindSchema.parse(kind);
        slugSchema.parse(slug);
        return this.read("document", [kind, slug], async () => {
            const result = await this.source.getPublishedEntry(kind, slug);
            if (!result) return null;
            const [backlinks, links] = result.redirect ? [[], []] : await Promise.all([
                this.source.getBacklinks(kind, slug), this.source.getOutgoingLinks(kind, slug),
            ]);
            return { ...result, backlinks, links };
        });
    }
}
