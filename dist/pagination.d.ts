/**
 * Paginated lists. A list method returns a {@link PagePromise}:
 *
 * - `await` it for the first page: `{ data, nextCursor, hasMore, ...extras }`.
 * - `for await` over it for every item across every page (requests are made as you go).
 * - `.toArray({ limit })` to collect items, `.pages()` to walk page by page.
 *
 * Nothing is requested until you await or iterate it.
 */
/** One page of a list. Endpoints add their own fields (`total`, `canWrite`, ...). */
export interface Page<T> {
    /** The items on this page. */
    data: T[];
    /** Pass to the list's `cursor` parameter for the next page; null on the last page. */
    nextCursor: string | null;
    /** Whether another page follows. */
    hasMore: boolean;
}
/** Fetches the page at `cursor` (undefined = the first page the caller asked for). */
export type PageFetcher<P> = (cursor: string | undefined) => Promise<P>;
export declare class PagePromise<T, P extends Page<T> = Page<T>> implements PromiseLike<P>, AsyncIterable<T> {
    #private;
    constructor(fetchPage: PageFetcher<P>);
    /** The first page, requested once however many times it's awaited or iterated. */
    firstPage(): Promise<P>;
    then<R1 = P, R2 = never>(onFulfilled?: ((page: P) => R1 | PromiseLike<R1>) | null, onRejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null): Promise<R1 | R2>;
    catch<R = never>(onRejected?: ((reason: unknown) => R | PromiseLike<R>) | null): Promise<P | R>;
    finally(onFinally?: (() => void) | null): Promise<P>;
    /** Every page, starting with the first, following `nextCursor` until the last. */
    pages(): AsyncGenerator<P, void, undefined>;
    /** Every item of every page. Break out of the loop to stop fetching. */
    [Symbol.asyncIterator](): AsyncGenerator<T, void, undefined>;
    /**
     * Collects items across pages into an array, stopping at `limit` (default: everything).
     * @example const recent = await zixip.contacts.list({ sort: 'created' }).toArray({ limit: 200 });
     */
    toArray(options?: {
        limit?: number;
    }): Promise<T[]>;
}
