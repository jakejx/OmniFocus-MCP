import { parseArgs } from 'util';

export const DEFAULT_HTTP_HOST = '127.0.0.1';
export const DEFAULT_HTTP_PORT = 8765;

export interface HttpOptions {
  host: string;
  port: number;
}

/** Parse `--http [--host <host>] [--port <port>]`. Throws on anything else. */
export function parseHttpArgs(argv: string[]): HttpOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      http: { type: 'boolean' },
      host: { type: 'string', default: DEFAULT_HTTP_HOST },
      port: { type: 'string', default: String(DEFAULT_HTTP_PORT) },
    },
  });

  // An empty host would make Node listen on every interface, so `--host "$UNSET"`
  // must not get that far.
  if (!values.host) throw new Error('--host must not be empty');

  return { host: values.host, port: Number(values.port) };
}
