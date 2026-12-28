/**
 * Client messages inbox: group Case Manager outreach into threads and map
 * stored CaseMessage / CaseService state into simple inbox statuses.
 * Pure helpers — no DB. Loaders live in load-inbox.ts.
 */

export type InboxFilter = "all" | "replied" | "awaiting";

export type InboxStatus = "sent" | "replied" | "pending" | "failed";

export type InboxMessageInput = {
  id: string;
  managedCaseId: string;
  caseServiceId: string | null;
  direction: string;
  kind: string;
  status: string;
  fromAddress: string | null;
  toAddress: string | null;
  subject: string;
  body: string;
  aiSummary: string | null;
  sentAt: Date | string | null;
  createdAt: Date | string;
};

export type InboxServiceInput = {
  id: string;
  name: string;
  email: string | null;
  status: string;
};

export type InboxCaseInput = {
  id: string;
  shortId: string;
  title: string;
  services: InboxServiceInput[];
  messages: InboxMessageInput[];
};

export type InboxThreadSummary = {
  id: string;
  managedCaseId: string;
  caseShortId: string;
  caseTitle: string;
  caseServiceId: string | null;
  counterpartName: string;
  counterpartEmail: string | null;
  subject: string;
  preview: string;
  status: InboxStatus;
  statusLabel: string;
  lastAt: string;
  messageCount: number;
};

export type InboxThreadMessage = {
  id: string;
  direction: string;
  kind: string;
  status: string;
  fromAddress: string | null;
  toAddress: string | null;
  subject: string;
  body: string;
  aiSummary: string | null;
  sentAt: string | null;
  createdAt: string;
  /** Client-facing role in the conversation. */
  role: "outbound" | "inbound" | "to_you" | "from_you" | "system";
};

export type InboxThreadDetail = InboxThreadSummary & {
  messages: InboxThreadMessage[];
  caseHref: string;
};

const HIDDEN_STATUSES = new Set(["cancelled", "rejected"]);
const OUTBOX_VISIBLE = new Set(["draft", "held", "sending", "sent", "failed", "blocked"]);
const INBOX_VISIBLE = new Set(["received", "unmatched", "sent", "failed", "blocked"]);

/** Thread id for a service conversation, or case-level when no service. */
export function threadIdFor(managedCaseId: string, caseServiceId: string | null): string {
  return caseServiceId ? `svc:${caseServiceId}` : `case:${managedCaseId}`;
}

export function parseThreadId(threadId: string): { kind: "svc" | "case"; id: string } | null {
  if (threadId.startsWith("svc:") && threadId.length > 4) return { kind: "svc", id: threadId.slice(4) };
  if (threadId.startsWith("case:") && threadId.length > 5) return { kind: "case", id: threadId.slice(5) };
  return null;
}

export function isVisibleInboxMessage(m: Pick<InboxMessageInput, "direction" | "status" | "kind">): boolean {
  if (HIDDEN_STATUSES.has(m.status)) return false;
  if (m.kind === "system" && m.direction !== "to_client") return false;
  if (m.direction === "out") return OUTBOX_VISIBLE.has(m.status);
  if (m.direction === "in" || m.direction === "from_client") return INBOX_VISIBLE.has(m.status) || m.status === "unmatched";
  if (m.direction === "to_client") return m.status !== "cancelled";
  return false;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function snippet(text: string, max = 140): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return cleaned.slice(0, max - 1).trimEnd() + "…";
}

export function messageRole(direction: string): InboxThreadMessage["role"] {
  if (direction === "out") return "outbound";
  if (direction === "in") return "inbound";
  if (direction === "to_client") return "to_you";
  if (direction === "from_client") return "from_you";
  return "system";
}

/**
 * Map stored message + service state to a simple inbox badge.
 * Priority: Failed > Pending > Replied > Sent (awaiting reply).
 */
export function mapThreadStatus(input: {
  messages: Pick<InboxMessageInput, "direction" | "status">[];
  serviceStatus?: string | null;
}): InboxStatus {
  const msgs = input.messages;
  if (msgs.some((m) => m.direction === "out" && (m.status === "failed" || m.status === "blocked"))) {
    return "failed";
  }
  if (msgs.some((m) => m.direction === "out" && (m.status === "draft" || m.status === "held" || m.status === "sending"))) {
    return "pending";
  }
  const hasInbound = msgs.some((m) => m.direction === "in" && (m.status === "received" || m.status === "unmatched"));
  if (hasInbound || input.serviceStatus === "replied" || input.serviceStatus === "appointment_offered" || input.serviceStatus === "booked") {
    return "replied";
  }
  if (msgs.some((m) => m.direction === "out" && m.status === "sent")) {
    return "sent";
  }
  if (msgs.some((m) => m.direction === "from_client")) {
    return "pending";
  }
  return "pending";
}

