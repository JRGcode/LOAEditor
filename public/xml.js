// XML helpers: parse, pretty-print in LOA's house style, and small text utilities.

export function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err) {
    const e = new Error(err.textContent.replace(/\s+/g, ' ').trim());
    e.parseError = true;
    throw e;
  }
  return doc;
}

const escAttr = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Long attribute lists wrap onto aligned lines, the way LOA's own files do. */
function openTag(el, indent) {
  const name = el.nodeName;
  const attrs = [...el.attributes].map((a) => `${a.name}="${escAttr(a.value)}"`);
  const oneLine = `<${name}${attrs.map((a) => ' ' + a).join('')}`;
  if (indent.length + oneLine.length <= 120 || attrs.length <= 1) return oneLine;
  // Short attributes share the first line; each long one (usually text) gets its own aligned line.
  const pad = indent + ' '.repeat(name.length + 2);
  const lines = [`<${name}`];
  for (const a of attrs) {
    const last = lines.length - 1;
    const width = (last === 0 ? indent.length : pad.length) + lines[last].length + 1 + a.length;
    if (width > 120 && lines[last] !== `<${name}`) lines.push(a);
    else lines[last] += (lines[last] === `<${name}` || last === 0 || lines[last] ? ' ' : '') + a;
  }
  return lines.map((l, i) => (i === 0 ? l : pad + l.trimStart())).join('\n');
}

export function serializeElement(el, indent = '') {
  const parts = [];
  const children = [...el.childNodes].filter((n) => n.nodeType === Node.ELEMENT_NODE || n.nodeType === Node.COMMENT_NODE || (n.nodeType === Node.TEXT_NODE && n.nodeValue.trim()));
  const open = openTag(el, indent);
  if (!children.length) return indent + open + ' />';
  const textOnly = children.length === 1 && children[0].nodeType === Node.TEXT_NODE;
  if (textOnly) return indent + open + '>' + escText(children[0].nodeValue.trim()) + `</${el.nodeName}>`;
  parts.push(indent + open + '>');
  let prevKind = null;
  for (const c of children) {
    // keep a blank line between big siblings for readability (elements that have children)
    const big = c.nodeType === Node.ELEMENT_NODE && c.children.length > 0;
    if (prevKind && (big || prevKind === 'big') && c.nodeType !== Node.COMMENT_NODE) parts.push('');
    if (c.nodeType === Node.COMMENT_NODE) parts.push(`${indent}  <!--${c.nodeValue}-->`);
    else if (c.nodeType === Node.TEXT_NODE) parts.push(indent + '  ' + escText(c.nodeValue.trim()));
    else parts.push(serializeElement(c, indent + '  '));
    prevKind = c.nodeType === Node.COMMENT_NODE ? 'comment' : big ? 'big' : 'small';
  }
  parts.push(`${indent}</${el.nodeName}>`);
  return parts.join('\n');
}

export function serializeDocument(doc) {
  const out = ['<?xml version="1.0" encoding="utf-8"?>'];
  for (const n of doc.childNodes) {
    if (n.nodeType === Node.COMMENT_NODE) out.push(`<!--${n.nodeValue}-->`);
    else if (n.nodeType === Node.ELEMENT_NODE) out.push(serializeElement(n));
  }
  return out.join('\n') + '\n';
}

// ---------- saving with the file's own layout ----------

/** Where each element and comment sits in the raw text: { comment, start, openEnd, end, children }, in order. */
function scanNodes(text) {
  const root = { children: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  let i = 0;
  while ((i = text.indexOf('<', i)) !== -1) {
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i) + 3;
      if (end < 3) break;
      top().children.push({ comment: true, start: i, end });
      i = end;
      continue;
    }
    if (text.startsWith('<![CDATA[', i)) { i = text.indexOf(']]>', i) + 3; if (i < 3) break; continue; }
    if (text.startsWith('<?', i)) { i = text.indexOf('?>', i) + 2; if (i < 2) break; continue; }
    if (text.startsWith('<!', i)) { i = text.indexOf('>', i) + 1; if (i < 1) break; continue; }
    if (text[i + 1] === '/') {
      const close = text.indexOf('>', i) + 1;
      if (stack.length > 1) stack.pop().end = close;
      i = close;
      continue;
    }
    // an open tag: find its end, stepping over quoted attribute values
    let j = i + 1, q = null;
    for (; j < text.length; j++) {
      const c = text[j];
      if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break;
    }
    const node = { start: i, openEnd: j + 1, children: [] };
    top().children.push(node);
    if (text[j - 1] === '/') node.end = j + 1; else stack.push(node);
    i = j + 1;
  }
  return root.children;
}

const isNode = (n) => n.nodeType === Node.ELEMENT_NODE || n.nodeType === Node.COMMENT_NODE;
const nodeKids = (el) => [...el.childNodes].filter(isNode);
const sameAttrs = (a, b) => a.attributes.length === b.attributes.length && [...a.attributes].every((x) => b.getAttribute(x.name) === x.value);
const hasText = (el) => [...el.childNodes].some((n) => (n.nodeType === Node.TEXT_NODE && n.nodeValue.trim()) || n.nodeType === Node.CDATA_SECTION_NODE);

/**
 * The document as text, keeping the original text of everything that didn't change (layout, comments,
 * blank lines), so a save only shows the edits in a diff. Changed elements are written in house style.
 */
