/// <reference types="node" />
/**
 * `zixip login` through the browser (OAuth 2.1, PKCE, a loopback redirect: RFC 8252), the way
 * Claude Code and Cursor sign in. The CLI is identified by its metadata document
 * (`https://zixip.com/oauth/cli.json`) and asks for the REST API as its resource, so the token it
 * gets opens the API (not the MCP server). Access tokens last an hour; the refresh token trades
 * for a new pair before each command that needs one.
 */
import { createHash, randomBytes } from 'node:crypto';
import { type Server, createServer } from 'node:http';
import type { FetchLike } from './http.ts';

/** The CLI's OAuth client: its metadata document, served by zixip.com. */
const CLI_CLIENT_ID = 'https://zixip.com/oauth/cli.json';

export interface SignInTokens {
  access: string;
  refresh: string;
  /** Milliseconds since the epoch when the access token stops working. */
  expiresAt: number;
}

/** A sign-in that didn't finish: said to the person as one line. */
export class SignInError extends Error {}

/** The API's origin (`https://app.zixip.com`) and the resource the CLI asks for (`…/api`). */
function endpoints(baseUrl: string) {
  const api = baseUrl.replace(/\/+$/, '');
  const origin = new URL(api).origin;
  return {
    resource: api,
    authorize: `${origin}/api/oauth/authorize`,
    token: `${origin}/api/oauth/token`,
    revoke: `${origin}/api/oauth/revoke`,
  };
}

async function tokenCall(
  fetch: FetchLike,
  url: string,
  fields: Record<string, string>,
): Promise<SignInTokens> {
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(fields).toString(),
  });
  const body: unknown = await res.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new SignInError('Invalid sign-in response.');
  if (!res.ok) {
    throw new SignInError(
      'error' in body && body.error === 'invalid_grant'
        ? 'Your sign-in ended (it was disconnected or expired). Run zixip login again.'
        : `Zixip refused the sign-in (HTTP ${res.status}).`,
    );
  }
  const seconds = 'expires_in' in body ? body.expires_in : 3600;
  if (
    !('access_token' in body) ||
    typeof body.access_token !== 'string' ||
    !body.access_token ||
    !('refresh_token' in body) ||
    typeof body.refresh_token !== 'string' ||
    !body.refresh_token ||
    typeof seconds !== 'number' ||
    !(seconds > 0) ||
    !Number.isFinite(seconds * 1000)
  )
    throw new SignInError('Invalid sign-in response.');
  return {
    access: body.access_token,
    refresh: body.refresh_token,
    expiresAt: Date.now() + seconds * 1000,
  };
}

const DONE_PAGE = (ok: boolean, text: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zixip CLI</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#fafaf9;color:#171717;font:16px/1.5 system-ui,sans-serif"><main style="text-align:center;padding:24px"><p style="font-weight:600;font-size:20px;margin:0">${ok ? 'You’re signed in' : 'Sign-in didn’t finish'}</p><p style="color:#57534e;margin:8px 0 0">${text}</p></main></body></html>`;

export interface BrowserSignInOptions {
  baseUrl: string;
  fetch: FetchLike;
  /** Opens the sign-in page; the CLI also prints it, for a browser on another computer. */
  openUrl: (url: string) => void;
  out: (text: string) => void;
  /** How long to wait for the person (default 5 minutes). */
  timeoutMs?: number;
}

/** Opens Zixip in the browser, waits for Allow on a loopback address, and trades the code. */
export async function browserSignIn(options: BrowserSignInOptions): Promise<SignInTokens> {
  const { resource, authorize, token } = endpoints(options.baseUrl);
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(16).toString('base64url');

  let server: Server | undefined;
  const answer = new Promise<{ code: string; redirect: string }>((resolve, reject) => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== '/callback') {
        res.writeHead(404).end();
        return;
      }
      const page = (status: number, ok: boolean, text: string) =>
        res
          .writeHead(status, { 'content-type': 'text/html; charset=utf-8' })
          .end(DONE_PAGE(ok, text));
      if (url.searchParams.get('state') !== state) {
        page(400, false, 'This page isn’t from the sign-in you started. Run zixip login again.');
        return;
      }
      const error = url.searchParams.get('error');
      if (error) {
        page(200, false, 'You can close this tab.');
        reject(
          new SignInError(
            error === 'access_denied'
              ? 'You declined in the browser, so nothing was connected.'
              : `Zixip refused the sign-in: ${url.searchParams.get('error_description') ?? error}.`,
          ),
        );
        return;
      }
      const code = url.searchParams.get('code');
      if (!code) {
        page(400, false, 'No code came back. Run zixip login again.');
        return;
      }
      page(200, true, 'You can close this tab and go back to your terminal.');
      const address = server?.address();
      const port = address && typeof address !== 'string' ? address.port : 0;
      resolve({ code, redirect: `http://127.0.0.1:${port}/callback` });
    });
    server.on('error', reject);
  });

  try {
    const port = await new Promise<number>((resolve, reject) => {
      server!.listen(0, '127.0.0.1', () => {
        const address = server!.address();
        if (address && typeof address === 'object') resolve(address.port);
        else reject(new SignInError('Couldn’t listen for the sign-in on this computer.'));
      });
    });
    const redirect = `http://127.0.0.1:${port}/callback`;
    const url = `${authorize}?${new URLSearchParams({
      response_type: 'code',
      client_id: CLI_CLIENT_ID,
      redirect_uri: redirect,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      scope: 'mcp:read mcp:write',
      resource,
    }).toString()}`;
    options.out(`Opening Zixip in your browser to sign in. If it doesn't open, go to:\n${url}\n`);
    options.openUrl(url);
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(
        () =>
          reject(
            new SignInError('No answer from the browser in 5 minutes. Run zixip login again.'),
          ),
        options.timeoutMs ?? 5 * 60_000,
      ).unref(),
    );
    const { code } = await Promise.race([answer, timeout]);
    return await tokenCall(options.fetch, token, {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: CLI_CLIENT_ID,
      redirect_uri: redirect,
      resource,
    });
  } finally {
    server?.close();
  }
}

/** A new pair for a refresh token (the old pair stops working). */
export function refreshSignIn(
  baseUrl: string,
  fetch: FetchLike,
  refresh: string,
): Promise<SignInTokens> {
  const { token } = endpoints(baseUrl);
  return tokenCall(fetch, token, {
    grant_type: 'refresh_token',
    refresh_token: refresh,
    client_id: CLI_CLIENT_ID,
  });
}

/** Ends the sign-in on Zixip's side too (RFC 7009); a failure only means it was already gone. */
export async function revokeSignIn(
  baseUrl: string,
  fetch: FetchLike,
  token: string,
): Promise<void> {
  const { revoke } = endpoints(baseUrl);
  await fetch(revoke, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token, client_id: CLI_CLIENT_ID }).toString(),
  }).catch(() => undefined);
}

/** Opens a URL in the default browser, quietly; the URL is printed anyway. */
export async function openInBrowser(url: string): Promise<void> {
  const { spawn } = await import('node:child_process');
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
  try {
    const child = spawn(command, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // No browser here (an SSH session): the printed address still works from another computer.
  }
}
