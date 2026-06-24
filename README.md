# CaptionPilot 🚀 — AI Social Agent

Upload a **reel, post, carousel, or story**. An agent analyzes it and automatically writes:

- an **engaging caption with emojis**
- exactly **5 hashtags**
- exactly **10 SEO keywords**

…then lets you **publish to every platform** (Instagram, Facebook, X/Twitter, LinkedIn, TikTok, YouTube) in one click.

> Out of the box it runs in **demo mode** (no keys required) so you can see the full flow. Add API keys to switch the AI and each platform to **live**.

## Deploy to Vercel (get a public URL — no install needed)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/thebigbangmarketinn-lab/feat-captionpilot-social-agent)

1. Click the button above (or go to [vercel.com/new](https://vercel.com/new)).
2. Sign in with **GitHub** and authorize Vercel to access this repository.
3. Select **feat-captionpilot-social-agent** and click **Import**.
4. Framework is auto-detected as **Next.js** — no build settings to change.
5. (Optional) Under **Environment Variables**, add `OPENAI_API_KEY` for real AI captions. You can skip this; the app deploys and runs in demo mode without it.
6. Click **Deploy**. After ~1 minute you'll get a public URL like `https://feat-captionpilot-social-agent.vercel.app`.

Every later push to `main` redeploys automatically.

## Run locally

```bash
npm install
cp .env.example .env        # optional — works without it
npm run dev                 # http://localhost:3000
```

## How it works

| Layer | File | What it does |
|-------|------|--------------|
| Analysis agent | `lib/ai.ts` | Uses OpenAI vision if `OPENAI_API_KEY` is set, otherwise a smart demo generator. Always returns exactly 5 hashtags + 10 keywords. |
| Publishing | `lib/platforms.ts` | One adapter per platform. Simulates posting in demo mode; calls real APIs when credentials exist. |
| API | `app/api/analyze`, `app/api/publish` | Server routes that drive the two steps. |
| UI | `app/page.tsx` | Upload, content-type + tone selection, editable results, platform picker, "post to all". |

## Turning it live

### 1. Real AI captions
Set in `.env`:
```
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
```
The agent will then actually "look" at uploaded **images** and write the copy. (For video reels, add frame extraction with `ffmpeg` and pass a frame to the same path.)

### 2. Real publishing — important
Each network requires its **own developer app + OAuth** and, in several cases, account/app review before automated posting is allowed:

| Platform | API | Notes |
|----------|-----|-------|
| Instagram / Facebook | Meta Graph API | Requires a **Business/Creator** account + app review |
| X (Twitter) | API v2 | Paid tier for posting |
| LinkedIn | UGC/Share API | Marketing developer access |
| TikTok | Content Posting API | App audit required |
| YouTube | Data API v3 | OAuth consent for video upload |

Fill the matching variables in `.env.example`, then implement the per-platform call in `dispatchLive()` inside `lib/platforms.ts`. The surrounding app, UI, and demo flow already work — each platform flips to **live** automatically once its credentials are present.

## Tech
Next.js 14 (App Router) · TypeScript · Tailwind CSS.
