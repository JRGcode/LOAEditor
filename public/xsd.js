// Reads LOA's XSD files into a model the editor uses for forms, help text and checks.
// Covers what LOA's schemas use: include, element, complexType (sequence/choice/all, extension),
// simpleType (restriction with enumeration/pattern/range, union), attribute, attributeGroup, anyAttribute.

const XS = 'http://www.w3.org/2001/XMLSchema';
const kids = (node, name) => [...node.children].filter((c) => c.namespaceURI === XS && (!name || c.localName === name));
const kid = (node, name) => kids(node, name)[0];

function docOf(node) {
  if (!node) return '';
  const ann = kid(node, 'annotation');
  const d = ann && kid(ann, 'documentation');
  return d ? d.textContent.replace(/\s+/g, ' ').trim() : '';
}

const stripPrefix = (t) => (t || '').replace(/^xs:/, '');
const NUMERIC = new Set(['decimal', 'integer', 'int', 'long', 'short', 'double', 'float', 'nonNegativeInteger', 'positiveInteger', 'negativeInteger', 'nonPositiveInteger', 'unsignedInt']);
const INTEGER = new Set(['integer', 'int', 'long', 'short', 'nonNegativeInteger', 'positiveInteger', 'negativeInteger', 'nonPositiveInteger', 'unsignedInt']);

/** One schema file plus the files it includes: its own namespace of type names. */
class Schema {
  constructor(set, file) {
    this.set = set;
    this.file = file;
    this.simple = new Map();
    this.complex = new Map();
    this.groups = new Map();
    this.elements = new Map();
    this.description = '';
    this._resolvedComplex = new Map();
    this._resolvedSimple = new Map();
    this.load(file, true);
  }

  load(file, isMain) {
    const text = this.set.files[file];
    if (text == null) { console.warn('Missing schema', file); return; }
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (isMain) {
      const c = [...doc.childNodes].find((n) => n.nodeType === Node.COMMENT_NODE);
      this.description = c ? c.textContent.replace(/\s+/g, ' ').trim() : '';
    }
    const root = doc.documentElement;
    const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
    for (const n of kids(root)) {
      const name = n.getAttribute('name');
      switch (n.localName) {
        case 'include': this.load(normalise(dir + n.getAttribute('schemaLocation')), false); break;
        case 'simpleType': this.simple.set(name, n); break;
        case 'complexType': this.complex.set(name, n); break;
        case 'attributeGroup': this.groups.set(name, n); break;
        case 'element': this.elements.set(name, n); break;
      }
    }
  }

  /** The root element's declaration as an ElementDecl. */
  root(name) {
    const n = this.elements.get(name);
    return n ? this.elementDecl(n, []) : null;
  }

  elementDecl(n, path) {
    const name = n.getAttribute('name');
    const typeName = n.getAttribute('type');
    const inline = kid(n, 'complexType');
    let doc = docOf(n);
    let type;
    if (inline) type = this.complexFrom(inline, null);
    else if (typeName && this.complex.has(typeName)) {
      type = this.complexType(typeName);
      if (!doc) doc = type.doc;
    } else type = { attrs: [], children: [], anyAttribute: false, doc: '', name: typeName || '' };
    return { name, type, doc };
  }

  complexType(name) {
    if (this._resolvedComplex.has(name)) return this._resolvedComplex.get(name);
    const placeholder = { attrs: [], children: [], anyAttribute: false, doc: '', name };
    this._resolvedComplex.set(name, placeholder); // breaks recursion (ConditionList contains itself)
    const n = this.complex.get(name);
    if (n) Object.assign(placeholder, this.complexFrom(n, name));
    return placeholder;
  }

