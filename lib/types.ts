// Shared types used across the agent (analysis + publishing).

export type MediaKind = "reel" | "post" | "carousel" | "story";

export type PlatformId =
  | "instagram"
  | "facebook"
  | "twitter"
  | "linkedin"
  | "tiktok"
  | "youtube";

export interface AnalysisInput {
  /** What the user uploaded. */
  mediaKind: MediaKind;
  /** MIME type of the uploaded file, e.g. image/jpeg or video/mp4. */
  mimeType: string;
  /** Original file name (used as a weak signal in demo mode). */
  fileName: string;
  /** Optional data URL of an image to send to a vision model. */
  imageDataUrl?: string;
  /** Optional user hint/topic to steer the agent. */
  hint?: string;
  /** Desired tone of voice. */
  tone?: Tone;
}

export type Tone = "fun" | "professional" | "inspirational" | "bold" | "minimal";

export interface AnalysisResult {
  /** Engaging caption that already includes emojis. */
  caption: string;
  /** Exactly 5 hashtags, each starting with '#'. */
  hashtags: string[];
  /** Exactly 10 SEO keywords (no '#'). */
  keywords: string[];
  /** Short summary of what the agent "saw". */
  summary: string;
  /** How the result was produced. */
  engine: "openai-vision" | "demo";
}

export interface PublishRequest {
  platforms: PlatformId[];
  caption: string;
  hashtags: string[];
  mediaKind: MediaKind;
  fileName: string;
}

export interface PublishResult {
  platform: PlatformId;
  ok: boolean;
  mode: "live" | "demo";
  message: string;
  permalink?: string;
}
