"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Mic, Square } from "lucide-react";
import { useDictation } from "@/lib/coherence/hooks/useDictation";
import { useDictationV2 } from "@/lib/coherence/hooks/useDictationV2";

type Props = {
  onSubmit: (value: string) => void;
  onUpload?: (file: File) => void | Promise<void>;
  disabled?: boolean;
  placeholder?: string;
  /** One-shot composer prefill from `/ask-the-shaman?q=…` (does not auto-send). */
  initialValue?: string;
  allowUpload?: boolean;
  useAdvocateMode?: boolean; // Use improved mic with fallback
  /** Incrementing this focuses the textarea (e.g. when clicking "Other"). */
  focusSignal?: number;
};

export function ThirdEyeInput({
  onSubmit,
  onUpload,
  disabled,
  placeholder,
  initialValue = "",
  allowUpload,
  useAdvocateMode,
  focusSignal,
}: Props) {
  const [value, setValue] = useState(() => initialValue.trim());
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const baseBeforeInterimRef = useRef(initialValue.trim());
  const valueRef = useRef(value);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const appliedPrefillRef = useRef(Boolean(initialValue.trim()));
  // Textarea stays editable; only Send is briefly gated so long async work never freezes typing.
  const sendBlocked = Boolean(disabled) || sending;

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  // Apply deep-link / guide A/B prefill once if the composer was still empty.
  // Also re-apply when the parent passes a new draft after the sign-in gate opens.
  useEffect(() => {
    const next = initialValue.trim();
    if (!next) return;
    if (appliedPrefillRef.current && valueRef.current.trim()) return;
    if (valueRef.current.trim() && valueRef.current.trim() !== next) {
      appliedPrefillRef.current = true;
      return;
    }
    appliedPrefillRef.current = true;
    baseBeforeInterimRef.current = next;
    setValue(next);
  }, [initialValue]);

  // Auto-grow textarea smoothly between 1 line and ~6 lines so the composer stays compact and pinned.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxPx = 152;
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`;
    el.style.overflowY = el.scrollHeight > maxPx ? "auto" : "hidden";
  }, [value]);

  useEffect(() => {
    if (!focusSignal) return;
    const el = textareaRef.current;
    if (el) {
      el.focus();
    }
  }, [focusSignal]);

  const handleTranscript = useCallback((text: string, isFinal: boolean) => {
    const chunk = text.trim();
    if (!chunk) return;

    if (isFinal) {
      const base = baseBeforeInterimRef.current;
      const next = base ? `${base.trimEnd()} ${chunk}` : chunk;
      baseBeforeInterimRef.current = next;
      setValue(next);
      return;
    }

    const base = baseBeforeInterimRef.current;
    const next = base ? `${base.trimEnd()} ${chunk}` : chunk;
    setValue(next);
  }, []);

  // Use V2 (with MediaRecorder fallback) when advocate mode is on, otherwise legacy
  const dictationV2 = useDictationV2({
    lang: "en-GB",
    onTranscript: handleTranscript,
  });

  const dictationV1 = useDictation({
    lang: "en-GB",
    onTranscript: handleTranscript,
  });

  const { listening, supported, errorMessage, toggle, stop, status, method } = useAdvocateMode
    ? dictationV2
    : { ...dictationV1, method: null };

  function submit() {
    const trimmed = value.trim();
    if (!trimmed || sendBlocked) return;
    if (listening) stop();
    setSending(true);
    setValue("");
    baseBeforeInterimRef.current = "";
    try {
      onSubmit(trimmed);
    } finally {
      // Parent handles long async work; unlock Send on next paint so typing stays free.
      window.requestAnimationFrame(() => setSending(false));
    }
  }

  function onFormSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  async function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onUpload) return;
    setUploading(true);
    try {
      await onUpload(file);
    } finally {
      setUploading(false);
    }
  }

  return (
    <form onSubmit={onFormSubmit} className="w-full">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            baseBeforeInterimRef.current = e.target.value;
          }}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={placeholder || "Type here, or use the microphone"}
          className="min-h-[3rem] max-h-[9.5rem] flex-1 resize-none rounded-2xl border-2 border-gold/35 bg-background/85 px-4 py-2.5 text-sm leading-relaxed text-foreground shadow-sm backdrop-blur-sm placeholder:text-muted-foreground/75 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 md:text-base"
          aria-label="Tell us what’s going on"
        />
        <div className="flex shrink-0 gap-1.5">
          {allowUpload ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,application/pdf,text/plain"
                className="hidden"
                onChange={(e) => void onFileChange(e)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading || !onUpload}
                className="inline-flex h-12 min-w-[4.5rem] flex-1 items-center justify-center rounded-2xl border border-border/80 bg-background/80 px-3 text-xs font-semibold text-foreground transition hover:border-primary/40 disabled:opacity-40 sm:flex-none sm:text-sm"
                aria-label="Upload a letter, photo, or document"
              >
                {uploading ? "…" : "Upload"}
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => {
              if (!supported) return;
              if (!listening) baseBeforeInterimRef.current = valueRef.current;
              toggle();
            }}
            disabled={!supported}
            title={
              !supported
                ? errorMessage || "Voice not available in this browser"
                : listening
                  ? "Stop listening"
                  : "Start dictation"
            }
            className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition disabled:cursor-not-allowed disabled:opacity-50 ${
              listening
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border/80 bg-background/80 text-foreground hover:border-primary/40"
            }`}
            aria-pressed={listening}
            aria-label={listening ? "Stop dictation" : "Dictate with microphone"}
          >
            {listening ? (
              <Square className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="submit"
            disabled={sendBlocked || !value.trim()}
            className="inline-flex h-12 min-w-[4.5rem] flex-1 items-center justify-center rounded-2xl border border-primary bg-primary px-4 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-40 sm:flex-none sm:text-sm"
          >
            Send
          </button>
        </div>
      </div>
      {errorMessage ? (
        <p className="mt-1.5 text-center text-xs text-primary" role="status">
          {errorMessage}
        </p>
      ) : listening ? (
        <p className="mt-1.5 text-center text-xs text-foreground/80" role="status">
          {method === "media-recorder"
            ? "Recording. Tap Stop when done to transcribe."
            : "Listening. Your words appear above. Tap Stop when finished."}
        </p>
      ) : status === "unsupported" ? (
        <p className="mt-1.5 text-center text-[11px] text-muted-foreground" role="status">
          Mic is not available in this browser. You can still type.
        </p>
      ) : null}
    </form>
  );
}
