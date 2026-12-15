/**
 * Directory category pages (/category/[slug]) filled with free Pro Bono Week
 * guide resources, plus visibility (empty categories are hidden) and paging.
 * Kept out of lib/data.ts because client components import that module.
 */
import {
  categories,
  getAllSubcategories,
  getCategoryInfo,
  getListingsBySubcategory,
  type Listing,
} from "@/lib/data";
import {
  guideResourcesForCategory,
  guideSourceLabel,
  nationCoverageLabel,
  type GuideResource,
} from "@/lib/probono/guide-dataset";

/** Drop PDF-extraction leftovers such as "Contact: o o." Phone numbers stay on the listing. */
function publicGuideBlurb(blurb: string): string {
  const cleaned = blurb.replace(/\s*Contact:\s*o[\s\S]*$/i, "").trim();
  return cleaned || blurb;
}

function guideResourceToListing(r: GuideResource, slug: string, parentCategory: string): Listing {
  return {
    id: `guide:${r.id}`,
    businessName: r.name,
    contactName: r.proBono ? "Free / pro bono legal help" : "Free advice and support",
    phone: r.phone ?? "",
    email: "",
    address: "",
    city: "",
    postcode: "",
    category: parentCategory,
    subcategory: slug,
    description: publicGuideBlurb(r.blurb),
    website: r.url,
    isFree: true,
    isSponsored: false,
    isGuideResource: true,
    eligibility: r.eligibility,
    coverageLabel: nationCoverageLabel(r.nations) ?? undefined,
    sourceLabel: guideSourceLabel(r),
  };
}

/** Free Pro Bono Week guide resources that fill a directory category. */
export function getGuideListingsForCategory(slug: string): Listing[] {
  const info = getCategoryInfo(slug);
  if (!info) return [];
  return guideResourcesForCategory(slug).map((r) => guideResourceToListing(r, slug, info.parentCategory));
}

/**
 * Everything shown on /category/[slug]: guide resources (free, Tier A first) then
 * the directory / legal-aid listings for that subcategory.
 */
export function getCategoryListings(slug: string): Listing[] {
  return [...getGuideListingsForCategory(slug), ...getListingsBySubcategory(slug)];
}

const categoryCountCache = new Map<string, number>();
export function getCategoryListingCount(slug: string): number {
  const hit = categoryCountCache.get(slug);
  if (hit !== undefined) return hit;
  const n = getCategoryListings(slug).length;
  categoryCountCache.set(slug, n);
  return n;
}

/** Categories with no listings at all are hidden from navigation, search and the sitemap. */
export function isCategoryVisible(slug: string): boolean {
  return getCategoryListingCount(slug) > 0;
}

export const CATEGORY_PAGE_SIZE = 50;

export function paginate<T>(items: T[], page: number, pageSize = CATEGORY_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1), totalPages);
  const start = (current - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page: current, totalPages, total: items.length, pageSize };
}


export function getVisibleSubcategories(): ReturnType<typeof getAllSubcategories> {
  return getAllSubcategories().filter((s) => isCategoryVisible(s.slug));
}

/** Parent category → visible subcategories (for the homepage "Areas of Practice" grid). */
export function getVisibleCategoryTree(): Array<[string, Array<{ name: string; slug: string; free?: boolean }>]> {
  return Object.entries(categories)
    .map(([parent, items]) => [parent, (items as Array<{ name: string; slug: string; free?: boolean }>).filter((i) => isCategoryVisible(i.slug))] as [string, Array<{ name: string; slug: string; free?: boolean }>])
    .filter(([, items]) => items.length > 0);
}
