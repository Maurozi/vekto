import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import {
  buildIllustrationPrompt,
  type IllustrationStyle,
  normalizePalette,
  sanitizeAndEnforceSvg,
} from "@/lib/svg-pipeline";

export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      prompt?: string;
      colors?: string[];
      style?: IllustrationStyle;
      filled?: boolean;
    };
    const prompt = body.prompt?.trim() ?? "";
    const style: IllustrationStyle = body.style === "icon" ? "icon" : "flat";
    const filled = Boolean(body.filled);
    const normalizedColors = normalizePalette(body.colors);
    const palette =
      style === "icon" ? normalizedColors.slice(0, 1) : normalizedColors;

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
            "GEMINI_API_KEY ontbreekt. Voeg de sleutel toe aan Vercel Environment Variables.",
        },
        { status: 500 },
      );
    }

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-nano-banana-3";
    const isNanoBanana = model === "gemini-nano-banana-3";

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: "v1beta",
      },
    });

    const wrappedPrompt = buildIllustrationPrompt(prompt, palette, style, filled);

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
    let rawSvg: string | null = null;

    for (const part of parts) {
      const mimeType = part.inlineData?.mimeType?.toLowerCase() ?? "";
      if (mimeType.includes("svg") && part.inlineData?.data) {
        rawSvg = Buffer.from(part.inlineData.data, "base64").toString("utf8");
        break;
      }
      if (!rawSvg && part.text && /<svg[\s\S]*?<\/svg>/i.test(part.text)) {
        rawSvg = part.text;
      }
    }

    if (
      !rawSvg &&
      response.text &&
      /<svg[\s\S]*?<\/svg>/i.test(response.text)
    ) {
      rawSvg = response.text;
    }

    if (!rawSvg) {
      return NextResponse.json(
        { error: "Geen geldige SVG ontvangen van Nano Banana 3." },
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
            "Quota overschreden (429). Controleer je billing/limiet voor gemini-nano-banana-3.",
        },
        { status: 429 },
      );
    }

    if (status === 504) {
      return NextResponse.json(
        {
          error:
            "De AI-server reageerde te traag (504). Probeer het opnieuw.",
        },
        { status: 504 },
      );
    }

    return NextResponse.json(
      { error: "Er ging iets mis bij het genereren van de SVG." },
      { status: 500 },
    );
  }
}
