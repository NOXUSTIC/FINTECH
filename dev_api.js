// Local stand-in for Vercel's serverless runtime: serves api/*.js on http://localhost:3001
// so `npm run dev` in web/ (which proxies /api here) works without the Vercel CLI.
//   LLM_URL=http://localhost:8000/v1 node dev_api.js
// Reads .env in the repo root if present. No dependencies.
const http = require('http');
const fs = require('fs');
const path = require('path');

const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}

const PORT = Number(process.env.API_PORT) || 3001;

http
  .createServer((req, res) => {
    const name = (req.url || '').split('?')[0].replace(/^\/api\//, '').replace(/[^a-z0-9_-]/gi, '');
    const file = path.join(__dirname, 'api', name + '.js');
    if (!name || !fs.existsSync(file)) {
      res.writeHead(404, { 'content-type': 'application/json' });
      return res.end('{"error":"not found"}');
    }
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      try {
        req.body = raw ? JSON.parse(raw) : {};
      } catch {
        req.body = {};
      }
      res.status = (c) => ((res.statusCode = c), res);
      res.json = (o) => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(o));
      };
      try {
        await require(file)(req, res);
      } catch (e) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: String(e && e.message) }));
      }
    });
  })
  .listen(PORT, () => console.log(`api on http://localhost:${PORT}/api  (LLM_URL=${process.env.LLM_URL || 'unset'})`));
