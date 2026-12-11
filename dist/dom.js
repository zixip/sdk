/** Building plain HTML in the browser modules (booking, cart): one element with its attributes. */
export function el(tag, props = {}, text = '') {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props))
        node.setAttribute(k, v);
    if (text)
        node.textContent = text;
    return node;
}
//# sourceMappingURL=dom.js.map