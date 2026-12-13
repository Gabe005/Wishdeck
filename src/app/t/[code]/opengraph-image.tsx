import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { describe, possessive, serialOf } from "@/lib/gamer-type/copy";
import { getSharedType } from "@/lib/gamer-type/store";

/**
 * The link preview for a shared Gamer Type (ADR 0034, 5A): a flat print of the player card
 * on the playmat. Satori draws it, so: flexbox only, no animation, and WOFF fonts from
 * assets/fonts (it can't read the WOFF2 that next/font serves).
 */

export const alt = "A Wishdeck Gamer Type player card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const STOCK = "#f3ede2";
const STOCK_SHADE = "#e4d9c6";
const INK = "#1b1915";
const INK_SOFT = "#48443d";
const ACCENT = "#c8422b";
const CHALK = "#e9e4da";
const HOLO =
  "linear-gradient(115deg, #a9ecff 0%, #e3c2ff 18%, #ffd7ae 36%, #c5ffd8 54%, #a9c4ff 72%, #ffc4e5 90%)";

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  await connection();
  const [shared, display, mono, sans] = await Promise.all([
    params.then(({ code }) => getSharedType(getDb(), code)),
    font("big-shoulders-latin-800-normal.woff"),
    font("ibm-plex-mono-latin-500-normal.woff"),
    font("public-sans-latin-400-normal.woff"),
  ]);
  const fonts = [
    { name: "Display", data: display, weight: 800 as const, style: "normal" as const },
    { name: "Mono", data: mono, weight: 500 as const, style: "normal" as const },
    { name: "Sans", data: sans, weight: 400 as const, style: "normal" as const },
  ];

  const d = shared && describe(shared.type);
  const serial = shared && serialOf(shared.type.primary);

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        alignItems: "center",
        gap: 64,
        padding: "0 72px",
        fontFamily: "Sans",
        color: CHALK,
        backgroundColor: "#0f1a2e",
        backgroundImage:
          "radial-gradient(ellipse 80% 70% at 50% 0%, rgba(255,244,220,0.10), rgba(255,244,220,0) 70%)",
      }}
    >
      {/* The card: a holo frame around a stock face with the three stats. */}
      <div
        style={{
          display: "flex",
          width: 360,
          height: 504,
          padding: 12,
          borderRadius: 18,
          backgroundImage: HOLO,
          boxShadow: "0 24px 48px rgba(0,0,0,0.6)",
          transform: "rotate(-4deg)",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
            padding: "26px 24px 18px",
            gap: 14,
            borderRadius: 10,
            color: INK,
            backgroundColor: STOCK,
          }}
        >
          <div
            style={{
              display: "flex",
              fontFamily: "Mono",
              fontSize: 15,
              color: "#a3321d",
              letterSpacing: 2,
            }}
          >
            {serial
              ? `GAMER TYPE ${String(serial.index).padStart(2, "0")} / ${serial.of}`
              : "GAMER TYPE"}
          </div>
          <div style={{ display: "flex", fontFamily: "Display", fontSize: 50, lineHeight: 0.92 }}>
            {(d?.name ?? "Find yours").toUpperCase()}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
            {(d?.stats ?? []).map((s) => (
              <div
                key={s.label}
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: 12,
                  padding: "8px 12px",
                  borderRadius: 8,
                  backgroundColor: STOCK_SHADE,
                }}
              >
                <span style={{ fontFamily: "Display", fontSize: 40 }}>{s.value}</span>
                <span style={{ fontFamily: "Mono", fontSize: 14, color: INK_SOFT }}>
                  {s.label.toUpperCase()}
                </span>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", flexGrow: 1 }} />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              fontFamily: "Mono",
              fontSize: 13,
              color: INK_SOFT,
            }}
          >
            <span>{d?.provisional ? "PROVISIONAL" : "HOLO"}</span>
            <span style={{ fontFamily: "Display", fontSize: 24, color: INK }}>WISHDECK</span>
          </div>
        </div>
      </div>

      {/* The words. */}
      <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 20 }}>
        <div style={{ display: "flex", fontFamily: "Mono", fontSize: 22, letterSpacing: 3 }}>
          {shared ? `${possessive(shared.personaName).toUpperCase()} GAMER TYPE` : "WISHDECK"}
        </div>
        <div
          style={{
            display: "flex",
            fontFamily: "Display",
            fontSize: 92,
            lineHeight: 0.9,
            color: STOCK,
          }}
        >
          {(d?.name ?? "What kind of player are you?").toUpperCase()}
        </div>
        <div style={{ display: "flex", fontSize: 32, lineHeight: 1.3 }}>
          {d?.tagline ?? "Swipe Steam games like a deck of cards, and find out."}
        </div>
        {d?.modifier && (
          <div style={{ display: "flex" }}>
            <div
              style={{
                display: "flex",
                padding: "8px 16px 4px",
                borderRadius: 8,
                fontFamily: "Display",
                fontSize: 30,
                color: STOCK,
                backgroundColor: ACCENT,
              }}
            >
              {`+ ${d.modifier.name.toUpperCase()}`}
            </div>
          </div>
        )}
      </div>
    </div>,
    { ...size, fonts },
  );
}