export function statusLabel(status: InboxStatus): string {
  switch (status) {
    case "replied":
      return "Replied";
    case "sent":
      return "Sent";
    case "failed":
      return "Failed";
    case "pending":
      return "Pending";
  }
}

export function matchesInboxFilter(status: InboxStatus, filter: InboxFilter): boolean {
  if (filter === "all") return true;
  if (filter === "replied") return status === "replied";
  if (filter === "awaiting") return status === "sent" || status === "pending";
  return true;
}

type Bucket = {
  managedCaseId: string;
  caseShortId: string;
  caseTitle: string;
  caseServiceId: string | null;
  service: InboxServiceInput | null;
  messages: InboxMessageInput[];
};

function buildBuckets(cases: InboxCaseInput[]): Bucket[] {
  const buckets = new Map<string, Bucket>();

  for (const mc of cases) {
    const serviceById = new Map(mc.services.map((s) => [s.id, s]));
    for (const msg of mc.messages) {
      if (!isVisibleInboxMessage(msg)) continue;
      const key = threadIdFor(mc.id, msg.caseServiceId);
      let bucket = buckets.get(key);
      if (!bucket) {
        const service = msg.caseServiceId ? serviceById.get(msg.caseServiceId) || null : null;
        bucket = {
          managedCaseId: mc.id,
          caseShortId: mc.shortId,
          caseTitle: mc.title,
          caseServiceId: msg.caseServiceId,
          service,
          messages: [],
        };
        buckets.set(key, bucket);
      }
      bucket.messages.push(msg);
    }
  }

  return [...buckets.values()];
}

function summariseBucket(bucket: Bucket): InboxThreadSummary {
  const sorted = [...bucket.messages].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const last = sorted[sorted.length - 1]!;
  const subjectSource =
    sorted.find((m) => m.direction === "out") ||
    sorted.find((m) => m.direction === "in") ||
    last;
  const status = mapThreadStatus({
    messages: sorted,
    serviceStatus: bucket.service?.status ?? null,
  });
  const counterpartEmail =
    bucket.service?.email ||
    sorted.find((m) => m.direction === "out" && m.toAddress)?.toAddress ||
    sorted.find((m) => m.direction === "in" && m.fromAddress)?.fromAddress ||
    null;

  return {
    id: threadIdFor(bucket.managedCaseId, bucket.caseServiceId),
    managedCaseId: bucket.managedCaseId,
    caseShortId: bucket.caseShortId,
    caseTitle: bucket.caseTitle,
    caseServiceId: bucket.caseServiceId,
    counterpartName: bucket.service?.name || "Case inbox",
    counterpartEmail,
    subject: subjectSource.subject,
    preview: snippet(last.aiSummary || last.body),
    status,
    statusLabel: statusLabel(status),
    lastAt: toIso(last.sentAt) || toIso(last.createdAt) || new Date(0).toISOString(),
    messageCount: sorted.length,
  };
}

/** Build sorted thread summaries for the inbox list. */
export function buildInboxThreads(
  cases: InboxCaseInput[],
  filter: InboxFilter = "all",
): InboxThreadSummary[] {
  const threads = buildBuckets(cases)
    .map(summariseBucket)
    .filter((t) => matchesInboxFilter(t.status, filter))
    .sort((a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime());
  return threads;
}

/** Build one thread detail (messages chronological). Returns null if empty / not found. */
export function buildInboxThreadDetail(
  cases: InboxCaseInput[],
  threadId: string,
): InboxThreadDetail | null {
  const parsed = parseThreadId(threadId);
  if (!parsed) return null;

  const buckets = buildBuckets(cases);
  const bucket = buckets.find((b) => {
    if (parsed.kind === "svc") return b.caseServiceId === parsed.id;
    return b.caseServiceId === null && b.managedCaseId === parsed.id;
  });
  if (!bucket || bucket.messages.length === 0) return null;

  const summary = summariseBucket(bucket);
  const messages: InboxThreadMessage[] = [...bucket.messages]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map((m) => ({
      id: m.id,
      direction: m.direction,
      kind: m.kind,
      status: m.status,
      fromAddress: m.fromAddress,
      toAddress: m.toAddress,
      subject: m.subject,
      body: m.body,
      aiSummary: m.aiSummary,
      sentAt: toIso(m.sentAt),
      createdAt: toIso(m.createdAt) || new Date(0).toISOString(),
      role: messageRole(m.direction),
    }));

  return {
    ...summary,
    messages,
    caseHref: `/case-manager/${summary.managedCaseId}`,
  };
}
