import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHouseServer, type HouseServerOptions } from '../server/app.js';

async function withHttpServer(server: http.Server, run: (url: string) => Promise<void>): Promise<void> {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

function withServer(options: HouseServerOptions, run: (url: string) => Promise<void>): Promise<void> {
  return withHttpServer(createHouseServer(options), run);
}

test('the internal game entry preserves admin redirects, origin, cookies and form bodies', async () => {
  const upstream = http.createServer(async (req, res) => {
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req.setEncoding('utf8')) body += chunk;
      res.writeHead(303, { Location: '/admin/', 'Set-Cookie': ['one=1; Path=/admin', 'two=2; Path=/'] });
      res.end(JSON.stringify({ host: req.headers.host, origin: req.headers.origin, body, path: req.url, cookie: req.headers.cookie }));
      return;
    }
    res.end(req.url);
  });
  await withHttpServer(upstream, async admin => {
    await withServer({ internalAdmin: new URL(admin) }, async url => {
      const redirect = await fetch(url + '/admin', { redirect: 'manual' });
      assert.equal(redirect.status, 308);
      assert.equal(redirect.headers.get('location'), '/admin/');
      for (const route of ['/admin/login', '/api/content?locale=en', '/api/player-entry']) {
        assert.equal(await (await fetch(url + route)).text(), route);
      }
      const login = await fetch(url + '/admin/login', {
        method: 'POST', redirect: 'manual', body: new URLSearchParams({ name: 'admin' }),
        headers: { Origin: url, Cookie: 'existing=session' },
      });
      assert.equal(login.status, 303);
      assert.equal(login.headers.get('location'), '/admin/');
      assert.deepEqual(login.headers.getSetCookie(), ['one=1; Path=/admin', 'two=2; Path=/']);
      assert.deepEqual(await login.json(), { host: new URL(url).host, origin: url, body: 'name=admin', path: '/admin/login', cookie: 'existing=session' });
      assert.equal((await fetch(url + '/api/player-entry', { method: 'POST', body: 'x'.repeat(32769) })).status, 413);
      assert.equal((await fetch(url + '/api/content-other')).status, 404);
    });
  });
});

test('an unavailable internal admin leaves the game health route available', async () => {
  let unavailable!: URL;
  await withHttpServer(http.createServer(), async url => { unavailable = new URL(url); });
  await withServer({ internalAdmin: unavailable }, async url => {
    assert.equal((await fetch(url + '/api/content')).status, 502);
    assert.equal((await fetch(url + '/api/health')).status, 200);
  });
});

const payload = {
  requestId: 'migration-check-1',
  state: { resident: 'a traveller', stores: { wood: 20 } },
  questions: {
    reaction: {
      type: 'choice',
      instructions: 'Choose a response.',
      criteria: { assist: 'Help', exchange: 'Trade', obstruct: 'Decline' },
    },
  },
};
const key = 'test-key-never-real';
const decision = (url: string, headers: Record<string, string> = {}) => fetch(url + '/api/decision', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-smartbrain-key': key, ...headers },
  body: JSON.stringify(payload),
});

test('API-only health works with no Key; static and unknown API routes stay unavailable', async () => {
  await withServer({ apiOnly: true }, async url => {
    const response = await fetch(url + '/api/health');
    assert.deepEqual(await response.json(), { ok: true, model: 'typesafe/jev-latest', keyStorage: 'none' });
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal((await fetch(url + '/')).status, 404);
    assert.equal((await fetch(url + '/api/unknown')).status, 404);
    assert.equal((await fetch(url + '/api/content')).status, 404);
  });
});

