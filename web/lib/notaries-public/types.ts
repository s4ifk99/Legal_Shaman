/** Practising notaries snapshot (Faculty Office England & Wales, when imported). */

export type NotaryPublicListing = {
  id: string;
  name: string;
  /** Firm or practice name when distinct from the notary. */
  practiceName: string | null;
  town: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  /** Nation / register jurisdiction. */
  jurisdiction: "england-wales" | "scotland" | "northern-ireland" | string;
  /** Canonical service ids from NOTARY_PUBLIC_SERVICES (and optional free text). */
  services: string[];
  /** Optional notes from the source register (e.g. disciplinary notice flag). */
  notes: string | null;
};

export type NotariesPublicDataset = {
  source: string;
  generatedAt: string | null;
  /** awaiting_faculty_office_spreadsheet until the Faculty Office export is loaded. */
  status: "awaiting_faculty_office_spreadsheet" | "ready" | string;
  notariesCount: number;
  notaries: NotaryPublicListing[];
  services: string[];
};

export type NotariesPublicSearchFilters = {
  q?: string;
  service?: string;
  location?: string;
  page?: number;
  pageSize?: number;
};

export type NotariesPublicSearchResult = {
  items: NotaryPublicListing[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  services: string[];
  towns: string[];
  hasLocalListings: boolean;
  meta: {
    source: string;
    generatedAt: string | null;
    status: string;
    notariesCount: number;
  };
};

export type NotaryOfficialRegister = {
  id: string;
  label: string;
  jurisdiction: string;
  href: string;
  note: string;
};
