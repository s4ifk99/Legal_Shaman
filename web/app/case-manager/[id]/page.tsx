"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { CASE_MANAGER_DISPLAY_NAME, CASE_MANAGER_PRICE_LABEL } from "@/lib/case-manager/config";

type Service = {
  id: string; providerRef: string; tier: string; name: string; email: string | null; phone: string | null; website: string | null;
  reason: string | null; bookingMethod: string; approved: boolean; status: string; costQuote: string | null; appointmentText: string | null;
};
type Message = {
  id: string; caseServiceId: string | null; direction: string; kind: string; status: string; approvalStatus: string; subject: string; body: string;
  sendAfter: string | null; aiSummary: string | null; classification: string | null; needsReview: boolean; createdAt: string; error: string | null;
};
type Profile = { providerRef: string; bookingUrl: string | null; bookingMethod: string | null; phone: string | null; hours: string | null; costsText: string | null; eligibility: string | null; website: string | null; sourceUrls: string[] | null; lastCrawledAt: string | null };
type CaseData = {
  id: string; title: string; status: string; mode: "approval" | "self_driving"; agentPaused: boolean; agentPausedReason: string | null;
  caseSummaryText: string; availability: string | null; contactPreference: string; inboxAddress: string;
  services: Service[]; messages: Message[]; authorities: { signedAt: string; signedName: string }[];
};

const BOOKING_LABELS: Record<string, string> = { online_form: "online form", phone: "phone", email: "email", walk_in: "drop-in" };
const TIER_LABEL: Record<string, string> = { free: "Free advice", legal_aid: "Legal aid", mediator: "Mediator", solicitor: "Solicitor (paid unless legal aid)", custom: "Added by you" };
const btn = "rounded-lg border border-primary/40 px-3 py-1 text-xs font-semibold text-primary disabled:opacity-50";
const primary = "rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50";

export default function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<{ case: CaseData; profiles: Profile[]; subscriptionActive: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/case-manager/cases/" + id, { credentials: "include" });
    if (!r.ok) { setErr(r.status === 401 ? "signin" : "notfound"); return; }
    setData(await r.json());
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  if (err === "signin") return <main className="p-6">Please <Link className="underline" href={"/login?next=/case-manager/" + id}>sign in</Link>.</main>;
  if (err) return <main className="p-6">Case not found. <Link className="underline" href="/case-manager">Back</Link></main>;
  if (!data) return <main className="p-6">Loading…</main>;
  const c = data.case;
  const setup = c.status === "draft" || c.status === "awaiting_approval";

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-6">
      <p className="text-xs">
        <Link href="/case-manager" className="underline">← Your cases</Link>
        {" · "}
        <Link href="/messages" className="underline">Messages inbox</Link>
      </p>
      <h1 className="font-serif text-2xl font-bold">{c.title}</h1>
      {msg ? <p className="rounded-lg bg-muted px-3 py-2 text-sm" role="status">{msg}</p> : null}
      {!data.subscriptionActive ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          Your {CASE_MANAGER_DISPLAY_NAME} subscription is not active, so no emails will be sent.
        </p>
      ) : null}
      {setup ? <Setup c={c} onDone={load} setMsg={setMsg} /> : <Dashboard c={c} profiles={data.profiles} reload={load} setMsg={setMsg} />}
    </main>
  );
}