test('Jev delegates only to fixed 360 endpoint/model and never returns the Key', async () => {
  let calls = 0;
  const fetchImpl: typeof globalThis.fetch = async (input, init) => {
    calls++;
    assert.equal(input, 'https://api.360.cn/v1/systemone');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + key);
    const upstream = JSON.parse(String(init?.body));
    assert.equal(upstream.model, 'typesafe/jev-latest');
    assert.deepEqual(upstream.state, payload.state);
    assert.ok(init?.signal);
    return Response.json({
      answers: { reaction: { type: 'choice', choice: 'exchange', confidence: 1.8, probabilities: { assist: 0.2, exchange: 0.8, obstruct: -1 } } },
      model: 'jev-test', usage: { input_tokens: 100, output_tokens: 2 },
    });
  };
  await withServer({ apiOnly: true, fetchImpl }, async url => {
    const response = await decision(url, { Origin: url });
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.ok(!text.includes(key));
    const result = JSON.parse(text);
    assert.equal(result.requestId, payload.requestId);
    assert.equal(result.reaction, 'exchange');
    assert.equal(result.confidence, 1);
    assert.equal(result.probabilities.obstruct, 0);
    assert.equal(calls, 1);
  });
});

test('missing Key, foreign Origin, invalid payload and method never contact Jev', async () => {
  const fetchImpl: typeof globalThis.fetch = async () => { throw Error('Must not call upstream'); };
  await withServer({ apiOnly: true, fetchImpl }, async url => {
    assert.equal((await decision(url, { 'x-smartbrain-key': '' })).status, 401);
    assert.equal((await decision(url, { Origin: 'https://elsewhere.invalid' })).status, 403);
    assert.equal((await fetch(url + '/api/decision')).status, 405);
    assert.equal((await fetch(url + '/api/decision', {
      method: 'POST', headers: { 'x-smartbrain-key': key }, body: '{}',
    })).status, 400);
  });
});

test('upstream errors and malformed choices preserve original fallback error responses', async () => {
  for (const upstreamStatus of [401, 403, 429, 500]) {
    await withServer({ apiOnly: true, fetchImpl: async () => new Response('', { status: upstreamStatus }) }, async url => {
      const response = await decision(url);
      assert.equal(response.status, upstreamStatus === 500 ? 502 : upstreamStatus);
      assert.equal(typeof (await response.json()).error, 'string');
    });
  }
  await withServer({ apiOnly: true, fetchImpl: async () => Response.json({ answers: { reaction: { type: 'choice', choice: 'invented' } } }) }, async url => {
    assert.equal((await decision(url)).status, 502);
  });
  await withServer({ apiOnly: true, fetchImpl: async () => { throw new DOMException('Timed out', 'TimeoutError'); } }, async url => {
    assert.equal((await decision(url)).status, 504);
  });
});

test('per-Key limit remains active across requests', async () => {
  let calls = 0;
  await withServer({ apiOnly: true, rateLimit: 1, fetchImpl: async () => {
    calls++;
    return Response.json({ answers: { reaction: { type: 'choice', choice: 'assist' } } });
  } }, async url => {
    assert.equal((await decision(url)).status, 200);
    const limited = await decision(url);
    assert.equal(limited.status, 429);
    assert.equal(calls, 1);
  });
});

