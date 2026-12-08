import type { UblValidationIssue } from './types';

export type UblParseErrorReason = 'doctype-not-allowed' | 'not-invoice';

/**
 * Thrown by `InvoiceParser.parse` and `parseUblInvoiceDocument` for a document they refuse to read: one with a
 * DOCTYPE or an ENTITY declaration (UBL-TR invoices have neither; a declared entity can expand without bound or reach
 * outside the document), and by `parseUblInvoiceDocument` for one whose root is not a UBL Invoice.
 */
export class UblParseError extends Error {
  readonly reason: UblParseErrorReason;

  constructor(reason: UblParseErrorReason, message: string) {
    super(message);
    this.name = 'UblParseError';
    this.reason = reason;
  }
}

/** Thrown by the calculator, the builder and `assertValidUblInvoiceInput`; `issues` lists every problem. */
export class UblValidationError extends Error {
  readonly issues: UblValidationIssue[];

  constructor(issues: UblValidationIssue[]) {
    super(
      `Invalid UBL-TR invoice input: ${issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ')}`,
    );
    this.name = 'UblValidationError';
    this.issues = issues;
  }
}
