// The whole site and its admin page, on this laptop only: http://localhost:8786/admin
// To run it:                 npm run laptop
// To sign in as a groupmate: node scripts/laptop.mjs their@email   (it must be on the About page's list)
// To start over:             node scripts/laptop.mjs --fresh       (puts the lists back to content.json)
// The database is kept in .wrangler/laptop. Nothing here is online, and nothing here changes the real site.
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { badge, root, startServer } from './engine.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const PORT = 8786;
const dist = join(root, 'dist');

/** The same files Cloudflare would serve: /admin is admin.html, and any other page is index.html. */
function page(path) {
  const file = normalize(join(dist, path === '/admin' ? 'admin.html' : path));
  const found = path !== '/' && file.startsWith(dist) && extname(file) && existsSync(file) ? file : join(dist, 'index.html');
  return { type: TYPES[extname(found)] ?? 'application/octet-stream', body: readFileSync(found) };
}

export async function startLaptop({ port = PORT, who, keepIn }) {
  const content = JSON.parse(readFileSync(join(root, 'content.json'), 'utf8'));
  const emails = content.member.map((member) => member.email).join(',');
  const server = await startServer({ emails, keepIn });
  if (!(await server.db.prepare('SELECT 1 FROM entries LIMIT 1').first())) await server.fill();
  const me = who ?? content.member.find((member) => member.developer).email;
  const site = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://x');
      if (!pathname.startsWith('/api/')) {
        const { type, body } = page(decodeURIComponent(pathname));
        return response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const headers = Object.fromEntries(['content-type', 'origin'].filter((name) => request.headers[name]).map((name) => [name, request.headers[name]]));
      const answer = await server.fetch(`http://${request.headers.host}${request.url}`, {
        method: request.method, headers: { ...headers, 'Cf-Access-Jwt-Assertion': await badge(me) }, body: chunks.length ? Buffer.concat(chunks) : undefined,
      });
      response.writeHead(answer.status, { 'Content-Type': answer.headers.get('content-type') ?? 'text/plain', 'Cache-Control': 'no-store' }).end(Buffer.from(await answer.arrayBuffer()));
    } catch (error) {
      console.error(error);
      response.writeHead(500).end('The laptop server had a problem.');
    }
  });
  await new Promise((ready, no) => site.once('error', no).listen(port, '127.0.0.1', ready));
  return { ...server, me, stop: async () => { site.closeAllConnections(); site.close(); await server.stop(); } };
}

if (process.argv[1] && normalize(process.argv[1]) === normalize(import.meta.filename)) {
  if (!existsSync(join(dist, 'admin.html'))) throw new Error('Run "npm run laptop" first, so the pages are built.');
  const args = process.argv.slice(2);
  const { me, fill } = await startLaptop({ who: args.find((arg) => arg.includes('@')), keepIn: join(root, '.wrangler/laptop') });
  if (args.includes('--fresh')) await fill();
  console.log(`http://localhost:${PORT}/admin   signed in as ${me}`);
}
