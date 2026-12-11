/**
 * Paginated lists. A list method returns a {@link PagePromise}:
 *
 * - `await` it for the first page: `{ data, nextCursor, hasMore, ...extras }`.
 * - `for await` over it for every item across every page (requests are made as you go).
 * - `.toArray({ limit })` to collect items, `.pages()` to walk page by page.
 *
 * Nothing is requested until you await or iterate it.
 */
export class PagePromise {
    #fetchPage;
    #first;
    constructor(fetchPage) {
        this.#fetchPage = fetchPage;
    }
    /** The first page, requested once however many times it's awaited or iterated. */
    firstPage() {
        this.#first ??= this.#fetchPage(undefined);
        return this.#first;
    }
    // oxlint-disable-next-line unicorn/no-thenable -- awaiting a list gives its first page, by design
    then(onFulfilled, onRejected) {
        return this.firstPage().then(onFulfilled, onRejected);
    }
    catch(onRejected) {
        return this.firstPage().catch(onRejected);
    }
    finally(onFinally) {
        return this.firstPage().finally(onFinally);
    }
    /** Every page, starting with the first, following `nextCursor` until the last. */
    async *pages() {
        let page = await this.firstPage();
        for (;;) {
            yield page;
            if (!page.hasMore || page.nextCursor === null)
                return;
            page = await this.#fetchPage(page.nextCursor);
        }
    }
    /** Every item of every page. Break out of the loop to stop fetching. */
    async *[Symbol.asyncIterator]() {
        for await (const page of this.pages())
            yield* page.data;
    }
    /**
     * Collects items across pages into an array, stopping at `limit` (default: everything).
     * @example const recent = await zixip.contacts.list({ sort: 'created' }).toArray({ limit: 200 });
     */
    async toArray(options = {}) {
        const limit = options.limit ?? Number.POSITIVE_INFINITY;
        const out = [];
        if (limit <= 0)
            return out;
        for await (const item of this) {
            out.push(item);
            if (out.length >= limit)
                break;
        }
        return out;
    }
}
//# sourceMappingURL=pagination.js.map