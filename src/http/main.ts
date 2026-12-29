import { startHttpServer } from './httpServer.js';
import { parseHttpArgs } from './options.js';

const { url } = await startHttpServer(parseHttpArgs(process.argv.slice(2)));
console.error(`[omnifocus-mcp] HTTP server listening on ${url} (pid ${process.pid})`);
