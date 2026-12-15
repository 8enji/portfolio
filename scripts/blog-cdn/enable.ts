// Operator-only provisioning. The application build and HTTP requests never
// run migrations. Leave the singleton absent on test, NAS and preview DBs.
import { migrateContent } from '../../src/lib/content/migrate.js';
import { createContentPool } from '../../src/lib/content/pool.js';
import { postgresCode } from '../../src/lib/content/errors.js';

async function enable() {
  if (process.env.VERCEL_ENV !== 'production') throw new Error('Expected production');
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error('Missing database');
  const pool = createContentPool(url);
  try {
    // Refuse to provision an unrelated database or bootstrap a new site.
    const { rowCount } = await pool.query("SELECT 1 FROM garden.schema_migrations WHERE name = '004_blog_written_on.sql'");
    if (!rowCount) throw new Error('Unexpected schema');
    const applied = await migrateContent(pool);
    console.log('Validated migration checksums. Applied', applied);
    await pool.query('INSERT INTO content.blog_cdn(requested) VALUES (1) ON CONFLICT (id) DO NOTHING');
    console.log('Blog CDN queue enabled');
  } finally { await pool.end(); }
}

enable().catch(error => {
  console.error('Blog CDN provisioning failed', postgresCode(error) ?? 'Check migration prerequisites');
  process.exitCode = 1;
});
