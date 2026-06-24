"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AnalysisResult,
  MediaKind,
  PlatformId,
  PublishResult,
  Tone,
} from "@/lib/types";

interface PlatformInfo {
  id: PlatformId;
  name: string;
  emoji: string;
  charLimit: number;
  supports: MediaKind[];
  live: boolean;
}

const MEDIA_KINDS: { id: MediaKind; label: string; emoji: string }[] = [
  { id: "reel", label: "Reel", emoji: "🎬" },
  { id: "post", label: "Post", emoji: "🖼️" },
  { id: "carousel", label: "Carousel", emoji: "🎠" },
  { id: "story", label: "Story", emoji: "⚡" },
];

const TONES: { id: Tone; label: string }[] = [
  { id: "fun", label: "Fun" },
  { id: "professional", label: "Professional" },
  { id: "inspirational", label: "Inspirational" },
  { id: "bold", label: "Bold" },
  { id: "minimal", label: "Minimal" },
];

/**
 * Safely parse a fetch Response. Hosting platforms can return a plain-text
 * error (e.g. "Request Entity Too Large") that is NOT JSON; parsing it blindly
 * throws a confusing "Unexpected token" error. This reads the body once and
 * falls back to a readable message.
 */
async function parseResponse(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    const snippet = text.trim().slice(0, 140);
    if (res.status === 413 || /too large|entity too large/i.test(snippet)) {
      return {
        error:
          "Upload is too large for the server (max ~4.5MB after compression). Try a smaller image, or a video — videos are analyzed by metadata.",
      };
    }
    return { error: snippet || `Request failed (HTTP ${res.status}).` };
  }
}

/**
 * Downscale + recompress an image in the browser to a small JPEG so the upload
 * stays well under the serverless body limit. Returns null if it can't process.
 */
