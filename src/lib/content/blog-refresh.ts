import "../server-only.js";
import type { Pool } from "pg";
import { setTimeout as delay } from "node:timers/promises";

export const blogOrigin = "https://www.bencharest.com";

// The database trigger already queued the job. Wake the existing public
// reader through an uncached HEAD, without sending credentials or content.
// No request parameter can create work or choose a tag.
export async function notifyBlogChange(pool: Pool): Promise<void> {
    try {
        const { rowCount } = await pool.query("SELECT 1 FROM content.blog_cdn WHERE id AND requested > delivered");
        if (!rowCount) return;
        for (const ms of [0, 500, 2000]) {
            if (ms) await delay(ms);
            try {
                const response = await fetch(blogOrigin + "/blog/?refresh=1", {
                    method: "HEAD", redirect: "error", signal: AbortSignal.timeout(5000),
                });
                if (response.ok) return;
            } catch { /* Retry only the notification, never the write. */ }
        }
    } catch { /* The transaction has already committed. */ }
    console.warn("[blog] Could not notify CDN worker. The next origin read will retry.");
}

interface Refresh {
    purge: () => Promise<void>;
    warm: () => Promise<void>;
    sleep?: (ms: number) => Promise<void>;
}

// A lease survives connection pooling and expires if a function is killed.
// Never hold a connection or lock across a network request.
export async function refreshBlog(pool: Pool, { purge, warm, sleep = delay }: Refresh): Promise<void> {
    for (let round = 0; round < 3; round++) {
        const { rows: [job] } = await pool.query<{ requested: string; lease: string }>(
            `UPDATE content.blog_cdn SET lease = gen_random_uuid(), available_at = now() + interval '45 seconds'
             WHERE id AND requested > delivered AND available_at <= now() RETURNING requested, lease`);
        if (!job) return;

        // Delete again to catch responses that were rendering at commit time.
        // Keep both deletes outside the publication transaction.
        let purged = false;
        for (const ms of [0, 1000, 4000]) {
            if (ms) await sleep(ms);
            try {
                await purge();
                await sleep(1500);
                await purge();
                purged = true;
                break;
            } catch { /* Retry while this worker holds the lease. */ }
        }
        if (!purged) {
            console.error("[blog] Purge failed. Refresh remains queued.");
            return;
        }
        const { rows: [result] } = await pool.query<{ pending: boolean }>(
            `UPDATE content.blog_cdn SET delivered = $1, lease = NULL, available_at = '-infinity'
             WHERE id AND lease = $2 RETURNING requested > delivered AS pending`, [job.requested, job.lease]);
        if (!result) return; // A newer worker took over.
        if (!result.pending) {
            await sleep(1000);
            try { await warm(); } catch { console.warn("[blog] CDN warm-up failed"); }
            return;
        }
    }
}
