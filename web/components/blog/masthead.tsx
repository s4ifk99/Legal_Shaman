type MastheadProps = {
  editionLabel?: string;
};

export function BlogMasthead({ editionLabel = "England & Wales edition" }: MastheadProps) {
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
        <h1 className="bp-nameplate">Legal Shaman</h1>
        <p className="bp-nameplate-sub">Blog</p>
      </div>
      <div className="bp-dateline">
        <span>{editionLabel}</span>
        <span>{dateline}</span>
      </div>
    </header>
  );
}
