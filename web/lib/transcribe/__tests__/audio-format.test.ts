/** Run with: npx tsx --test lib/transcribe/__tests__/audio-format.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import {
  isSupportedAudioUpload,
  normalizeAudioMimeType,
  SUPPORTED_AUDIO_MIME_TYPES,
} from "../audio-format";

describe("normalizeAudioMimeType", () => {
  test("strips codec parameters and lowercases", () => {
    assert.strictEqual(normalizeAudioMimeType("audio/webm;codecs=opus"), "audio/webm");
    assert.strictEqual(normalizeAudioMimeType("audio/ogg;codecs=opus"), "audio/ogg");
    assert.strictEqual(normalizeAudioMimeType("Audio/MP4;codecs=mp4a.40.2"), "audio/mp4");
    assert.strictEqual(normalizeAudioMimeType("audio/webm"), "audio/webm");
  });

  test("treats null, undefined, and blank as empty", () => {
    assert.strictEqual(normalizeAudioMimeType(null), "");
    assert.strictEqual(normalizeAudioMimeType(undefined), "");
    assert.strictEqual(normalizeAudioMimeType("   "), "");
  });
});

describe("isSupportedAudioUpload", () => {
  test("accepts plain supported types", () => {
    for (const type of SUPPORTED_AUDIO_MIME_TYPES) {
      assert.ok(isSupportedAudioUpload(type), type);
    }
  });

  test("accepts MediaRecorder codec-parameterized labels", () => {
    assert.ok(isSupportedAudioUpload("audio/webm;codecs=opus"));
    assert.ok(isSupportedAudioUpload("audio/ogg;codecs=opus"));
    assert.ok(isSupportedAudioUpload("audio/mp4;codecs=mp4a.40.2"));
  });

  test("accepts empty type when filename extension is supported", () => {
    assert.ok(isSupportedAudioUpload("", "recording.webm"));
    assert.ok(isSupportedAudioUpload(null, "recording.ogg"));
    assert.ok(isSupportedAudioUpload(undefined, "clip.m4a"));
  });

  test("rejects genuinely unsupported formats", () => {
    assert.strictEqual(isSupportedAudioUpload("video/webm"), false);
    assert.strictEqual(isSupportedAudioUpload("video/webm;codecs=vp8,opus"), false);
    assert.strictEqual(isSupportedAudioUpload("application/octet-stream"), false);
    assert.strictEqual(isSupportedAudioUpload("audio/aac"), false);
    assert.strictEqual(isSupportedAudioUpload("text/plain"), false);
    assert.strictEqual(isSupportedAudioUpload(""), false);
    assert.strictEqual(isSupportedAudioUpload("", "notes.txt"), false);
  });
});
