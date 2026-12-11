/**
 * The workspace's team. Anyone with `link:read` (API keys included) can read who's on it;
 * invitations, roles and the invite link need `member:manage` (a signed-in owner or admin), and
 * `leave` is for a signed-in member.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.team.invites`. */
export class TeamInvites extends APIResource {
    /**
     * Invites someone by email (`notify: false` skips the email; share `url` yourself).
     * @example await zixip.team.invites.create({ email: 'ana@example.com', role: 'editor' });
     */
    create(input, options) {
        return this.send('POST', '/team/invites', { body: input }, options);
    }
    /** Sends the invitation again with a fresh link. */
    resend(inviteId, options) {
        return this.send('POST', path `/team/invites/${inviteId}/resend`, {}, options);
    }
    /** Withdraws an invitation. */
    revoke(inviteId, options) {
        return this.send('DELETE', path `/team/invites/${inviteId}`, {}, options);
    }
}
/** `zixip.team.members`. */
export class TeamMembers extends APIResource {
    /** Changes a member's role (owners only make admins and owners). */
    async setRole(userId, role, options) {
        const res = await this.send('PUT', path `/team/members/${userId}`, { body: { role } }, options);
        return res.member;
    }
    /** Removes a member from the workspace. */
    remove(userId, options) {
        return this.send('DELETE', path `/team/members/${userId}`, {}, options);
    }
}
/** `zixip.team.inviteLink`: one shareable link anyone with a verified email can join through. */
export class TeamInviteLinks extends APIResource {
    /** Creates (or replaces) the invite link for a role. */
    create(role, options) {
        return this.send('POST', '/team/invite-link', { body: { role } }, options);
    }
    /** Turns the invite link off. */
    revoke(options) {
        return this.send('DELETE', '/team/invite-link', {}, options);
    }
}
/** `zixip.team`. */
export class TeamResource extends APIResource {
    invites = new TeamInvites(this.core);
    members = new TeamMembers(this.core);
    inviteLink = new TeamInviteLinks(this.core);
    /** Members, pending invitations, the invite link and seats. */
    get(options) {
        return this.getJson('/team', undefined, options);
    }
    /** Leaves the workspace (signed-in members; the last owner can't). */
    leave(options) {
        return this.send('POST', '/team/leave', {}, options);
    }
}
//# sourceMappingURL=team.js.map