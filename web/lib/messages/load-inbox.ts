import { accountsPrisma } from "@/lib/db/accounts";
import {
  buildInboxThreadDetail,
  buildInboxThreads,
  type InboxCaseInput,
  type InboxFilter,
  type InboxThreadDetail,
  type InboxThreadSummary,
  parseThreadId,
} from "@/lib/messages/inbox";

const messageSelect = {
  id: true,
  managedCaseId: true,
  caseServiceId: true,
  direction: true,
  kind: true,
  status: true,
  fromAddress: true,
  toAddress: true,
  subject: true,
  body: true,
  aiSummary: true,
  sentAt: true,
  createdAt: true,
} as const;

const serviceSelect = {
  id: true,
  name: true,
  email: true,
  status: true,
} as const;

/** Load all managed cases + messages for a user (ownership scoped). */
export async function loadUserInboxCases(userId: string): Promise<InboxCaseInput[]> {
  const cases = await accountsPrisma.managedCase.findMany({
    where: { userId },
    select: {
      id: true,
      shortId: true,
      title: true,
      services: { select: serviceSelect },
      messages: { select: messageSelect, orderBy: { createdAt: "asc" } },
    },
    orderBy: { updatedAt: "desc" },
  });
  return cases;
}

export async function listInboxThreadsForUser(
  userId: string,
  filter: InboxFilter = "all",
): Promise<InboxThreadSummary[]> {
  const cases = await loadUserInboxCases(userId);
  return buildInboxThreads(cases, filter);
}

/**
 * Load one thread for a user. Returns null when the thread does not belong
 * to this user or has no visible messages.
 */
export async function getInboxThreadForUser(
  userId: string,
  threadId: string,
): Promise<InboxThreadDetail | null> {
  const parsed = parseThreadId(threadId);
  if (!parsed) return null;

  if (parsed.kind === "svc") {
    const service = await accountsPrisma.caseService.findFirst({
      where: { id: parsed.id, managedCase: { userId } },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        managedCase: {
          select: {
            id: true,
            shortId: true,
            title: true,
            messages: {
              where: { caseServiceId: parsed.id },
              select: messageSelect,
              orderBy: { createdAt: "asc" },
            },
          },
        },
      },
    });
    if (!service) return null;
    const cases: InboxCaseInput[] = [
      {
        id: service.managedCase.id,
        shortId: service.managedCase.shortId,
        title: service.managedCase.title,
        services: [{ id: service.id, name: service.name, email: service.email, status: service.status }],
        messages: service.managedCase.messages,
      },
    ];
    return buildInboxThreadDetail(cases, threadId);
  }

  const mc = await accountsPrisma.managedCase.findFirst({
    where: { id: parsed.id, userId },
    select: {
      id: true,
      shortId: true,
      title: true,
      services: { select: serviceSelect },
      messages: {
        where: { caseServiceId: null },
        select: messageSelect,
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!mc) return null;
  return buildInboxThreadDetail([mc], threadId);
}

export function parseInboxFilter(raw: string | null): InboxFilter {
  if (raw === "replied" || raw === "awaiting") return raw;
  return "all";
}
