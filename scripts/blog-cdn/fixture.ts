// Replaces the database module only in the disposable preview.
import { PublishedContentReader } from '../../src/lib/content/published.js';
import { listSchema, type PublicEntry } from '../../src/lib/content/validation.js';

const entries: PublicEntry[] = Array.from({ length: 21 }, (_, i) => ({
  kind: 'blog_post', id: String(i), slug: 'sample-' + i, path: '/post/sample-' + i + '/',
  title: 'Synthetic post ' + i, summary: 'CDN test', tags: [], metadata: {},
  body: i === 0 ? 'Sample text\n\n![Diagram](figures/task-lifecycle.svg)' : 'Sample text',
  createdAt: new Date(0), publishedAt: new Date(0), updatedAt: new Date(0),
}));

const reader = new PublishedContentReader({
  async getPublicationGeneration() { return '1'; },
  async listPublishedEntries(input) {
    const { offset, limit } = listSchema.parse(input);
    return { items: entries.slice(offset, offset + limit), nextOffset: offset + limit < entries.length ? offset + limit : null };
  },
  async getPublishedEntry(kind, slug) {
    if (slug === 'unavailable') throw new Error('Synthetic outage');
    const entry = entries.find(p => p.kind === kind && p.slug === slug);
    return entry ? { entry, redirect: false } : null;
  },
  async listPublishedLocations() { return entries; },
  async listPublishedTags() { return []; },
  async getBacklinks() { return []; },
  async getOutgoingLinks() { return []; },
});

export function getPublishedContent() { return reader; }
