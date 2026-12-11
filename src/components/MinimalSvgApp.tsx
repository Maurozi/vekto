"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Download, RotateCcw } from "lucide-react";

const APP_NAME = "vekto";
const SPLASH_DURATION_MS = 3000;
const DEFAULT_COLORS = ["#FFD600", "#DC226B", "#1E1E1E", "#FFFFFF"];
const MAX_HISTORY_ITEMS = 24;

const STORAGE_KEYS = {
  colors: "vekto:colors",
  style: "vekto:style",
  history: "vekto:history",
  active: "vekto:active",
} as const;

type IllustrationStyle = "flat" | "isometric";

interface StoredSvgItem {
  id: string;
  prompt: string;
  svg: string;
  createdAt: string;
}

export function MinimalSvgApp() {
  const [phase, setPhase] = useState<"splash" | "fading" | "ready">("splash");
  const [prompt, setPrompt] = useState("");
  const [colors, setColors] = useState<string[]>(DEFAULT_COLORS);
  const [style, setStyle] = useState<IllustrationStyle>("flat");
  const [svg, setSvg] = useState<string | null>(null);
  const [history, setHistory] = useState<StoredSvgItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"create" | "history">("create");
  const hasHydratedStorage = useRef(false);
  const historyScrollRef = useRef<HTMLElement>(null);
  const touchStartY = useRef<number | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const promptClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const inputRef = useRef<HTMLInputElement>(null);

  // Hydrate persisted colors, active SVG, and recent history after mount
  useEffect(() => {
    try {
      const savedColors = localStorage.getItem(STORAGE_KEYS.colors);
      if (savedColors) {
        const parsed = JSON.parse(savedColors) as unknown;
        if (Array.isArray(parsed) && parsed.length === 4) {
          setColors(parsed.map(String));
        }
      }

      const savedStyle = localStorage.getItem(STORAGE_KEYS.style);
      if (savedStyle === "flat" || savedStyle === "isometric") {
        setStyle(savedStyle);
      }

      const savedHistory = localStorage.getItem(STORAGE_KEYS.history);
      if (savedHistory) {
        const parsed = JSON.parse(savedHistory) as unknown;
        if (Array.isArray(parsed)) {
          setHistory(parsed as StoredSvgItem[]);
        }
      }

      const savedActive = localStorage.getItem(STORAGE_KEYS.active);
      if (savedActive) {
        const parsed = JSON.parse(savedActive) as Partial<StoredSvgItem>;
        if (parsed.svg) {
          setSvg(parsed.svg);
        }
        if (parsed.prompt) {
          setPrompt(parsed.prompt);
        }
      }
    } catch {
      // Ignore storage read errors
    } finally {
      hasHydratedStorage.current = true;
    }
  }, []);

  // Persist selected colors and style
  useEffect(() => {
    if (!hasHydratedStorage.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.colors, JSON.stringify(colors));
      localStorage.setItem(STORAGE_KEYS.style, style);
    } catch {
      // Ignore quota errors
    }
  }, [colors, style]);

  // Splash screen timer
  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setPhase("fading");
    }, SPLASH_DURATION_MS - 400);

    const readyTimer = setTimeout(() => {
      setPhase("ready");
    }, SPLASH_DURATION_MS);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(readyTimer);
    };
  }, []);

  const persistActive = (nextSvg: string | null, nextPrompt: string) => {
    try {
      if (nextSvg) {
        localStorage.setItem(
          STORAGE_KEYS.active,
          JSON.stringify({ svg: nextSvg, prompt: nextPrompt }),
        );
      } else {
        localStorage.removeItem(STORAGE_KEYS.active);
      }
    } catch {
      // Ignore quota errors
    }
  };

  const handleColorChange = (index: number, nextColor: string) => {
    setColors((prev) =>
      prev.map((c, i) => (i === index ? nextColor.toUpperCase() : c)),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isLoading) return;

    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed, colors, style }),
      });

      const rawText = await res.text();
      let data: { svg?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { svg?: string; error?: string };
      } catch {
        throw new Error(
          `Serverfout (${res.status}). Controleer of GEMINI_API_KEY is ingesteld in Vercel.`,
        );
      }
      if (!res.ok || !data.svg) {
        throw new Error(data.error || "Kon geen SVG genereren.");
      }

      const newItem: StoredSvgItem = {
        id: `svg_${Date.now()}`,
        prompt: trimmed,
        svg: data.svg,
        createdAt: new Date().toISOString(),
      };

      setSvg(data.svg);
      persistActive(data.svg, trimmed);

      setHistory((prev) => {
        const next = [newItem, ...prev].slice(0, MAX_HISTORY_ITEMS);
        try {
          localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(next));
        } catch {
          // Ignore quota errors
        }
        return next;
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Er ging iets mis bij het genereren.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectHistoryItem = (item: StoredSvgItem) => {
    setSvg(item.svg);
    setPrompt(item.prompt);
    setError(null);
    persistActive(item.svg, item.prompt);
    setActiveView("create");
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "illustration.svg";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    if (!svg || isClosing) return;
    setIsClosing(true);
    setError(null);

    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    if (promptClearTimerRef.current) clearTimeout(promptClearTimerRef.current);

    // Clear the typed text after it fades out so the placeholder fades in cleanly
    promptClearTimerRef.current = setTimeout(() => {
      setPrompt("");
      promptClearTimerRef.current = null;
    }, 250);

    resetTimerRef.current = setTimeout(() => {
      setSvg(null);
      persistActive(null, "");
      setIsClosing(false);
      resetTimerRef.current = null;
      inputRef.current?.focus();
    }, 500);
  };

  if (phase !== "ready") {
    return (
      <main
        className={`flex min-h-dvh w-full items-center justify-center bg-black transition-all duration-400 ease-out ${
          phase === "fading" ? "scale-95 opacity-0" : "scale-100 opacity-100"
        }`}
      >
        <h1 className="font-logo animate-subtle-flicker text-4xl font-bold tracking-wide">
          {APP_NAME}
        </h1>
      </main>
    );
  }

  return (
    <div className="h-dvh w-full overflow-hidden bg-black text-white">
      <div
        className="w-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          transform:
            activeView === "history" && history.length > 0
              ? "translateY(-100dvh)"
              : "translateY(0)",
        }}
      >
        {/* Primary Full-Viewport Screen */}
        <main
          onWheel={(e) => {
            if (e.deltaY > 24 && history.length > 0) {
              setActiveView("history");
            }
          }}
          onTouchStart={(e) => {
            touchStartY.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartY.current === null || history.length === 0) return;
            const endY = e.changedTouches[0]?.clientY ?? touchStartY.current;
            if (touchStartY.current - endY > 40) {
              setActiveView("history");
            }
            touchStartY.current = null;
          }}
          className="animate-screen-enter relative flex h-dvh w-full flex-col items-center justify-center px-6 py-12"
        >
        <div className="flex w-full max-w-xl flex-col items-center">
          {/* Minimal Brand Mark */}
          <header className="mb-10">
            <span className="font-logo text-xl font-bold tracking-wide text-white/80">
              {APP_NAME}
            </span>
          </header>

          {/* Collapsible Centered SVG Preview (fades out & slides logo back down when regenerating or resetting) */}
          <div
            className={`grid w-full transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              svg && !isLoading && !isClosing
                ? "grid-rows-[1fr] opacity-100"
                : "pointer-events-none grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="overflow-hidden">
              {svg && (
                <section
                  key={svg.slice(0, 64)}
                  className={`flex w-full flex-col items-center gap-6 pb-10 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isLoading || isClosing
                      ? "scale-95"
                      : "animate-svg-pop scale-100"
                  }`}
                >
                  <div
                    className="svg-preview size-64 transition-transform duration-300 hover:scale-[1.03] sm:size-72"
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleDownloadSvg}
                      className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-black transition duration-200 hover:scale-[1.02] hover:bg-white/90 active:scale-[0.98]"
                    >
                      <Download className="size-4" />
                      Download SVG
                    </button>

                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2.5 text-sm font-medium text-white/75 transition duration-200 hover:border-white/35 hover:text-white active:scale-[0.98]"
                    >
                      <RotateCcw className="size-4" />
                      Nieuw
                    </button>
                  </div>
                </section>
              )}
            </div>
          </div>

          {/* Minimalist Prompt Input + Color Swatches */}
          <form onSubmit={handleSubmit} className="w-full space-y-4">
            <div className="relative flex items-center border-b border-white/20 pb-2 transition-colors focus-within:border-white">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 text-base text-white/35 transition-opacity duration-300 sm:text-lg ${
                  !prompt && !isClosing ? "opacity-100" : "opacity-0"
                }`}
              >
                Typ een idee of uiting
              </span>
              <input
                ref={inputRef}
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={isLoading || isClosing}
                aria-label="Typ een idee of uiting"
                className={`w-full bg-transparent pr-24 text-base transition-colors duration-250 focus:outline-none sm:text-lg ${
                  isClosing
                    ? "text-transparent"
                    : "text-white disabled:opacity-50"
                }`}
              />
              {isLoading ? (
                <span className="animate-subtle-flicker shrink-0 text-xs font-medium tracking-wide">
                  nadenken
                </span>
              ) : (
                <button
                  type="submit"
                  disabled={!prompt.trim()}
                  aria-label="Genereer SVG"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-white/70 transition duration-200 hover:scale-105 hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <ArrowRight className="size-4" />
                </button>
              )}
            </div>

            {/* Minimalist Selectable Color Dots & Style Toggle */}
            <div className="flex flex-wrap items-center justify-center gap-6">
              <div className="flex items-center gap-3">
                {colors.map((color, idx) => (
                  <label
                    key={idx}
                    title={color}
                    className="relative flex size-6 cursor-pointer items-center justify-center rounded-full border border-white/25 transition duration-200 hover:scale-115 hover:border-white/60"
                    style={{ backgroundColor: color }}
                  >
                    <input
                      type="color"
                      aria-label={`Selecteer kleur ${idx + 1} (${color})`}
                      value={color}
                      onChange={(e) => handleColorChange(idx, e.target.value)}
                      className="sr-only"
                    />
                  </label>
                ))}
              </div>

              <div
                role="group"
                aria-label="Stijl"
                className="flex items-center gap-3 text-xs"
              >
                {(
                  [
                    { id: "flat", label: "plat" },
                    { id: "isometric", label: "isometrisch" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setStyle(option.id)}
                    className={`transition duration-200 ${
                      style === option.id
                        ? "font-medium text-white"
                        : "text-white/35 hover:text-white/70"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <p className="animate-screen-enter text-center text-xs text-red-400">
                {error}
              </p>
            )}
          </form>
        </div>

          {/* Subtle Scroll Indicator when previous generations exist */}
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveView("history")}
              aria-label="Ga naar eerdere generaties"
              className="absolute bottom-6 flex items-center gap-1.5 text-xs text-white/40 transition hover:text-white/80"
            >
              <span>eerder ({history.length})</span>
              <ArrowDown className="size-3.5" />
            </button>
          )}
        </main>

        {/* Locked Second Screen: Previous Generations from localStorage */}
        {history.length > 0 && (
          <section
            ref={historyScrollRef}
            id="previous-generations"
            aria-label="Eerdere generaties"
            onWheel={(e) => {
              const el = historyScrollRef.current;
              if (e.deltaY < -24 && (!el || el.scrollTop <= 0)) {
                setActiveView("create");
              }
            }}
            onTouchStart={(e) => {
              touchStartY.current = e.touches[0]?.clientY ?? null;
            }}
            onTouchEnd={(e) => {
              const el = historyScrollRef.current;
              if (touchStartY.current === null || (el && el.scrollTop > 0)) {
                return;
              }
              const endY = e.changedTouches[0]?.clientY ?? touchStartY.current;
              if (endY - touchStartY.current > 40) {
                setActiveView("create");
              }
              touchStartY.current = null;
            }}
            className="mx-auto h-dvh w-full overflow-y-auto px-6 py-12"
          >
            <div className="mx-auto w-full max-w-5xl">
              <div className="mb-10 flex justify-center">
                <button
                  type="button"
                  onClick={() => setActiveView("create")}
                  className="inline-flex items-center gap-1.5 text-xs text-white/40 transition hover:text-white/80"
                >
                  <ArrowUp className="size-3.5" />
                  <span>terug</span>
                </button>
              </div>
              <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-3">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectHistoryItem(item)}
                    className="group flex flex-col items-center gap-4 rounded-2xl p-4 text-left transition duration-200 hover:-translate-y-0.5"
                  >
                    <div
                      className="svg-preview size-48 transition-transform duration-200 group-hover:scale-105 sm:size-56"
                      dangerouslySetInnerHTML={{ __html: item.svg }}
                    />
                    <span className="w-full truncate text-center text-sm text-white/65 group-hover:text-white sm:text-base">
                      {item.prompt}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
