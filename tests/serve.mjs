// Serves docs/ under /paisa-guide/, as GitHub Pages does, so that scope and path mistakes show.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../docs/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' };

createServer(async (request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  // Something else published on the same address, outside the guide.
  if (path === '/other/') return response.writeHead(200, { 'Content-Type': types['.html'] }).end('<!doctype html><title>Other site</title>other');
  const name = path.startsWith('/paisa-guide/') ? normalize(path.slice('/paisa-guide/'.length) || 'index.html') : null;
  try {
    if (name === null || name.startsWith('..')) throw new Error('outside');
    const body = await readFile(join(root, name === '.' ? 'index.html' : name));
    response.writeHead(200, { 'Content-Type': types[extname(name)] ?? types['.html'] }).end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(4173);
