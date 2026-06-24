import { NextRequest, NextResponse } from "next/server";
import {
  PLATFORMS,
  ALL_PLATFORM_IDS,
  composeText,
  publishToPlatform,
} from "@/lib/platforms";
import type { PlatformId, PublishResult, MediaKind } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface Body {
  platforms?: PlatformId[];
  caption?: string;
  hashtags?: string[];
  mediaKind?: MediaKind;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body;
    const caption = (body.caption || "").trim();
    const hashtags = Array.isArray(body.hashtags) ? body.hashtags : [];
    const mediaKind = (body.mediaKind || "post") as MediaKind;

    const platforms = (body.platforms || []).filter((p) =>
      ALL_PLATFORM_IDS.includes(p)
    );

    if (!caption) {
      return NextResponse.json({ error: "Caption is required." }, { status: 400 });
    }
    if (platforms.length === 0) {
      return NextResponse.json(
        { error: "Select at least one platform." },
        { status: 400 }
      );
    }

    // Publish to all selected platforms in parallel.
    const results: PublishResult[] = await Promise.all(
      platforms.map((platform) => {
        const text = composeText(caption, hashtags, PLATFORMS[platform].charLimit);
        return publishToPlatform({ platform, text, mediaKind });
      })
    );

    return NextResponse.json({ results });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Publish failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// Lets the UI know which platforms are live vs demo without exposing secrets.
export async function GET() {
  const platforms = ALL_PLATFORM_IDS.map((id) => {
    const meta = PLATFORMS[id];
    const live = meta.envKeys.every((k) => !!process.env[k]?.trim());
    return {
      id: meta.id,
      name: meta.name,
      emoji: meta.emoji,
      charLimit: meta.charLimit,
      supports: meta.supports,
      live,
    };
  });
  return NextResponse.json({ platforms });
}
