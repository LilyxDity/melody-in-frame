// Melody in Frame — "Your Melody" section renderer
// Renders the entrant's eight-note SYMPHONY Prelude melody + Melody No. 806
// as one 1024x1024 PNG at /output/entry.png.
//
// Dependency-free Node (built-ins only): the PNG is encoded from a raw RGBA
// buffer with node:zlib, and all text uses a hand-built 5x7 bitmap font,
// so the program runs in the grading sandbox with no network and no fonts.
//
// Melody data (verified on-chain, Prelude Pass tokenId 806):
//   E4 (1) - C5 (0.5) - C4 (1) - G4 (0.5) - E4 (0.5) - D4 (1) - E4 (1) - D5 (1)
//   Total: 8 notes, 6.5 beats. Melody No. 806.
//
// Staff pitch map (treble clef, line spacing 13px per diatonic step):
//   E4 = bottom line, D4 = space just below staff, C4 = 1 ledger line below,
//   G4 = 2nd line, C5 = 3rd space, D5 = 4th line.

import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

// ---------------------------------------------------------------- canvas ---
const W = 1024;
const H = 1024;
const buf = Buffer.alloc(W * H * 4);

// Colours
const BG_TOP = [16, 18, 46];
const BG_BOT = [31, 36, 82];
const PANEL = [38, 43, 94];
const PANEL_EDGE = [74, 82, 150];
const CARD = [42, 47, 102];
const GOLD = [242, 206, 107];
const GOLD_DIM = [201, 162, 39];
const WHITE = [255, 255, 255];
const MUTED = [185, 190, 221];
const STAFF = [138, 144, 192];
const INK = [16, 18, 46];

function px(x, y, c) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
  buf[i + 3] = 255;
}

// Alpha-blended pixel (a = 0..255).
function pxA(x, y, c, a) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 4;
  const s = a / 255;
  buf[i] = Math.round(buf[i] * (1 - s) + c[0] * s);
  buf[i + 1] = Math.round(buf[i + 1] * (1 - s) + c[1] * s);
  buf[i + 2] = Math.round(buf[i + 2] * (1 - s) + c[2] * s);
  buf[i + 3] = 255;
}

function fillRect(x0, y0, x1, y1, c) {
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) px(x, y, c);
}

function hline(x0, x1, y, c, w = 1) {
  for (let t = 0; t < w; t++) for (let x = x0; x <= x1; x++) px(x, y + t, c);
}

function vline(x, y0, y1, c, w = 1) {
  for (let t = 0; t < w; t++) for (let y = y0; y <= y1; y++) px(x + t, y, c);
}

// Thick line via Bresenham with a square brush.
function thickLine(x0, y0, x1, y1, w, c) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  const r = Math.floor(w / 2);
  for (;;) {
    for (let oy = -r; oy <= r; oy++)
      for (let ox = -r; ox <= r; ox++) px(x + ox, y + oy, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

// Polyline through points with a thick brush.
function polyline(pts, w, c) {
  for (let i = 0; i + 1 < pts.length; i++)
    thickLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, c);
}

// Quadratic bezier sampled as a polyline.
function bezier(p0, p1, p2, steps) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      Math.round(u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0]),
      Math.round(u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]),
    ]);
  }
  return out;
}

// Filled ellipse (axis-aligned).
function fillEllipse(cx, cy, rx, ry, c) {
  for (let y = -ry; y <= ry; y++) {
    const t = 1 - (y * y) / (ry * ry);
    if (t < 0) continue;
    const dx = Math.round(rx * Math.sqrt(t));
    for (let x = -dx; x <= dx; x++) px(cx + x, cy + y, c);
  }
}

// Ellipse outline, sampled parametrically, thick brush.
function ellipseOutline(cx, cy, rx, ry, w, c) {
  const pts = [];
  const n = 72;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([
      Math.round(cx + rx * Math.cos(a)),
      Math.round(cy + ry * Math.sin(a)),
    ]);
  }
  polyline(pts, w, c);
}

// Filled ellipse rotated by `ang` radians (note heads lean ~ -20 degrees).
function fillEllipseRot(cx, cy, rx, ry, ang, c) {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const R = Math.ceil(Math.max(rx, ry)) + 1;
  for (let y = -R; y <= R; y++) {
    for (let x = -R; x <= R; x++) {
      const u = (x * ca + y * sa) / rx;
      const v = (-x * sa + y * ca) / ry;
      if (u * u + v * v <= 1) px(cx + x, cy + y, c);
    }
  }
}

