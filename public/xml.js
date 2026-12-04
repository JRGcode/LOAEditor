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
