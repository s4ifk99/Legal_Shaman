import carersResources from "@/data/signposting-carers.json";
import type { SignpostCategory, SignpostLink } from "@/lib/signpost/signpost-categories";
import {
  detectCarersRegion,
  type CarersRegion,
} from "@/lib/signpost/dorset-bcp-region";

export type { CarersRegion };
export { detectCarersRegion };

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

function dorsetCategory(): SignpostCategory {
  const dorset = carersResources.dorset;
  return {
    slug: "dorset-council-area",
    title: dorset.title,
    description: dorset.intro,
    links: buildLinks(dorset.resources as RawResource[]),
  };
}

function bcpCategory(): SignpostCategory {
  const bcp = carersResources.bcp;
  return {
    slug: "bcp-area",
    title: bcp.title,
    description: bcp.intro,
    links: buildLinks(bcp.resources as RawResource[]),
  };
}

function nationalBase(): SignpostCategory[] {
  const sections = carersResources.sections as RawSection[];
  return sections.map((section) => ({
    slug: slugify(section.title),
    title: section.title,
    description:
      SECTION_DESCRIPTIONS[section.title] ??
      `Useful free contacts for ${section.title.toLowerCase()}.`,
    links: buildLinks(section.resources),
  }));
}

export function buildCarersCategories(region: CarersRegion = "national"): SignpostCategory[] {
  const base = nationalBase();

  if (region === "dorset") {
    return [dorsetCategory(), ...base];
  }

  if (region === "bcp") {
    return [bcpCategory(), ...base];
  }

  if (region === "ambiguous") {
    return [
      {
        slug: "local-authority-check",
        title: "Check which council covers you",
        description:
          "This postcode district spans more than one local authority. Confirm whether the cared for person lives in the Dorset Council area or BCP, then use the matching service first.",
        links: [
          ...dorsetCategory().links,
          ...bcpCategory().links,
        ],
      },
      dorsetCategory(),
      bcpCategory(),
      ...base,
    ];
  }

  return base;
}
