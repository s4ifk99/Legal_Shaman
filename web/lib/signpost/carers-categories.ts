import carersResources from "@/data/signposting-carers.json";
import type { SignpostCategory, SignpostLink } from "@/lib/signpost/signpost-categories";

type RawResource = {
  name: string;
  phone?: string;
  description?: string;
  url?: string;
};

type RawSection = {
  title: string;
  resources: RawResource[];
};

export type CarersRegion = "national" | "dorset" | "bcp";

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function buildLinks(resources: RawResource[]): SignpostLink[] {
  return resources
    .filter((resource) => Boolean(resource.url))
    .map((resource) => {
      const noteParts = [
        resource.description?.trim(),
        resource.phone ? `Tel: ${resource.phone}` : "",
      ].filter(Boolean);
      return {
        label: resource.name,
        url: resource.url as string,
        note: noteParts.length ? noteParts.join(" · ") : undefined,
      };
    });
}

const SECTION_DESCRIPTIONS: Record<string, string> = {
  "Start here": "National free doors for unpaid carers.",
  "Benefits for carers": "Carer's Allowance, Carer's Credit and challenge routes.",
  "Care Act assessments and funding": "Assessments, CHC and the Ombudsman.",
  "Work and carers' rights": "Carer's leave, flexible working and Acas.",
  "Planning ahead (LPA and wills)": "Lasting power of attorney and the OPG.",
  "Young carers": "Young carer services and age rules for benefits.",
};

export function buildCarersCategories(region: CarersRegion = "national"): SignpostCategory[] {
  const sections = carersResources.sections as RawSection[];
  const base = sections.map((section) => ({
    slug: slugify(section.title),
    title: section.title,
    description:
      SECTION_DESCRIPTIONS[section.title] ??
      `Useful free contacts for ${section.title.toLowerCase()}.`,
    links: buildLinks(section.resources),
  }));

  if (region === "dorset") {
    const dorset = carersResources.dorset;
    return [
      {
        slug: "dorset-council-area",
        title: dorset.title,
        description: dorset.intro,
        links: buildLinks(dorset.resources as RawResource[]),
      },
      ...base,
    ];
  }

  if (region === "bcp") {
    const bcp = carersResources.bcp;
    return [
      {
        slug: "bcp-area",
        title: bcp.title,
        description: bcp.intro,
        links: buildLinks(bcp.resources as RawResource[]),
      },
      ...base,
    ];
  }

  return base;
}

/**
 * Detect Dorset Council vs BCP vs national from a region query or free text location.
 * BH postcodes often serve BCP; DT is typically Dorset Council. Place names override.
 */
export function detectCarersRegion(input: {
  region?: string | null;
  location?: string | null;
}): CarersRegion {
  const region = (input.region || "").trim().toLowerCase();
  if (region === "dorset") return "dorset";
  if (region === "bcp" || region === "bournemouth" || region === "poole") return "bcp";

  const location = (input.location || "").trim().toLowerCase();
  if (!location) return "national";

  if (/\b(bcp|bournemouth|christchurch|poole)\b/.test(location)) return "bcp";
  if (/\bdorset\b/.test(location)) return "dorset";

  const outward = location.match(/\b([a-z]{1,2}\d{1,2}[a-z]?)\b/i)?.[1]?.toUpperCase() ?? "";
  if (outward.startsWith("DT")) return "dorset";
  if (outward.startsWith("BH")) return "bcp";

  return "national";
}
