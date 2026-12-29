import Link from "next/link";
import { LegalShamanLogo } from "@/components/legal-shaman-logo";
import { SectionsBar, type BlogSectionRow } from "@/components/blog/sections-bar";

type MastheadProps = {
  editionLabel?: string;
  subtitle?: string;
  active?: "feed" | "index";
  sections?: BlogSectionRow[];
  activeCategory?: string;
  sort?: string;
};

export function BlogMasthead({
  editionLabel = "England & Wales edition",
  subtitle = "Blog",
  active = "feed",
  sections = [],
  activeCategory,
  sort,
}: MastheadProps) {
  const dateline = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });

  return (
    <header className="bp-masthead">
      <div className="bp-rule-double">
        <h1 className="bp-nameplate">
          <Link href="/blog" className="bp-nameplate-lockup no-underline">
            <LegalShamanLogo
              variant="mark"
              className="bp-nameplate-mark"
              alt=""
              priority
            />
            <span className="bp-nameplate-word">Legal Shaman</span>
          </Link>
        </h1>
        <p className="bp-nameplate-sub">{subtitle}</p>
      </div>
      <div className="bp-dateline">
        <span>{editionLabel}</span>
        <span>{dateline}</span>
      </div>
      {sections.length ? (
        <SectionsBar
          sections={sections}
          activeCategory={activeCategory}
          sort={sort}
        />
      ) : null}
      <nav className="bp-edition-nav" aria-label="Blog edition">
        <Link href="/blog" aria-current={active === "feed" ? "page" : undefined}>
          Feed
        </Link>
        <Link href="/blog/index" aria-current={active === "index" ? "page" : undefined}>
          Index
        </Link>
      </nav>
    </header>
  );
}
