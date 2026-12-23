/** Verified Direct Access (Public Access) barristers from the BSB register + chambers verification. */

export type DirectAccessVerificationStatus = "verified" | "partial" | string;

export type DirectAccessChambers = {
  id: string;
  name: string;
  website: string | null;
  contactUrl: string | null;
  publicAccessUrl: string | null;
  email: string | null;
  phone: string | null;
  town: string | null;
  postcode: string | null;
  verificationStatus: DirectAccessVerificationStatus;
  barristerCount?: number | null;
};

export type DirectAccessBarrister = {
  id: string;
  name: string;
  title: string | null;
  forenames: string | null;
  surname: string | null;
  honours: string | null;
  dateOfCall: string | null;
  memberStatus: string | null;
  conductOfLitigation: boolean;
  areasOfPractice: string[];
  chambersId: string;
  chambersName: string;
  town: string | null;
  postcode: string | null;
  phone: string | null;
};

export type DirectAccessDataset = {
  source: string;
  generatedAt: string;
  chambersCount: number;
  barristersCount: number;
  chambers: DirectAccessChambers[];
  barristers: DirectAccessBarrister[];
  areasOfPractice: string[];
};

/** Barrister row joined with chambers contact details for UI / matching. */
export type DirectAccessListing = DirectAccessBarrister & {
  chambers: DirectAccessChambers;
};

export type DirectAccessHit = {
  id: string;
  title: string;
  type: string;
  blurb: string;
  url?: string;
  phone?: string;
  email?: string;
  city?: string;
  postcode?: string;
  score: number;
  areasOfPractice: string[];
  conductOfLitigation: boolean;
  dateOfCall?: string | null;
  chambersName: string;
  chambersWebsite?: string | null;
  publicAccessUrl?: string | null;
  contactUrl?: string | null;
};

export type DirectAccessSearchFilters = {
  q?: string;
  area?: string;
  location?: string;
  conductOfLitigation?: boolean | null;
  page?: number;
  pageSize?: number;
};

export type DirectAccessSearchResult = {
  items: DirectAccessListing[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  areasOfPractice: string[];
  towns: string[];
  meta: {
    source: string;
    generatedAt: string;
    chambersCount: number;
    barristersCount: number;
  };
};
