/**
 * The pipeline's stages (`zixip.contactStages`): every workspace starts with `new`, `contacted`,
 * `qualified`, `won` and `lost`, and may rename, reorder, add and archive them. A contact's
 * `stage` is a stage `key`. Reading needs `lead:read`; changing needs `crm:manage`.
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { ContactStage } from './contacts.ts';

export type ContactStageKind = 'open' | 'won' | 'lost';

export interface ContactStageInfo {
  key: ContactStage;
  /** '' on a built-in stage the workspace didn't rename (show your own name for `key`). */
  label: string;
  kind: ContactStageKind;
  position: number;
  builtIn: boolean;
  archived: boolean;
}

/** `zixip.contactStages`. */
export class ContactStages extends APIResource {
  /** Active stages in board order; `archived: true` adds archived ones at the end. */
  async list(
    params: { archived?: boolean } = {},
    options?: RequestOptions,
  ): Promise<{ stages: ContactStageInfo[]; canManage: boolean }> {
    return this.getJson<{ stages: ContactStageInfo[]; canManage: boolean }>(
      '/contact-stages',
      params.archived ? { archived: '1' } : undefined,
      options,
    );
  }

  /**
   * Adds a stage (its key is made from the label), at the end or before another stage.
   * @example await zixip.contactStages.create({ label: 'Proposal sent', before: 'won' });
   */
  async create(
    input: { label: string; kind?: ContactStageKind; before?: ContactStage },
    options?: RequestOptions,
  ): Promise<{ key: string }> {
    const res = await this.send<{ stage: { key: string } }>(
      'POST',
      '/contact-stages',
      { body: input },
      options,
    );
    return res.stage;
  }

  /** Renames a stage ('' puts a built-in one back to its own name) or changes its kind. */
  async update(
    key: ContactStage,
    input: { label?: string; kind?: ContactStageKind },
    options?: RequestOptions,
  ): Promise<{ key: string; label: string; kind: ContactStageKind }> {
    const res = await this.send<{ stage: { key: string; label: string; kind: ContactStageKind } }>(
      'PATCH',
      path`/contact-stages/${key}`,
      { body: input },
      options,
    );
    return res.stage;
  }

  /** Puts every active stage in this order. */
  async reorder(keys: ContactStage[], options?: RequestOptions): Promise<{ keys: string[] }> {
    const res = await this.send<{ stages: { keys: string[] } }>(
      'PUT',
      '/contact-stages/order',
      { body: { keys } },
      options,
    );
    return res.stages;
  }

  /** Archives a stage; its contacts move to `moveTo` (required when it has any). */
  async archive(
    key: ContactStage,
    params: { moveTo?: ContactStage } = {},
    options?: RequestOptions,
  ): Promise<{ key: string; archived: true; moved: number }> {
    const res = await this.send<{ stage: { key: string; archived: true; moved: number } }>(
      'POST',
      path`/contact-stages/${key}/archive`,
      { body: params },
      options,
    );
    return res.stage;
  }

  async restore(
    key: ContactStage,
    options?: RequestOptions,
  ): Promise<{ key: string; archived: false }> {
    const res = await this.send<{ stage: { key: string; archived: false } }>(
      'POST',
      path`/contact-stages/${key}/restore`,
      {},
      options,
    );
    return res.stage;
  }
}
