import { mediationFreeSchemes } from "@/lib/search/mediation-directory-routes";

export function MediationFreeSchemes({ area }: { area: string }) {
  const schemes = mediationFreeSchemes(area);
  if (!schemes.length) return null;

  return (
    <div className="mb-4 rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-4 text-sm dark:border-emerald-900/40 dark:bg-emerald-950/20">
      <p className="font-medium text-foreground">Free mediation schemes first</p>
      <ul className="mt-2 space-y-2">
        {schemes.map((scheme) => (
          <li key={scheme.href}>
            <a
              href={scheme.href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
            >
              {scheme.label}
            </a>
            <p className="text-muted-foreground">{scheme.note}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
