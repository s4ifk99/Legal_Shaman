"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";

const IFRAME_SNIPPET =
  '<iframe src="https://www.legalshaman.com/embed/signpost" width="100%" height="640" style="border:0;border-radius:12px"></iframe>';

const CARERS_IFRAME_SNIPPET =
  '<iframe src="https://www.legalshaman.com/embed/signpost/carers?region=dorset" width="100%" height="720" style="border:0;border-radius:12px" title="Legal Shaman Carers Signpost"></iframe>';

const HTML_SNIPPET = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Legal Shaman Signpost</title>
  </head>
  <body style="margin:0;padding:16px;font-family:system-ui,sans-serif;background:#faf9f7;">
    ${IFRAME_SNIPPET}
  </body>
</html>
`;

const CARERS_HTML_SNIPPET = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Legal Shaman Carers Signpost</title>
  </head>
  <body style="margin:0;padding:16px;font-family:system-ui,sans-serif;background:#faf9f7;">
    ${CARERS_IFRAME_SNIPPET}
  </body>
</html>
`;

export function SignpostInstallPanel() {
  const [copied, setCopied] = useState<"default" | "carers" | null>(null);

  async function copySnippet(kind: "default" | "carers") {
    const text = kind === "carers" ? CARERS_IFRAME_SNIPPET : IFRAME_SNIPPET;
    await navigator.clipboard.writeText(text);
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 2000);
  }

  function downloadHtml(kind: "default" | "carers") {
    const blob = new Blob([kind === "carers" ? CARERS_HTML_SNIPPET : HTML_SNIPPET], {
      type: "text/html;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      kind === "carers"
        ? "legal-shaman-carers-signpost-embed.html"
        : "legal-shaman-signpost-embed.html";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="font-serif text-lg font-semibold text-foreground">General Signpost</h2>
        <pre className="overflow-x-auto rounded-xl border border-gold/30 bg-muted/40 p-4 text-sm text-foreground">
          <code>{IFRAME_SNIPPET}</code>
        </pre>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={() => void copySnippet("default")} className="gap-2">
            {copied === "default" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied === "default" ? "Copied" : "Copy iframe code"}
          </Button>
          <Button type="button" variant="outline" onClick={() => downloadHtml("default")} className="gap-2">
            <Download className="h-4 w-4" />
            Download HTML snippet
          </Button>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-serif text-lg font-semibold text-foreground">Carers Signpost (Dorset)</h2>
        <p className="text-sm text-muted-foreground">
          Free help only. Use <code className="text-xs">?region=dorset</code> for Help & Care
          first, or omit region and let the town/postcode field detect Dorset (DT / BH19 / BH20) or
          BCP.
        </p>
        <pre className="overflow-x-auto rounded-xl border border-gold/30 bg-muted/40 p-4 text-sm text-foreground">
          <code>{CARERS_IFRAME_SNIPPET}</code>
        </pre>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={() => void copySnippet("carers")} className="gap-2">
            {copied === "carers" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied === "carers" ? "Copied" : "Copy carers iframe"}
          </Button>
          <Button type="button" variant="outline" onClick={() => downloadHtml("carers")} className="gap-2">
            <Download className="h-4 w-4" />
            Download carers HTML
          </Button>
        </div>
      </section>
    </div>
  );
}
