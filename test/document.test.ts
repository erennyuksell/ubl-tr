import { XMLParser } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import {
  InvoiceParser,
  UblParseError,
  buildUblInvoiceXml,
  parseUblInvoiceDocument,
  toUblXml,
} from '../src';
import type { UblParsedElement, UblParsedValue } from '../src';
import { VARIANTS } from './fixtures/invoice-variants';

const NS = {
  inv: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  ext: 'urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2',
};

/**
 * A signed invoice with what the builder never writes: a signature inside the extension, elements in other
 * namespaces, a zoned issue time, entities, CDATA, an empty element, text that keeps its spaces and leading zeros,
 * and fields no summary reads (AccountingCost, PaymentTerms, an originator reference, an attribute on an aggregate).
 * The prefixes are not the usual ones: the reader goes by namespace.
 */
const SIGNED = `<?xml version="1.0" encoding="UTF-8"?>
<inv:Invoice xmlns:inv="${NS.inv}" xmlns:a="${NS.cac}" xmlns:b="${NS.cbc}" xmlns:e="${NS.ext}"
  xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="${NS.inv} UBL-Invoice-2.1.xsd">
  <e:UBLExtensions>
    <e:UBLExtension>
      <e:ExtensionContent>
        <ds:Signature Id="Signature_1">
          <ds:SignedInfo>
            <ds:Reference URI=""><ds:DigestValue>abc=</ds:DigestValue></ds:Reference>
            <ds:Reference URI="#SignedProperties"><ds:DigestValue>def=</ds:DigestValue></ds:Reference>
          </ds:SignedInfo>
          <ds:SignatureValue>
            QUJD
            REVG
          </ds:SignatureValue>
          <ds:Object><xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="#Signature_1"><xades:SigningTime>2026-12-08T14:37:12+03:00</xades:SigningTime></xades:QualifyingProperties></ds:Object>
        </ds:Signature>
      </e:ExtensionContent>
    </e:UBLExtension>
  </e:UBLExtensions>
  <b:UBLVersionID>2.1</b:UBLVersionID>
  <b:CustomizationID>TR1.2</b:CustomizationID>
  <b:ProfileID>TICARIFATURA</b:ProfileID>
  <b:ID>ABC2026000000042</b:ID>
  <b:CopyIndicator>false</b:CopyIndicator>
  <b:UUID>8f2b6c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f</b:UUID>
  <b:IssueDate>2026-12-08</b:IssueDate>
  <b:IssueTime>14:37:12.250+03:00</b:IssueTime>
  <b:InvoiceTypeCode>SATIS</b:InvoiceTypeCode>
  <b:Note>  Hakedis 3 &amp; teminat  </b:Note>
  <b:DocumentCurrencyCode listAgencyName="United Nations Economic Commission for Europe">TRY</b:DocumentCurrencyCode>
  <b:AccountingCost><![CDATA[Proje <A> gideri]]></b:AccountingCost>
  <b:LineCountNumeric>1</b:LineCountNumeric>
  <a:OriginatorDocumentReference>
    <b:ID>SIP-0042</b:ID>
    <b:IssueDate>2026-12-01</b:IssueDate>
  </a:OriginatorDocumentReference>
  <a:AdditionalDocumentReference>
    <b:ID>gonderim</b:ID>
    <b:IssueDate>2026-12-08</b:IssueDate>
    <b:DocumentType/>
  </a:AdditionalDocumentReference>
  <a:Signature>
    <b:ID schemeID="VKN_TCKN">1234567890</b:ID>
    <a:SignatoryParty>
      <a:PartyIdentification><b:ID schemeID="VKN">1234567890</b:ID></a:PartyIdentification>
      <a:PostalAddress><b:CityName>Ankara</b:CityName><a:Country><b:Name>Türkiye</b:Name></a:Country></a:PostalAddress>
    </a:SignatoryParty>
    <a:DigitalSignatureAttachment><a:ExternalReference><b:URI>#Signature_1</b:URI></a:ExternalReference></a:DigitalSignatureAttachment>
  </a:Signature>
  <a:AccountingSupplierParty>
    <a:Party>
      <a:PartyIdentification><b:ID schemeID="VKN">1234567890</b:ID></a:PartyIdentification>
      <a:PartyIdentification><b:ID schemeID="MERSISNO">0123456789000015</b:ID></a:PartyIdentification>
      <a:PartyName><b:Name>Ornek Yapi Denetim Ltd.</b:Name></a:PartyName>
      <a:PostalAddress><b:CityName>Ankara</b:CityName><a:Country><b:Name>Türkiye</b:Name></a:Country></a:PostalAddress>
    </a:Party>
  </a:AccountingSupplierParty>
  <a:AccountingCustomerParty>
    <a:Party>
      <a:PartyIdentification><b:ID schemeID="VKN">9876543210</b:ID></a:PartyIdentification>
      <a:PartyName><b:Name>Ornek Insaat A.S.</b:Name></a:PartyName>
      <a:PostalAddress><b:CityName>Izmir</b:CityName><a:Country><b:Name>Türkiye</b:Name></a:Country></a:PostalAddress>
    </a:Party>
  </a:AccountingCustomerParty>
  <a:PaymentTerms><b:Note>30 gun</b:Note><b:PaymentDueDate>2027-01-07</b:PaymentDueDate></a:PaymentTerms>
  <a:TaxTotal>
    <b:TaxAmount currencyID="TRY">200.00</b:TaxAmount>
    <a:TaxSubtotal>
      <b:TaxableAmount currencyID="TRY">1000.00</b:TaxableAmount>
      <b:TaxAmount currencyID="TRY">200.00</b:TaxAmount>
      <b:Percent>20</b:Percent>
      <a:TaxCategory><a:TaxScheme><b:Name>KDV</b:Name><b:TaxTypeCode>0015</b:TaxTypeCode></a:TaxScheme></a:TaxCategory>
    </a:TaxSubtotal>
  </a:TaxTotal>
  <a:LegalMonetaryTotal>
    <b:LineExtensionAmount currencyID="TRY">1000.00</b:LineExtensionAmount>
    <b:TaxExclusiveAmount currencyID="TRY">1000.00</b:TaxExclusiveAmount>
    <b:TaxInclusiveAmount currencyID="TRY">1200.00</b:TaxInclusiveAmount>
    <b:PayableAmount currencyID="TRY">1200.00</b:PayableAmount>
  </a:LegalMonetaryTotal>
  <a:InvoiceLine>
    <b:ID>1</b:ID>
    <b:InvoicedQuantity unitCode="C62">1</b:InvoicedQuantity>
    <b:LineExtensionAmount currencyID="TRY">1000.00</b:LineExtensionAmount>
    <a:Item><b:Name>Denetim hizmeti</b:Name></a:Item>
    <a:Price><b:PriceAmount currencyID="TRY">1000.00</b:PriceAmount></a:Price>
  </a:InvoiceLine>
</inv:Invoice>`;

