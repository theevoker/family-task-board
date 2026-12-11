const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { timingSafeEqual, createHash } = require('node:crypto');

const { openStore, snapshot, change, completions } = require('./task-state');

const port = Number(process.env.PORT || 3000);
const directory = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const database = path.join(directory, 'tasks.json');
const hosts = new Map([
  ['parents.gamebywacht.site', 'parents'],
  ['amazontv.gamebywacht.site', 'tv'],
]);
const views = {
  parents: process.env.PARENTS_PASSWORD,
  tv: process.env.TV_PASSWORD,
};

fs.mkdirSync(directory, { recursive: true });
const saved = fs.existsSync(database) ? JSON.parse(fs.readFileSync(database, 'utf8')) : [];
const needsMigration = !saved.completionFeed;
let store = openStore(saved);
if (needsMigration) save(store);

const assets = new Map([
  ['/app.js', ['application/javascript', fs.readFileSync(path.join(__dirname, 'public/app.js'))]],
  ['/style.css', ['text/css', fs.readFileSync(path.join(__dirname, 'public/style.css'))]],
]);
const tvAssets = new Map([
  ['/alarm.wav', ['audio/wav', fs.readFileSync(path.join(__dirname, 'public/alarm.wav'))]],
  ['/manifest.webmanifest', ['application/manifest+json', fs.readFileSync(path.join(__dirname, 'public/manifest.webmanifest'))]],
  ['/sw.js', ['application/javascript', fs.readFileSync(path.join(__dirname, 'public/sw.js'))]],
  ['/offline.html', ['text/html', fs.readFileSync(path.join(__dirname, 'public/offline.html'))]],
  ['/icon-192.png', ['image/png', fs.readFileSync(path.join(__dirname, 'public/icon-192.png'))]],
  ['/icon-512.png', ['image/png', fs.readFileSync(path.join(__dirname, 'public/icon-512.png'))]],
]);
const page = fs.readFileSync(path.join(__dirname, 'public/index.html'), 'utf8');

function send(res, status, type, body) {
  res.writeHead(status, {
    'Content-Type': (type.startsWith('image/') || type.startsWith('audio/')) ? type : type + '; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  });
  res.end(body);
}

function json(res, status, body) {
  send(res, status, 'application/json', JSON.stringify(body));
}

function digest(value) {
  return createHash('sha256').update(value).digest();
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw new Error('Request too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function save(next) {
  const temporary = database + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
  fs.renameSync(temporary, database);
  store = next;
}

async function handle(req, res) {
  const host = (req.headers.host || '').toLowerCase().split(':')[0];
  const url = new URL(req.url, 'http://localhost');
  const local = ['localhost', '127.0.0.1'].includes(host);
  const view = hosts.get(host) || (local && (url.pathname.startsWith('/tv') ? 'tv' : 'parents'));
  if (!view) return json(res, 404, { error: 'כתובת לא מוכרת' });
  const route = local ? url.pathname.replace(/^\/(tv|parents)(?=\/|$)/, '') || '/' : url.pathname;
  const password = views[view];
  if (password) {
    const authorization = req.headers.authorization || '';
    const credentials = Buffer.from(authorization.replace(/^Basic /i, ''), 'base64').toString();
    if (!/^Basic /i.test(authorization) || !timingSafeEqual(digest(credentials), digest(view + ':' + password))) {
      res.setHeader('WWW-Authenticate', 'Basic realm="Family tasks ' + view + '", charset="UTF-8"');
      return json(res, 401, { error: 'נדרשת התחברות' });
    }
  }

  if (req.method === 'GET') {
    if (local && url.pathname === '/tv') {
      res.writeHead(308, { Location: '/tv/' });
      return res.end();
    }
    if (view === 'tv' && tvAssets.has(route)) return send(res, 200, ...tvAssets.get(route));
    if (route === '/') {
      return send(res, 200, 'text/html', page.replaceAll('__VIEW__', view)
        .replaceAll('__API__', local ? '/' + view + '/api' : '/api')
                .replaceAll('__ASSETS__', local ? '/' + view : '')
        .replace('__PWA__', view === 'tv'
          ? '<meta name="theme-color" content="#0c1223"><link rel="manifest" href="manifest.webmanifest">'
          : ''));
    }
    if (route === '/api/completions' && view === 'parents') {
      const cursor = Number(url.searchParams.get('after') ?? -1);
      return json(res, 200, completions(store, cursor, url.searchParams.get('feed')));
    }
    if (route === '/api') return json(res, 200, snapshot(store, view));
    if (assets.has(route)) return send(res, 200, ...assets.get(route));
  }

  if (req.method !== 'POST' || route !== '/api') return json(res, 404, { error: 'העמוד לא נמצא' });
  if ((req.headers['content-type'] || '').split(';')[0] !== 'application/json') {
    return json(res, 415, { error: 'בקשה לא תקינה' });
  }

  let body;
  try {
    body = await readJson(req);
  } catch {
    return json(res, 400, { error: 'בקשה לא תקינה' });
  }
  if (!body || typeof body !== 'object') return json(res, 400, { error: 'בקשה לא תקינה' });

  const next = structuredClone(store);
  const error = change(next, view, body);
  if (error) return json(res, error[0], { error: error[1] });
  save(next);
  return json(res, 200, snapshot(store, view));
}

http.createServer((req, res) => {
  handle(req, res).catch(error => {
    console.error(error);
    if (!res.headersSent) json(res, 500, { error: 'אירעה שגיאה בשמירה או בטעינה' });
    else res.end();
  });
}).listen(port, process.env.HOST || '0.0.0.0', () => console.log('Task board listening on port ' + port));
