import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { isAllowedOrigin, startHttpServer, type HttpHandle } from './httpServer.js';
import { DEFAULT_HTTP_PORT, parseHttpArgs } from './options.js';

describe('parseHttpArgs', () => {
  it('defaults to loopback', () => {
    expect(parseHttpArgs(['--http'])).toEqual({ host: '127.0.0.1', port: DEFAULT_HTTP_PORT });
  });

  it('accepts a host and port', () => {
    expect(parseHttpArgs(['--http', '--host', '0.0.0.0', '--port=9000'])).toEqual({
      host: '0.0.0.0',
      port: 9000,
    });
  });

  it.each([['--host='], ['--prot', '9000']])(
    'rejects %s %s',
    (...args) => {
      expect(() => parseHttpArgs(['--http', ...args])).toThrow();
    }
  );
});

describe('isAllowedOrigin', () => {
  it.each([undefined, 'http://localhost:6274', 'http://127.0.0.1', 'http://[::1]:3000'])(
    'allows %s',
    (origin) => expect(isAllowedOrigin(origin)).toBe(true)
  );

  it.each(['https://evil.example', 'http://localhost.evil.example', 'null', ''])(
    'rejects "%s"',
    (origin) => expect(isAllowedOrigin(origin)).toBe(false)
  );
});

describe('startHttpServer', () => {
  let handle: HttpHandle;
  beforeEach(async () => {
    handle = await startHttpServer({ host: '127.0.0.1', port: 0 });
  });
  afterEach(() => handle.close());

  const connect = async (): Promise<Client> => {
    const client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(handle.url)));
    return client;
  };

  it('serves tools and resources to concurrent clients', async () => {
    const clients = await Promise.all([connect(), connect()]);
    for (const client of clients) {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toContain('query_omnifocus');
      const { resources } = await client.listResources();
      expect(resources.map((r) => r.uri)).toContain('omnifocus://inbox');
    }
    await Promise.all(clients.map((c) => c.close()));
  });

  it('rejects a cross-site origin', async () => {
    const res = await fetch(handle.url, {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
  });

  it('answers 405 for GET and 404 for other paths', async () => {
    const get = await fetch(handle.url);
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('POST');
    expect((await fetch(new URL('/', handle.url), { method: 'POST' })).status).toBe(404);
  });
});