// Filled polygon (scanline fill, convex or concave).
function fillPolygon(pts, c) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  for (let y = minY; y <= maxY; y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        const t = (y - a[1]) / (b[1] - a[1]);
        xs.push(a[0] + t * (b[0] - a[0]));
      }
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++)
        px(x, y, c);
    }
  }
}

// Rounded-rect fill.
function roundRectFill(x0, y0, x1, y1, r, c) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const cx = Math.min(Math.max(x, x0 + r), x1 - r);
      const cy = Math.min(Math.max(y, y0 + r), y1 - r);
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r * r) px(x, y, c);
    }
  }
}

// Rounded-rect stroke.
function roundRectStroke(x0, y0, x1, y1, r, w, c) {
  hline(x0 + r, x1 - r, y0, c, w);
  hline(x0 + r, x1 - r, y1 - w + 1, c, w);
  vline(x0, y0 + r, y1 - r, c, w);
  vline(x1 - w + 1, y0 + r, y1 - r, c, w);
  const corners = [
    [x0 + r, y0 + r, Math.PI, Math.PI * 1.5],
    [x1 - r, y0 + r, Math.PI * 1.5, Math.PI * 2],
    [x1 - r, y1 - r, 0, Math.PI * 0.5],
    [x0 + r, y1 - r, Math.PI * 0.5, Math.PI],
  ];
  for (const [cx, cy, a0, a1] of corners) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const a = a0 + ((a1 - a0) * i) / 16;
      pts.push([
        Math.round(cx + r * Math.cos(a)),
        Math.round(cy + r * Math.sin(a)),
      ]);
    }
    polyline(pts, w, c);
  }
}

// ------------------------------------------------------------------ font ---
// 5x7 bitmap font, rows of 5 bits ('1' = on).
const FONT = {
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
  a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  b: ["10000", "10000", "10110", "11001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01110", "10000", "10000", "10001", "01110"],
  d: ["00001", "00001", "01101", "10011", "10001", "10001", "01111"],
  e: ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
  f: ["00110", "01001", "01000", "11110", "01000", "01000", "01000"],
  g: ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
  h: ["10000", "10000", "10110", "11001", "10001", "10001", "10001"],
  i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  j: ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
  k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  m: ["00000", "00000", "11010", "10101", "10101", "10101", "10101"],
  n: ["00000", "00000", "10110", "11001", "10001", "10001", "10001"],
  o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  p: ["00000", "00000", "10110", "11001", "10001", "11110", "10000"],
  q: ["00000", "00000", "01101", "10011", "10001", "01111", "00001"],
  r: ["00000", "00000", "10110", "11000", "10000", "10000", "10000"],
  s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  t: ["01000", "01000", "11100", "01000", "01000", "01000", "00110"],
  u: ["00000", "00000", "10001", "10001", "10001", "10011", "01101"],
  v: ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  w: ["00000", "00000", "10001", "10101", "10101", "10101", "01010"],
  x: ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
  y: ["00000", "00000", "10001", "10001", "01111", "00001", "01110"],
  z: ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "·": ["00000", "00000", "01100", "01100", "00000", "00000", "00000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
};

function textWidth(s, scale, tracking = 0) {
  if (!s) return 0;
  return s.length * (5 * scale + scale + tracking) - scale - tracking;
}

// Draw text with its left edge at x, top at y. `bold` draws a 1px x-offset copy.
function drawText(s, x, y, scale, c, opts = {}) {
  const tracking = opts.tracking || 0;
  const bold = !!opts.bold;
  let cx = x;
  for (const ch of s) {
    const g = FONT[ch] || FONT["?"];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === "1") {
          fillRect(
            cx + col * scale,
            y + r * scale,
            cx + col * scale + scale - 1,
            y + r * scale + scale - 1,
            c
          );
          if (bold)
            fillRect(
              cx + col * scale + 1,
              y + r * scale,
              cx + col * scale + scale,
              y + r * scale + scale - 1,
              c
            );
        }
      }
    }
    cx += 5 * scale + scale + tracking;
  }
}

function drawTextCentered(s, cx, y, scale, c, opts = {}) {
  drawText(s, Math.round(cx - textWidth(s, scale, opts.tracking || 0) / 2), y, scale, c, opts);
}

