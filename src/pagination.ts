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

export class PagePromise<T, P extends Page<T> = Page<T>>
  implements PromiseLike<P>, AsyncIterable<T>
{
  readonly #fetchPage: PageFetcher<P>;
  #first: Promise<P> | undefined;

  constructor(fetchPage: PageFetcher<P>) {
    this.#fetchPage = fetchPage;
  }

  /** The first page, requested once however many times it's awaited or iterated. */
  firstPage(): Promise<P> {
    this.#first ??= this.#fetchPage(undefined);
    return this.#first;
  }

  // oxlint-disable-next-line unicorn/no-thenable -- awaiting a list gives its first page, by design
  then<R1 = P, R2 = never>(
    onFulfilled?: ((page: P) => R1 | PromiseLike<R1>) | null,
    onRejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): Promise<R1 | R2> {
    return this.firstPage().then(onFulfilled, onRejected);
  }

  catch<R = never>(onRejected?: ((reason: unknown) => R | PromiseLike<R>) | null): Promise<P | R> {
    return this.firstPage().catch(onRejected);
  }

  finally(onFinally?: (() => void) | null): Promise<P> {
    return this.firstPage().finally(onFinally);
  }

  /** Every page, starting with the first, following `nextCursor` until the last. */
  async *pages(): AsyncGenerator<P, void, undefined> {
    let page = await this.firstPage();
    for (;;) {
      yield page;
      if (!page.hasMore || page.nextCursor === null) return;
      page = await this.#fetchPage(page.nextCursor);
    }
  }

  /** Every item of every page. Break out of the loop to stop fetching. */
  async *[Symbol.asyncIterator](): AsyncGenerator<T, void, undefined> {
    for await (const page of this.pages()) yield* page.data;
  }

  /**
   * Collects items across pages into an array, stopping at `limit` (default: everything).
   * @example const recent = await zixip.contacts.list({ sort: 'created' }).toArray({ limit: 200 });
   */
  async toArray(options: { limit?: number } = {}): Promise<T[]> {
    const limit = options.limit ?? Number.POSITIVE_INFINITY;
    const out: T[] = [];
    if (limit <= 0) return out;
    for await (const item of this) {
      out.push(item);
      if (out.length >= limit) break;
    }
    return out;
  }
}
