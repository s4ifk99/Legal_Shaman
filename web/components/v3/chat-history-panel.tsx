"use client";

import { MessageSquarePlus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type ChatListItem = {
  id: string;
  title: string;
  area: string | null;
  messageCount: number;
  updatedAt: string;
  lastMessageAt: string | null;
};

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

type Props = {
  chats: ChatListItem[];
  activeChatId: string | null;
  loading?: boolean;
  signedIn: boolean;
  className?: string;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onSignIn?: () => void;
};

/** Compact previous-chats list for Ask the Shaman (sidebar or sheet). */
export function ChatHistoryPanel({
  chats,
  activeChatId,
  loading = false,
  signedIn,
  className,
  onSelect,
  onNewChat,
  onDelete,
  onSignIn,
}: Props) {
  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/25 px-5 py-3 pr-12 md:pr-5">
        <h2 className="font-serif text-sm font-semibold text-foreground">Previous chats</h2>
        {signedIn ? (
          <button
            type="button"
            onClick={onNewChat}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/40 bg-background/50 px-2.5 text-xs font-medium text-foreground hover:bg-background/80"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden />
            New chat
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2">
        {!signedIn ? (
          <div className="space-y-3 px-1 py-4 text-center">
            <p className="text-sm text-foreground/80">Sign in to see and reopen your previous chats.</p>
            {onSignIn ? (
              <button
                type="button"
                onClick={onSignIn}
                className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Sign in
              </button>
            ) : null}
          </div>
        ) : loading && chats.length === 0 ? (
          <p className="px-1 py-4 text-sm text-muted-foreground">Loading chats…</p>
        ) : chats.length === 0 ? (
          <p className="px-1 py-4 text-sm text-muted-foreground">
            No previous chats yet. Send a message to start one.
          </p>
        ) : (
          <ul className="space-y-1" aria-label="Previous chats">
            {chats.map((chat) => {
              const active = chat.id === activeChatId;
              const when = formatWhen(chat.lastMessageAt || chat.updatedAt);
              return (
                <li key={chat.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onSelect(chat.id)}
                    className={cn(
                      "w-full rounded-xl py-2.5 pl-3 pr-10 text-left transition",
                      active
                        ? "bg-primary/15 ring-1 ring-primary/35"
                        : "hover:bg-background/55",
                    )}
                  >
                    <span className="block truncate text-sm font-medium text-foreground">
                      {chat.title || "Your situation"}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      {when}
                      {chat.messageCount > 0 ? ` · ${chat.messageCount} messages` : ""}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete chat: ${chat.title || "Your situation"}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(chat.id);
                    }}
                    className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground opacity-80 transition hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {signedIn ? (
        <div className="shrink-0 border-t border-white/20 px-5 py-3">
          <p className="text-[11px] leading-snug text-muted-foreground">
            You can delete chats here. Weekly automatic deletion is in Settings.
          </p>
        </div>
      ) : null}
    </div>
  );
}
