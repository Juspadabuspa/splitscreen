// The share card: a 1200×675 PNG (X shows 16:9 images full width), drawn on a canvas in the browser. Nothing is uploaded.
import type { Compatibility } from "./lib/score";

export interface CardData {
  me: string;
  them: string;
  c: Compatibility;
  seenMe: number;
  seenThem: number;
  seenBoth: number;
  title: (key: string) => string;
  host?: string;          // footer address; defaults to this site
  guess?: string | null;   // "I guessed X" on the top match, when they guessed someone else
}

const W = 1200, H = 675;
const C = { bg: "#0b1512", panel: "#12211c", line: "#1f3a31", ink: "#e8efe9", dim: "#8fa89c", a: "#2f9e77", b: "#d9a441", accent: "#3ccf95" };
const FONT = `system-ui, -apple-system, "Segoe UI", sans-serif`;
const stars = (r: number) => "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "");

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}

export function drawCard(d: CardData): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

  // header
  ctx.fillStyle = C.dim; ctx.font = `600 26px ${FONT}`; ctx.textBaseline = "alphabetic";
  ctx.fillText("SPLITSCREEN", 64, 78);
  ctx.font = `700 46px ${FONT}`;
  ctx.fillStyle = C.ink;
  const meText = fit(ctx, d.me, 480), meW = ctx.measureText(meText).width, xW = ctx.measureText(" × ").width;
  ctx.fillText(meText, 64, 140);
  ctx.fillStyle = C.dim; ctx.fillText(" × ", 64 + meW, 140);
  ctx.fillStyle = C.b; ctx.fillText(fit(ctx, d.them, W - 128 - meW - xW), 64 + meW + xW, 140);

  // venn
  const nA = Math.max(1, d.seenMe), nB = Math.max(1, d.seenThem);
  let rA = Math.sqrt(nA), rB = Math.sqrt(nB);
  const k = 120 / Math.max(rA, rB); rA *= k; rB *= k;
  const share = d.seenBoth / Math.min(nA, nB);
  const dist = Math.max(Math.abs(rA - rB) + 4, (rA + rB) * (1 - share * 0.85));
  const cx = 300, cy = 340;
  const ax = cx - dist / 2, bx = cx + dist / 2;
  ctx.globalAlpha = 0.5; ctx.fillStyle = C.a; ctx.beginPath(); ctx.arc(ax, cy, rA, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.4; ctx.fillStyle = C.b; ctx.beginPath(); ctx.arc(bx, cy, rB, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1; ctx.lineWidth = 2;
  ctx.strokeStyle = C.a; ctx.beginPath(); ctx.arc(ax, cy, rA, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = C.b; ctx.beginPath(); ctx.arc(bx, cy, rB, 0, Math.PI * 2); ctx.stroke();
  ctx.textAlign = "center"; ctx.fillStyle = C.ink; ctx.font = `800 40px ${FONT}`;
  ctx.fillText(String(d.seenBoth), (ax + rA + bx - rB) / 2, cy + 14);
  ctx.font = `500 24px ${FONT}`; ctx.fillStyle = C.dim;
  ctx.fillText(String(nA - d.seenBoth), ax - rA * 0.5, cy + 8);
  ctx.fillText(String(nB - d.seenBoth), bx + rB * 0.5, cy + 8);
  ctx.fillText("films in both diaries", cx, cy + Math.max(rA, rB) + 40);

  // score
  ctx.textAlign = "right";
  const score = d.c.score == null ? "?" : String(d.c.score);
  ctx.fillStyle = C.ink; ctx.font = `800 190px ${FONT}`;
  const pctW = 70;
  ctx.fillText(score, W - 64 - pctW, 330);
  ctx.fillStyle = C.dim; ctx.font = `700 70px ${FONT}`;
  if (score !== "?") ctx.fillText("%", W - 64, 330);
  ctx.font = `500 24px ${FONT}`;
  const conf = { none: "no shared ratings", low: "low confidence", medium: "medium confidence", high: "high confidence" }[d.c.confidence];
  ctx.fillText(`${d.c.overlap} films rated by both · ${conf}`, W - 64, 372);

  // rows
  ctx.textAlign = "left";
  const rows: [string, string][] = [];
  const names = (ks: string[]) => ks.slice(0, 3).map(d.title).join(", ");
  if (d.c.lovedTogether.length) rows.push(["Both loved", names(d.c.lovedTogether)]);
  if (d.c.hatedTogether.length) rows.push(["Both hated", names(d.c.hatedTogether)]);
  if (d.c.biggestFight) {
    const f = d.c.biggestFight;
    rows.push(["Biggest fight", `${d.title(f.key)}: ${stars(f.a)} vs ${stars(f.b)}`]);
  }
  let y = 425;
  const x0 = 600, maxW = W - 64 - x0;
  for (const [label, text] of rows.slice(0, 3)) {
    ctx.fillStyle = C.accent; ctx.font = `700 22px ${FONT}`; ctx.fillText(label.toUpperCase(), x0, y);
    ctx.fillStyle = C.ink; ctx.font = `500 28px ${FONT}`; ctx.fillText(fit(ctx, text, maxW), x0, y + 32);
    y += 66;
  }
  if (d.guess) {
    ctx.fillStyle = C.b; ctx.font = `600 26px ${FONT}`;
    ctx.fillText(fit(ctx, `I guessed ${d.guess}. Wrong.`, 480), 64, 200);
  }

  // footer
  ctx.fillStyle = C.line; ctx.fillRect(0, H - 64, W, 64);
  ctx.fillStyle = C.ink; ctx.font = `700 26px ${FONT}`;
  ctx.fillText("QT with yours", 64, H - 23);
  ctx.textAlign = "right"; ctx.fillStyle = C.dim; ctx.font = `500 22px ${FONT}`;
  ctx.fillText(d.host ?? location.host, W - 64, H - 25);
  return cv;
}

const toBlob = (cv: HTMLCanvasElement) => new Promise<Blob>((ok, no) => cv.toBlob(b => (b ? ok(b) : no(new Error("no image"))), "image/png"));

// Phone: the native share sheet with the image attached. Desktop: download it.
export async function shareCard(d: CardData): Promise<"shared" | "saved"> {
  const blob = await toBlob(drawCard(d));
  const file = new File([blob], `splitscreen-${d.me}-${d.them}.png`, { type: "image/png" });
  const text = `${d.me} × ${d.them}: ${d.c.score ?? "?"}% film taste overlap. QT with yours`;
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ files: [file], text, url: location.href }); return "shared"; } catch { /* cancelled: fall through */ }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return "saved";
}