async function compressImage(file: File): Promise<Blob | null> {
  if (!file.type.startsWith("image/")) return null;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82)
    );
  } catch {
    return null;
  }
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<MediaKind>("reel");
  const [tone, setTone] = useState<Tone>("fun");
  const [hint, setHint] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [platforms, setPlatforms] = useState<PlatformInfo[]>([]);
  const [selected, setSelected] = useState<Set<PlatformId>>(new Set());
  const [publishing, setPublishing] = useState(false);
  const [publishResults, setPublishResults] = useState<PublishResult[] | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load platform status (live vs demo) on mount.
  useEffect(() => {
    fetch("/api/publish")
      .then((r) => r.json())
      .then((d: { platforms: PlatformInfo[] }) => {
        setPlatforms(d.platforms);
        setSelected(new Set(d.platforms.map((p) => p.id)));
      })
      .catch(() => undefined);
  }, []);

  // Manage preview object URL lifecycle.
  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const onPickFile = useCallback((f: File | null) => {
    setFile(f);
    setResult(null);
    setPublishResults(null);
    setError(null);
    if (f) {
      if (f.type.startsWith("video/")) setMediaKind("reel");
      else setMediaKind("post");
    }
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const f = e.dataTransfer.files?.[0];
      if (f) onPickFile(f);
    },
    [onPickFile]
  );

  async function analyze() {
    if (!file) {
      setError("Please upload a file first.");
      return;
    }
    setAnalyzing(true);
    setError(null);
    setResult(null);
    setPublishResults(null);
    try {
      const fd = new FormData();
      fd.append("mediaKind", mediaKind);
      fd.append("tone", tone);
      fd.append("hint", hint);
      fd.append("fileName", file.name);
      fd.append("mimeType", file.type || "");

      // Only send pixels for images, and only after compressing them. Videos
      // are analyzed by metadata, so we never upload the (large) raw bytes.
      if (file.type.startsWith("image/")) {
        const compressed = await compressImage(file);
        if (compressed) fd.append("image", compressed, "image.jpg");
      }

      const res = await fetch("/api/analyze", { method: "POST", body: fd });
      const data = await parseResponse(res);
      if (!res.ok) throw new Error(data.error || "Analysis failed.");
      setResult(data as AnalysisResult);
      setCaption((data as AnalysisResult).caption);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed.");
    } finally {
      setAnalyzing(false);
    }
  }

  function toggle(id: PlatformId) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function publish() {
    if (!result) return;
    if (selected.size === 0) {
      setError("Select at least one platform.");
      return;
    }
    setPublishing(true);
    setError(null);
    setPublishResults(null);
    try {
      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platforms: Array.from(selected),
          caption,
          hashtags: result.hashtags,
          mediaKind,
        }),
      });
      const data = await parseResponse(res);
      if (!res.ok) throw new Error(data.error || "Publish failed.");
      setPublishResults(data.results as PublishResult[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Publish failed.");
    } finally {
      setPublishing(false);
    }
  }

  const isVideo = file?.type.startsWith("video/");
  const fullCaption = useMemo(() => {
    if (!result) return "";
    return `${caption}\n\n${result.hashtags.join(" ")}`;
  }, [caption, result]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Header />

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        {/* LEFT: upload + controls */}
        <section className="space-y-5">
          <Card title="1. Upload your media" emoji="📤">
            <Dropzone
              previewUrl={previewUrl}
              file={file}
              isVideo={!!isVideo}
              onDropFile={onDrop}
              onBrowse={() => fileInputRef.current?.click()}
              onClear={() => onPickFile(null)}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
            />
          </Card>

          <Card title="2. Tell the agent what it is" emoji="🎛️">
            <p className="mb-2 text-sm text-slate-400">Content type</p>
            <div className="grid grid-cols-4 gap-2">
              {MEDIA_KINDS.map((k) => (
                <Chip
                  key={k.id}
                  active={mediaKind === k.id}
                  onClick={() => setMediaKind(k.id)}
                >
                  <span className="mr-1">{k.emoji}</span>
                  {k.label}
                </Chip>
              ))}
            </div>

            <p className="mb-2 mt-5 text-sm text-slate-400">Tone of voice</p>
            <div className="flex flex-wrap gap-2">
              {TONES.map((t) => (
                <Chip key={t.id} active={tone === t.id} onClick={() => setTone(t.id)}>
                  {t.label}
                </Chip>
              ))}
            </div>

            <p className="mb-2 mt-5 text-sm text-slate-400">
              Optional topic / hint <span className="text-slate-600">(improves results)</span>
            </p>
            <input
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder="e.g. new summer skincare drop, morning coffee routine…"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm outline-none focus:border-brand-500"
            />
          </Card>

          <button
            onClick={analyze}
            disabled={analyzing || !file}
            className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-fuchsia-600 px-5 py-3.5 font-semibold shadow-lg shadow-brand-600/20 transition hover:from-brand-500 hover:to-fuchsia-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {analyzing ? (
              <>
                <Spinner /> Agent is analyzing…
              </>
            ) : (
              <>🤖 Analyze &amp; generate caption</>
            )}
          </button>

          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
              {error}
            </div>
          )}
        </section>

        {/* RIGHT: results */}
        <section className="space-y-5">
          {!result && !analyzing && <EmptyState />}
          {analyzing && <AnalyzingState />}

          {result && (
            <>
              <Card title="Caption" emoji="✍️" badge={result.engine === "openai-vision" ? "AI Vision" : "Demo"}>
                <p className="mb-2 text-xs text-slate-500">{result.summary}</p>
                <textarea
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  rows={5}
                  className="w-full resize-y rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm leading-relaxed outline-none focus:border-brand-500"
                />
                <CopyButton text={fullCaption} label="Copy caption + hashtags" />
              </Card>

              <Card title="5 Hashtags" emoji="#️⃣">
                <div className="flex flex-wrap gap-2">
                  {result.hashtags.map((h) => (
                    <span
                      key={h}
                      className="rounded-full border border-brand-500/40 bg-brand-500/10 px-3 py-1 text-sm text-brand-100"
                    >
                      {h}
                    </span>
                  ))}
                </div>
                <CopyButton text={result.hashtags.join(" ")} label="Copy hashtags" />
              </Card>

              <Card title="10 Keywords" emoji="🔑">
                <div className="flex flex-wrap gap-2">
                  {result.keywords.map((k) => (
                    <span
                      key={k}
                      className="rounded-md bg-slate-800 px-2.5 py-1 text-sm text-slate-300"
                    >
                      {k}
                    </span>
                  ))}
                </div>
                <CopyButton text={result.keywords.join(", ")} label="Copy keywords" />
              </Card>

              <Card title="Publish everywhere" emoji="🚀">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm text-slate-400">
                    {selected.size} of {platforms.length} selected
                  </p>
                  <button
                    onClick={() =>
                      setSelected((s) =>
                        s.size === platforms.length
                          ? new Set()
                          : new Set(platforms.map((p) => p.id))
                      )
                    }
                    className="text-xs text-brand-300 hover:underline"
                  >
                    {selected.size === platforms.length ? "Clear all" : "Select all"}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {platforms.map((p) => {
                    const unsupported = !p.supports.includes(mediaKind);
                    return (
                      <button
                        key={p.id}
                        onClick={() => toggle(p.id)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm transition ${
                          selected.has(p.id)
                            ? "border-brand-500 bg-brand-500/10"
                            : "border-slate-700 bg-slate-900 hover:border-slate-600"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span>{p.emoji}</span>
                          <span className="font-medium">{p.name}</span>
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${
                            p.live
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-300"
                          }`}
                          title={
                            unsupported
                              ? `Doesn't support ${mediaKind}`
                              : p.live
                              ? "Real API connected"
                              : "Demo mode"
                          }
                        >
                          {unsupported ? "n/a" : p.live ? "live" : "demo"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={publish}
                  disabled={publishing || selected.size === 0}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-5 py-3 font-semibold transition hover:from-emerald-500 hover:to-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {publishing ? (
                    <>
                      <Spinner /> Publishing…
                    </>
                  ) : (
                    <>📣 Post to all selected</>
                  )}
                </button>

                {publishResults && (
                  <ul className="mt-4 space-y-2">
                    {publishResults.map((r) => (
                      <li
                        key={r.platform}
                        className={`rounded-lg border px-3 py-2 text-sm ${
                          r.ok
                            ? "border-emerald-500/30 bg-emerald-500/5"
                            : "border-red-500/30 bg-red-500/5"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium capitalize">
                            {r.ok ? "✅" : "⚠️"} {r.platform}
                          </span>
                          <span className="text-[10px] uppercase tracking-wide text-slate-500">
                            {r.mode}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">{r.message}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </>
          )}
        </section>
      </div>

      <Footer />
    </main>
  );
}

/* -------------------------------------------------------------------------- */
/*  Presentational components                                                 */
/* -------------------------------------------------------------------------- */

function Header() {
  return (
    <header className="text-center">
      <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900/60 px-3 py-1 text-xs text-slate-400">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
        AI Social Agent
      </div>
      <h1 className="mt-4 bg-gradient-to-r from-white to-slate-400 bg-clip-text text-4xl font-extrabold tracking-tight text-transparent sm:text-5xl">
        CaptionPilot 🚀
      </h1>
      <p className="mx-auto mt-3 max-w-xl text-slate-400">
        Upload a reel, post, carousel or story. The agent analyzes it and writes an
        engaging caption with emojis, <strong>5 hashtags</strong> and{" "}
        <strong>10 keywords</strong> — then posts to every platform.
      </p>
    </header>
  );
}

function Card({
  title,
  emoji,
  badge,
  children,
}: {
  title: string;
  emoji: string;
  badge?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="animate-fade-up rounded-2xl border border-slate-800 bg-slate-900/40 p-5 backdrop-blur">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <span>{emoji}</span>
          {title}
        </h2>
        {badge && (
          <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-brand-200">
            {badge}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function Dropzone({
  previewUrl,
  file,
  isVideo,
  onDropFile,
  onBrowse,
  onClear,
}: {
  previewUrl: string | null;
  file: File | null;
  isVideo: boolean;
  onDropFile: (e: React.DragEvent) => void;
  onBrowse: () => void;
  onClear: () => void;
}) {
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDropFile}
      className="rounded-xl border-2 border-dashed border-slate-700 bg-slate-950/40 p-4 text-center"
    >
      {previewUrl ? (
        <div className="space-y-3">
          <div className="mx-auto max-h-64 overflow-hidden rounded-lg">
            {isVideo ? (
              <video src={previewUrl} controls className="mx-auto max-h-64" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="preview" className="mx-auto max-h-64" />
            )}
          </div>
          <p className="truncate text-xs text-slate-500">{file?.name}</p>
          <div className="flex justify-center gap-2">
            <button
              onClick={onBrowse}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800"
            >
              Replace
            </button>
            <button
              onClick={onClear}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-red-300 hover:bg-slate-800"
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button onClick={onBrowse} className="w-full py-8">
          <div className="text-4xl">🖼️🎬</div>
          <p className="mt-3 font-medium">Drag &amp; drop or click to upload</p>
          <p className="mt-1 text-xs text-slate-500">
            Images are auto-compressed · videos analyzed by metadata
          </p>
        </button>
      )}
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg border px-3 py-2 text-sm transition ${
        active
          ? "border-brand-500 bg-brand-500/15 text-white"
          : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600"
      }`}
    >
      {children}
    </button>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* ignore */
        }
      }}
      className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
    >
      {copied ? "✅ Copied" : `📋 ${label}`}
    </button>
  );
}

function EmptyState() {
  return (
    <div className="flex h-full min-h-[400px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/20 p-8 text-center">
      <div className="text-5xl">🪄</div>
      <p className="mt-4 font-medium text-slate-300">Your generated content appears here</p>
      <p className="mt-1 max-w-xs text-sm text-slate-500">
        Upload media on the left and let the agent craft the perfect caption,
        hashtags and keywords.
      </p>
    </div>
  );
}

function AnalyzingState() {
  return (
    <div className="flex h-full min-h-[400px] flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/30 p-8 text-center">
      <Spinner big />
      <p className="mt-4 font-medium">The agent is studying your media…</p>
      <p className="mt-1 text-sm text-slate-500">Writing caption, hashtags &amp; keywords.</p>
    </div>
  );
}

function Spinner({ big }: { big?: boolean }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-white/30 border-t-white ${
        big ? "h-8 w-8" : "h-4 w-4"
      }`}
    />
  );
}

function Footer() {
  return (
    <footer className="mt-12 border-t border-slate-800 pt-6 text-center text-xs text-slate-500">
      <p>
        Platforms marked <span className="text-amber-300">demo</span> simulate posting.
        Add each platform&apos;s API credentials (see <code>.env.example</code>) to switch
        them <span className="text-emerald-300">live</span>.
      </p>
      <p className="mt-2">Built with Next.js · Bring your own OpenAI key for real vision analysis.</p>
    </footer>
  );
}