// ------------------------------------------------------------------- png ---
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++)
    c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type 6 = RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  // Raw scanlines, filter byte 0 each row.
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0;
    buf.copy(raw, y * (1 + W * 4) + 1, y * W * 4, (y + 1) * W * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- background ---
// Vertical gradient.
for (let y = 0; y < H; y++) {
  const t = y / (H - 1);
  const c = [
    Math.round(BG_TOP[0] + (BG_BOT[0] - BG_TOP[0]) * t),
    Math.round(BG_TOP[1] + (BG_BOT[1] - BG_TOP[1]) * t),
    Math.round(BG_TOP[2] + (BG_BOT[2] - BG_TOP[2]) * t),
  ];
  for (let x = 0; x < W; x++) px(x, y, c);
}
// Soft gold glows (concentric low-alpha discs).
function glow(cx, cy, r, c, aMax) {
  for (let r0 = r; r0 > 0; r0 -= 6) {
    const a = Math.round(aMax * (1 - r0 / r));
    if (a <= 0) continue;
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const an = (i / 48) * Math.PI * 2;
      pts.push([
        Math.round(cx + r0 * Math.cos(an)),
        Math.round(cy + (r0 * 0.6) * Math.sin(an)),
      ]);
    }
    // Fill disc by scanline through centre rows.
    for (let y = cy - Math.round(r0 * 0.6); y <= cy + Math.round(r0 * 0.6); y++) {
      const t = 1 - ((y - cy) / (r0 * 0.6)) ** 2;
      if (t < 0) continue;
      const dx = Math.round(r0 * Math.sqrt(t));
      for (let x = cx - dx; x <= cx + dx; x++) pxA(x, y, c, a);
    }
  }
}
glow(512, 130, 220, GOLD, 7);
glow(512, 560, 420, [90, 110, 220], 12);

// Outer frame.
roundRectStroke(24, 24, 999, 999, 22, 3, GOLD_DIM);

// ----------------------------------------------------------------- header ---
drawTextCentered("SYMPHONY · PRELUDE", 512, 56, 3, GOLD, { tracking: 4, bold: true });
drawTextCentered("Your Melody", 512, 100, 7, WHITE, { bold: true });
// Gold divider under the title.
hline(392, 631, 168, GOLD, 3);
fillEllipse(512, 169, 5, 5, GOLD);

// ------------------------------------------------------- Melody No. card ---
roundRectFill(312, 192, 711, 344, 18, CARD);
roundRectStroke(312, 192, 711, 344, 18, 3, GOLD);
drawTextCentered("MELODY No.", 512, 210, 3, GOLD, { tracking: 3, bold: true });
drawTextCentered("806", 512, 238, 13, GOLD, { bold: true, tracking: 6 });

// ------------------------------------------------------------ staff panel ---
roundRectFill(56, 372, 967, 760, 18, PANEL);
roundRectStroke(56, 372, 967, 760, 18, 2, PANEL_EDGE);
drawTextCentered("THE MELODY  ·  8 NOTES", 512, 390, 2, MUTED, { tracking: 2 });

const STAFF_TOP = 470; // F5, top line
const STEP = 13; // px per diatonic step
const E4_Y = STAFF_TOP + 4 * 2 * STEP; // bottom line = 574
const STAFF_X0 = 88;
const STAFF_X1 = 936;

// Staff lines.
for (let i = 0; i < 5; i++) hline(STAFF_X0, STAFF_X1, STAFF_TOP + i * 2 * STEP, STAFF, 3);

// Stylised treble clef (two loops + stem + hooks), gold.
(function drawClef() {
  const cx = 128;
  thickLine(cx - 2, 428, cx + 4, 632, 7, GOLD); // main stem
  ellipseOutline(cx, 462, 14, 20, 6, GOLD); // upper loop
  ellipseOutline(cx, 560, 21, 27, 6, GOLD); // lower loop
  polyline([[cx - 2, 428], [cx + 12, 442], [cx + 14, 458]], 6, GOLD); // top hook
  polyline([[cx + 4, 632], [cx - 10, 642], [cx - 20, 630]], 6, GOLD); // tail curl
})();

