import { NextRequest, NextResponse } from "next/server";
import { analyzeMedia } from "@/lib/ai";
import type { AnalysisInput, MediaKind, Tone } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const VALID_KINDS: MediaKind[] = ["reel", "post", "carousel", "story"];
const VALID_TONES: Tone[] = ["fun", "professional", "inspirational", "bold", "minimal"];

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    const mediaKind = String(form.get("mediaKind") || "post") as MediaKind;
    const tone = String(form.get("tone") || "fun") as Tone;
    const hint = String(form.get("hint") || "").slice(0, 300);

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }
    if (!VALID_KINDS.includes(mediaKind)) {
      return NextResponse.json({ error: "Invalid media kind." }, { status: 400 });
    }

    // Cap at 25MB to keep things snappy.
    if (file.size > 25 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File too large. Max 25MB." },
        { status: 413 }
      );
    }

    const mimeType = file.type || "application/octet-stream";

    // Build an image data URL only for images (for the vision model).
    let imageDataUrl: string | undefined;
    if (mimeType.startsWith("image/")) {
      const buf = Buffer.from(await file.arrayBuffer());
      imageDataUrl = `data:${mimeType};base64,${buf.toString("base64")}`;
    }

    const input: AnalysisInput = {
      mediaKind,
      mimeType,
      fileName: file.name,
      hint: hint || undefined,
      tone: VALID_TONES.includes(tone) ? tone : "fun",
      imageDataUrl,
    };

    const result = await analyzeMedia(input);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Analysis failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
