import { readFile } from 'node:fs/promises';
import type { Site } from './shell.js';

interface Runtime { template: string; site: Site }
let runtime: Promise<Runtime> | undefined;

export function getRuntime(): Promise<Runtime> {
  return runtime ??= (async () => {
    const result = JSON.parse(await readFile(new URL('../../dist/runtime.json', import.meta.url), 'utf8')) as Runtime;
    const origin = new URL(process.env.SITE_URL ?? result.site.url);
    if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
      throw new Error('SITE_URL must be an HTTP(S) origin');
    }
    result.site.url = origin.origin;
    return result;
  })();
}
