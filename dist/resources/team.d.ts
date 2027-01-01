/**
 * The workspace's team. Anyone with `link:read` (API keys included) can read who's on it;
 * invitations, roles and the invite link need `member:manage` (a signed-in owner or admin), and
 * `leave` is for a signed-in member.
 */
import { type RequestOptions } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';
/** Sales members work with customers. Workers only see assigned records and private tools. */
export type MemberRole = 'owner' | 'admin' | 'editor' | 'viewer' | 'sales' | 'worker';
export type InviteRole = 'admin' | 'editor' | 'viewer' | 'sales' | 'worker';
export interface TeamMember {
    userId: string;
    name: string | null;
    email: string;
    role: MemberRole;
    joinedAt: IsoDateTime;
}
export interface TeamInvite {
    id: string;
    email: string;
    role: InviteRole;
    invitedBy: string | null;
    expiresAt: IsoDateTime;
    expired: boolean;
    createdAt: IsoDateTime;
}
export interface TeamInviteLink {
    id: string;
    role: 'editor' | 'viewer';
    createdBy: string | null;
    expiresAt: IsoDateTime;
    expired: boolean;
    uses: number;
    createdAt: IsoDateTime;
}
export interface Team {
    members: TeamMember[];
    /** Pending invitations (empty unless the caller can manage the team). */
    invites: TeamInvite[];
    inviteLink: TeamInviteLink | null;
    seats: {
        used: number;
        max: number;
    };
    canManage: boolean;
    isOwner: boolean;
    /** The caller's user id; null for an API key. */
    me: string | null;
}
export interface InviteResult {
    invite: {
        id: string;
        email: string;
        role: InviteRole;
    };
    /** The invitation's address, to share by hand when it wasn't emailed. */
    url: string;
    emailed: boolean;
}
/** `zixip.team.invites`. */
export declare class TeamInvites extends APIResource {
    /**
     * Invites someone by email (`notify: false` skips the email; share `url` yourself).
     * @example await zixip.team.invites.create({ email: 'ana@example.com', role: 'editor' });
     */
    create(input: {
        email: string;
        role: InviteRole;
        message?: string;
        notify?: boolean;
    }, options?: RequestOptions): Promise<InviteResult & {
        notified: boolean;
    }>;
    /** Sends the invitation again with a fresh link. */
    resend(inviteId: string, options?: RequestOptions): Promise<InviteResult>;
    /** Withdraws an invitation. */
    revoke(inviteId: string, options?: RequestOptions): Promise<{
        id: string;
        revoked: true;
    }>;
}
/** `zixip.team.members`. */
export declare class TeamMembers extends APIResource {
    /** Changes a member's role (owners only make admins and owners). */
    setRole(userId: string, role: MemberRole, options?: RequestOptions): Promise<{
        userId: string;
        role: MemberRole;
        changed: boolean;
    }>;
    /** Removes a member from the workspace. */
    remove(userId: string, options?: RequestOptions): Promise<{
        userId: string;
        removed: true;
    }>;
}
/** `zixip.team.inviteLink`: one shareable link anyone with a verified email can join through. */
export declare class TeamInviteLinks extends APIResource {
    /** Creates (or replaces) the invite link for a role. */
    create(role: 'editor' | 'viewer', options?: RequestOptions): Promise<{
        link: {
            id: string;
            role: 'editor' | 'viewer';
            expiresAt: IsoDateTime;
        };
        url: string;
    }>;
    /** Turns the invite link off. */
    revoke(options?: RequestOptions): Promise<{
        id: string;
        revoked: true;
    }>;
}
/** `zixip.team`. */
export declare class TeamResource extends APIResource {
    readonly invites: TeamInvites;
    readonly members: TeamMembers;
    readonly inviteLink: TeamInviteLinks;
    /** Members, pending invitations, the invite link and seats. */
    get(options?: RequestOptions): Promise<Team>;
    /** Leaves the workspace (signed-in members; the last owner can't). */
    leave(options?: RequestOptions): Promise<{
        left: true;
    }>;
}
