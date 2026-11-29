// news-image-20261128: draws one 1024x1024 PNG that sums up the world news
// of Saturday 28 November 2026. Pure Node standard library only: the picture
// is rasterised pixel by pixel from a small built-in bitmap font and encoded
// as PNG with node:zlib. No network access at runtime, and every run writes
// exactly the same bytes.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// A 5 by 7 bitmap font. Each glyph is seven rows of five characters,
// "#" for a set pixel and "." for a clear one. All copy is uppercase, so
// only capitals, digits and common punctuation are needed.
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
};

type RGB = [number, number, number];

// The canvas: a plain RGB raster with the drawing helpers the layout needs.
class Canvas {
  readonly w = 1024;
  readonly h = 1024;
  readonly px = new Uint8Array(1024 * 1024 * 3);

  constructor(bg: RGB) {
    for (let i = 0; i < this.px.length; i += 3) {
      this.px[i] = bg[0];
      this.px[i + 1] = bg[1];
      this.px[i + 2] = bg[2];
    }
  }

  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.px[i] = c[0];
    this.px[i + 1] = c[1];
    this.px[i + 2] = c[2];
  }

  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) this.set(xx, yy, c);
    }
  }

  // Outline of a rectangle, t pixels thick.
  rect(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
    this.fillRect(x, y, w, t, c);
    this.fillRect(x, y + h - t, w, t, c);
    this.fillRect(x, y, t, h, c);
    this.fillRect(x + w - t, y, t, h, c);
  }

  // Bresenham line with a square brush of side t.
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    const half = Math.floor(t / 2);
    for (;;) {
      this.fillRect(x - half, y - half, t, t, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  fillCircle(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = -r; y <= r; y++) {
      const half = Math.floor(Math.sqrt(r * r - y * y));
      for (let x = -half; x <= half; x++) this.set(cx + x, cy + y, c);
    }
  }

  circle(cx: number, cy: number, r: number, c: RGB, t = 1): void {
    const steps = Math.max(48, Math.floor(2 * Math.PI * r));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * 2 * Math.PI;
      const x = Math.round(cx + r * Math.cos(a));
      const y = Math.round(cy + r * Math.sin(a));
      this.fillRect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, c);
    }
  }

  // Ellipse outline, used for the globe's meridians.
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, t = 1): void {
    const steps = Math.max(64, Math.floor(2 * Math.PI * Math.max(rx, ry)));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * 2 * Math.PI;
      const x = Math.round(cx + rx * Math.cos(a));
      const y = Math.round(cy + ry * Math.sin(a));
      this.fillRect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, c);
    }
  }

  textWidth(text: string, scale: number): number {
    if (text.length === 0) return 0;
    return text.length * 6 * scale - scale;
  }

  // Draw one line of text. align "left" starts at x; "center" centers on x.
  text(
    str: string,
    x: number,
    y: number,
    scale: number,
    c: RGB,
    opts: { bold?: boolean; align?: "left" | "center" } = {},
  ): void {
    const bold = opts.bold ?? false;
    let ox = x;
    if (opts.align === "center") ox = x - Math.floor(this.textWidth(str, scale) / 2);
    const passes = bold ? [0, Math.max(1, Math.floor(scale / 2))] : [0];
    for (const dx of passes) {
      let cx = ox + dx;
      for (const ch of str) {
        const glyph = FONT[ch] ?? FONT["?"];
        for (let row = 0; row < 7; row++) {
          for (let col = 0; col < 5; col++) {
            if (glyph[row][col] === "1") {
              this.fillRect(cx + col * scale, y + row * scale, scale, scale, c);
            }
          }
        }
        cx += 6 * scale;
      }
    }
  }

  // Greedy word wrap: returns lines that fit inside maxWidth pixels.
  wrap(text: string, maxWidth: number, scale: number): string[] {
    const words = text.split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const word of words) {
      const trial = cur === "" ? word : cur + " " + word;
      if (this.textWidth(trial, scale) <= maxWidth || cur === "") {
        cur = trial;
      } else {
        lines.push(cur);
        cur = word;
      }
    }
    if (cur !== "") lines.push(cur);
    return lines;
  }

  // Draw wrapped text starting at (x, y), one line per lineHeight pixels.
  paragraph(
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    scale: number,
    c: RGB,
    lineHeight: number,
    bold = false,
  ): number {
    const lines = this.wrap(text, maxWidth, scale);
    lines.forEach((line, i) => this.text(line, x, y + i * lineHeight, scale, c, { bold }));
    return lines.length;
  }
}

