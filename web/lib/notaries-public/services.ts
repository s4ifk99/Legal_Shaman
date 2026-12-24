/**
 * Canonical notarial service / document-type options for the landing card
 * and /notaries-public filters. Kept stable so Faculty Office imports can map
 * into these ids without a layout rewrite.
 */

export const NOTARY_PUBLIC_SERVICES = [
  {
    id: "apostille-legalisation",
    label: "Apostille & legalisation",
  },
  {
    id: "power-of-attorney",
    label: "Power of Attorney",
  },
  {
    id: "company-commercial",
    label: "Company & commercial documents",
  },
  {
    id: "property-overseas",
    label: "Property & overseas deeds",
  },
  {
    id: "affidavits-oaths",
    label: "Affidavits & oaths",
  },
  {
    id: "certified-copies",
    label: "Certified copies",
  },
] as const;

export type NotaryPublicServiceId = (typeof NOTARY_PUBLIC_SERVICES)[number]["id"];

const SERVICE_IDS = new Set<string>(NOTARY_PUBLIC_SERVICES.map((s) => s.id));

export function parseNotaryPublicService(
  value: string | undefined | null,
): NotaryPublicServiceId | "" {
  const id = (value ?? "").trim().toLowerCase();
  if (SERVICE_IDS.has(id)) return id as NotaryPublicServiceId;
  return "";
}

export function notaryPublicServiceLabel(
  value: string | undefined | null,
): string {
  const id = parseNotaryPublicService(value);
  if (!id) return "";
  return NOTARY_PUBLIC_SERVICES.find((s) => s.id === id)?.label ?? id;
}
