// The share card: a 1200×675 PNG (X shows 16:9 images full width), drawn on a canvas in the browser. Nothing is uploaded.
import { previewOf } from "./lib/link";
import { confidenceWords, films, rows, stars, venn, type Match } from "./lib/match";

const W = 1200, H = 675, EDGE = 64;
const C = { bg: "#0b1512", line: "#1f3a31", ink: "#e8efe9", dim: "#8fa89c", a: "#2f9e77", b: "#d9a441", accent: "#3ccf95" };
const FONT = `system-ui, -apple-system, "Segoe UI", sans-serif`;

// Shortens text with "…" until it fits. Cuts between whole characters, so an emoji is never split in half.
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  const chars = [...text];
  while (chars.length > 1 && ctx.measureText(chars.join("") + "…").width > max) chars.pop();
  return chars.join("").trimEnd() + "…";
}

// guess: who the visitor thought would win, when they were wrong about it.
export function drawCard(m: Match, title: (key: string) => string, guess: string | null): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  const style = (font: string, fill: string, align: CanvasTextAlign = "left") => { ctx.font = `${font} ${FONT}`; ctx.fillStyle = fill; ctx.textAlign = align; };
  const width = (text: string) => ctx.measureText(text).width;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

  // header: the two names share the line, and a long one gives way
  style("600 26px", C.dim); ctx.fillText("SPLITSCREEN", EDGE, 78);
  style("700 46px", C.ink);
  const x = width(" × "), space = W - 2 * EDGE - x, them = width(m.friend.name);
  const me = fit(ctx, m.me.name, Math.max(space / 2, space - them)), meW = width(me);
  ctx.fillText(me, EDGE, 140);
  ctx.fillStyle = C.dim; ctx.fillText(" × ", EDGE + meW, 140);
  ctx.fillStyle = C.b; ctx.fillText(fit(ctx, m.friend.name, space - meW), EDGE + meW + x, 140);
  if (guess) {
    style("600 26px", C.b);
    ctx.fillText(`I guessed ${fit(ctx, guess, 480 - width("I guessed . Wrong."))}. Wrong.`, EDGE, 190);
  }

  // venn
  const R = 120, cx = 300, cy = 345, v = venn(m, R);
  for (const [c, colour, alpha] of [[v.a, C.a, 0.5], [v.b, C.b, 0.4]] as const) {
    ctx.beginPath(); ctx.arc(cx + c.x, cy, c.r, 0, Math.PI * 2);
    ctx.globalAlpha = alpha; ctx.fillStyle = colour; ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = colour; ctx.lineWidth = 2; ctx.stroke();
  }
  style("800 40px", C.ink, "center"); ctx.fillText(String(v.both.n), cx + v.both.x, cy + 14);
  style("500 24px", C.dim, "center");
  ctx.fillText(String(v.onlyMe.n), cx + v.onlyMe.x, cy + 8);
  ctx.fillText(String(v.onlyThem.n), cx + v.onlyThem.x, cy + 8);
  ctx.fillText(`${films(m.seenBoth)} in both diaries`, cx, cy + R + 40);

  // score
  if (m.score != null) {
    style("800 190px", C.ink, "right"); ctx.fillText(String(m.score), W - EDGE - 70, 330);
    style("700 70px", C.dim, "right"); ctx.fillText("%", W - EDGE, 330);
  }
  style("500 24px", C.dim, "right");
  ctx.fillText(`${films(m.c.overlap)} rated by both · ${confidenceWords(m.c)}`, W - EDGE, 372);

  // named films. A long title gives way to the stars, which are the point of a fight.
  let y = 425;
  const left = 600, room = W - EDGE - left;
  for (const r of rows(m.c)) {
    style("700 22px", C.accent); ctx.fillText(r.label.toUpperCase(), left, y);
    style("500 28px", C.ink);
    const end = r.fight ? `: ${stars(r.fight.me)} vs ${stars(r.fight.them)}` : "";
    ctx.fillText(fit(ctx, r.keys.slice(0, 3).map(title).join(", "), room - width(end)) + end, left, y + 32);
    y += 66;
  }

  // footer
  ctx.fillStyle = C.line; ctx.fillRect(0, H - 64, W, 64);
  style("700 26px", C.ink); ctx.fillText("QT with yours", EDGE, H - 23);
  style("500 22px", C.dim, "right"); ctx.fillText(location.host, W - EDGE, H - 25);
  return cv;
}

const toBlob = (cv: HTMLCanvasElement) => new Promise<Blob>((ok, no) => cv.toBlob(b => (b ? ok(b) : no(new Error("no image"))), "image/png"));

// A phone's own share sheet. null where there is none or it refuses, so the caller can do something else instead.
export async function sheet(data: ShareData): Promise<"shared" | "cancelled" | null> {
  if (!navigator.canShare?.(data) || !matchMedia("(pointer: coarse)").matches) return null;
  try {
    await navigator.share(data);
    return "shared";
  } catch (e) {
    return e instanceof DOMException && e.name === "AbortError" ? "cancelled" : null; // cancelled: they closed the sheet
  }
}

// Phone: the share sheet, with the image and a link. Desktop: download the image.
export async function shareCard(m: Match, title: (key: string) => string, guess: string | null, link: string): Promise<"shared" | "saved" | "cancelled"> {
  const blob = await toBlob(drawCard(m, title, guess));
  const file = new File([blob], `splitscreen-${m.me.name}-${m.friend.name}.png`, { type: "image/png" });
  const did = await sheet({ files: [file], text: `${previewOf(m).title}. QT with yours`, url: new URL(link, location.origin).href });
  if (did) return did;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return "saved";
}
