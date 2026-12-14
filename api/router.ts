import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleNodeDynamic, writeResponse } from '../src/server/node-adapter.js';

export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  try {
    if (!await handleNodeDynamic(request, response, true)) {
      await writeResponse(new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } }), response, request.method === 'HEAD');
    }
  } catch {
    // Configuration failures must not reveal environment variables or DB details.
    await writeResponse(new Response('Content temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } }), response, request.method === 'HEAD');
  }
}