  complexFrom(n, name) {
    const out = { name: name || '', doc: docOf(n), attrs: [], children: [], anyAttribute: false, ordered: false };
    let body = n;
    const cc = kid(n, 'complexContent');
    if (cc) {
      const ext = kid(cc, 'extension') || kid(cc, 'restriction');
      const base = this.complexType(ext.getAttribute('base'));
      // copy lazily: base may still be a placeholder during recursion, so wrap children with getters
      out._base = base;
      body = ext;
    }
    this.readAttrs(body, out);
    let order = 0;
    const walkGroup = (g, parentMax, inChoice) => {
      const gMax = maxOf(g) * parentMax;
      const choice = g.localName === 'choice';
      if (g.localName === 'sequence') out.ordered = true;
      for (const c of kids(g)) {
        if (c.localName === 'element') {
          const decl = this.lazyElement(c);
          decl.min = inChoice || choice ? 0 : minOf(c);
          decl.max = maxOf(c) * gMax;
          decl.order = order++;
          out.children.push(decl);
        } else if (['sequence', 'choice', 'all'].includes(c.localName)) walkGroup(c, gMax, inChoice || choice);
      }
    };
    for (const g of kids(body)) if (['sequence', 'choice', 'all'].includes(g.localName)) walkGroup(g, 1, false);
    if (out._base) {
      const base = out._base;
      delete out._base;
      const own = { attrs: out.attrs, children: out.children };
      Object.defineProperty(out, 'attrs', { get: () => [...base.attrs, ...own.attrs.filter((a) => !base.attrs.some((b) => b.name === a.name))], enumerable: true });
      Object.defineProperty(out, 'children', { get: () => [...base.children, ...own.children.map((c) => ({ ...c, order: c.order + 1000 }))], enumerable: true });
      if (base.anyAttribute) out.anyAttribute = true;
      if (!out.doc) out.doc = base.doc;
      out.ordered = out.ordered || base.ordered;
    }
    return out;
  }

  /** Element inside a content model: resolve its type when first asked for. */
  lazyElement(c) {
    const self = this;
    let cached = null;
    const resolve = () => (cached ||= self.elementDecl(c, []));
    return {
      name: c.getAttribute('name'),
      get type() { return resolve().type; },
      get doc() { return resolve().doc; },
    };
  }

  readAttrs(node, out) {
    for (const c of kids(node)) {
      if (c.localName === 'attribute') out.attrs.push(this.attrDecl(c));
      else if (c.localName === 'attributeGroup') {
        const g = this.groups.get(c.getAttribute('ref'));
        if (g) this.readAttrs(g, out);
      } else if (c.localName === 'anyAttribute') out.anyAttribute = true;
    }
  }

  attrDecl(n) {
    const inline = kid(n, 'simpleType');
    const typeName = n.getAttribute('type');
    const type = inline ? this.simpleFrom(inline) : this.simpleType(typeName);
    return {
      name: n.getAttribute('name'),
      required: n.getAttribute('use') === 'required',
      default: n.getAttribute('default'),
      doc: docOf(n) || type.doc || '',
      type,
    };
  }

  simpleType(name) {
    if (!name) return { base: 'string', enums: [], patterns: [], doc: '' };
    const local = stripPrefix(name);
    if (name.startsWith('xs:')) return { base: local, enums: [], patterns: [], doc: '', name: local };
    if (this._resolvedSimple.has(name)) return this._resolvedSimple.get(name);
    const n = this.simple.get(name);
    const t = n ? this.simpleFrom(n) : { base: 'string', enums: [], patterns: [], doc: '' };
    t.name = name;
    this._resolvedSimple.set(name, t);
    return t;
  }

  simpleFrom(n) {
    const t = { base: 'string', enums: [], patterns: [], doc: docOf(n), open: false };
    const r = kid(n, 'restriction');
    const u = kid(n, 'union');
    if (r) {
      const base = this.simpleType(r.getAttribute('base'));
      t.base = base.base;
      t.enums = [...base.enums];
      t.patterns = [...base.patterns];
      for (const f of kids(r)) {
        const v = f.getAttribute('value');
        if (f.localName === 'enumeration') t.enums.push({ value: v, doc: docOf(f) });
        else if (f.localName === 'pattern') t.patterns.push(v);
        else if (f.localName === 'minInclusive') t.min = Number(v);
        else if (f.localName === 'maxInclusive') t.max = Number(v);
        else if (f.localName === 'minLength') t.minLength = Number(v);
      }
    } else if (u) {
      // A union of enumerations and patterns: offer the enumerations, accept anything a member accepts.
      const members = (u.getAttribute('memberTypes') || '').split(/\s+/).filter(Boolean).map((m) => this.simpleType(m));
      t.members = members;
      for (const m of members) t.enums.push(...m.enums);
      t.open = members.some((m) => m.enums.length === 0);
    }
    return t;
  }
}

