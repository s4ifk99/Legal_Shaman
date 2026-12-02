import { useCallback, useEffect, useRef, useState } from "react";
import {
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  type SpeechRecognitionLike,
} from "../speech";
import { captureProductEvent } from "@/components/analytics/posthog-provider";
import { resolveApiUrl } from "@/lib/site/api-url";

export type DictationStatus = "idle" | "listening" | "unsupported" | "error";
export type DictationMethod = "speech-api" | "media-recorder" | null;

interface UseDictationV2Options {
  lang?: string;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError?: (error: string, code: string) => void;
}

function insecureContextMessage(): string {
  return "Microphone needs a secure page (https:// or localhost). Open http://localhost:3000 and try again.";
}

function detectBrowser(): string {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("firefox")) return "firefox";
  if (ua.includes("chrome") && !ua.includes("edg")) return "chrome";
  if (ua.includes("edg")) return "edge";
  if (ua.includes("safari") && !ua.includes("chrome")) return "safari";
  return "other";
}

/**
 * V2 dictation hook with MediaRecorder + server transcription fallback.
 * - Uses Web Speech API where supported (Chrome/Edge, macOS Safari 16.4+)
 * - Falls back to MediaRecorder + /api/transcribe in Firefox, Linux Chrome, or on Speech API error
 * - Tracks PostHog events: mic_started, mic_stopped, mic_unsupported, mic_error
 */
