/**
 * Optional sections that blog drafts carry into the wiki markdown and that the
 * public article renders from `page.content` (the index keeps full content, so
 * these survive a re-index without schema changes).
 */
export type WikiExtraSection = { intro: string[]; bullets: string[] };

export type WikiExtraSections = {
  law: WikiExtraSection | null;
  howWeHelp: WikiExtraSection | null;
  nextStep: WikiExtraSection | null;
  disclaimer: string | null;
};

export const WIKI_EXTRA_HEADINGS = {
  law: "What the law says in England and Wales",
  howWeHelp: "How Legal Shaman helps",
  nextStep: "Next step",
  disclaimer: "Disclaimer",
} as const;

/**
 * Optional H2s rendered between Key information and Practical guidance,
 * in the order they appear in the markdown. "Meta description" is never rendered.
 */
export const WIKI_MID_HEADINGS = [
  WIKI_EXTRA_HEADINGS.law,
  WIKI_EXTRA_HEADINGS.howWeHelp,
  "Shared driveway rules",
  "Who pays for repairs",
  "Comprehensive versus third party, fire and theft",
  "FAQ",
] as const;

export type WikiMidSection = {
  title: string;
  section: WikiExtraSection;
};

function sectionBody(content: string, heading: string): string | null {
  const chunks = content.split(/^##\s+/m);
  for (const part of chunks.slice(1)) {
    const nl = part.indexOf("\n");
    const head = (nl === -1 ? part : part.slice(0, nl)).trim();
    if (head.toLowerCase() === heading.toLowerCase()) {
      return nl === -1 ? "" : part.slice(nl + 1).trim();
    }
  }
  return null;
}

function toSection(body: string | null): WikiExtraSection | null {
  if (!body) return null;
  const intro: string[] = [];
  const bullets: string[] = [];
  for (const raw of body.split(/\n{2,}/)) {
    const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (/^[-*]\s+/.test(line)) bullets.push(line.replace(/^[-*]\s+/, ""));
    }
    const prose = lines.filter((l) => !/^[-*]\s+/.test(l)).join(" ");
    if (prose) intro.push(prose);
  }
  if (!intro.length && !bullets.length) return null;
  return { intro, bullets };
}

export function extractWikiExtraSections(content: string | undefined | null): WikiExtraSections {
  const md = content ?? "";
  const disclaimer = sectionBody(md, WIKI_EXTRA_HEADINGS.disclaimer);
  return {
    law: toSection(sectionBody(md, WIKI_EXTRA_HEADINGS.law)),
    howWeHelp: toSection(sectionBody(md, WIKI_EXTRA_HEADINGS.howWeHelp)),
    nextStep: toSection(sectionBody(md, WIKI_EXTRA_HEADINGS.nextStep)),
    disclaimer: disclaimer ? disclaimer.replace(/\s+/g, " ").trim() : null,
  };
}

function headingIndex(content: string, heading: string): number {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^##\\s+${escaped}\\s*$`, "im");
  const m = content.match(re);
  return m?.index ?? -1;
}

export function extractWikiMidSections(content: string | undefined | null): WikiMidSection[] {
  const md = content ?? "";
  const rows: Array<WikiMidSection & { index: number }> = [];
  for (const title of WIKI_MID_HEADINGS) {
    const section = toSection(sectionBody(md, title));
    if (!section) continue;
    const index = headingIndex(md, title);
    rows.push({ title, section, index: index < 0 ? 9999 : index });
  }
  rows.sort((a, b) => a.index - b.index);
  return rows.map(({ title, section }) => ({ title, section }));
}