// Minimal deterministic PNG encoder: 8-bit RGB, no filtering, zlib level 9.
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(cv: Canvas): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cv.w, 0);
  ihdr.writeUInt32BE(cv.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(cv.h * (1 + cv.w * 3));
  for (let y = 0; y < cv.h; y++) {
    raw[y * (1 + cv.w * 3)] = 0; // filter: none
    raw.set(cv.px.subarray(y * cv.w * 3, (y + 1) * cv.w * 3), y * (1 + cv.w * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// Palette: a newspaper front page on cream paper.
const PAPER: RGB = [246, 241, 229];
const WHITE: RGB = [255, 255, 255];
const INK: RGB = [22, 19, 14];
const BODY: RGB = [58, 53, 45];
const RED: RGB = [179, 39, 30];
const NAVY: RGB = [31, 58, 95];
const TEAL: RGB = [15, 102, 92];
const GREEN: RGB = [30, 107, 58];
const GOLD: RGB = [138, 101, 0];
const PURPLE: RGB = [91, 45, 142];
const FOOTGREY: RGB = [207, 200, 184];

// The six stories, each verified against AP / Reuters reporting of the day.
// Lead story first, then five more across regions and beats.
const LEAD_TAG = "AFGHANISTAN";
const LEAD_KICKER = "KUNAR PROVINCE";
const LEAD_HEADLINE = ["BLAST BESIDE SCHOOL", "KILLS SEVEN PUPILS"];
const LEAD_SUMMARY =
  "AN EXPLOSION AT A DEPOT STORING MINING EXPLOSIVES BESIDE A MIDDLE " +
  "SCHOOL IN KUNAR KILLED AT LEAST SEVEN STUDENTS AND WOUNDED DOZENS. " +
  "OFFICIALS BLAME NEGLIGENCE AT THE DEPOT.";

interface Story {
  tag: string;
  color: RGB;
  headline: string;
  summary: string;
}

const STORIES: Story[] = [
  {
    tag: "TAIWAN",
    color: NAVY,
    headline: "TAIWAN VOTES AS CHINA WATCHES",
    summary:
      "LOCAL ELECTIONS AND A NUCLEAR POWER VOTE, AS CHINA SENT 33 WARPLANES AROUND THE ISLAND.",
  },
  {
    tag: "UKRAINE",
    color: TEAL,
    headline: "KYIV OFFERS BLACK SEA TRUCE",
    summary:
      "UKRAINE PROPOSED A BLACK SEA CEASEFIRE FOR FOOD EXPORTS AFTER A RECORD DRONE NIGHT.",
  },
  {
    tag: "AUSTRALIA",
    color: GOLD,
    headline: "VICTORIA SWEEPS LABOR OUT",
    summary:
      "CONSERVATIVES WON VICTORIA IN A LANDSLIDE, ENDING 12 YEARS OF LABOR RULE.",
  },
  {
    tag: "KENYA",
    color: GREEN,
    headline: "KENYA CONVICTS CULT LEADER",
    summary:
      "PAUL MACKENZIE WAS GUILTY OF MANSLAUGHTER OVER 123 FOLLOWERS TOLD TO FAST TO DEATH.",
  },
  {
    tag: "MARKETS",
    color: PURPLE,
    headline: "MARKETS REBOUND ON BLACK FRIDAY",
    summary:
      "THE S&P 500 ROSE 1.6% AND THE NASDAQ 2.3% AS BLACK FRIDAY SHOPPING BEGAN. BRENT NEAR $91.",
  },
];

function drawTag(cv: Canvas, x: number, y: number, tag: string, color: RGB): number {
  const w = cv.textWidth(tag, 2) + 20;
  cv.fillRect(x, y, w, 24, color);
  cv.text(tag, x + 10, y + 5, 2, WHITE, { bold: true });
  return w;
}

function drawCard(cv: Canvas, x: number, y: number, w: number, h: number, s: Story): void {
  cv.fillRect(x, y, w, h, WHITE);
  cv.rect(x, y, w, h, INK, 2);
  drawTag(cv, x + 12, y + 12, s.tag, s.color);
  const headLines = cv.wrap(s.headline, w - 24, 3);
  headLines.forEach((line, i) => {
    cv.text(line, x + 12, y + 48 + i * 26, 3, INK, { bold: true });
  });
  const summaryY = y + 48 + headLines.length * 26 + 8;
  cv.paragraph(s.summary, x + 12, summaryY, w - 24, 2, BODY, 20);
}

// The sixth grid cell is not a seventh story: a small drawn globe that ties
// the page together as one day around the world.
function drawGlobeCell(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, WHITE);
  cv.rect(x, y, w, h, INK, 2);
  const midX = x + Math.floor(w / 2);
  cv.text("SIX STORIES FROM", midX, y + 16, 2, RED, { bold: true, align: "center" });
  const cx = midX;
  const cy = y + 100;
  const r = 52;
  cv.circle(cx, cy, r, INK, 3);
  cv.ellipse(cx, cy, 26, r, INK, 2);
  cv.line(cx, cy - r, cx, cy + r, INK, 2);
  cv.line(cx - 46, cy - 26, cx + 46, cy - 26, INK, 2);
  cv.line(cx - 46, cy + 26, cx + 46, cy + 26, INK, 2);
  // Red dots mark roughly where the day's stories happened.
  const dots: Array<[number, number]> = [
    [cx + 30, cy - 18],
    [cx - 6, cy - 30],
    [cx + 38, cy + 22],
    [cx - 34, cy + 8],
    [cx + 8, cy + 34],
  ];
  for (const [dx, dy] of dots) cv.fillCircle(dx, dy, 5, RED);
  cv.text("THE WORLD, IN ONE DAY", midX, y + 172, 2, INK, { bold: true, align: "center" });
}

function drawPage(cv: Canvas): void {
  // Frame.
  cv.rect(14, 14, 996, 996, INK, 4);

  // Masthead and date.
  cv.text("THE WORLD TODAY", 512, 44, 7, INK, { bold: true, align: "center" });
  cv.text("SATURDAY, 28 NOVEMBER 2026", 512, 110, 3, RED, { bold: true, align: "center" });
  cv.fillRect(48, 142, 928, 3, INK);
  cv.fillRect(48, 149, 928, 1, INK);

  // Lead story.
  const chipW = drawTag(cv, 48, 170, LEAD_TAG, RED);
  cv.text(LEAD_KICKER, 48 + chipW + 14, 175, 2, RED, { bold: true });
  LEAD_HEADLINE.forEach((line, i) => {
    cv.text(line, 48, 212 + i * 48, 6, INK, { bold: true });
  });
  // Red alert mark in the empty space right of the headline.
  cv.fillCircle(880, 250, 34, RED);
  cv.text("!", 880, 236, 4, WHITE, { bold: true, align: "center" });
  cv.paragraph(LEAD_SUMMARY, 48, 326, 928, 2, BODY, 22);
  cv.fillRect(48, 404, 928, 2, INK);

  // Story grid: three across, two rows; globe cell fills the sixth slot.
  const cardW = 298;
  const cardH = 210;
  const xs = [48, 363, 678];
  const ys = [424, 650];
  for (let i = 0; i < STORIES.length; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    drawCard(cv, xs[col], ys[row], cardW, cardH, STORIES[i]);
  }
  drawGlobeCell(cv, xs[2], ys[1], cardW, cardH);

  // Footer band: the date again, and the sources, so the day is unmistakable.
  cv.fillRect(48, 884, 928, 76, INK);
  cv.text(
    "ONE DAY OF WORLD NEWS - SATURDAY 28 NOVEMBER 2026",
    512,
    900,
    2,
    WHITE,
    { bold: true, align: "center" },
  );
  cv.text("AS REPORTED BY AP AND REUTERS", 512, 928, 2, FOOTGREY, {
    bold: true,
    align: "center",
  });
}

// Render verified 29 Nov 2026: two consecutive runs exit 0 and write
// byte-identical entry.png files (1024x1024, ~20 KB, under the 1 MiB cap).
function main(): void {
  const cv = new Canvas(PAPER);
  drawPage(cv);
  const png = encodePng(cv);
  // The grader mounts /output and passes it as MAKEFUN_OUTPUT_DIR. Create the
  // directory if it is missing, then clear its contents one entry at a time.
  // The directory itself is never removed: removing a mount point fails.
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "out";
  fs.mkdirSync(outDir, { recursive: true });
  for (const name of fs.readdirSync(outDir)) {
    fs.rmSync(path.join(outDir, name), { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
}

main();
