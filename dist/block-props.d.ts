/**
 * The props `pages.editForm`, `editMenu` and `editShop` publish. Internal (not exported by the
 * package): the API's MCP block tools complete props the same way (apps/api page-tools.ts), and
 * apps/api/src/block-props.test.ts keeps the two equal.
 */
export type EditableBlock = 'form' | 'menu' | 'shop';
/** The edit's props over the block's (or a new block's), with empty defaults where lists need them. */
export declare function completeProps(type: EditableBlock, current: Record<string, unknown> | undefined, given: Record<string, unknown>): Record<string, unknown>;
