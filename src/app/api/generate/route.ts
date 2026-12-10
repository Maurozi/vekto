import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import {
  buildIllustrationPrompt,
  normalizePalette,
  sanitizeAndEnforceSvg,
} from "@/lib/svg-pipeline";

export const maxDuration = 300;

async function generateWithModel(
  ai: GoogleGenAI,
  model: string,
  wrappedPrompt: string,
): Promise<string | null> {
  const isNanoBanana = model === "gemini-nano-banana-3";

  const response = await ai.models.generateContent({
    model,
    contents: wrappedPrompt,
    config: isNanoBanana
      ? {
          responseModalities: ["TEXT", "IMAGE"],
          imageConfig: {
            task: "SVG_LAYERING",
            background: "TRANSPARENT",
            imageSize: "1K",
          } as Record<string, unknown>,
        }
      : undefined,
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const mimeType = part.inlineData?.mimeType?.toLowerCase() ?? "";
    if (mimeType.includes("svg") && part.inlineData?.data) {
      return Buffer.from(part.inlineData.data, "base64").toString("utf8");
    }
    if (part.text && /<svg[\s\S]*?<\/svg>/i.test(part.text)) {
      return part.text;
    }
  }

  if (response.text && /<svg[\s\S]*?<\/svg>/i.test(response.text)) {
    return response.text;
  }

  return null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      prompt?: string;
      colors?: string[];
    };
    const prompt = body.prompt?.trim() ?? "";
    const palette = normalizePalette(body.colors);

    if (!prompt) {
      return NextResponse.json(
        { error: "Voer een idee of uiting in." },
        { status: 400 },
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY ontbreekt. Voeg de sleutel toe aan .env om te genereren.",
        },
        { status: 500 },
      );
    }

    const primaryModel =
      process.env.GEMINI_MODEL?.trim() || "gemini-nano-banana-3";
    const fallbackModel = "gemini-2.5-flash";

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: "v1beta",
        timeout: 300_000,
      },
    });

    const wrappedPrompt = buildIllustrationPrompt(prompt, palette);
    let rawSvg: string | null = null;

    try {
      rawSvg = await generateWithModel(ai, primaryModel, wrappedPrompt);
    } catch (err) {
      const status =
        typeof err === "object" &&
        err !== null &&
        "status" in err &&
        typeof (err as { status: unknown }).status === "number"
          ? (err as { status: number }).status
          : 500;

      if (status === 429 && primaryModel !== fallbackModel) {
        console.warn(
          `${primaryModel} returned 429 (Free Tier limit: 0). Falling back to ${fallbackModel}.`,
        );
        rawSvg = await generateWithModel(ai, fallbackModel, wrappedPrompt);
      } else {
        throw err;
      }
    }

    if (!rawSvg) {
      return NextResponse.json(
        { error: "Geen geldige SVG ontvangen van het model." },
        { status: 502 },
      );
    }

    const svg = sanitizeAndEnforceSvg(rawSvg, palette);
    return NextResponse.json({ svg });
  } catch (error) {
    console.error("SVG generation error:", error);
    const status =
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      typeof (error as { status: unknown }).status === "number"
        ? (error as { status: number }).status
        : 500;

    if (status === 429) {
      return NextResponse.json(
        {
          error:
            "Quota overschreden (429). Probeer het over enkele seconden opnieuw.",
        },
        { status: 429 },
      );
    }

    return NextResponse.json(
      { error: "Er ging iets mis bij het genereren van de SVG." },
      { status: 500 },
    );
  }
}
