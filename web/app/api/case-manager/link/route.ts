import { NextResponse } from "next/server";
import { accountsPrisma } from "@/lib/db/accounts";
import { verifyLink } from "@/lib/case-manager/tokens";
import { routeClientReply } from "@/lib/case-manager/inbound";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function page(title: string, body: string, form?: string) {
  return new NextResponse(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>' +
      title +
      '</title></head><body style="font-family:system-ui;max-width:36rem;margin:3rem auto;padding:0 1rem"><h1>' +
      title +
      "</h1><p>" +
      body +
      "</p>" +
      (form || "") +
      "</body></html>",
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

/** One-click links from client emails. GET shows a confirm button (so mail scanners can't trigger it); POST acts. */
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get("t") || "";
  const p = verifyLink(t);
  if (!p) return page("Link expired", "This link is invalid or has expired. Open your case page instead.");
  if (p.a === "route") {
    const svc = p.s ? await accountsPrisma.caseService.findFirst({ where: { id: p.s, managedCaseId: p.c }, select: { name: true } }) : null;
    if (!svc || !p.m) return page("Link expired", "This link is invalid. Open your case page instead.");
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] as string);
    return page(
      "Send your reply to " + esc(svc.name) + "?",
      "In Approval mode it becomes a draft for you to approve first.",
      '<form method="post"><input type="hidden" name="t" value="' + esc(t) + '"><button style="padding:.6rem 1rem;font-size:1rem">Send to ' + esc(svc.name) + "</button></form>",
    );
  }
  if (p.a === "review") return NextResponse.redirect(new URL("/case-manager/" + p.c + (p.m ? "#msg-" + p.m : ""), req.url));
  return page(
    p.a === "pause" ? "Pause your agent?" : "Resume your agent?",
    p.a === "pause" ? "Your agent will stop sending emails until you resume it. Drafts stay saved." : "Your agent will carry on within the limits you agreed.",
    '<form method="post"><input type="hidden" name="t" value="' + t.replace(/"/g, "") + '"><button style="padding:.6rem 1rem;font-size:1rem">' + (p.a === "pause" ? "Pause my agent" : "Resume my agent") + "</button></form>",
  );
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const t = String(form?.get("t") || "");
  const p = verifyLink(t);
  if (!p) return page("Link expired", "This link is invalid or has expired.");
  if (p.a === "pause" || p.a === "resume") {
    await accountsPrisma.managedCase.updateMany({
      where: { id: p.c },
      data: { agentPaused: p.a === "pause", agentPausedReason: p.a === "pause" ? "paused by client (email link)" : null },
    });
  }
  if (p.a === "route") {
    if (!p.m || !p.s) return page("Link expired", "This link is invalid.");
    const r = await routeClientReply(p.c, p.m, p.s);
    const msg = r === "routed" ? "Thanks. Your reply is on its way to that service (or waiting for your approval)." : r === "already_routed" || r === "not_found" ? "This reply has already been sent on, or the link is no longer valid." : "We couldn't find that service.";
    return page("Your reply", msg + ' <a href="/case-manager/' + p.c + '">Open your case</a>');
  }
  return page(p.a === "pause" ? "Your agent is paused" : "Your agent is running again", '<a href="/case-manager/' + p.c + '">Open your case</a>');
}