function minOf(n) { const v = n.getAttribute('minOccurs'); return v == null ? 1 : Number(v); }
function maxOf(n) { const v = n.getAttribute('maxOccurs'); return v == null ? 1 : v === 'unbounded' ? Infinity : Number(v); }
function normalise(p) {
  const out = [];
  for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); }
  return out.join('/');
}

export class SchemaSet {
  constructor(files) {
    this.files = files;
    this.cache = new Map();
  }

  /** The schema for a content file's root element, e.g. "Events" → Events.xsd. */
  forRoot(root) {
    if (this.cache.has(root)) return this.cache.get(root);
    const file = `${root}.xsd`;
    const s = this.files[file] != null ? new Schema(this, file) : null;
    this.cache.set(root, s);
    return s;
  }

  roots() {
    return Object.keys(this.files).filter((f) => !f.includes('/')).map((f) => f.replace(/\.xsd$/, ''));
  }
}

// ---------- value checks ----------

export function isNumericType(t) { return NUMERIC.has(t.base); }

/** Problems with one attribute value, as strings. Empty when fine. */
export function checkValue(value, t) {
  const errs = [];
  if (t.members) {
    if (!t.members.some((m) => checkValue(value, m).length === 0)) errs.push(`"${value}" is not one of the known values`);
    return errs;
  }
  if (t.enums.length && !t.enums.some((e) => e.value === value)) {
    errs.push(`"${value}" must be one of: ${t.enums.map((e) => e.value).join(', ')}`);
    return errs;
  }
  if (t.base === 'boolean' && !['true', 'false', '1', '0'].includes(value)) errs.push('must be true or false');
  if (NUMERIC.has(t.base)) {
    const n = Number(value);
    if (value.trim() === '' || Number.isNaN(n)) errs.push('must be a number');
    else {
      if (INTEGER.has(t.base) && !Number.isInteger(n)) errs.push('must be a whole number');
      if (t.base === 'nonNegativeInteger' && n < 0) errs.push('must be 0 or more');
      if (t.base === 'positiveInteger' && n < 1) errs.push('must be 1 or more');
      if (t.min != null && n < t.min) errs.push(`must be at least ${t.min}`);
      if (t.max != null && n > t.max) errs.push(`must be at most ${t.max}`);
    }
  }
  for (const p of t.patterns) {
    let re;
    try { re = new RegExp('^(?:' + p + ')$'); } catch { continue; }
    if (!re.test(value)) { errs.push(`"${value}" does not match the pattern ${p}`); break; }
  }
  if (t.minLength != null && value.length < t.minLength) errs.push(`must be at least ${t.minLength} characters`);
  return errs;
}

/** The attribute names a condition or effect type's documentation lists ("Attributes: value, [scope]."). */
export function scriptAttrsFromDoc(doc, known) {
  // a parenthesised note is taken whole, so an "e.g." inside it doesn't end the list
  const m = (doc || '').match(/Attributes?:\s*((?:\([^)]*\)|[^.(])*)\./);
  if (!m) {
    // no list: the declared attributes the text mentions, all optional
    if (!known || !doc) return [];
    // (attributes that are also ordinary words, "when" and "flag", are left to the list docs)
    return known.filter((n) => !['type', 'when', 'flag'].includes(n) && new RegExp(`\\b${n}\\b`).test(doc)).map((name) => ({ name, optional: true }));
  }
  const out = [];
  // strip parenthesised notes and "(at most) one of", then take the words, marking [optional] ones
  const s = m[1].replace(/\([^)]*\)/g, '').replace(/\b(?:(?:at most|at least|exactly)\s+)?one of\b/g, '');
  for (const part of s.split(/,|\bor\b|\band\b/)) {
    const w = part.trim().match(/^\[?([a-z_][A-Za-z_]*)\]?/);
    if (w && !out.some((o) => o.name === w[1])) out.push({ name: w[1], optional: /^\s*\[/.test(part) });
  }
  return out;
}
