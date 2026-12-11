import { PagePromise } from './pagination.js';
export class APIResource {
    core;
    constructor(core) {
        this.core = core;
    }
    /** A request to `/orgs/{orgId}{spec.path}`. */
    async orgRequest(spec, options) {
        const orgId = await this.core.orgId(options);
        return this.core.http.request({ ...spec, path: `/orgs/${encodeURIComponent(orgId)}${spec.path}` }, options);
    }
    send(method, path, init = {}, options) {
        return this.orgRequest({ method, path, ...init }, options);
    }
    getJson(path, query, options) {
        return this.send('GET', path, { query }, options);
    }
    /** Builds a {@link PagePromise} from a function that fetches the page at a cursor. */
    paginate(fetchPage) {
        return new PagePromise(fetchPage);
    }
}
//# sourceMappingURL=resource.js.map