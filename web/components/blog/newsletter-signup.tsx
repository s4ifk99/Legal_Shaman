import Link from "next/link";

const SUBSTACK_EMBED_URL = "https://legalshaman.substack.com/embed";
const SUBSTACK_HOME_URL = "https://legalshaman.substack.com";

type NewsletterSignupProps = {
  /** sidebar = compact rail; footer = full-width end of post */
  variant?: "sidebar" | "footer";
};

export function NewsletterSignup({ variant = "sidebar" }: NewsletterSignupProps) {
  const labelId = `bp-newsletter-label-${variant}`;

  return (
    <section
      className={`bp-newsletter${variant === "footer" ? " bp-newsletter-footer" : ""}`}
      aria-labelledby={labelId}
    >
      <h2 id={labelId} className="bp-section-label">
        The Legal Shaman newsletter
      </h2>
      <p className="bp-deck mt-2">
        Free signposting notes and who helps guides, delivered by Substack.
      </p>

      <div className="bp-newsletter-embed mt-3">
        <iframe
          src={SUBSTACK_EMBED_URL}
          title="Subscribe to The Legal Shaman newsletter on Substack"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>

      <p className="bp-meta mt-2">
        Your email goes to Substack. We do not store it.{" "}
        <Link href="/privacy">Privacy</Link>
        {" · "}
        <a href={SUBSTACK_HOME_URL} target="_blank" rel="noopener noreferrer">
          Open newsletter
        </a>
      </p>
    </section>
  );
}
