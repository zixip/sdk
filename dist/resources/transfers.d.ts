/**
 * Sending NFC tags to another Zixip workspace by email. Needs `entry_point:transfer` (and
 * `entry_point:claim` to accept): signed-in owners and admins, not API keys.
 */
import { type RequestOptions } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';
export interface OutgoingTransfer {
    id: string;
    email: string;
    /** Printed codes of the tags on their way. */
    codes: string[];
    createdAt: IsoDateTime;
    expiresAt: IsoDateTime;
}
/** `zixip.transfers`. Signed-in session only. */
export declare class Transfers extends APIResource {
    /** Transfers still waiting to be accepted, oldest first. */
    list(options?: RequestOptions): Promise<OutgoingTransfer[]>;
    /** Sends tags (entry point ids, up to 500) to an email; it gets a link to accept them. */
    create(input: {
        entryPointIds: string[];
        email: string;
    }, options?: RequestOptions): Promise<{
        id: string;
        tags: number;
        url: string;
        emailed: boolean;
    }>;
    /** Takes a pending transfer back. */
    cancel(transferId: string, options?: RequestOptions): Promise<{
        cancelled: true;
    }>;
    /** Brings the tags of a transfer (its token, from the link) into this workspace. */
    accept(token: string, options?: RequestOptions): Promise<{
        received: number;
        linkIds: string[];
    }>;
}
