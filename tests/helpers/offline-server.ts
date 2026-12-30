import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

/** A real transport outage: lets service-worker fetch fail without WebKit's offline-emulation navigation error. */
export async function offlineServer() {
  const root = resolve('dist');
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname;
    if (!path.startsWith('/eugeneicks/')) { response.writeHead(404).end(); return; }
    const file = resolve(root, path.slice('/eugeneicks/'.length) || 'index.html');
    if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    try {
      const data = await readFile(file);
      response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(data);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a local TCP address');
  return {
    url: `http://127.0.0.1:${address.port}/eugeneicks/`,
    // Refuse connections; don't accept them and hang up. A hang-up can crash WebKit's network process on Linux
    // (a segfault in libsoup/GObject), and every file then fails to load, cached or not.
    disconnect: () => { server.close(); server.closeAllConnections(); },
    close: () => new Promise<void>((done, reject) => {
      if (!server.listening) { done(); return; }
      server.close((error) => error ? reject(error) : done());
      server.closeAllConnections();
    }),
  };
}
