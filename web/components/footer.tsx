import Link from "next/link";
import { Star, Youtube } from "lucide-react";
import { mailtoQuestions, QUESTIONS_EMAIL } from "@/lib/site/contact-emails";
import { trustpilotUrl, youtubeUrl } from "@/lib/site/social-links";
import { LegalShamanLogo } from "@/components/legal-shaman-logo";

const linkClass =
  "text-sm text-primary-foreground/75 transition-colors hover:text-gold";

const socialLinkClass =
  "inline-flex items-center gap-2 text-sm text-primary-foreground/75 transition-colors hover:text-gold";

const navLinks = [
  { href: "/ask-the-shaman", label: "Ask the Shaman" },
  { href: "/direct-access-barristers", label: "Direct Access" },
  { href: "/notaries-public", label: "Notaries Public" },
  { href: "/blog", label: "Blog" },
  { href: "/financing", label: "Financing" },
  { href: "/signposting", label: "Signpost" },
  { href: "/my-case", label: "Your case" },
  { href: "/for-firms", label: "For firms" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
] as const;

export function Footer() {
  return (
    <footer className="relative border-t border-gold/25 bg-primary text-primary-foreground">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:py-12">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between lg:gap-12">
          <div className="flex shrink-0 flex-col items-center gap-4 sm:items-start">
            <Link href="/" className="inline-flex" aria-label="Legal Shaman home">
              <LegalShamanLogo
                tone="onDark"
                className="h-auto w-[min(16rem,78vw)] sm:w-[min(18rem,42vw)]"
              />
            </Link>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:justify-start">
              <a
                href={youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Legal Shaman on YouTube (opens in new tab)"
                className={socialLinkClass}
              >
                <Youtube className="h-4 w-4 shrink-0" aria-hidden />
                YouTube
              </a>
              <a
                href={trustpilotUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Legal Shaman reviews on Trustpilot (opens in new tab)"
                className={socialLinkClass}
              >
                <Star className="h-4 w-4 shrink-0" aria-hidden />
                Trustpilot
              </a>
              <Link
                href="https://www.linkedin.com/in/aleemthedreamm/"
                className={socialLinkClass}
              >
                LinkedIn
              </Link>
            </div>
          </div>

          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 lg:max-w-xl lg:justify-end"
          >
            {navLinks.map((item) => (
              <Link key={item.href} href={item.href} className={linkClass}>
                {item.label}
              </Link>
            ))}
            <a href={mailtoQuestions("Question about Legal Shaman")} className={linkClass}>
              Questions
            </a>
          </nav>
        </div>

        <div className="mt-8 space-y-4 border-t border-primary-foreground/15 pt-8 sm:mt-10">
          <p className="mx-auto max-w-3xl text-center text-sm leading-relaxed text-primary-foreground/75">
            Legal Shaman is the UK&apos;s agentic legal directory. Find legal information, financing
            options, matched providers, reviews and costs, then build a calm plan for your dispute.
            We help you find solicitors,{" "}
            <strong className="font-semibold text-gold">free</strong> services,{" "}
            <strong className="font-semibold text-gold">legal aid</strong>, pro bono help, and
            charitable organisations across the UK.
          </p>
          <p className="mx-auto max-w-3xl text-center text-xs leading-relaxed text-primary-foreground/60">
            This site does not provide legal advice. Always consult with a qualified solicitor for
            legal matters. For urgent legal issues, contact Citizens Advice on 0800 144 8848.
          </p>
          <div className="mx-auto max-w-3xl space-y-2">
            <p className="text-center text-sm text-primary-foreground/80">
              Questions?{" "}
              <a
                href={mailtoQuestions()}
                className="font-medium text-gold underline underline-offset-2 hover:text-gold/90"
              >
                {QUESTIONS_EMAIL}
              </a>
            </p>
            <p className="text-center text-xs leading-relaxed text-primary-foreground/65">
              If you have any comments about our WEB page, you can write us at the address shown
              above. However, due to the limited number of personnel in our corporate office, we are
              unable to provide a direct response.
            </p>
          </div>
          <p className="pt-2 text-center text-xs text-primary-foreground/45">
            &copy; 2026 Legal Shaman. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
