/**
 * The props `pages.editForm`, `editMenu` and `editShop` publish. Internal (not exported by the
 * package): the API's MCP block tools complete props the same way (apps/api page-tools.ts), and
 * apps/api/src/block-props.test.ts keeps the two equal.
 */

export type EditableBlock = 'form' | 'menu' | 'shop';

/** What a new block starts with, for what an edit leaves out ('' texts use the page's wording). */
const NEW_PROPS: Record<EditableBlock, Record<string, unknown>> = {
  form: { title: '', intro: '', submit: '', success: '', consent: '' },
  menu: { title: '' },
  shop: {
    title: '',
    intro: '',
    source: 'all',
    category: '',
    productIds: [],
    message: '',
    contact: 'optional',
  },
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const record = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});

/** The edit's props over the block's (or a new block's), with empty defaults where lists need them. */
export function completeProps(
  type: EditableBlock,
  current: Record<string, unknown> | undefined,
  given: Record<string, unknown>,
): Record<string, unknown> {
  const props: Record<string, unknown> = { ...(current ?? NEW_PROPS[type]), ...given };
  if (type === 'form' && Array.isArray(props.fields)) {
    props.fields = props.fields.map((f) => ({ required: false, options: [], ...record(f) }));
  }
  if (type === 'menu' && Array.isArray(props.sections)) {
    props.sections = props.sections.map((raw) => {
      const section: Record<string, unknown> = { name: '', ...record(raw) };
      return Array.isArray(section.items)
        ? { ...section, items: section.items.map((i) => ({ price: '', note: '', ...record(i) })) }
        : section;
    });
  }
  // A shop's products fill in when it's published.
  if (type === 'shop') delete props.items;
  return props;
}