type OrderedNode = Record<string, unknown>;

/** What the XML holds, read on its own (fast-xml-parser's ordered mode): every element by path, with its text and attributes. */
interface XmlFact {
  path: Array<[string, number]>;
  text: string | null;
  attributes: Record<string, string>;
}

function xmlFacts(xml: string): XmlFact[] {
  const ordered = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
  }).parse(xml) as OrderedNode[];
  const facts: XmlFact[] = [];
  const localName = (name: string) => {
    const [prefix, local] = name.includes(':') ? name.split(':') : ['', name];
    return ['inv', 'a', 'b', 'e', 'cac', 'cbc', 'ext', ''].includes(prefix!) ? local! : name;
  };
  const walk = (nodes: OrderedNode[], path: Array<[string, number]>) => {
    const seen = new Map<string, number>();
    for (const node of nodes) {
      const name = Object.keys(node).find((key) => key !== ':@');
      if (!name || name === '#text' || name.startsWith('?')) continue;
      const local = localName(name);
      const index = seen.get(local) ?? 0;
      seen.set(local, index + 1);
      const children = node[name] as OrderedNode[];
      const elementChildren = children.filter((child) => !('#text' in child));
      const text = elementChildren.length
        ? null
        : children.map((child) => String(child['#text'])).join('');
      const attributes = (node[':@'] ?? {}) as Record<string, string>;
      const here: Array<[string, number]> = [...path, [local, index]];
      facts.push({ path: here, text, attributes });
      walk(children, here);
    }
  };
  walk(ordered, []);
  return facts;
}

/** The parsed value at an XML path: an array is indexed, a single value only answers index 0. */
function at(document: UblParsedElement, path: Array<[string, number]>): UblParsedValue | undefined {
  let current: UblParsedValue | UblParsedValue[] | undefined = document;
  for (const [name, index] of path.slice(1)) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) return undefined;
    const value = (current as UblParsedElement)[name] as
      | UblParsedValue
      | UblParsedValue[]
      | undefined;
    if (Array.isArray(value)) current = value[index];
    else current = index === 0 ? value : undefined;
  }
  return current as UblParsedValue | undefined;
}

