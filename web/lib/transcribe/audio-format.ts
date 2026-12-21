/** MIME types Whisper accepts (base type only; codec params stripped). */
export const SUPPORTED_AUDIO_MIME_TYPES = [
  "audio/flac",
  "audio/m4a",
  "audio/mp3",
  "audio/mp4",
  "audio/mpeg",
  "audio/mpga",
  "audio/oga",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "audio/x-m4a",
] as const;

const SUPPORTED_SET = new Set<string>(SUPPORTED_AUDIO_MIME_TYPES);

/** Map common recording filename extensions to a supported base MIME type. */
const EXTENSION_TO_MIME: Record<string, (typeof SUPPORTED_AUDIO_MIME_TYPES)[number]> = {
  flac: "audio/flac",
  m4a: "audio/m4a",
  mp3: "audio/mp3",
  mp4: "audio/mp4",
  mpeg: "audio/mpeg",
  mpga: "audio/mpga",
  oga: "audio/oga",
  ogg: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
};

/**
 * Strip parameters (e.g. codecs=opus) and lowercase so browser MediaRecorder
 * labels like "audio/webm;codecs=opus" match the Whisper allowlist.
 */
export function normalizeAudioMimeType(mimeType: string | null | undefined): string {
  if (!mimeType) return "";
  const base = mimeType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return base;
}

/**
 * Whether an upload is an allowed Whisper audio format.
 * Accepts codec-parameterized types and empty types when the filename
 * extension maps to a supported format (common for some browsers).
 */
export function isSupportedAudioUpload(
  mimeType: string | null | undefined,
  fileName?: string | null
): boolean {
  const normalized = normalizeAudioMimeType(mimeType);
  if (normalized && SUPPORTED_SET.has(normalized)) {
    return true;
  }

  if (!normalized && fileName) {
    const ext = fileName.split(".").pop()?.trim().toLowerCase() ?? "";
    if (ext && EXTENSION_TO_MIME[ext]) {
      return true;
    }
  }

  return false;
}
