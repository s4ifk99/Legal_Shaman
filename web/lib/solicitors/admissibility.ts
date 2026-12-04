/**
 * Which index documents may be offered as "a solicitor for you", plus de-duplication.
 *
 * The SRA index holds ~25k "organisations": real authorised law firms, but also in-house
 * entities, overseas companies, regulators and people (e.g. a gambling regulator that carried
 * synthetic "Employment Law" tags). The register's own authorisation flag survives in the
 * document's `searchText` as a bare `YES` line (it is the AuthorisationStatus field), and is
 * absent for the non-firms — that is the reliable "SRA-authorised" signal in the index.
 */

export type RawDoc = Record<string, unknown>;

const UK_COUNTRIES = new Set(["england", "wales", "scotland", "northern ireland", "united kingdom", "uk", "great britain", ""]);

/** Name patterns for bodies that must never be offered as a solicitor, even if tagged. */
const NON_FIRM_NAME =
  /crown prosecution service|\bcps\b|crown office and procurator|serious fraud office|care quality commission|\bcqc\b|ofsted|health and safety executive|\bhse\b|information commissioner|solicitors regulation authority|gambling control|gambling commission|\bnhs\b|\bccg\b|\bintegrated care board\b|\bcouncil\b|police\b.*(?:authority|service)|ombudsman/i;

export function isSraAuthorised(doc: RawDoc): boolean {
  const text = String(doc.searchText || "");
  return /(?:^|\n)\s*YES\s*(?:\n|$)/i.test(text);
}

export function isUkBased(doc: RawDoc): boolean {
  return UK_COUNTRIES.has(String(doc.country || "").trim().toLowerCase());
}

export function hasLegalPracticeArea(doc: RawDoc): boolean {
  return Array.isArray(doc.practiceAreas) && (doc.practiceAreas as unknown[]).length > 0;
}

/** An authorised, UK-based law firm that declares at least one practice area. */
export function isAdmissibleSraFirm(doc: RawDoc): boolean {
  const name = String(doc.title || doc.displayName || "");
  if (!name || NON_FIRM_NAME.test(name)) return false;
  return isSraAuthorised(doc) && isUkBased(doc) && hasLegalPracticeArea(doc);
}

const LEGAL_SUFFIX = /\b(limited|ltd|llp|llc|lp|plc|solicitors?|lawyers?|law|legal|services?|and co|company|co|the)\b/g;

/** "Good Law Project Limited" and "Good Law Project" → same key. */
export function normaliseFirmName(name: string): string {
  return String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(LEGAL_SUFFIX, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function outwardCode(postcode: string): string {
  return (String(postcode || "").toUpperCase().replace(/\s+/g, "").match(/^([A-Z]{1,2}\d[A-Z\d]?)\d[A-Z]{2}$/)?.[1] ??
    String(postcode || "").toUpperCase().split(/\s+/)[0] ??
    "");
}

/** Dedupe key: same trading name at the same postcode district is the same firm. */
export function firmDedupeKey(name: string, postcode: string): string {
  const n = normaliseFirmName(name) || String(name || "").toLowerCase();
  return `${n}|${outwardCode(postcode)}`;
}

/** Keep the first of each key (callers sort best-first beforehand). */
export function dedupeBy<T>(rows: T[], keyOf: (r: T) => string[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    const keys = keyOf(r).filter(Boolean);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    out.push(r);
  }
  return out;
}
