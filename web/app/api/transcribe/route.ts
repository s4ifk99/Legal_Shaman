import { NextResponse } from "next/server";
import { OpenAI } from "openai";

const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB (Whisper limit)

function getTranscriptionClient(): OpenAI | null {
  const apiKey = process.env.TRANSCRIPTION_API_KEY?.trim() || process.env.LLM_API_KEY?.trim();
  const baseURL = process.env.TRANSCRIPTION_BASE_URL?.trim() || process.env.LLM_BASE_URL?.trim();

  if (!apiKey) {
    return null;
  }

  return new OpenAI({
    apiKey,
    baseURL,
  });
}

function getTranscriptionModel(): string {
  return process.env.TRANSCRIPTION_MODEL?.trim() || "whisper-1";
}

export async function POST(req: Request) {
  const client = getTranscriptionClient();
  
  if (!client) {
    return NextResponse.json(
      { error: "Transcription not configured. Set TRANSCRIPTION_API_KEY or LLM_API_KEY." },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const file = formData.get("audio") as File | null;
  if (!file) {
    return NextResponse.json({ error: "No audio file provided" }, { status: 400 });
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: `File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024}MB` },
      { status: 413 }
    );
  }

  // Whisper supports: flac, m4a, mp3, mp4, mpeg, mpga, oga, ogg, wav, webm
  const supportedTypes = [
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
  ];

  if (!supportedTypes.includes(file.type)) {
    return NextResponse.json(
      { error: `Unsupported audio format: ${file.type}. Supported: ${supportedTypes.join(", ")}` },
      { status: 400 }
    );
  }

  try {
    const transcription = await client.audio.transcriptions.create({
      file,
      model: getTranscriptionModel(),
      language: "en",
      response_format: "json",
    });

    return NextResponse.json({
      text: transcription.text,
      language: "en",
    });
  } catch (err) {
    console.error("[transcribe] Whisper API error:", err);
    
    if (err instanceof Error) {
      if (err.message.includes("quota") || err.message.includes("rate limit")) {
        return NextResponse.json(
          { error: "Transcription service quota exceeded. Please try again later." },
          { status: 429 }
        );
      }
      if (err.message.includes("timeout")) {
        return NextResponse.json(
          { error: "Transcription timeout. Recording might be too long." },
          { status: 504 }
        );
      }
    }

    return NextResponse.json(
      { error: "Transcription failed. Please try again." },
      { status: 500 }
    );
  }
}
