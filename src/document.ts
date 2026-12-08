import { XMLParser } from 'fast-xml-parser';
import { UblParseError } from './errors';
import { UBL_AGGREGATE_TYPES, UBL_REPEATING_CHILDREN } from './ubl-schema';

/** A DOCTYPE or ENTITY declaration anywhere in the document (case-insensitive, whitespace allowed after `<!`). */
export const XML_DECLARATION = /<!\s*(?:DOCTYPE|ENTITY)\b/i;

const INVOICE_NAMESPACE = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
const AGGREGATE_NAMESPACE =
  'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2';

/** The namespaces whose elements are written by their local name, as the builder writes them. */
export const UBL_NAMESPACES: ReadonlySet<string> = new Set([
  INVOICE_NAMESPACE,
  AGGREGATE_NAMESPACE,
  'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  'urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2',
]);

/** A basic element with attributes: its text and its attributes, as the builder writes one. */
export interface UblParsedText {
  $value: string;
  $attributes: Record<string, string>;
}

/** A basic element: its text, or its text and attributes. */
export type UblParsedBasic = string | UblParsedText;

/**
 * An aggregate element: its child elements by name, and its attributes (namespace declarations included) under
 * `$attributes` when it has any. A child the schema lets repeat is always an array, one that occurs once a value.
 */
export interface UblParsedElement {
  $attributes?: Record<string, string>;
  /** Text written beside child elements (mixed content), which UBL itself never has. */
  $value?: string;
  [name: string]: UblParsedValue | UblParsedValue[] | Record<string, string> | undefined;
}

export type UblParsedValue = UblParsedBasic | UblParsedElement;

/**
 * The whole Invoice: every element, attribute and text the XML holds, in the shape the builder writes
 * (`buildUblInvoice`), so `toUblXml` writes it back. Texts are as written (codes keep their zeros, amounts their
 * decimals); nothing is converted or left out.
 */
export type UblParsedInvoice = UblParsedElement;

type RawNode = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  removeNSPrefix: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  // Every element as an array here; the schema decides below which stay arrays.
  isArray: (_name, _path, _isLeaf, isAttribute) => !isAttribute,
});

function isRawNode(value: unknown): value is RawNode {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function splitName(qualified: string): { prefix: string; local: string } {
  const colon = qualified.indexOf(':');
  return colon < 0
    ? { prefix: '', local: qualified }
    : { prefix: qualified.slice(0, colon), local: qualified.slice(colon + 1) };
}

/** Prefix → namespace in scope after the element's own declarations. */
function scopeOf(node: RawNode, parent: ReadonlyMap<string, string>): Map<string, string> {
  const scope = new Map(parent);
  for (const [key, value] of Object.entries(node)) {
    if (key === '@_xmlns') scope.set('', String(value));
    else if (key.startsWith('@_xmlns:')) scope.set(key.slice('@_xmlns:'.length), String(value));
  }
  return scope;
}

/** The namespace an element's name is in, by its prefix and the declarations in scope. */
function namespaceOf(qualified: string, scope: ReadonlyMap<string, string>): string | undefined {
  return scope.get(splitName(qualified).prefix);
}

/** A UBL element by its local name; any other (a signature's `ds:`, `xades:`) by its name as written. */
function nameOf(qualified: string, scope: ReadonlyMap<string, string>): string {
  const namespace = namespaceOf(qualified, scope);
  return namespace !== undefined && UBL_NAMESPACES.has(namespace)
    ? splitName(qualified).local
    : qualified;
}

/** Sets a key as the object's own, so a `__proto__` element is data, not the object's prototype. */
function setOwn(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function attributesOf(node: RawNode): Record<string, string> | undefined {
  const entries = Object.entries(node)
    .filter(([key]) => key.startsWith('@_'))
    .map(([key, value]) => [key.slice(2), String(value)] as const);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function textOf(node: RawNode): string {
  const text = node['#text'];
  return text === undefined || text === null ? '' : String(text);
}

function childKeys(node: RawNode): string[] {
  return Object.keys(node).filter((key) => key !== '#text' && !key.startsWith('@_'));
}

function convert(
  raw: unknown,
  name: string,
  scope: ReadonlyMap<string, string>,
  aggregate: boolean,
): UblParsedValue {
  // A basic element with neither attributes nor children comes as its text.
  if (!isRawNode(raw)) {
    const text = raw === undefined || raw === null ? '' : String(raw);
    if (!aggregate) return text;
    // An aggregate stays an element even when empty (`<cac:Contact/>`), so it is written back as `cac`.
    return text.trim() ? { $value: text } : {};
  }
  const ownScope = scopeOf(raw, scope);
  const attributes = attributesOf(raw);
  const keys = childKeys(raw);
  if (keys.length === 0 && !aggregate) {
    return attributes ? { $value: textOf(raw), $attributes: attributes } : textOf(raw);
  }

  const type = UBL_AGGREGATE_TYPES[name];
  const repeating = new Set(type ? (UBL_REPEATING_CHILDREN[type] ?? []) : []);
  const element: UblParsedElement = {};
  if (attributes) element.$attributes = attributes;
  // Formatting between elements is not text; anything else beside them is kept.
  const text = textOf(raw);
  if (text.trim()) element.$value = text;
  // Each child is named in its own scope: `<Signature xmlns="...xmldsig#">` declares the namespace it is in.
  const children = new Map<string, UblParsedValue[]>();
  for (const key of keys) {
    for (const item of raw[key] as unknown[]) {
      const itemScope = isRawNode(item) ? scopeOf(item, ownScope) : ownScope;
      const childName = nameOf(key, itemScope);
      const isAggregate = namespaceOf(key, itemScope) === AGGREGATE_NAMESPACE;
      const items = children.get(childName) ?? [];
      items.push(convert(item, childName, ownScope, isAggregate));
      children.set(childName, items);
    }
  }
  for (const [childName, items] of children) {
    // A repeating element is an array always. One the schema does not know (inside an extension) is an array
    // when it occurs more than once; so is a single-valued one a document repeats anyway, nothing is dropped.
    setOwn(element, childName, repeating.has(childName) || items.length > 1 ? items : items[0]);
  }
  return element;
}

/**
 * Reads the whole Invoice (`UblParsedInvoice`). Use it for any field `InvoiceParser.parse` does not summarize.
 * @throws UblParseError when the document declares a DOCTYPE or an ENTITY, or has no Invoice root.
 */
export function parseUblInvoiceDocument(xmlContent: string): UblParsedInvoice {
  if (XML_DECLARATION.test(xmlContent)) {
    throw new UblParseError(
      'doctype-not-allowed',
      'XML documents with a DOCTYPE or ENTITY declaration are not parsed.',
    );
  }
  const parsed = parser.parse(xmlContent) as RawNode;
  const rootKey = childKeys(parsed).find((key) => !key.startsWith('?'));
  const rootRaw = rootKey ? (parsed[rootKey] as unknown[])[0] : undefined;
  const rootScope = isRawNode(rootRaw) ? scopeOf(rootRaw, new Map()) : new Map<string, string>();
  // The root is UBL's Invoice in its namespace; an `<Invoice>` without it is some other document.
  if (
    !rootKey ||
    namespaceOf(rootKey, rootScope) !== INVOICE_NAMESPACE ||
    nameOf(rootKey, rootScope) !== 'Invoice'
  ) {
    throw new UblParseError('not-invoice', 'The document is not a UBL Invoice.');
  }
  const invoice = convert(rootRaw, 'Invoice', new Map(), true);
  return invoice as UblParsedElement;
}