function expectEveryElementKept(xml: string): number {
  const document = parseUblInvoiceDocument(xml);
  const facts = xmlFacts(xml);
  for (const fact of facts) {
    const where = fact.path.map(([name, index]) => `${name}[${index}]`).join('/');
    const value = at(document, fact.path);
    expect(value, where).toBeDefined();
    const ownAttributes =
      typeof value === 'object' && value !== null ? (value.$attributes ?? {}) : {};
    expect(ownAttributes, `${where} attributes`).toEqual(fact.attributes);
    if (fact.text !== null) {
      const text = typeof value === 'string' ? value : (value as { $value?: string }).$value;
      expect(text, `${where} text`).toBe(fact.text);
    }
  }
  return facts.length;
}

describe('parseUblInvoiceDocument', () => {
  it('keeps every element, attribute and text of a signed invoice, extensions included', () => {
    expect(expectEveryElementKept(SIGNED)).toBeGreaterThan(90);
  });

  it.each(VARIANTS)('keeps every element, attribute and text of a built %s invoice', (_, input) => {
    expectEveryElementKept(buildUblInvoiceXml(input));
  });

  it('gives an element the schema lets repeat as an array, a single one as a value', () => {
    const document = parseUblInvoiceDocument(SIGNED);
    expect(document.Note).toEqual(['  Hakedis 3 & teminat  ']);
    expect(document.TaxTotal).toHaveLength(1);
    expect(document.InvoiceLine).toHaveLength(1);
    const supplier = document.AccountingSupplierParty as UblParsedElement;
    const party = supplier.Party as UblParsedElement;
    expect(party.PartyIdentification).toHaveLength(2);
    expect(Array.isArray(party.PartyName)).toBe(false);
    expect(Array.isArray(document.LegalMonetaryTotal)).toBe(false);
    const total = (document.TaxTotal as UblParsedElement[])[0]!;
    expect(total.TaxSubtotal).toHaveLength(1);
  });

  it('keeps texts as written and names elements of other namespaces as written', () => {
    const document = parseUblInvoiceDocument(SIGNED);
    expect(document.IssueTime).toBe('14:37:12.250+03:00');
    expect(document.AccountingCost).toBe('Proje <A> gideri');
    const subtotal = (
      (document.TaxTotal as UblParsedElement[])[0]!.TaxSubtotal as UblParsedElement[]
    )[0]!;
    const scheme = (subtotal.TaxCategory as UblParsedElement).TaxScheme as UblParsedElement;
    expect(scheme.TaxTypeCode).toBe('0015');
    expect(subtotal.TaxAmount).toEqual({ $value: '200.00', $attributes: { currencyID: 'TRY' } });
    const extension = (
      (document.UBLExtensions as UblParsedElement).UBLExtension as UblParsedElement[]
    )[0]!;
    const signature = (extension.ExtensionContent as UblParsedElement)[
      'ds:Signature'
    ] as UblParsedElement;
    expect(signature.$attributes).toEqual({ Id: 'Signature_1' });
    expect((signature['ds:SignedInfo'] as UblParsedElement)['ds:Reference']).toHaveLength(2);
    expect(document.$attributes?.['xsi:schemaLocation']).toBe(`${NS.inv} UBL-Invoice-2.1.xsd`);
  });

  it.each(VARIANTS)('writes a parsed %s invoice back to the same document', (_, input) => {
    const document = parseUblInvoiceDocument(buildUblInvoiceXml(input));
    expect(parseUblInvoiceDocument(toUblXml(document))).toEqual(document);
  });

  it('refuses a DOCTYPE and a document that is not an Invoice', () => {
    const declared = `<?xml version="1.0"?><!DOCTYPE Invoice [<!ENTITY x "y">]><Invoice xmlns="${NS.inv}"/>`;
    expect(() => parseUblInvoiceDocument(declared)).toThrow(UblParseError);
    try {
      parseUblInvoiceDocument(
        `<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"/>`,
      );
      expect.unreachable();
    } catch (error) {
      expect((error as UblParseError).reason).toBe('not-invoice');
    }
  });
});

