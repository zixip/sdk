/**
 * API keys. Managing keys needs `apikey:manage`, which only signed-in owners and admins have:
 * an API key can't list, create or revoke keys. Use these from your own signed-in app.
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime, KeyAccess, Permission } from '../types.ts';

export interface ApiKey {
  id: string;
  name: string;
  /** `zx_live_ab12cd34`: enough to recognise a key, never to use it. */
  prefix: string;
  access: KeyAccess;
  /** Claude can manage the team with it, through MCP only (never the REST API). */
  team: boolean;
  /** The connected OAuth app's name, or null for keys created by a person. */
  app?: string | null;
  /** Websites whose pages may use it; empty for anywhere. */
  allowedOrigins: string[];
  createdBy: string | null;
  lastUsedAt: IsoDateTime | null;
  expiresAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

export interface ApiKeyList {
  keys: ApiKey[];
  /** The plan includes the REST API. */
  api: boolean;
  /** What Claude can do through MCP on this plan. */
  mcp: 'none' | 'read' | 'write';
  /** The signed-in person may give a new key team access (they manage the team). */
  team: boolean;
  /** Most keys a workspace can have. */
  max: number;
}

export interface ApiKeyCreateInput {
  /** Up to 60 characters. */
  name: string;
  access: KeyAccess;
  /** Days until it stops working; null never expires. */
  expiresInDays: 30 | 90 | 365 | null;
  /** Websites (`https://shop.example`) whose pages may use it; empty for anywhere. Up to 10. */
  allowedOrigins?: string[];
  /**
   * A `write` key that also lets Claude invite, change and remove admins, editors and viewers
   * through MCP (never owners; each change is emailed to you). Needs you to manage the team.
   * The REST API never manages the team. Default false.
   */
  team?: boolean;
}

export interface ApiKeyCreated {
  id: string;
  prefix: string;
  /** The secret token. Shown only this once: store it now. */
  token: string;
  scopes: Permission[];
  allowedOrigins: string[];
}

/** `zixip.apiKeys`. Signed-in session only. */
export class ApiKeys extends APIResource {
  /** Live keys, newest first, and what keys can do on this plan. */
  list(options?: RequestOptions): Promise<ApiKeyList> {
    return this.getJson('/api-keys', undefined, options);
  }

  /** Creates a key. The response holds the token: the one time anyone sees it. */
  async create(input: ApiKeyCreateInput, options?: RequestOptions): Promise<ApiKeyCreated> {
    const res = await this.send<{ key: ApiKeyCreated }>(
      'POST',
      '/api-keys',
      { body: input },
      options,
    );
    return res.key;
  }

  /** Renames a key (the token never changes). */
  async rename(
    keyId: string,
    name: string,
    options?: RequestOptions,
  ): Promise<{ id: string; name: string }> {
    const res = await this.send<{ key: { id: string; name: string } }>(
      'PATCH',
      path`/api-keys/${keyId}`,
      { body: { name } },
      options,
    );
    return res.key;
  }

  /** Revokes a key at once. */
  async revoke(keyId: string, options?: RequestOptions): Promise<{ id: string; revoked: true }> {
    const res = await this.send<{ key: { id: string; revoked: true } }>(
      'DELETE',
      path`/api-keys/${keyId}`,
      {},
      options,
    );
    return res.key;
  }
}