function Setup({ c, onDone, setMsg }: { c: CaseData; onDone: () => Promise<void>; setMsg: (s: string | null) => void }) {
  const [approved, setApproved] = useState<Set<string>>(new Set(c.services.map((s) => s.id)));
  const [custom, setCustom] = useState<{ name: string; email: string }[]>([]);
  const [customName, setCustomName] = useState("");
  const [customEmail, setCustomEmail] = useState("");
  const [availability, setAvailability] = useState(c.availability || "");
  const [contact, setContact] = useState(c.contactPreference || "inbox_only");
  const [signedName, setSignedName] = useState("");
  const [agreeAuthority, setAgreeAuthority] = useState(false);
  const [agreeShare, setAgreeShare] = useState(false);
  const [mode, setMode] = useState<"approval" | "self_driving">("approval");
  const [sdAck, setSdAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const approvedNames = [...c.services.filter((s) => approved.has(s.id)).map((s) => s.name), ...custom.map((x) => x.name)];

  async function submit() {
    setBusy(true);
    const r = await fetch("/api/case-manager/cases/" + c.id + "/setup", {
      method: "POST", headers: { "content-type": "application/json" }, credentials: "include",
      body: JSON.stringify({ approvedServiceIds: [...approved], customServices: custom, availability, contactPreference: contact, signedName, agreeAuthority, agreeShare, mode, selfDrivingAck: sdAck }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg("Couldn't start: " + (j.error || r.status)); return; }
    setMsg(null);
    await onDone();
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border p-4">
        <h2 className="mb-2 font-semibold">1. Your case summary</h2>
        <p className="whitespace-pre-wrap text-sm">{c.caseSummaryText}</p>
        <p className="mt-2 text-xs text-foreground/60">Only this summary, your name and your contact preference are shared with services you approve. Your chat is never shared.</p>
      </section>

      <section className="rounded-2xl border border-border p-4">
        <h2 className="mb-2 font-semibold">2. Services we suggest</h2>
        <p className="mb-2 text-xs text-foreground/70">Free advice first, then legal aid or mediators, then solicitors. Untick any you don&apos;t want us to contact.</p>
        {c.services.length === 0 ? <p className="text-sm">No matched services were saved with this chat. Add services yourself below.</p> : null}
        <ul className="space-y-2">
          {c.services.map((s) => (
            <li key={s.id} className="flex items-start gap-2 rounded-xl border border-border/60 p-2 text-sm">
              <input type="checkbox" className="mt-1" checked={approved.has(s.id)} onChange={(e) => {
                const n = new Set(approved); if (e.target.checked) n.add(s.id); else n.delete(s.id); setApproved(n);
              }} />
              <span>
                <span className="font-medium">{s.name}</span> <span className="text-xs text-foreground/60">· {TIER_LABEL[s.tier] || s.tier}</span>
                {s.reason ? <span className="block text-xs text-foreground/70">{s.reason}</span> : null}
                <span className="block text-xs text-foreground/60">{s.email ? "Contact by email" : s.website ? "Books online or by phone: we'll show you how to book" : s.phone ? "Phone: " + s.phone : ""}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <input className="rounded border border-border px-2 py-1" placeholder="Add a service name" value={customName} onChange={(e) => setCustomName(e.target.value)} />
          <input className="rounded border border-border px-2 py-1" placeholder="Email (optional)" value={customEmail} onChange={(e) => setCustomEmail(e.target.value)} />
          <button type="button" className={btn} onClick={() => { if (customName.trim()) { setCustom([...custom, { name: customName.trim(), email: customEmail.trim() }]); setCustomName(""); setCustomEmail(""); } }}>Add</button>
        </div>
        {custom.map((x, i) => <p key={i} className="text-xs">+ {x.name} {x.email}</p>)}
        <label className="mt-3 block text-sm">Your availability for appointments
          <input className="mt-1 w-full rounded border border-border px-2 py-1" value={availability} onChange={(e) => setAvailability(e.target.value)} placeholder="e.g. weekday mornings" />
        </label>
      </section>

      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="mb-2 font-semibold">3. Letter of authority and consent</h2>
        <p>I authorise Legal Shaman to contact the services below on my behalf to request appointments, costs and initial guidance.</p>
        <p className="mt-1">Services: {approvedNames.join("; ") || "none selected"}</p>
        <label className="mt-2 flex items-start gap-2"><input type="checkbox" className="mt-1" checked={agreeAuthority} onChange={(e) => setAgreeAuthority(e.target.checked)} /><span>I agree to the letter of authority above.</span></label>
        <label className="mt-2 flex items-start gap-2"><input type="checkbox" className="mt-1" checked={agreeShare} onChange={(e) => setAgreeShare(e.target.checked)} /><span>I agree that Legal Shaman may share my name, my contact preference and my case summary with the services I have approved.</span></label>
        <fieldset className="mt-3">
          <legend className="font-medium">How should services contact you?</legend>
          <label className="mr-4"><input type="radio" name="contact" checked={contact === "inbox_only"} onChange={() => setContact("inbox_only")} /> Through Legal Shaman only</label>
          <label><input type="radio" name="contact" checked={contact === "direct"} onChange={() => setContact("direct")} /> Services may also contact me directly</label>
        </fieldset>
        <label className="mt-3 block">Type your full name to sign
          <input className="mt-1 w-full rounded border border-border px-2 py-1" value={signedName} onChange={(e) => setSignedName(e.target.value)} />
        </label>
      </section>

      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="mb-2 font-semibold">4. How should we send emails?</h2>
        <label className="flex items-start gap-2 rounded-xl border border-border/60 p-2">
          <input type="radio" name="mode" className="mt-1" checked={mode === "approval"} onChange={() => setMode("approval")} />
          <span><strong>Approval (approve each email before sending)</strong><br />Every email, including follow-ups, comes to you first. Nothing goes out without your OK.</span>
        </label>
        <label className="mt-2 flex items-start gap-2 rounded-xl border border-border/60 p-2">
          <input type="radio" name="mode" className="mt-1" checked={mode === "self_driving"} onChange={() => setMode("self_driving")} />
          <span><strong>Self Driving (Personal Agent)</strong><br />Your agent emails the services you approved, chases them and handles simple replies, and copies you on every email.</span>
        </label>
        {mode === "self_driving" ? (
          <div className="mt-2 rounded-xl bg-muted p-3 text-xs">
            <p>Your agent will only contact services you approved and only share what you agreed. It never accepts an appointment, agrees a fee or pays. It stops and asks you if a service wants new personal details, or a reply is urgent, unclear or sensitive. The first email to each new service waits 15 minutes so you can cancel it. You can pause it any time.</p>
            <label className="mt-2 flex items-start gap-2"><input type="checkbox" className="mt-1" checked={sdAck} onChange={(e) => setSdAck(e.target.checked)} /><span>I understand what my Personal Agent will and won&apos;t do.</span></label>
          </div>
        ) : null}
        <p className="mt-2 text-xs text-foreground/60">
          You can switch mode any time from this page. Both modes are included in {CASE_MANAGER_PRICE_LABEL}.
        </p>
      </section>

      <button type="button" className={primary} disabled={busy || !agreeAuthority || !agreeShare || signedName.trim().length < 2 || (mode === "self_driving" && !sdAck) || approvedNames.length === 0} onClick={() => void submit()}>
        {busy ? "Starting…" : "Sign and start"}
      </button>
    </div>
  );
}

function Dashboard({ c, profiles, reload, setMsg }: { c: CaseData; profiles: Profile[]; reload: () => Promise<void>; setMsg: (s: string | null) => void }) {
  const [sdAck, setSdAck] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const svcName = (sid: string | null) => c.services.find((s) => s.id === sid)?.name || "Service";

  async function post(url: string, body: unknown) {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, credentials: "include", body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? (j.result ? "Done: " + String(j.result).replace(/[:_]/g, " ") : "Saved.") : "Couldn't do that: " + (j.error || r.status));
    await reload();
  }

  const drafts = c.messages.filter((m) => m.direction === "out" && ["draft", "held"].includes(m.status));
  const timeline = c.messages.filter((m) => !drafts.includes(m));
  const howToBook = c.services.filter((s) => s.approved && s.status === "how_to_book");
  const notApproved = c.services.filter((s) => !s.approved);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="mb-2 font-semibold">Mode</h2>
        <p>Current: <strong>{c.mode === "self_driving" ? "Self Driving (Personal Agent)" : "Approval (approve each email)"}</strong>{c.agentPaused ? " · agent paused" + (c.agentPausedReason ? " (" + c.agentPausedReason + ")" : "") : ""}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {c.mode === "approval" ? (
            <>
              <label className="text-xs"><input type="checkbox" checked={sdAck} onChange={(e) => setSdAck(e.target.checked)} /> I understand my Personal Agent will only contact approved services, only share what I agreed, never accept appointments or fees, and stop and ask me about sensitive replies.</label>
              <button type="button" className={btn} disabled={!sdAck} onClick={() => void post("/api/case-manager/cases/" + c.id + "/mode", { mode: "self_driving", selfDrivingAck: true })}>Switch to Self Driving</button>
            </>
          ) : (
            <>
              <button type="button" className={btn} onClick={() => void post("/api/case-manager/cases/" + c.id + "/mode", { mode: "approval" })}>Switch to Approval</button>
              <button type="button" className={btn} onClick={() => void post("/api/case-manager/cases/" + c.id + "/mode", { paused: !c.agentPaused })}>{c.agentPaused ? "Resume my agent" : "Pause my agent"}</button>
            </>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/60">Case inbox: {c.inboxAddress}{c.authorities[0] ? " · authority signed by " + c.authorities[0].signedName : ""}</p>
      </section>

      {drafts.length ? (
        <section className="rounded-2xl border border-border p-4 text-sm">
          <h2 className="mb-2 font-semibold">{c.mode === "approval" ? "Emails waiting for your approval" : "Scheduled and queued emails"}</h2>
          {drafts.map((m) => (
            <div key={m.id} id={"msg-" + m.id} className="mb-3 rounded-xl border border-border/60 p-3">
              <p className="font-medium">To {svcName(m.caseServiceId)}: {m.subject}</p>
              {m.sendAfter ? <p className="text-xs text-foreground/60">Scheduled for {new Date(m.sendAfter).toLocaleString("en-GB")}</p> : null}
              <textarea className="mt-2 w-full rounded border border-border p-2 font-mono text-xs" rows={10} value={edits[m.id] ?? m.body} onChange={(e) => setEdits({ ...edits, [m.id]: e.target.value })} />
              <div className="mt-2 flex gap-2">
                {edits[m.id] !== undefined && edits[m.id] !== m.body ? (
                  <button type="button" className={primary} onClick={() => void post("/api/case-manager/messages/" + m.id, { action: "edit", body: edits[m.id] })}>Save edits and send</button>
                ) : (
                  <button type="button" className={primary} onClick={() => void post("/api/case-manager/messages/" + m.id, { action: "approve" })}>{m.status === "held" && c.mode === "self_driving" ? "Send now" : "Approve and send"}</button>
                )}
                <button type="button" className={btn} onClick={() => void post("/api/case-manager/messages/" + m.id, { action: "reject" })}>{m.status === "held" ? "Cancel" : "Reject"}</button>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {c.messages.some((m) => m.direction === "from_client" && m.status === "unmatched") ? (
        <section className="rounded-2xl border border-amber-400 p-4 text-sm">
          <h2 className="mb-2 font-semibold">Which service is your reply for?</h2>
          <p className="mb-2 text-xs text-foreground/70">We couldn&apos;t tell which service these replies were meant for, so they haven&apos;t been sent.</p>
          {c.messages.filter((m) => m.direction === "from_client" && m.status === "unmatched").map((m) => (
            <div key={m.id} className="mb-2 rounded-xl border border-border/60 p-2">
              <p className="font-medium">{m.subject}</p>
              <p className="whitespace-pre-wrap text-xs">{m.body.slice(0, 600)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {c.services.filter((s) => s.approved).map((s) => (
                  <button key={s.id} type="button" className={btn} onClick={() => void post("/api/case-manager/messages/" + m.id + "/route-service", { caseId: c.id, serviceId: s.id })}>Send to {s.name}</button>
                ))}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="mb-2 font-semibold">Services</h2>
        <ul className="divide-y divide-border/60">
          {c.services.filter((s) => s.approved).map((s) => (
            <li key={s.id} className="py-2">
              <span className="font-medium">{s.name}</span> <span className="text-xs text-foreground/60">· {TIER_LABEL[s.tier] || s.tier} · {s.status.replace(/_/g, " ")}</span>
              {s.costQuote ? <span className="block text-xs">Cost: {s.costQuote}</span> : null}
              {s.appointmentText ? <span className="block text-xs">Appointment offered: {s.appointmentText}</span> : null}
            </li>
          ))}
        </ul>
        {notApproved.length ? (
          <div className="mt-3">
            <p className="text-xs font-semibold">Next on the list (not contacted unless you approve)</p>
            {notApproved.map((s) => (
              <p key={s.id} className="text-xs">{s.name} <button type="button" className={btn} onClick={() => void post("/api/case-manager/cases/" + c.id + "/services", { serviceId: s.id })}>Approve</button></p>
            ))}
          </div>
        ) : null}
      </section>

      {howToBook.length ? (
        <section className="rounded-2xl border border-border p-4 text-sm">
          <h2 className="mb-2 font-semibold">How to book</h2>
          {howToBook.map((s) => {
            const p = profiles.find((x) => x.providerRef === s.providerRef);
            return (
              <div key={s.id} className="mb-2">
                <p className="font-medium">{s.name}</p>
                <p className="text-xs">
                  {p?.bookingUrl ? <a className="underline" href={p.bookingUrl} target="_blank" rel="noreferrer">Book online</a> : s.website ? <a className="underline" href={s.website} target="_blank" rel="noreferrer">Visit their website</a> : null}
                  {(p?.phone || s.phone) ? " · Phone: " + (p?.phone || s.phone) : ""}
                  {p?.hours ? " · Hours: " + p.hours : ""}
                </p>
                {p?.bookingMethod ? <p className="text-xs">How to book: {BOOKING_LABELS[p.bookingMethod] || "check on their site"}</p> : null}
                {p?.hours ? <p className="text-xs">Opening hours: {p.hours}</p> : null}
                {p?.costsText ? <p className="text-xs">Costs: {p.costsText}</p> : null}
                {p?.eligibility ? <p className="text-xs">Who they help: {p.eligibility}</p> : null}
                {p?.lastCrawledAt ? <p className="text-xs text-foreground/60">Source: <a className="underline" href={(p.sourceUrls && p.sourceUrls[0]) || p.website || s.website || "#"} target="_blank" rel="noreferrer">their website</a> · last checked {new Date(p.lastCrawledAt).toLocaleDateString("en-GB")}{!p.bookingMethod && !p.phone ? " · check on their site" : ""}</p> : null}
              </div>
            );
          })}
        </section>
      ) : null}

      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="mb-2 font-semibold">Timeline</h2>
        {timeline.length === 0 ? <p className="text-foreground/70">Nothing sent yet.</p> : (
          <ol className="space-y-2">
            {timeline.map((m) => (
              <li key={m.id} className="rounded-xl border border-border/60 p-2">
                <p className="text-xs text-foreground/60">{new Date(m.createdAt).toLocaleString("en-GB")} · {m.direction === "in" ? "Reply from " + svcName(m.caseServiceId) : m.direction === "out" ? "To " + svcName(m.caseServiceId) : m.direction === "to_client" ? "To you" : "From you"} · {m.status}{m.needsReview ? " · being checked by our team" : ""}</p>
                <p className="font-medium">{m.subject}</p>
                {m.aiSummary ? <p>{m.aiSummary}</p> : null}
                <details><summary className="cursor-pointer text-xs">Full text</summary><p className="whitespace-pre-wrap text-xs">{m.body}</p></details>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="mb-2 font-semibold">Your case summary</h2>
        <p className="whitespace-pre-wrap text-xs">{c.caseSummaryText}</p>
      </section>
      <p className="text-xs text-foreground/60">Legal Shaman is not a law firm and does not give legal advice. If you need free advice, <Link className="underline" href="/ask-the-shaman">your advisor results</Link> list free services too.</p>
    </div>
  );
}
