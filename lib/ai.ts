import type { AnalysisInput, AnalysisResult, Tone } from "./types";

/**
 * The analysis agent.
 *
 * If OPENAI_API_KEY is configured AND an image data URL is available, it uses a
 * vision model to actually "look" at the media and write the caption.
 * Otherwise it falls back to a deterministic, genuinely useful DEMO generator
 * so the product works end-to-end with zero setup.
 */
export async function analyzeMedia(input: AnalysisInput): Promise<AnalysisResult> {
  const key = process.env.OPENAI_API_KEY?.trim();
  const canUseVision =
    !!key && !!input.imageDataUrl && input.mimeType.startsWith("image/");

  if (canUseVision) {
    try {
      return await analyzeWithOpenAI(input, key as string);
    } catch (err) {
      // Never hard-fail the request: fall back to demo so the user still
      // gets a result. The reason is surfaced in the summary.
      const reason = err instanceof Error ? err.message : "unknown error";
      const demo = buildDemoResult(input);
      return {
        ...demo,
        summary: `${demo.summary} (Vision call failed, used demo engine: ${reason})`,
      };
    }
  }

  return buildDemoResult(input);
}

/* -------------------------------------------------------------------------- */
/*  OpenAI vision engine                                                      */
/* -------------------------------------------------------------------------- */

