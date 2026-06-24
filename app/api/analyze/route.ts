import { NextRequest, NextResponse } from "next/server";
import { analyzeMedia } from "@/lib/ai";
import type { AnalysisInput, MediaKind, Tone } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const VALID_KINDS: MediaKind[] = ["reel", "post", "carousel", "story"];
const VALID_TONES: Tone[] = ["fun", "professional", "inspirational", "bold", "minimal"];

// Hosting platforms (e.g. Vercel) cap serverless request bodies at ~4.5MB.
// The client compresses images before upload and never sends raw video bytes,
// so the payload that reaches here is small. We still guard defensively.
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();

    const mediaKind = String(form.get("mediaKind") || "post") as MediaKind;
    const tone = String(form.get("tone") || "fun") as Tone;
    const hint = String(form.get("hint") || "").slice(0, 300);
    const fileName = String(form.get("fileName") || "upload");
    const mimeType = String(form.get("mimeType") || "application/octet-stream");

    if (!VALID_KINDS.includes(mediaKind)) {
      return NextResponse.json({ error: "Invalid media kind." }, { status: 400 });
    }

    // Optional: a small, client-compressed image for vision analysis.
    // Videos are intentionally NOT uploaded (analyzed by metadata instead).
    const image = form.get("image");
    let imageDataUrl: string | undefined;

    if (image instanceof File && image.type.startsWith("image/")) {
      if (image.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          {
            error:
              "Image is still too large after compression. Try a smaller image.",
          },
          { status: 413 }
        );
      }
      const buf = Buffer.from(await image.arrayBuffer());
      imageDataUrl = `data:${image.type};base64,${buf.toString("base64")}`;
    }

    const input: AnalysisInput = {
      mediaKind,
      mimeType,
      fileName,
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