describe('parseUblInvoiceDocument with unusual and hostile input', () => {
  const invoice = (body: string) =>
    `<Invoice xmlns="${NS.inv}" xmlns:cac="${NS.cac}" xmlns:cbc="${NS.cbc}" xmlns:ext="${NS.ext}">${body}</Invoice>`;
  const DSIG = 'http://www.w3.org/2000/09/xmldsig#';

  it('names a signature that declares its own default namespace as written, and writes it back so', () => {
    const xml = invoice(
      `<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent>` +
        `<Signature xmlns="${DSIG}" Id="S1"><SignedInfo><Reference URI=""/></SignedInfo></Signature>` +
        `</ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions><cbc:ID>1</cbc:ID>`,
    );
    const document = parseUblInvoiceDocument(xml);
    const content = (
      (document.UBLExtensions as UblParsedElement).UBLExtension as UblParsedElement[]
    )[0]!.ExtensionContent as UblParsedElement;
    const signature = content.Signature as UblParsedElement;
    expect(signature.$attributes).toEqual({ xmlns: DSIG, Id: 'S1' });
    const written = toUblXml(document, { pretty: false });
    expect(written).toContain(`<Signature xmlns="${DSIG}" Id="S1"><SignedInfo><Reference URI=""`);
    expect(written).not.toContain('cac:Signature');
    expect(written).not.toContain('cbc:SignedInfo');
    expect(parseUblInvoiceDocument(written).UBLExtensions).toEqual(document.UBLExtensions);
  });

  it('keeps an empty aggregate an element, written back as cac', () => {
    const xml = invoice(
      '<cac:AccountingSupplierParty><cac:Party><cac:Contact/><cac:PhysicalLocation/></cac:Party></cac:AccountingSupplierParty>',
    );
    const document = parseUblInvoiceDocument(xml);
    const party = (document.AccountingSupplierParty as UblParsedElement).Party as UblParsedElement;
    expect(party.Contact).toEqual({});
    const written = toUblXml(document, { pretty: false });
    expect(written).toContain('<cac:Contact></cac:Contact>');
    expect(written).toContain('<cac:PhysicalLocation></cac:PhysicalLocation>');
    expect(parseUblInvoiceDocument(written).AccountingSupplierParty).toEqual(
      document.AccountingSupplierParty,
    );
  });

  it('keeps an element named __proto__ as data, never as the object prototype', () => {
    const document = parseUblInvoiceDocument(
      invoice('<cbc:ID>1</cbc:ID><cac:__proto__><cbc:ID>2</cbc:ID></cac:__proto__>'),
    );
    expect(Object.getPrototypeOf(document)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(document, '__proto__')).toBe(true);
    expect(({} as Record<string, unknown>).ID).toBeUndefined();
    expect(document.ID).toBe('1');
  });

  it('refuses an Invoice root outside the UBL Invoice namespace', () => {
    for (const xml of ['<Invoice><ID>1</ID></Invoice>', '<Invoice xmlns="urn:example:other"/>']) {
      try {
        parseUblInvoiceDocument(xml);
        expect.unreachable();
      } catch (error) {
        expect((error as UblParseError).reason).toBe('not-invoice');
      }
    }
  });

  it('refuses nesting deeper than the XML parser allows, and reads a wide document in linear time', () => {
    const deep = invoice(
      `<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent>${'<a>'.repeat(5000)}x${'</a>'.repeat(5000)}` +
        `</ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>`,
    );
    expect(() => parseUblInvoiceDocument(deep)).toThrow(/nested/i);
    const timed = (count: number) => {
      const xml = invoice('<cbc:Note>a</cbc:Note>'.repeat(count));
      const start = performance.now();
      expect(parseUblInvoiceDocument(xml).Note).toHaveLength(count);
      return performance.now() - start;
    };
    timed(5_000);
    const small = timed(10_000);
    const large = timed(40_000);
    // Four times the input may take about four times as long; a quadratic reader would take sixteen.
    expect(large).toBeLessThan(Math.max(small, 5) * 10);
  });
});

describe('InvoiceParser issue time', () => {
  it('gives cbc:IssueTime as written, empty when absent', () => {
    expect(new InvoiceParser().parse(SIGNED).issueTime).toBe('14:37:12.250+03:00');
    const withoutTime = SIGNED.replace(/<b:IssueTime>[^<]*<\/b:IssueTime>/, '');
    expect(new InvoiceParser().parse(withoutTime).issueTime).toBe('');
  });
});
