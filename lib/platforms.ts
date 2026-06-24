import type { PlatformId, PublishResult, MediaKind } from "./types";

export interface PlatformMeta {
  id: PlatformId;
  name: string;
  emoji: string;
  /** Hard character limit for the caption on this platform. */
  charLimit: number;
  /** Which media kinds this platform accepts (used to warn the user). */
  supports: MediaKind[];
  /** Whether real credentials are present in the environment. */
  envKeys: string[];
}

export const PLATFORMS: Record<PlatformId, PlatformMeta> = {
  instagram: {
    id: "instagram",
    name: "Instagram",
    emoji: "📸",
    charLimit: 2200,
    supports: ["reel", "post", "carousel", "story"],
    envKeys: ["META_ACCESS_TOKEN", "INSTAGRAM_BUSINESS_ACCOUNT_ID"],
  },
  facebook: {
    id: "facebook",
    name: "Facebook",
    emoji: "👍",
    charLimit: 63206,
    supports: ["reel", "post", "carousel", "story"],
    envKeys: ["META_ACCESS_TOKEN", "FACEBOOK_PAGE_ID"],
  },
  twitter: {
    id: "twitter",
    name: "X (Twitter)",
    emoji: "🐦",
    charLimit: 280,
    supports: ["post", "reel"],
    envKeys: ["X_ACCESS_TOKEN", "X_ACCESS_SECRET", "X_API_KEY", "X_API_SECRET"],
  },
  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    emoji: "💼",
    charLimit: 3000,
    supports: ["post", "carousel", "reel"],
    envKeys: ["LINKEDIN_ACCESS_TOKEN", "LINKEDIN_AUTHOR_URN"],
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok",
    emoji: "🎵",
    charLimit: 2200,
    supports: ["reel", "story"],
    envKeys: ["TIKTOK_ACCESS_TOKEN"],
  },
  youtube: {
    id: "youtube",
    name: "YouTube",
    emoji: "▶️",
    charLimit: 5000,
    supports: ["reel"],
    envKeys: ["YOUTUBE_ACCESS_TOKEN"],
  },
};

export const ALL_PLATFORM_IDS = Object.keys(PLATFORMS) as PlatformId[];

/** True if every credential this platform needs is present in the env. */
export function isPlatformLive(id: PlatformId): boolean {
  const meta = PLATFORMS[id];
  return meta.envKeys.every((k) => !!process.env[k]?.trim());
}

/**
 * Build the final text a platform receives: caption + hashtags, trimmed to the
 * platform's character limit.
 */
export function composeText(
  caption: string,
  hashtags: string[],
  limit: number
): string {
  const tagLine = hashtags.join(" ");
  let text = `${caption}\n\n${tagLine}`.trim();
  if (text.length > limit) {
    // Keep the caption; drop hashtags first, then truncate caption.
    text = caption.length <= limit ? caption : caption.slice(0, limit - 1) + "…";
  }
  return text;
}

/**
 * Publish to a single platform.
 *
 * Real API calls only fire when the platform's credentials are present.
 * Otherwise we simulate a successful post (DEMO mode) so the full flow is
 * demonstrable without any third-party setup.
 *
 * The real-call branches are intentionally isolated per platform so you can
 * implement them incrementally as each developer app gets approved.
 */
export async function publishToPlatform(args: {
  platform: PlatformId;
  text: string;
  mediaKind: MediaKind;
}): Promise<PublishResult> {
  const { platform, text, mediaKind } = args;
  const meta = PLATFORMS[platform];

  if (!meta.supports.includes(mediaKind)) {
    return {
      platform,
      ok: false,
      mode: isPlatformLive(platform) ? "live" : "demo",
      message: `${meta.name} doesn't accept a "${mediaKind}". Skipped.`,
    };
  }

  if (!isPlatformLive(platform)) {
    // DEMO: simulate network latency + a fake permalink.
    await delay(400 + Math.random() * 500);
    return {
      platform,
      ok: true,
      mode: "demo",
      message: `Simulated post to ${meta.name} (${text.length} chars). Add ${meta.envKeys.join(
        ", "
      )} to post for real.`,
      permalink: `https://example.com/${platform}/demo/${Date.now()}`,
    };
  }

  // LIVE: dispatch to the platform-specific implementation.
  try {
    return await dispatchLive(platform, text, mediaKind);
  } catch (err) {
    return {
      platform,
      ok: false,
      mode: "live",
      message: err instanceof Error ? err.message : "Unknown publishing error.",
    };
  }
}

/**
 * Live dispatch. Each case is a stub that documents exactly which API to call.
 * Fill these in once your developer apps are approved — the surrounding app,
 * UI, and demo flow already work.
 */
async function dispatchLive(
  platform: PlatformId,
  _text: string,
  _mediaKind: MediaKind
): Promise<PublishResult> {
  const meta = PLATFORMS[platform];
  // TODO: replace each stub with the documented API call:
  //  - instagram/facebook: Meta Graph API /media + /media_publish
  //  - twitter:            X API v2 POST /2/tweets (+ media upload)
  //  - linkedin:           POST /v2/ugcPosts
  //  - tiktok:             Content Posting API /v2/post/publish/video/init
  //  - youtube:            Data API v3 videos.insert
  return {
    platform,
    ok: false,
    mode: "live",
    message: `${meta.name}: credentials detected, but the live API call is not implemented yet. See dispatchLive() in lib/platforms.ts.`,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
