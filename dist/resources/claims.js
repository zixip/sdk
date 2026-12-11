import { APIResource } from '../resource.js';
/** `zixip.claims`. Signed-in session only. */
export class Claims extends APIResource {
    /** Claims one tag with the code printed on its card. A wrong code resolves, it doesn't throw. */
    device(input, options) {
        return this.send('POST', '/claims/device', { body: input }, options);
    }
    /** Claims the tags of a reseller's invitation (its token). */
    invite(token, options) {
        return this.send('POST', '/claims/invite', { body: { token } }, options);
    }
}
//# sourceMappingURL=claims.js.map