test('production serves HTML, unicode textures, HEAD and navigation while missing assets stay 404', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'house-server-'));
  try {
    await mkdir(path.join(root, 'survival', 'assets'), { recursive: true });
    await writeFile(path.join(root, 'index.html'), '<!doctype html><div id="app">Vue game</div>');
    await writeFile(path.join(root, 'survival', 'assets', '街区.png'), Buffer.from([137, 80, 78, 71]));
    await withServer({ staticRoot: root }, async url => {
      const home = await fetch(url + '/');
      assert.equal(home.status, 200);
      assert.match(await home.text(), /Vue game/);
      assert.match(home.headers.get('Content-Type')!, /text\/html/);
      assert.equal(home.headers.get('Cache-Control'), 'no-store');
      const image = await fetch(url + '/survival/assets/' + encodeURIComponent('街区.png'));
      assert.equal(image.status, 200);
      assert.equal(image.headers.get('Content-Type'), 'image/png');
      assert.deepEqual([...new Uint8Array(await image.arrayBuffer())], [137, 80, 78, 71]);
      const head = await fetch(url + '/survival/assets/' + encodeURIComponent('街区.png'), { method: 'HEAD' });
      assert.equal(head.status, 200);
      assert.equal(head.headers.get('Content-Length'), '4');
      assert.equal(await head.text(), '');
      const navigation = await fetch(url + '/session/review', { headers: { Accept: 'text/html' } });
      assert.equal(navigation.status, 200);
      assert.match(await navigation.text(), /Vue game/);
      assert.equal((await fetch(url + '/missing.png', { headers: { Accept: 'text/html' } })).status, 404);
      assert.equal((await fetch(url + '/missing.js')).status, 404);
      assert.equal((await fetch(url + '/api/no-such-route', { headers: { Accept: 'text/html' } })).status, 404);
      assert.equal((await fetch(url + '/', { method: 'POST' })).status, 405);
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('public images revalidate by ETag and only hashed bundles receive immutable caching', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'house-cache-'));
  const imagePath = path.join(root, 'assets', 'scene.webp');
  try {
    await mkdir(path.dirname(imagePath));
    await writeFile(imagePath, 'image v1');
    await writeFile(path.join(root, 'assets', 'index-B2Yp7t_h.js'), 'export {}');
    await writeFile(path.join(root, 'assets', 'preview.js'), 'export {}');
    await withServer({ staticRoot: root }, async url => {
      const imageUrl = url + '/assets/scene.webp';
      const image = await fetch(imageUrl);
      assert.equal(image.headers.get('Content-Type'), 'image/webp');
      assert.equal(image.headers.get('Cache-Control'), 'public, max-age=300');
      const etag = image.headers.get('ETag');
      assert.ok(etag);
      assert.equal(await image.text(), 'image v1');

      const cached = await fetch(imageUrl, { headers: { 'If-None-Match': `"other", ${etag.slice(2)}` } });
      assert.equal(cached.status, 304);
      assert.equal(cached.headers.get('Cache-Control'), 'public, max-age=300');
      assert.equal(cached.headers.get('ETag'), etag);
      assert.equal(await cached.text(), '');
      assert.equal((await fetch(imageUrl, { method: 'HEAD', headers: { 'If-None-Match': '*' } })).status, 304);
      const other = await fetch(imageUrl, { headers: { 'If-None-Match': '"a,*,b"' } });
      assert.equal(other.status, 200);
      assert.equal(await other.text(), 'image v1');

      await writeFile(imagePath, 'updated image');
      const updated = await fetch(imageUrl, { headers: { 'If-None-Match': etag } });
      assert.equal(updated.status, 200);
      assert.notEqual(updated.headers.get('ETag'), etag);
      assert.equal(await updated.text(), 'updated image');

      const bundle = await fetch(url + '/assets/index-B2Yp7t_h.js', { method: 'HEAD' });
      assert.equal(bundle.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
      const fixedScript = await fetch(url + '/assets/preview.js', { method: 'HEAD' });
      assert.equal(fixedScript.headers.get('Cache-Control'), 'no-store');
      const missing = await fetch(url + '/assets/missing.webp', { headers: { 'If-None-Match': '*' } });
      assert.equal(missing.status, 404);
      assert.equal(missing.headers.get('Cache-Control'), 'no-store');
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('encoded traversal, Windows paths and malformed URLs are rejected before resolving assets', async () => {
  await withServer({ staticRoot: tmpdir() }, async url => {
    async function rawRequest(requestPath: string): Promise<number> {
      return new Promise((resolve, reject) => {
        const req = http.request(url, { path: requestPath }, res => {
          res.resume();
          res.on('end', () => resolve(res.statusCode!));
        });
        req.on('error', reject);
        req.end();
      });
    }
    for (const requestPath of ['/%2e%2e/private', '/..%5cprivate', '/C%3a/Windows', '/%00secret']) {
      assert.equal(await rawRequest(requestPath), 403, requestPath);
    }
    assert.equal(await rawRequest('/%E0%A4%A'), 400);
  });
});
