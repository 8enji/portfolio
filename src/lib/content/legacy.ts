import "../server-only.js";
import { setTimeout as delay } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";
import TurndownService from "turndown";
import { z } from "zod";
import { ContentError } from "./errors.js";
import { ContentRepository } from "./repository.js";
import { blogMetadataSchema, draftSchema, slugSchema, type Draft } from "./validation.js";

const legacySchema = z.object({
    blog: z.object({ items: z.array(z.object({ slug: z.string(), category: z.unknown().optional() })).optional() }).optional(),
    posts: z.record(slugSchema, z.object({
    title: z.string(),
    bodyHtml: z.string(),
    description: z.string().optional(),
    dek: z.string().optional(),
    signoff: z.string().optional(),
    metadata: blogMetadataSchema.optional(),
    published: z.unknown().optional(),
})).default({}) });

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]!);

/** Convert first so invalid legacy input cannot cause a partial import. */
export function legacyPostDrafts(site: unknown): { draft: Draft; published: boolean }[] {
    const { posts, blog } = legacySchema.parse(site);
    const topics = new Map<string, string>();
    for (const item of blog?.items ?? []) {
        if (typeof item.category !== "string" || topics.has(item.slug)) continue;
        const tag = item.category.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
            .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/g, "");
        if (tag) topics.set(item.slug, tag);
    }
    const converter = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-" });
    converter.remove(["script", "style", "iframe"]);
    return Object.entries(posts).map(([slug, post]) => {
        const signoff = post.signoff?.trim();
        const html = post.bodyHtml + (signoff ? `\n<p>${escapeHtml(signoff)}</p>` : "");
        return {
            draft: draftSchema.parse({ kind: "blog_post", slug, title: post.title,
                summary: post.description?.trim() || post.dek?.trim() || "", body: converter.turndown(html),
                metadata: post.metadata ?? {}, tags: topics.has(slug) ? [topics.get(slug)!] : [] }),
            published: post.published === true,
        };
    });
}

interface ImportResult {
    imported: { id: string; slug: string; published: boolean }[];
    skipped: string[];
}

async function lockImport(pool: Pool): Promise<PoolClient> {
    const deadline = Date.now() + 60_000;
    while (true) {
        const client = await pool.connect();
        try {
            const { rows } = await client.query<{ locked: boolean }>(
                "SELECT pg_try_advisory_lock(hashtext('portfolio:content:legacy-import')) AS locked",
            );
            if (rows[0]?.locked) return client;
        } catch (error) { client.release(true); throw error; }
        client.release();
        if (Date.now() >= deadline) throw new Error("Another legacy import is still running");
        await delay(50);
    }
}

/** Explicit, append-only import. Use a direct connection: transaction poolers
 * cannot preserve the session lock. Existing entries and aliases are never edited. */
export async function importLegacyPosts(pool: Pool, site: unknown): Promise<ImportResult> {
    const posts = legacyPostDrafts(site);
    const content = new ContentRepository(pool);
    const client = await lockImport(pool);
    const result: ImportResult = { imported: [], skipped: [] };
    try {
        for (const { draft, published } of posts) {
            const existing = await client.query("SELECT 1 FROM content.slugs WHERE kind = 'blog_post' AND slug = $1", [draft.slug]);
            if (existing.rowCount) { result.skipped.push(draft.slug); continue; }
            let entry;
            try { entry = await content.createEntry(draft); }
            catch (error) {
                // A writer outside this importer may reserve the slug after our check.
                if (error instanceof ContentError && error.code === "CONFLICT") { result.skipped.push(draft.slug); continue; }
                throw error;
            }
            if (published) entry = await content.publishEntry(entry.id, entry.version);
            result.imported.push({ id: entry.id, slug: entry.slug, published });
        }
        return result;
    } finally {
        let destroy = false;
        try {
            const { rows } = await client.query<{ unlocked: boolean }>("SELECT pg_advisory_unlock(hashtext('portfolio:content:legacy-import')) AS unlocked");
            if (!rows[0]?.unlocked) throw new Error("Legacy import lock was lost");
        } catch (error) { destroy = true; throw error; }
        finally { client.release(destroy); }
    }
}