async function analyzeWithOpenAI(
  input: AnalysisInput,
  key: string
): Promise<AnalysisResult> {
  const baseUrl =
    process.env.OPENAI_BASE_URL?.replace(/\/$/, "") || "https://api.openai.com/v1";
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const system = [
    "You are a senior social media manager and copywriter.",
    "You look at media and write high-performing, on-brand social copy.",
    "Always return STRICT JSON matching the requested schema. No prose outside JSON.",
  ].join(" ");

  const user = `Analyze this ${input.mediaKind} and create copy for it.
Tone: ${input.tone ?? "fun"}.
${input.hint ? `Creator hint/topic: ${input.hint}` : ""}

Return JSON with this exact shape:
{
  "summary": "one sentence describing what is in the media",
  "caption": "an engaging caption WITH relevant emojis (1-3 short lines, include a hook and a soft call to action)",
  "hashtags": ["exactly", "5", "hashtags", "each", "#prefixed"],
  "keywords": ["exactly", "10", "lowercase", "seo", "keywords", "no", "hash", "comma", "free", "phrases"]
}`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.8,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            { type: "text", text: user },
            { type: "image_url", image_url: { url: input.imageDataUrl } },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenAI ${res.status}: ${body.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = data.choices?.[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(raw) as Partial<AnalysisResult>;

  return {
    engine: "openai-vision",
    summary: parsed.summary || "AI analysis of your media.",
    caption: (parsed.caption || "").trim() || buildDemoResult(input).caption,
    hashtags: normalizeHashtags(parsed.hashtags, input),
    keywords: normalizeKeywords(parsed.keywords, input),
  };
}

/* -------------------------------------------------------------------------- */
/*  Demo engine (no API key required)                                         */
/* -------------------------------------------------------------------------- */

const TONE_OPENERS: Record<Tone, string[]> = {
  fun: ["Okay, this is a vibe ✨", "Not me obsessing over this 😍", "POV: you found your new favorite 👀"],
  professional: ["Here's something worth your attention.", "A quick look at what we've been building.", "Quality, captured."],
  inspirational: ["Big things start with small moments 🌱", "Dream it. Do it. Repeat. 🚀", "Your reminder to keep going 💫"],
  bold: ["Stop scrolling. 🔥", "We didn't come to play. 💪", "This one hits different. ⚡"],
  minimal: ["Less, but better.", "Simple things, done well.", "Clean. Calm. Considered."],
};

const TONE_CLOSERS: Record<Tone, string[]> = {
  fun: ["Drop a 💜 if you agree!", "Save this for later 📌", "Tag someone who needs this 👇"],
  professional: ["Learn more in the comments.", "Reach out to know more.", "Follow for more insights."],
  inspirational: ["Share this with someone who needs it 🤍", "What's your next step? 👇", "Keep showing up. ✨"],
  bold: ["Hit follow. Now. 🚀", "You in? 🔥", "Don't sleep on this. ⚡"],
  minimal: ["More soon.", "Enjoy.", "—"],
};

const KIND_THEME: Record<string, { topic: string; tags: string[]; words: string[] }> = {
  reel: {
    topic: "this reel",
    tags: ["reels", "reelitfeelit", "trending", "viral", "explore"],
    words: ["short video", "reel ideas", "trending audio", "video content", "watch now", "behind the scenes", "creator", "instagram reels", "discover", "must watch"],
  },
  post: {
    topic: "this post",
    tags: ["instagood", "photooftheday", "content", "inspo", "explore"],
    words: ["photo", "feed post", "aesthetic", "daily content", "creative", "storytelling", "brand", "social media", "engagement", "community"],
  },
  carousel: {
    topic: "this carousel",
    tags: ["carousel", "swipe", "tips", "howto", "savethis"],
    words: ["swipe left", "step by step", "tips and tricks", "educational", "guide", "infographic", "value post", "learn", "tutorial", "save for later"],
  },
  story: {
    topic: "this story",
    tags: ["story", "bts", "dailylife", "moments", "nowlive"],
    words: ["story update", "behind the scenes", "in the moment", "daily", "sneak peek", "ask me anything", "poll", "swipe up", "limited time", "live now"],
  },
};

function buildDemoResult(input: AnalysisInput): AnalysisResult {
  const tone: Tone = input.tone ?? "fun";
  const theme = KIND_THEME[input.mediaKind] ?? KIND_THEME.post;
  const seed = hashString(input.fileName + input.mediaKind + (input.hint ?? ""));

  const opener = pick(TONE_OPENERS[tone], seed);
  const closer = pick(TONE_CLOSERS[tone], seed + 7);
  const subject = (input.hint && input.hint.trim()) || theme.topic;

  const middle = input.hint
    ? `All about ${input.hint.trim()} — and we couldn't keep it to ourselves. 💡`
    : `We put a lot of love into ${theme.topic}. 💡`;

  const caption = `${opener}\n${middle}\n${closer}`;

  const tagSource = [
    ...keywordize(subject),
    ...theme.tags,
    tone,
  ];
  const hashtags = normalizeHashtags(
    tagSource.map((t) => `#${t}`),
    input
  );

  const keywords = normalizeKeywords(
    [...keywordize(subject), ...theme.words],
    input
  );

  return {
    engine: "demo",
    summary: `Demo analysis of ${input.mediaKind}${input.hint ? ` about "${input.hint.trim()}"` : ""}. Add OPENAI_API_KEY for true vision-based captions.`,
    caption,
    hashtags,
    keywords,
  };
}

/* -------------------------------------------------------------------------- */
/*  Normalizers — guarantee EXACTLY 5 hashtags and 10 keywords                */
/* -------------------------------------------------------------------------- */

const FALLBACK_TAGS = ["viral", "trending", "explore", "contentcreator", "socialmedia", "instagram", "marketing", "growth"];
const FALLBACK_WORDS = ["social media", "content creation", "marketing", "engagement", "brand awareness", "audience growth", "digital", "creative", "strategy", "online presence"];

export function normalizeHashtags(input: unknown, ctx: AnalysisInput): string[] {
  const arr = Array.isArray(input) ? input : [];
  const seen = new Set<string>();
  const out: string[] = [];

  const push = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const tag = sanitizeTag(raw);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  };

  arr.forEach(push);
  for (const f of FALLBACK_TAGS) {
    if (out.length >= 5) break;
    push(`#${f}`);
  }
  return out.slice(0, 5);
}

export function normalizeKeywords(input: unknown, _ctx: AnalysisInput): string[] {
  const arr = Array.isArray(input) ? input : [];
  const seen = new Set<string>();
  const out: string[] = [];

  const push = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const kw = raw.replace(/^#/, "").trim().toLowerCase().replace(/\s+/g, " ");
    if (kw && kw.length <= 40 && !seen.has(kw)) {
      seen.add(kw);
      out.push(kw);
    }
  };

  arr.forEach(push);
  for (const f of FALLBACK_WORDS) {
    if (out.length >= 10) break;
    push(f);
  }
  return out.slice(0, 10);
}

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                             */
/* -------------------------------------------------------------------------- */

function sanitizeTag(raw: string): string {
  const cleaned = raw
    .replace(/[#\s]+/g, "")
    .replace(/[^a-zA-Z0-9_]/g, "")
    .slice(0, 30);
  return cleaned ? `#${cleaned.toLowerCase()}` : "";
}

function keywordize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .slice(0, 4);
}

const STOPWORDS = new Set([
  "the", "and", "for", "this", "that", "with", "from", "your", "our", "you",
]);

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return h;
}
