import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./dist', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};
const port = Number(process.env.PORT ?? 3000);

createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const path = resolve(root, pathname === '/' ? './index.html' : `.${pathname}`);
    const type = types[extname(path)];
    if (!path.startsWith(`${root}${sep}`) || !type) {
      response.writeHead(404).end();
      return;
    }
    const data = await readFile(path);
    response.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch (error) {
    const status = error instanceof URIError || error instanceof TypeError ? 400 : error.code === 'ENOENT' ? 404 : 500;
    response.writeHead(status).end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Excel Workspace: http://127.0.0.1:${port}`);
});
