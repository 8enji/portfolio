import { readFile } from "node:fs/promises";
import { join } from "node:path";
import vm from "node:vm";
import { importLegacyPosts } from "../src/lib/content/legacy.js";
import { createContentPool } from "../src/lib/content/pool.js";

async function main() {
    const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
    if (!url) throw new Error("Set DATABASE_URL_UNPOOLED or DATABASE_URL before importing legacy posts");
    if (new URL(url).hostname.includes("-pooler")) throw new Error("Legacy imports require the direct, unpooled DATABASE_URL_UNPOOLED");
    // content.js is trusted repository code. Do not expose Node globals to its VM.
    const context = vm.createContext({});
    context.window = context;
    vm.runInContext(await readFile(join(process.cwd(), "content.js"), "utf8"), context, { filename: "content.js", timeout: 1000 });
    const pool = createContentPool(url);
    try {
        const result = await importLegacyPosts(pool, context.SITE);
        const published = result.imported.filter(entry => entry.published).length;
        console.log(`Imported ${result.imported.length} posts (${published} published, ${result.imported.length - published} drafts); skipped ${result.skipped.length} reserved slugs`);
    } finally { await pool.end(); }
}

main().catch(() => {
    // Legacy content, database errors, and URLs may contain private information.
    console.error("Legacy import failed; existing content was preserved. Check the input and direct database connection before retrying.");
    process.exitCode = 1;
});
