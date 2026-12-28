/*
 * Small helpers for building the page. No dependencies.
 *
 * Text is always inserted as text, never as markup, so nothing in the evidence
 * file can inject HTML. The one piece of inline formatting is *scientific names*
 * between asterisks, which become italics.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function setAttributes(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (name === 'class') element.setAttribute('class', value);
    else if (name === 'dataset') Object.assign(element.dataset, value);
    else if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (value === true) element.setAttribute(name, '');
    else element.setAttribute(name, value);
  }
}

/** Append children. In strings, *scientific names* between asterisks become italics. */
export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) {
      parent.append(child);
      continue;
    }
    String(child).split(/\*([^*]+)\*/).forEach((piece, index) => {
      if (!piece) return;
      if (index % 2 === 1) {
        const em = document.createElement('em');
        em.textContent = piece;
        parent.append(em);
      } else {
        parent.append(document.createTextNode(piece));
      }
    });
  }
}

/** Create an HTML element:  h('p', { class: 'note' }, 'Hello ', h('strong', {}, 'world')) */
export function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  setAttributes(element, attributes);
  append(element, children);
  return element;
}

/** Text exactly as given, without the italics for *scientific names* (used to print a record as data). */
export const verbatim = (value) => document.createTextNode(value);

/** Create an SVG element. Children are elements or plain text (no italics inside drawings). */
export function s(tag, attributes = {}, ...children) {
  const element = document.createElementNS(SVG_NS, tag);
  setAttributes(element, attributes);
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

export function replace(container, ...children) {
  container.replaceChildren();
  append(container, children);
}

/** Text for screen readers only. */
export const hidden = (text) => h('span', { class: 'visually-hidden' }, text);

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Short message for screen-reader users after the view has changed. */
export function announce(message) {
  const region = document.getElementById('status');
  if (region) region.textContent = message;
}

/** Scroll an element into view and move keyboard focus to it. */
export function focusOn(element, block = 'start') {
  if (!element) return;
  // Skip intermediate worked examples when jumping to an unassessed result.
  const instant = element.hasAttribute('data-instant-focus');
  element.scrollIntoView({ block, behavior: instant ? 'instant' : reducedMotion() ? 'auto' : 'smooth' });
  element.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Tables that are wider than the window
// ---------------------------------------------------------------------------

const nameOfTable = (table) => table?.caption?.textContent.trim() || table?.getAttribute('aria-label')
  || document.getElementById(table?.getAttribute('aria-labelledby') ?? '')?.textContent.trim() || 'Table';

/** While a box scrolls sideways it is a stop for the keyboard, so that it can be scrolled without a pointer; otherwise it is not. */
function markScrollBox(box) {
  if (box.scrollWidth > box.clientWidth + 1) {
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', `${nameOfTable(box.querySelector('table'))} (scrolls sideways)`);
  } else if (box.hasAttribute('tabindex')) {
    box.removeAttribute('tabindex');
    box.removeAttribute('role');
    box.removeAttribute('aria-label');
  }
}

const boxWatcher = typeof window !== 'undefined' && 'ResizeObserver' in window ? new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const box = target.classList.contains('table-scroll') ? target : target.parentElement;
    if (!target.isConnected) boxWatcher.unobserve(target);        // the view was redrawn; nothing is left to watch
    else if (box) markScrollBox(box);
  }
}) : null;

/** A table in a box of its own: a table that is too wide scrolls inside the box, and the page never scrolls sideways. */
export function scrollBox(table) {
  const box = h('div', { class: 'table-scroll' }, table);
  if (boxWatcher) { boxWatcher.observe(box); boxWatcher.observe(table); }
  return box;
}

/** '12 of 30' with an optional percentage; never a percentage without its denominator. */
export function share(yes, n, withPercent = false) {
  return withPercent && n > 0 ? `${yes} of ${n} (${Math.round((100 * yes) / n)}%)` : `${yes} of ${n}`;
}

export function formatDate(iso) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