export function serializeKeepingLayout(doc, originalText) {
  let orig, spans;
  try {
    orig = parseXml(originalText);
    spans = scanNodes(originalText).filter((x) => !x.comment);
  } catch { return serializeDocument(doc); }
  const root = doc.documentElement, oroot = orig.documentElement;
  if (!root || !oroot || spans.length !== 1 || root.nodeName !== oroot.nodeName) return serializeDocument(doc);
  const nl = originalText.includes('\r\n') ? '\r\n' : '\n';
  const fresh = (el, indent) => serializeElement(el, indent).replace(/\n/g, nl);
  const canon = new Map();
  const key = (n) => {
    if (n.nodeType === Node.COMMENT_NODE) return `<!--${n.nodeValue}-->`;
    if (!canon.has(n)) canon.set(n, serializeElement(n));
    return canon.get(n);
  };
  const raw = (s) => originalText.slice(s.start, s.end);
  const indentOf = (s) => { const line = originalText.lastIndexOf('\n', s.start - 1) + 1; return originalText.slice(line, s.start).match(/^[ \t]*/)[0]; };
  const isEl = (n) => n.nodeType === Node.ELEMENT_NODE;

  /** The open tag: the original one, or with only its changed values swapped in, or written fresh. */
  function openTagKeepingLayout(el, o, s, indent) {
    const text = originalText.slice(s.start, s.openEnd);
    const selfClosing = s.end === s.openEnd;
    const freshTag = () => { const t = fresh(el.cloneNode(false), indent).trimStart(); return selfClosing ? t : t.replace(/ \/>$/, '>'); };
    if (el.nodeName !== o.nodeName) return freshTag();
    if (sameAttrs(el, o)) return text;
    const names = [...el.attributes].map((a) => a.name);
    if (names.length !== o.attributes.length || !names.every((n) => o.hasAttribute(n))) return freshTag();
    let out = text;
    for (const n of names) {
      if (el.getAttribute(n) === o.getAttribute(n)) continue;
      const re = new RegExp(`(\\s${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=\\s*)("[^"]*"|'[^']*')`, 'g');
      // exactly one such attribute in the tag, or the swap could hit the wrong text
      if ((out.match(re) || []).length !== 1) return freshTag();
      out = out.replace(re, (_, pre) => `${pre}"${escAttr(el.getAttribute(n))}"`);
    }
    return out;
  }

  function write(el, o, s) {
    if (key(el) === key(o)) return raw(s);
    const indent = indentOf(s);
    // a self-closing element that is still empty: patch its values
    if (s.end === s.openEnd && !nodeKids(el).length && !hasText(el)) return openTagKeepingLayout(el, o, s, indent);
    const okids = nodeKids(o);
    const kids = nodeKids(el);
    // self-closing before, text content, nothing inside now, or the scan and the parse disagree: write it fresh
    if (s.end === s.openEnd || hasText(el) || hasText(o) || !kids.length || okids.length !== s.children.length) return fresh(el, indent).trimStart();
    const used = new Set();
    const newKeys = new Set(kids.map(key));
    const childIndent = indentOf(s.children[0]);
    const before = (k) => originalText.slice(k ? s.children[k - 1].end : s.openEnd, s.children[k].start); // the whitespace before child k
    let out = openTagKeepingLayout(el, o, s, indent);
    let pos = 0; // the next original child in order; the ones skipped over were deleted
    for (const c of kids) {
      const free = (n) => !used.has(n);
      // the same node unchanged, ahead of us
      let k = okids.findIndex((x, n) => free(n) && n >= pos && key(x) === key(c));
      if (k < 0 && isEl(c)) {
        // the element changed: the next one with its tag and id, or the one in its place (its id may be what changed)
        k = okids.findIndex((x, n) => free(n) && n >= pos && x.nodeName === c.nodeName && (x.getAttribute('id') || '') === (c.getAttribute('id') || ''));
        if (k < 0 && okids[pos] && free(pos) && okids[pos].nodeName === c.nodeName && !newKeys.has(key(okids[pos]))) k = pos;
      }
      // a node moved up, unchanged
      if (k < 0) k = okids.findIndex((x, n) => free(n) && n < pos && key(x) === key(c));
      if (k >= 0) {
        used.add(k);
        out += before(k) + (isEl(c) ? write(c, okids[k], s.children[k]) : raw(s.children[k]));
        if (k >= pos) pos = k + 1;
      } else if (isEl(c)) {
        out += nl + (c.children.length ? nl : '') + fresh(c, childIndent);
      } else {
        out += nl + childIndent + key(c);
      }
    }
    // the whitespace and close tag after the original last child
    return out + originalText.slice(s.children[s.children.length - 1].end, s.end);
  }

  const r = spans[0];
  return originalText.slice(0, r.start) + write(root, oroot, r) + originalText.slice(r.end);
}

/** "{=loa_x_title}The Title" → "The Title". */
export function plain(s) {
  return (s || '').replace(/^\{=[^}]*\}/, '');
}

export function textId(s) {
  const m = (s || '').match(/^\{=([^}]*)\}/);
  return m ? m[1] : null;
}

export function elementChildren(el) {
  return [...el.children];
}

/** Easy artifact ids: pack id + the name, lower case, without a leading "The". */
export function easyArtifactId(packId, name) {
  const slug = plain(name).trim().replace(/^the\s+/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `${packId}:${slug}`;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function slug(s) {
  return String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}