// The eight notes. steps = diatonic steps above E4 (bottom line).
const NOTES = [
  { name: "E4", beats: "1", steps: 0, eighth: false },
  { name: "C5", beats: "0.5", steps: 5, eighth: true },
  { name: "C4", beats: "1", steps: -2, eighth: false },
  { name: "G4", beats: "0.5", steps: 2, eighth: true },
  { name: "E4", beats: "0.5", steps: 0, eighth: true },
  { name: "D4", beats: "1", steps: -1, eighth: false },
  { name: "E4", beats: "1", steps: 0, eighth: false },
  { name: "D5", beats: "1", steps: 6, eighth: false },
];
const NOTE_X0 = 235;
const NOTE_DX = 93;
const STEM_LEN = 72;
const HEAD_RX = 14;
const HEAD_RY = 10;

// Beam the consecutive eighth notes G4 (index 3) and E4 (index 4).
const BEAM = [3, 4];

function noteHeadY(n) {
  return E4_Y - n.steps * STEP;
}
function stemUp(n) {
  return n.steps < 4; // below the middle line (B4) stems go up
}

const stemTops = [];
for (let i = 0; i < NOTES.length; i++) {
  const n = NOTES[i];
  const x = NOTE_X0 + i * NOTE_DX;
  const y = noteHeadY(n);
  const up = stemUp(n);
  // Ledger line for C4 (one line below the staff, through the head).
  if (n.steps === -2) hline(x - 25, x + 25, y, STAFF, 4);
  // Note head: filled, leaning ellipse.
  fillEllipseRot(x, y, HEAD_RX, HEAD_RY, -0.35, GOLD);
  // Stem.
  const sx = up ? x + HEAD_RX - 2 : x - HEAD_RX + 2;
  const top = up ? y - STEM_LEN : y;
  const bot = up ? y : y + STEM_LEN;
  vline(sx, top, bot, GOLD, 4);
  stemTops.push({ x: sx, top, bot, up });
  // Flag for a lone eighth note (the beamed pair gets a beam instead).
  if (n.eighth && !BEAM.includes(i)) {
    if (up) {
      polyline(
        bezier([sx + 2, top], [sx + 26, top + 8], [sx + 20, top + 44], 12),
        6,
        GOLD
      );
    } else {
      polyline(
        bezier([sx - 2, bot], [sx + 24, bot - 8], [sx + 20, bot - 44], 12),
        6,
        GOLD
      );
    }
  }
}

// Beam across the G4-E4 eighth pair (both stems up).
{
  const a = stemTops[BEAM[0]];
  const b = stemTops[BEAM[1]];
  const t = 11; // beam thickness
  fillPolygon(
    [
      [a.x - 2, a.top],
      [b.x + 2, b.top],
      [b.x + 2, b.top + t],
      [a.x - 2, a.top + t],
    ],
    GOLD
  );
}

// Order numbers above each note + name and beat below the staff.
for (let i = 0; i < NOTES.length; i++) {
  const n = NOTES[i];
  const x = NOTE_X0 + i * NOTE_DX;
  const y = noteHeadY(n);
  const up = stemUp(n);
  const topMost = up ? y - STEM_LEN : y - HEAD_RY - 2;
  drawTextCentered(String(i + 1), x, topMost - 30, 2, GOLD, { bold: true });
  drawTextCentered(n.name, x, 648, 3, WHITE, { bold: true });
  drawTextCentered(n.beats, x, 682, 3, GOLD, { bold: true });
  if (n.beats !== "1") drawTextCentered("eighth", x, 712, 2, MUTED);
  else drawTextCentered("quarter", x, 712, 2, MUTED);
}

// ------------------------------------------------------- summary + footer ---
drawTextCentered("8 notes  ·  6.5 beats", 512, 796, 3, GOLD, { bold: true });
drawTextCentered(
  "E4   C5   C4   G4   E4   D4   E4   D5",
  512,
  844,
  3,
  WHITE,
  { bold: true }
);
drawTextCentered(
  "SYMPHONY Prelude  ·  Prelude Pass No. 806",
  512,
  928,
  2,
  MUTED
);

// ------------------------------------------------------------------ write ---
// ONLY write the output file itself. Never mkdir/chmod/remove /output:
// the grader runs as uid 65534 with /output a root-owned mount, and any
// such call throws EPERM and fails the whole entry.
const OUT = process.env.MELODY_OUT || "/output/entry.png";
writeFileSync(OUT, encodePNG());
console.log("wrote " + OUT);
