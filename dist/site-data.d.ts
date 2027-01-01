/**
 * Workspace records in a private site's HTML, filled as the signed-in member (ADR-0027 §2), with
 * no `innerHTML`: names and messages in the CRM are written by strangers (a public form), so they
 * only ever become text. Write the markup; `Zixip.attachData()` fills it:
 *
 *   <table><tbody data-zixip-list="contacts" data-tag="vip" data-stage="won">
 *     <template><tr>
 *       <td data-zixip-field="name"></td>
 *       <td><a data-zixip-field="email"></a></td>              <!-- mailto: set by the SDK -->
 *       <td data-zixip-field="createdAt" data-zixip-format="date"></td>
 *     </tr></template>
 *   </tbody></table>
 *   <p data-zixip-empty hidden>No customers yet.</p>
 *   <p data-zixip-error hidden></p>
 *   <button data-zixip-more hidden>Load more</button>
 *
 * - `data-zixip-list`: contacts, tasks, deals, inbox, links or pages. Other `data-*` attributes are the list's
 *   filters (`data-tag="vip"` → `{ tag: 'vip' }`), as the SDK's `list()` takes them.
 * - `data-zixip-field`: a field of the record (`name`, `stage`, `company`; dots reach inside:
 *   `contact.name`). Text only: set with `textContent`. Lists join with ", ". On an `<a>`, `email`
 *   and `phone` (and fields ending in `Email` / `Phone`) also set `mailto:` / `tel:`, built here;
 *   no other attribute is ever set from a record.
 * - `data-zixip-format`: `date`, `datetime`, `time`, `number` (the browser's language).
 * - Each filled row gets `data-zixip-item="{id}"`, so a button inside knows its record:
 *   `button.closest('[data-zixip-item]').dataset.zixipItem`.
 * - `data-zixip-empty`, `data-zixip-error`, `data-zixip-more` and `data-zixip-loading` belong to
 *   the list whose `id` is their value, or, empty, to the page's only list. Empty is shown when
 *   there's nothing; error gets the error's message as text; more loads the next page.
 *
 * `attachData({ client: zixip })` reuses the page's `Zixip.forSite()`. It returns `{ reload }` to
 * fetch again after a change, and fires `zixip:data` on
 * each list with `{ name, items }`. Only browser APIs.
 */
/** One page of a list, as the SDK's `list()` gives it. */
interface DataPage {
    data: unknown[];
    nextCursor: string | null;
}
/** What `attachData` reads with: a member client (`Zixip.forSite()`), or a stand-in in tests. */
export type DataSource = (name: string, params: Record<string, string>, cursor: string | undefined) => Promise<DataPage>;
export interface AttachDataOptions {
    /** Where to look. Default `document`. */
    root?: ParentNode;
    /**
     * The page's member client (`Zixip.forSite()`), so it isn't made twice. Default: a new one. Any
     * other client (one with an API key) is refused.
     */
    client?: object;
    /** Reads a page of a list. Default: the client's `{name}.list(params)`. */
    source?: DataSource;
}
export interface AttachedData {
    /** Fetches every list again (or the one with this `id` or `data-zixip-list` name). */
    reload(which?: string): Promise<void>;
}
/** Puts one record into a row's `data-zixip-field` elements (and the row itself). */
export declare function fillRecord(row: Element, record: unknown): void;
/**
 * Fills every `[data-zixip-list]` under `root` from the workspace, as the signed-in member, with
 * text only. Returns `{ reload }`.
 */
export declare function attachData(options?: AttachDataOptions): Promise<AttachedData>;
export {};
