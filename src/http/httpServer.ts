import { once } from 'events';
import { createServer, type IncomingMessage, type ServerResponse } from 'http';
import type { AddressInfo } from 'net';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createOmniFocusServer } from '../buildServer.js';
import type { HttpOptions } from './options.js';

const MCP_PATH = '/mcp';

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether to serve a request carrying this `Origin` header.
 *
 * There is no authentication, so without this check any web page the user visits
 * could reach the server through DNS rebinding and edit their OmniFocus data.
 * Browsers always send `Origin` on a POST and pages cannot forge it. Native MCP
 * clients do not send it, so they are unaffected.
 */
export function isAllowedOrigin(origin: string | undefined): boolean {
  if (origin === undefined) return true;
  try {
    return LOOPBACK_HOSTNAMES.has(new URL(origin).hostname);
  } catch {
    return false; // includes the opaque origin, "null"
  }
}

function sendError(res: ServerResponse, status: number, message: string): void {
  res
    .writeHead(status, { 'Content-Type': 'application/json' })
    .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }));
}

/**
 * Handle one HTTP request with its own MCP server and transport.
 *
 * The transport is stateless: the server never pushes to clients, so sessions
 * would only add state to expire and would break clients on every restart. All
 * requests still share the process-global osascript semaphore.
 */
async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!isAllowedOrigin(req.headers.origin)) {
    return sendError(res, 403, 'Forbidden: origin not allowed');
  }
  if (req.url?.split('?')[0] !== MCP_PATH) {
    return sendError(res, 404, `Not found: the MCP endpoint is ${MCP_PATH}`);
  }
  // GET opens a server-push stream and DELETE ends a session. Neither exists here,
  // and 405 is how the spec says to tell clients so.
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendError(res, 405, 'Method not allowed');
  }

  const { server } = createOmniFocusServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res);
}

export interface HttpHandle {
  url: string;
  close: () => Promise<void>;
}

/** Listen for MCP requests. Rejects if the address cannot be bound. */
export async function startHttpServer({ host, port }: HttpOptions): Promise<HttpHandle> {
  const server = createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error(`[omnifocus-mcp] HTTP request failed: ${err}`);
      if (res.headersSent) res.destroy();
      else sendError(res, 500, 'Internal server error');
    });
  });

  server.listen(port, host);
  await once(server, 'listening');

  const { port: boundPort } = server.address() as AddressInfo;
  const urlHost = host.includes(':') ? `[${host}]` : host;

  return {
    url: `http://${urlHost}:${boundPort}${MCP_PATH}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