export function useDictationV2({ lang = "en-GB", onTranscript, onError }: UseDictationV2Options) {
  const [status, setStatus] = useState<DictationStatus>("unsupported");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [method, setMethod] = useState<DictationMethod>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const onTranscriptRef = useRef(onTranscript);
  const onErrorRef = useRef(onError);
  const wantListeningRef = useRef(false);
  const statusRef = useRef<DictationStatus>("unsupported");
  const methodRef = useRef<DictationMethod>(null);
  const browserRef = useRef<string>(detectBrowser());

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    methodRef.current = method;
  }, [method]);

  // Initialize: determine which methods are available
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (!window.isSecureContext) {
      setStatus("unsupported");
      setErrorMessage(insecureContextMessage());
      captureProductEvent("mic_unsupported", {
        reason: "insecure_context",
        browser: browserRef.current,
      });
      return;
    }

    const hasSpeechAPI = isSpeechRecognitionSupported();
    const hasMediaRecorder = typeof MediaRecorder !== "undefined";

    if (!hasSpeechAPI && !hasMediaRecorder) {
      setStatus("unsupported");
      setErrorMessage(
        "Voice dictation isn't available in this browser. Use a modern browser, or type instead.",
      );
      captureProductEvent("mic_unsupported", {
        reason: "no_api",
        browser: browserRef.current,
      });
      return;
    }

    // Firefox on any platform, or Linux Chrome/Brave: prefer MediaRecorder fallback
    // (Speech API network errors are common on these)
    const browser = browserRef.current;
    const isLinux = typeof navigator !== "undefined" && /linux/i.test(navigator.userAgent);
    const preferFallback = browser === "firefox" || (isLinux && browser === "chrome");

    if (preferFallback && hasMediaRecorder) {
      setMethod("media-recorder");
      setStatus("idle");
      setErrorMessage(null);
      return;
    }

    if (hasSpeechAPI) {
      setMethod("speech-api");
      setStatus("idle");
      setErrorMessage(null);
      setupSpeechRecognition();
    } else if (hasMediaRecorder) {
      setMethod("media-recorder");
      setStatus("idle");
      setErrorMessage(null);
    }

    return () => {
      wantListeningRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
      mediaRecorderRef.current = null;
    };
  }, [lang]);

  function setupSpeechRecognition() {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (statusRef.current !== "listening") {
        setStatus("listening");
        setErrorMessage(null);
        captureProductEvent("mic_started", {
          method: "speech-api",
          browser: browserRef.current,
        });
      }
    };

    recognition.onresult = (event) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) finalChunk += text;
        else interim += text;
      }
      if (finalChunk) onTranscriptRef.current(finalChunk, true);
      else if (interim) onTranscriptRef.current(interim, false);
    };

    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      if (event.error === "no-speech") return;

      wantListeningRef.current = false;
      setStatus("error");

      const errorCode = event.error;
      let message = `Mic error (${errorCode}). Tap Mic to try again, or type instead.`;

      if (errorCode === "not-allowed" || errorCode === "service-not-allowed") {
        message =
          "Microphone permission blocked. Allow the mic for this site in the browser address bar, then tap Mic again.";
      } else if (errorCode === "network") {
        message =
          "Speech service couldn't connect. Check you're online, or type instead. (Firefox and Linux Chrome users: we're working on a fix.)";
      } else if (errorCode === "audio-capture") {
        message = "No microphone found. Plug one in, or type instead.";
      }

      setErrorMessage(message);
      onErrorRef.current?.(message, errorCode);

      captureProductEvent("mic_error", {
        error_code: errorCode,
        method: "speech-api",
        browser: browserRef.current,
      });

      // If Speech API fails with network error, switch to MediaRecorder fallback
      if (errorCode === "network" && typeof MediaRecorder !== "undefined") {
        console.log("[useDictationV2] Speech API network error, switching to MediaRecorder fallback");
        setMethod("media-recorder");
        setStatus("idle");
        setErrorMessage(null);
      }
    };

    recognition.onend = () => {
      if (wantListeningRef.current && recognitionRef.current === recognition) {
        window.setTimeout(() => {
          if (!wantListeningRef.current || recognitionRef.current !== recognition) return;
          try {
            recognition.start();
          } catch {
            wantListeningRef.current = false;
            setStatus("idle");
          }
        }, 120);
        return;
      }
      setStatus((s) => (s === "unsupported" ? s : "idle"));
      if (statusRef.current === "listening") {
        captureProductEvent("mic_stopped", {
          method: "speech-api",
          browser: browserRef.current,
        });
      }
    };

    recognitionRef.current = recognition;
  }

  async function startMediaRecorder() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "audio/ogg",
      });

      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];

        if (chunks.length === 0) {
          setStatus("idle");
          return;
        }

        const audioBlob = new Blob(chunks, { type: recorder.mimeType });
        const formData = new FormData();
        formData.append("audio", audioBlob, "recording.webm");

        try {
          setStatus("idle");
          setErrorMessage("Transcribing...");

          const res = await fetch(resolveApiUrl("/api/transcribe"), {
            method: "POST",
            body: formData,
          });

          const data = (await res.json()) as { text?: string; error?: string };

          if (!res.ok || data.error) {
            throw new Error(data.error || "Transcription failed");
          }

          if (data.text?.trim()) {
            onTranscriptRef.current(data.text.trim(), true);
            setErrorMessage(null);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : "Transcription failed";
          setErrorMessage(message);
          onErrorRef.current?.(message, "transcription_failed");
          captureProductEvent("mic_error", {
            error_code: "transcription_failed",
            method: "media-recorder",
            browser: browserRef.current,
            detail: message,
          });
        } finally {
          stream.getTracks().forEach((track) => track.stop());
        }
      };

      recorder.onerror = (event) => {
        const message = `Recording error: ${event.error?.message || "unknown"}`;
        setErrorMessage(message);
        setStatus("error");
        onErrorRef.current?.(message, "recording_error");
        captureProductEvent("mic_error", {
          error_code: "recording_error",
          method: "media-recorder",
          browser: browserRef.current,
        });
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setStatus("listening");
      setErrorMessage(null);
      captureProductEvent("mic_started", {
        method: "media-recorder",
        browser: browserRef.current,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not access microphone";
      setErrorMessage(message);
      setStatus("error");
      onErrorRef.current?.(message, "media_access_error");
      captureProductEvent("mic_error", {
        error_code: "media_access_error",
        method: "media-recorder",
        browser: browserRef.current,
      });
    }
  }

  const start = useCallback(() => {
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setStatus("unsupported");
      setErrorMessage(insecureContextMessage());
      return;
    }

    const currentMethod = methodRef.current;

    if (currentMethod === "speech-api") {
      const recognition = recognitionRef.current;
      if (!recognition) {
        setStatus("unsupported");
        setErrorMessage("Voice dictation isn't available in this browser.");
        return;
      }

      setErrorMessage(null);
      wantListeningRef.current = true;
      try {
        recognition.start();
        // Don't set listening here; onstart will do it. Prevents false "listening" on throw.
      } catch {
        // Already started, or transient InvalidStateError — onstart will confirm.
      }
    } else if (currentMethod === "media-recorder") {
      void startMediaRecorder();
    } else {
      setStatus("unsupported");
      setErrorMessage("Voice dictation isn't available in this browser.");
    }
  }, []);

  const stop = useCallback(() => {
    wantListeningRef.current = false;

    if (methodRef.current === "speech-api") {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
    } else if (methodRef.current === "media-recorder") {
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        /* ignore */
      }
    }

    setStatus((s) => (s === "unsupported" ? s : "idle"));

    if (statusRef.current === "listening") {
      captureProductEvent("mic_stopped", {
        method: methodRef.current || "unknown",
        browser: browserRef.current,
      });
    }
  }, []);

  const toggle = useCallback(() => {
    if (statusRef.current === "listening") stop();
    else start();
  }, [start, stop]);

  return {
    status,
    errorMessage,
    method,
    supported: status !== "unsupported",
    listening: status === "listening",
    start,
    stop,
    toggle,
  };
}
