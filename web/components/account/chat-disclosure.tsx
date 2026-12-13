import Link from "next/link";
import { CHAT_CONSENT_LABEL, CHAT_DISCLOSURE } from "@/lib/privacy/chat-disclosure";

/** Plain-English storage disclosure + required consent tick box. */
export function ChatDisclosure({
  accepted,
  onAcceptedChange,
  idPrefix = "chat",
}: {
  accepted: boolean;
  onAcceptedChange: (v: boolean) => void;
  idPrefix?: string;
}) {
  const id = idPrefix + "-privacy-accept";
  return (
    <div className="space-y-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-xs leading-relaxed text-foreground/80">
      <p className="font-semibold text-foreground">{CHAT_DISCLOSURE.heading}</p>
      <ul className="list-disc space-y-1 pl-4">
        <li>{CHAT_DISCLOSURE.stored}</li>
        <li>{CHAT_DISCLOSURE.why}</li>
        <li>{CHAT_DISCLOSURE.notAdvice}</li>
        <li>{CHAT_DISCLOSURE.retention}</li>
        <li>{CHAT_DISCLOSURE.deletion}</li>
        <li>{CHAT_DISCLOSURE.sensitive}</li>
      </ul>
      <label htmlFor={id} className="flex items-start gap-2 pt-1 text-foreground">
        <input
          id={id}
          type="checkbox"
          className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
          checked={accepted}
          onChange={(e) => onAcceptedChange(e.target.checked)}
          required
        />
        <span>
          {CHAT_CONSENT_LABEL}{" "}
          <Link href="/privacy#chats" className="underline" target="_blank">
            Privacy policy
          </Link>
        </span>
      </label>
    </div>
  );
}
