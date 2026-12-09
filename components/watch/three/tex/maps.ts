// ---------------------------------------------------------------------------
// TEXTURAS PINTADAS EN EL NAVEGADOR — sin descargas: todo sale de las
// primitivas del reloj (lib/watch-art.ts) y de las capas fotográficas que el
// compositor ya usa.
//
//   dialTextures      esfera: foto del disco sol (capas/esfera-<color>) + la
//                     impresión exacta (texto en curvas) + sombras de los
//                     índices, el aplique y las agujas (la luz principal está
//                     fija arriba a la izquierda, como en el compositor);
//                     rugosidad/metal y dirección del cepillado sol.
//   casebackTextures  tapa: el grabado láser escarchado (color + una textura
//                     con relieve en R y rugosidad en G), derecho y sin
//                     espejo mirando por detrás.
//   radialAniso       dirección del cepillado radial (anillo de la tapa).
//   brushStreaks      veta del cepillado lineal (tinte y rugosidad).
//   dateWheel         el disco de fecha con su "8".
//   crocoMaps         grabado cocodrilo de la piel (color, normales, ORM).
//   lisaMaps          grano del becerro liso (forro crema, trabillas, canto).
//
// Espacios de color: los mapas de color van en sRGB; rugosidad, metal,
// relieve, normales y anisotropía en NoColorSpace (lineal, sin conversión).
// ---------------------------------------------------------------------------
import * as THREE from "three";
import {
  DIAL_LAYOUT,
  HANDS,
  dialPrimitives,
  casebackPrimitives,
  handAngles,
  handOutline,
  handPose,
  polyPath,
  type Primitive,
  type RectPrim,
  type SwordHand,
} from "@/lib/watch-art";
import {
  DIAL_BASES,
  WATCH_COLORS,
  WATCH_SPECS,
  contrastRatio,
  dialColorAt,
  getDialBase,
  type FinishId,
  type WatchConfig,
} from "@/lib/watch";
import { PLANTILLA } from "@/lib/watch-capas";
import { FINISH_TONE, type BrushVeta } from "../materials";
import { castShadow, mmCanvas, paintPrimitives, rng, type MmCanvas, type Paint } from "./paint";

/** Lado (mm) del canvas de la esfera: el disco de Ø30.5. */
export const DIAL_SPAN = DIAL_LAYOUT.r * 2;
/** Radio (mm) del campo de la tapa en 3D (disco liso donde va el grabado). */
export const CASEBACK_FIELD_R = 12.6;

/** Pinta cada primitiva (relleno o trazo, la que tenga) de un solo color. */
function solid(color: string): Paint {
  return (p, kind) => {
    const v = kind === "fill" ? p.fill : p.stroke;
    return v && v !== "none" ? color : null;
  };
}

/** "#rrggbb" → { r, g, b } en sRGB 0…1 (sin pasar a lineal). */
function srgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  return { r: parseInt(h.slice(0, 2), 16) / 255, g: parseInt(h.slice(2, 4), 16) / 255, b: parseInt(h.slice(4, 6), 16) / 255 };
}

function canvasTexture(canvas: HTMLCanvasElement, color: boolean, maxAniso: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

// ===========================================================================
// Cepillado
// ===========================================================================
/** Dirección TANGENCIAL (estiramiento del brillo) para un cepillado radial,
 *  centrada: RG = dirección en el espacio tangente (u, v), B = intensidad. */
function paintRadialField(m: MmCanvas, strength = 1): void {
  const { ctx, size, k } = m;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const c = size / 2;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5 - c) / k;
      const yDown = (py + 0.5 - c) / k;
      const r = Math.hypot(x, yDown) || 1e-6;
      // Tangente en (x, y_arriba): (−y_arriba, x)/r = (y_abajo, x)/r.
      const i = (py * size + px) * 4;
      d[i] = Math.round(127.5 + 127.5 * (yDown / r));
      d[i + 1] = Math.round(127.5 + 127.5 * (x / r));
      // Cerca del centro el sol no tiene dirección: se apaga suavemente.
      d[i + 2] = Math.round(255 * strength * Math.min(1, r / 0.6));
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function radialAniso(maxAniso: number, size = 512): THREE.CanvasTexture {
  const m = mmCanvas(size, 48);
  paintRadialField(m);
  const t = canvasTexture(m.canvas, false, maxAniso);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** La veta del cepillado lineal (PLAN-REALISMO-V3 1.5). Con la de antes
 *  (rugosidad ±11 %, 0.04 mm de ancho) el contraste era de 0.02–0.08 %: no se
 *  veía. La real mide 2–7 % (refs 2, 8, 16, 19 y c03, c12). */
export const VETA = {
  /** mm que cubre el lienzo a través y a lo largo, y sus píxeles. */
  across: 16,
  along: 24,
  w: 1024,
  h: 256,
  /** Octavas: ancho y largo (mm) de la veta, y su peso (suman 1). */
  octavas: [
    [0.05, 4, 0.45],
    [0.15, 7, 0.35],
    [0.35, 12, 0.2],
  ],
  /** Tinte = 1 − A + A·v (v de −1 a 1). Más suave en correa y cierre: con 0.20
   *  el plegable oro rosa parecía madera. */
  tinte: { caja: 0.2, banda: 0.1 },
  /** Rugosidad media (en la caja, 0.88 + 0.22·v). */
  rug: 0.88,
} as const;

export interface Vetas {
  caja: BrushVeta;
  banda: BrushVeta;
  dispose(): void;
}

/** Vetas a lo largo de v (UV en mm): ruido de valor periódico en tres octavas.
 *  UNA textura por juego, para el tinte y la rugosidad: 0.88 + 0.22·v es
 *  1.1 × (0.8 + 0.2·v), o sea el tinte de la caja con la rugosidad del
 *  material × 1.1 (en la banda, × 0.978: su rugosidad varía la mitad, porque
 *  en el plegable la veta salía al 7–11 %; así, 4–7 %, como c03).
 *  El color del material sube 1/(1 − A): la media del tinte es 1 − A y la de
 *  la pieza tiene que seguir siendo FINISH_TONE. */
export function brushStreaks(maxAniso: number): Vetas {
  const { w: W, h: H } = VETA;
  const r = rng(11);
  const f = new Float32Array(W * H);
  for (const [ancho, largo, peso] of VETA.octavas) {
    const cx = Math.round(VETA.across / ancho);
    const ca = Math.max(2, Math.round(VETA.along / largo));
    const g = Float32Array.from({ length: cx * ca }, () => r() * 2 - 1);
    // Cada veta arranca en un punto distinto: las puntas no se alinean.
    const desfase = Float32Array.from({ length: cx }, () => r() * ca);
    const col = new Float32Array(cx);
    for (let y = 0; y < H; y++) {
      for (let i = 0; i < cx; i++) {
        const q = (y / H) * ca + desfase[i];
        const q0 = Math.floor(q);
        const t = q - q0;
        const u = t * t * (3 - 2 * t);
        col[i] = g[(q0 % ca) * cx + i] * (1 - u) + g[((q0 + 1) % ca) * cx + i] * u;
      }
      for (let x = 0; x < W; x++) {
        const fx = (x / W) * cx;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        f[y * W + x] += peso * (col[x0] * (1 - tx) + col[(x0 + 1) % cx] * tx);
      }
    }
  }
  const tinte = (A: number): THREE.CanvasTexture => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D no disponible");
    const img = ctx.createImageData(W, H);
    for (let i = 0; i < f.length; i++) {
      const v = Math.round(255 * Math.max(0, Math.min(1, 1 - A + A * f[i])));
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const t = canvasTexture(canvas, false, maxAniso);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / VETA.across, 1 / VETA.along);
    return t;
  };
  const veta = (A: number): BrushVeta => ({ map: tinte(A), colorGain: 1 / (1 - A), roughGain: VETA.rug / (1 - A) });
  const caja = veta(VETA.tinte.caja);
  const banda = veta(VETA.tinte.banda);
  return {
    caja,
    banda,
    dispose() {
      caja.map.dispose();
      banda.map.dispose();
    },
  };
}

// ===========================================================================
// Esfera
// ===========================================================================
/** Mediana medida de cada disco sol (capas/esfera-<id>-1200.webp, r < 13 mm):
 *  se mezcla MUY poco con la foto (8 %), solo para suavizar el brillo
 *  horneado del estudio. Con más (antes 40 %) la esfera perdía saturación y
 *  el verde de Orula se veía salvia. */
const DIAL_PHOTO_TONE: Readonly<Record<string, string>> = {
  blanco: "#edece5",
  negro: "#161618",
  rojo: "#980e16",
  verde: "#10532c",
  azul: "#123078",
  amarillo: "#d8aa1f",
};

/** Rugosidad y metal de la esfera (laca sobre cepillado sol) y de la tinta. */
const DIAL_ROUGH = 0.4;
const DIAL_METAL = 0.22;
const INK_ROUGH = 0.78;
const INK_METAL = 0;

/** Altura (mm) sobre la esfera de lo que proyecta sombra, para hornearla. */
const SHADOW_H = { aplicado: 0.45, marco: 0.3, aplique: 0.35, hora: 0.95, minuto: 1.2, segundo: 1.45 } as const;
/** Hacia dónde cae la sombra (luz arriba a la izquierda). */
const SHADOW_DIR = [0.55, 0.84] as const;

function shadowOf(h: number, alpha: number) {
  return { blur: 0.06 + h * 0.22, dx: SHADOW_DIR[0] * h * 0.4, dy: SHADOW_DIR[1] * h * 0.4, alpha };
}

/** Silueta (mm, y abajo) de una aguja de espada apuntando a las 12: hoja,
 *  cuello y buje, en una sola figura (la sombra no se suma donde se cruzan). */
function handShape(b: SwordHand): Path2D {
  const p = new Path2D(polyPath(handOutline(b)));
  p.moveTo(b.hubR, 0);
  // Antihorario, como el contorno: con "nonzero" el cruce no deja un hueco.
  p.arc(0, 0, b.hubR, 0, Math.PI * 2, true);
  p.closePath();
  return p;
}

/** Proporción del dibujo dentro de logo-py-*.webp (el arte va de x 14 a 498). */
export const LOGO_ART_ASPECT = (498 - 14) / 512;

/** El hueco del aplique PY (mm, y abajo) y el lado del cuadrado de la imagen. */
export function appliqueBox(c: WatchConfig): { cx: number; cy: number; side: number } | null {
  const slot = dialPrimitives(c).find((x): x is RectPrim => x.kind === "rect" && x.id === "aplique");
  if (!slot) return null;
  const side = Math.min(slot.h, slot.w / LOGO_ART_ASPECT);
  return { cx: slot.x + slot.w / 2, cy: slot.y + slot.h / 2, side };
}

export interface DialTextures {
  map: THREE.CanvasTexture;
  orm: THREE.CanvasTexture;
  aniso: THREE.CanvasTexture;
  dispose(): void;
}

export function dialTextures(
  c: WatchConfig,
  imgs: { photo: HTMLImageElement | null; logo: HTMLImageElement | null },
  size: number,
  maxAniso: number,
): DialTextures {
  const prims = dialPrimitives(c);
  const base = getDialBase(c.esfera.base) ?? DIAL_BASES[0];
  const baseHex = WATCH_COLORS[base.color].hex;
  const impresion = prims.filter((p) => p.capa === "impresion");
  const baseExtra = prims.filter((p) => p.capa === "base" && p.id !== "esfera");
  const S = DIAL_SPAN;

  // — Color ———————————————————————————————————————————————————————————
  const m = mmCanvas(size, S);
  const { ctx } = m;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, S / 2, 0, Math.PI * 2);
  ctx.clip();
  if (base.degradado) {
    // Respaldo bajo la foto: el mismo degradado (dialColorAt), por si tarda.
    const R = WATCH_SPECS.dialMm / 2;
    const lg = ctx.createLinearGradient(0, -R, 0, R);
    for (let i = 0; i <= 8; i++) lg.addColorStop(i / 8, dialColorAt(c.esfera, -R + (2 * R * i) / 8));
    ctx.fillStyle = lg;
  } else {
    ctx.fillStyle = baseHex;
  }
  ctx.fillRect(-S / 2, -S / 2, S, S);
  // La foto del disco sol: R_ESFERA px alrededor del centro de la plantilla.
  if (imgs.photo) {
    const k = imgs.photo.naturalWidth / PLANTILLA.W;
    const R = PLANTILLA.R_ESFERA * k;
    ctx.drawImage(imgs.photo, PLANTILLA.CX * k - R, PLANTILLA.CY * k - R, 2 * R, 2 * R, -S / 2, -S / 2, S, S);
  }
  const tone = DIAL_PHOTO_TONE[base.id];
  if (tone && imgs.photo) {
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = tone;
    ctx.fillRect(-S / 2, -S / 2, S, S);
    ctx.globalAlpha = 1;
  }
  paintPrimitives(ctx, baseExtra);
  paintPrimitives(ctx, impresion);

  // Sombras horneadas (la pieza real está encima, en 3D).
  // Sobre una esfera clara la sombra se nota mucho más: más suave.
  // (En un degradado cuenta el color del centro.)
  const dark = base.degradado
    ? contrastRatio(dialColorAt(c.esfera, 0), "#000000") < 6
    : base.id === "negro" || base.id === "verde" || base.id === "azul";
  const lumeAlpha = dark ? 0.5 : 0.3;
  const handAlpha = dark ? 0.42 : 0.24;
  for (const p of prims) {
    // El embudo de la fecha queda dentro de su banda: no proyecta.
    if (p.capa !== "aplicado" || p.id === "aplique" || p.id === "embudo-fecha") continue;
    castShadow(m, shadowOf(p.id === "marco-fecha" ? SHADOW_H.marco : SHADOW_H.aplicado, lumeAlpha), (cx) => shadowShape(cx, p));
  }
  const box = appliqueBox(c);
  const logo = imgs.logo;
  if (box && logo) {
    castShadow(m, shadowOf(SHADOW_H.aplique, lumeAlpha), (cx) => {
      const art = box.side;
      cx.drawImage(logo, box.cx - art / 2, box.cy - art / 2, art, art);
    });
  }
  const ang = handAngles(handPose(c));
  const rot = (deg: number, draw: (cx: CanvasRenderingContext2D) => void) => (cx: CanvasRenderingContext2D) => {
    cx.save();
    cx.rotate((deg * Math.PI) / 180);
    draw(cx);
    cx.restore();
  };
  castShadow(m, shadowOf(SHADOW_H.hora, handAlpha), rot(ang.hour, (cx) => cx.fill(handShape(HANDS.hour))));
  castShadow(m, shadowOf(SHADOW_H.minuto, handAlpha * 0.95), rot(ang.minute, (cx) => cx.fill(handShape(HANDS.minute))));
  const Sx = HANDS.seconds;
  castShadow(
    m,
    shadowOf(SHADOW_H.segundo, handAlpha * 0.85),
    rot(ang.seconds, (cx) => {
      cx.fillRect(-Sx.halfW, -(Sx.tip - Sx.head.len), Sx.halfW * 2, Sx.tip - Sx.head.len + Sx.tail);
      cx.beginPath();
      cx.moveTo(-Sx.head.halfW, -(Sx.tip - Sx.head.len));
      cx.lineTo(0, -Sx.tip);
      cx.lineTo(Sx.head.halfW, -(Sx.tip - Sx.head.len));
      cx.closePath();
      cx.fill();
      cx.beginPath();
      cx.arc(0, -Sx.lume.at, Sx.lume.r + Sx.lume.ring / 2, 0, Math.PI * 2);
      cx.arc(0, Sx.counter.at, Sx.counter.r, 0, Math.PI * 2);
      cx.fill();
    }),
  );
  ctx.restore();

  // — Rugosidad (G) y metal (B) ————————————————————————————————————————
  const ormSize = Math.min(1024, size);
  const o = mmCanvas(ormSize, S);
  o.ctx.fillStyle = `rgb(0,${Math.round(DIAL_ROUGH * 255)},${Math.round(DIAL_METAL * 255)})`;
  o.ctx.fillRect(-S / 2, -S / 2, S, S);
  const ink = `rgb(0,${Math.round(INK_ROUGH * 255)},${Math.round(INK_METAL * 255)})`;
  paintPrimitives(o.ctx, impresion, solid(ink));

  // — Cepillado sol: dirección tangencial; la tinta no tiene cepillado ——————
  const a = mmCanvas(1024, S);
  paintRadialField(a, 1);
  paintPrimitives(a.ctx, impresion, solid("rgb(128,128,0)"));

  const map = canvasTexture(m.canvas, true, maxAniso);
  const orm = canvasTexture(o.canvas, false, maxAniso);
  const aniso = canvasTexture(a.canvas, false, maxAniso);
  return {
    map,
    orm,
    aniso,
    dispose() {
      map.dispose();
      orm.dispose();
      aniso.dispose();
    },
  };
}

/** La silueta que proyecta sombra de una pieza aplicada (con su aro). */
function shadowShape(ctx: CanvasRenderingContext2D, p: Primitive): void {
  const w = p.strokeWidth ?? 0;
  ctx.lineWidth = w;
  ctx.strokeStyle = "#000";
  switch (p.kind) {
    case "circle":
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, p.r + w / 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "rect": {
      ctx.beginPath();
      if (p.fill && p.fill !== "none") ctx.rect(p.x - w / 2, p.y - w / 2, p.w + w, p.h + w);
      else ctx.rect(p.x, p.y, p.w, p.h);
      if (p.fill && p.fill !== "none") ctx.fill();
      else ctx.stroke();
      break;
    }
    case "path": {
      const path = new Path2D(p.d);
      ctx.fill(path);
      if (w) {
        ctx.lineJoin = "round";
        ctx.stroke(path);
      }
      break;
    }
    default:
      break;
  }
}

// ===========================================================================
// Tapa — el grabado láser
// ===========================================================================
/** Lo grabado por acabado (mismos tonos que el compositor, components/watch/
 *  front/art.tsx → GRABADO): el láser oscurece el acero y el oro rosa; en el
 *  negro PVD quita la capa y deja ver el acero claro. */
const ENGRAVE: Readonly<Record<FinishId, { ink: string; rough: number }>> = {
  acero: { ink: "#5a5f64", rough: 0.62 },
  "oro-rosa": { ink: "#6e4a3a", rough: 0.6 },
  "pvd-negro": { ink: "#c4c7cb", rough: 0.5 },
};

export interface CasebackTextures {
  map: THREE.CanvasTexture;
  /** R = relieve (bumpMap lee R), G = rugosidad. */
  orm: THREE.CanvasTexture;
  dispose(): void;
}

export function casebackTextures(c: WatchConfig, fin: FinishId, size: number, maxAniso: number): CasebackTextures {
  const S = CASEBACK_FIELD_R * 2;
  const prims = casebackPrimitives(c, { ink: "#ffffff" }).filter((p) => p.capa === "grabado");
  // Máscara del grabado (blanco sobre negro), con el texto en curvas.
  const mask = mmCanvas(size, S);
  mask.ctx.fillStyle = "#000";
  mask.ctx.fillRect(-S / 2, -S / 2, S, S);
  paintPrimitives(mask.ctx, prims, solid("#ffffff"));
  const md = mask.ctx.getImageData(0, 0, size, size).data;

  const e = ENGRAVE[fin];
  const to255 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  // sRGB de 0 a 1 (los mapas de color se pintan en sRGB).
  const f = srgb(FINISH_TONE[fin]);
  const g = srgb(e.ink);

  const map = mmCanvas(size, S);
  const orm = mmCanvas(size, S);
  const mi = map.ctx.createImageData(size, size);
  const oi = orm.ctx.createImageData(size, size);
  const r = rng(29);
  const center = size / 2;
  const rPx = size / 2;
  for (let i = 0, px = 0; i < md.length; i += 4, px++) {
    const x = (px % size) - center;
    const y = Math.floor(px / size) - center;
    // El campo es casi espejo, con un velo muy suave hacia el borde.
    const edge = Math.min(1, Math.hypot(x, y) / rPx);
    const t = md[i] / 255;
    // Escarcha del láser: grano fino en el color y en la rugosidad.
    const grain = 0.86 + 0.28 * r();
    const shade = 1 - 0.05 * edge * edge;
    mi.data[i] = to255((f.r * (1 - t) + g.r * grain * t) * shade);
    mi.data[i + 1] = to255((f.g * (1 - t) + g.g * grain * t) * shade);
    mi.data[i + 2] = to255((f.b * (1 - t) + g.b * grain * t) * shade);
    mi.data[i + 3] = 255;
    // R: relieve (lo grabado queda hundido); G: rugosidad; B: metal.
    oi.data[i] = to255(1 - 0.55 * t);
    oi.data[i + 1] = to255(0.2 + edge * 0.05 + t * (e.rough - 0.2) * (0.85 + 0.3 * r()));
    oi.data[i + 2] = 255;
    oi.data[i + 3] = 255;
  }
  map.ctx.putImageData(mi, 0, 0);
  orm.ctx.putImageData(oi, 0, 0);

  const tMap = canvasTexture(map.canvas, true, maxAniso);
  const tOrm = canvasTexture(orm.canvas, false, maxAniso);
  return {
    map: tMap,
    orm: tOrm,
    dispose() {
      tMap.dispose();
      tOrm.dispose();
    },
  };
}

// ===========================================================================
// Disco de fecha
// ===========================================================================
/** Lado (mm) del plano del disco de fecha bajo la ventana. */
export const DATE_WHEEL = { w: 3.6, h: 2.7 } as const;

export function dateWheel(maxAniso: number): THREE.CanvasTexture {
  const W = 288;
  const H = Math.round((W * DATE_WHEEL.h) / DATE_WHEEL.w);
  const k = W / DATE_WHEEL.w;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  ctx.fillStyle = "#f3f2ee";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#161616";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `600 ${Math.round(1.58 * k)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.fillText("8", W / 2, H / 2 + 0.56 * k);
  // El canto de la esfera le hace sombra por arriba.
  const g = ctx.createLinearGradient(0, H / 2 - DATE_WHEEL.h * 0.37 * k, 0, H / 2);
  g.addColorStop(0, "rgba(0,0,0,0.45)");
  g.addColorStop(0.35, "rgba(0,0,0,0.08)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  return canvasTexture(canvas, true, maxAniso);
}

// ===========================================================================
// Piel: grabado cocodrilo (PBR) y forro de becerro
// ===========================================================================
/** Largo (mm) de correa que cubre una repetición del grabado: cuatro filas
 *  (fotos 5, 9 y 10: filas de 17.2 ± 1.3 mm de canto a canto). */
export const CROCO_TILE_MM = 69;
/** Ancho (mm) que cubre u = 0…1 en la cara (de canto a canto, nominal). */
export const CROCO_WIDTH_MM = 20;
/** Lado (mm) de la repetición del grano del forro (y de la piel lisa). */
export const LISA_TILE_MM = 8;

export interface CrocoMaps {
  /** Albedo en gris (sRGB): el tono lo pone el material. */
  color: THREE.DataTexture;
  normal: THREE.DataTexture;
  /** R = oclusión de los surcos, G = rugosidad (lomo ≈ .3, surco ≈ .8). */
  orm: THREE.DataTexture;
  /** 1 / albedo medio (lineal): tono × gain = el tono medido de la correa. */
  gain: number;
  /** Lo que tardó en pintarse (ms). */
  ms: number;
  dispose(): void;
}

/** Textura de datos (sin lienzo: nada se premultiplica ni se voltea; la fila 0
 *  es v = 0) con mipmaps. */
function dataTexture(data: Uint8Array, w: number, h: number, color: boolean, maxAniso: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

/** Ruido de valor 2D periódico (cx × cy celdas sobre W × H píxeles), leído por
 *  filas: row(py) prepara la fila y at(px) interpola (rápido en un barrido). */
function valueNoise(r: () => number, W: number, H: number, cx: number, cy: number) {
  const g = new Float32Array(cx * cy);
  for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1;
  const i0 = new Uint16Array(W);
  const i1 = new Uint16Array(W);
  const sx = new Float32Array(W);
  for (let px = 0; px < W; px++) {
    const f = (px / W) * cx;
    const c = Math.floor(f);
    const t = f - c;
    i0[px] = c % cx;
    i1[px] = (c + 1) % cx;
    sx[px] = t * t * (3 - 2 * t);
  }
  const line = new Float32Array(cx);
  return {
    row(py: number) {
      const f = (py / H) * cy;
      const c = Math.floor(f);
      const t = f - c;
      const s = t * t * (3 - 2 * t);
      const a = (c % cy) * cx;
      const b = ((c + 1) % cy) * cx;
      for (let i = 0; i < cx; i++) line[i] = g[a + i] * (1 - s) + g[b + i] * s;
    },
    at: (px: number) => line[i0[px]] * (1 - sx[px]) + line[i1[px]] * sx[px],
  };
}

/** Ruido 1D suave y periódico en `cells` celdas (x en vueltas, 0…1). */
function wave1(r: () => number, cells: number): (x: number) => number {
  const g = new Float32Array(cells);
  for (let i = 0; i < cells; i++) g[i] = r() * 2 - 1;
  return (x: number) => {
    const f = ((x % 1) + 1) % 1;
    const c = f * cells;
    const i = Math.floor(c);
    const t = c - i;
    const s = t * t * (3 - 2 * t);
    return g[i % cells] * (1 - s) + g[(i + 1) % cells] * s;
  };
}

const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (e0: number, e1: number, x: number) => {
  const t = sat((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Una fila del grabado (mm). y: el pliegue transversal en el centro; bulge:
 *  cuánto se curva hacia la caja en medio de cada escama grande; tilt: cuánto
 *  sube de canto a canto. c: el surco largo que parte la fila en dos escamas
 *  grandes (u −3…+2, medido). fl/fr: los surcos de los flancos; subL/subR:
 *  los cortes de las escamas pequeñas de cada flanco (mm desde el pliegue).
 *  (Los "surcos a medias" de antes se leían como un bulto suelto en la
 *  escama: fuera.) */
interface CrocoRow {
  y: number;
  bulge: number;
  tilt: number;
  c: number;
  fl: number;
  fr: number;
  subL: readonly number[];
  subR: readonly number[];
}

/** El dibujo "bambú" de las fotos 5, 9, 10, p14 y p16: en el centro dos
 *  escamas grandes por fila (rectángulos largos), y hacia los cantos escamas
 *  más pequeñas (3–4 mm de ancho, 4–7 de largo) que no casan entre filas. */
const CROCO_ROWS: readonly CrocoRow[] = [
  { y: 10.2, bulge: 0.55, tilt: 0.35, c: -1.9, fl: -6.4, fr: 6.1, subL: [6.2, 11.9], subR: [4.4, 10.1, 14.2] },
  { y: 27.0, bulge: 0.45, tilt: -0.4, c: 1.5, fl: -6.0, fr: 6.6, subL: [4.9, 11.0], subR: [7.3, 12.6] },
  { y: 44.5, bulge: 0.65, tilt: 0.25, c: -2.7, fl: -6.7, fr: 5.8, subL: [3.8, 9.2, 13.6], subR: [5.8, 11.6] },
  { y: 61.5, bulge: 0.5, tilt: -0.3, c: 0.4, fl: -5.9, fr: 6.4, subL: [5.6, 12.1], subR: [3.9, 8.8, 13.9] },
];

/** Perfil de un surco: hondo (mm) y ancho del hombro (mm) de cada clase. Los
 *  hombros, estrechos: la escama es una tablilla plana que se redondea solo en
 *  su último medio milímetro (p16); con hombros anchos parecía un cojín. */
const SURCO = {
  trans: { D: 0.3, W: 0.6 },
  largo: { D: 0.27, W: 0.55 },
  flanco: { D: 0.24, W: 0.5 },
  corte: { D: 0.2, W: 0.42 },
} as const;
/** Radio del fondo del surco y suavizado de las esquinas de la escama (mm). */
const FONDO = 0.07;
const ESQUINA = 0.7;
/** Mínimo suave (esquina redondeada de radio ≈ k/4 donde se cruzan dos surcos). */
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};

/** Grabado cocodrilo como un juego PBR (PLAN-REALISMO-V3 §2.5 y la revisión del
 *  dueño: "parecen de goma"): cada escama es una tablilla casi plana con su
 *  lomo liso y semimate (rugosidad ≈ .53, cada una con su brillo y una
 *  micro-arruga suave), hombros redondos que caen a un surco hondo y
 *  áspero (≈ .85) algo más oscuro (≈ .82 del tono: sin "tinta"), un 3 % de tono
 *  propio por escama, poro fino y grano. u = de canto a canto (0…1, 20 mm nominales), v = a lo
 *  largo (69 mm). `W` = 512 (2048 de largo) en escritorio, 256 en táctil. */
export function crocoMaps(maxAniso: number, W = 512): CrocoMaps {
  const t0 = performance.now();
  const H = W * 4;
  const T = CROCO_TILE_MM;
  const WMM = CROCO_WIDTH_MM;
  const kx = W / WMM;
  const ky = H / T;
  const r = rng(11);
  const K = CROCO_ROWS.length;

  // (El orden de las llamadas a r() es el de siempre: el dibujo no cambia.)
  const nY = CROCO_ROWS.map(() => wave1(r, 13));
  // — Por fila de píxeles: dónde caen los surcos largos (ondulan un poco) ——
  const wC = CROCO_ROWS.map(() => wave1(r, 7));
  const wL = CROCO_ROWS.map(() => wave1(r, 9));
  const wR = CROCO_ROWS.map(() => wave1(r, 9));
  const surcoC = (k: number, yn: number) => CROCO_ROWS[k].c + 0.35 * wC[k](yn) + 0.1 * wC[(k + 1) % K](yn * 3);
  const surcoL = (k: number, yn: number) => CROCO_ROWS[k].fl + 0.3 * wL[k](yn);
  const surcoR = (k: number, yn: number) => CROCO_ROWS[k].fr + 0.3 * wR[k](yn);
  // — Por columna: dónde cae cada pliegue transversal ——————————————————————
  // (Plano: yc[px · K + k].) La panza de cada tramo cambia de pendiente
  // donde cae el surco de la fila A LA ALTURA DEL PLIEGUE (no en su sitio
  // nominal): con el nominal, el codo quedaba hasta 0.3 mm al lado del surco y
  // el pliegue hacía un escalón en S al cruzarlo (revisión de realismo).
  const yc = new Float32Array(W * K);
  for (let k = 0; k < K; k++) {
    const row = CROCO_ROWS[k];
    const n = nY[k];
    const yn = row.y / T;
    const cfl = surcoL(k, yn);
    const cc = surcoC(k, yn);
    const cfr = surcoR(k, yn);
    for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / kx - WMM / 2;
      // Panza en cada escama grande (entre flanco y surco largo) y algo menos
      // en los flancos; se juntan en el surco largo.
      let lo: number;
      let hi: number;
      let b = row.bulge;
      if (x < cfl) [lo, hi, b] = [-WMM / 2 - 1, cfl, b * 0.35];
      else if (x < cc) [lo, hi] = [cfl, cc];
      else if (x < cfr) [lo, hi] = [cc, cfr];
      else [lo, hi, b] = [cfr, WMM / 2 + 1, b * 0.35];
      const q = (2 * (x - lo)) / (hi - lo) - 1;
      // El desplazamiento fijo (0.5 · panza de la fila) es el mismo en todos
      // los tramos: con el de cada tramo, el pliegue saltaba 0.2 mm en el
      // flanco (un escalón de 35/255 en el albedo).
      yc[px * K + k] = row.y + (row.tilt * x) / 10 - b * (1 - q * q) + 0.5 * row.bulge + 0.22 * n(px / W);
    }
  }
  // Lo propio de cada escama (fila × columna × corte): tono, brillo, cojín.
  const NC = K * 4 * 4;
  const cTone = new Float32Array(NC);
  const cRough = new Float32Array(NC);
  const cDome = new Float32Array(NC);
  for (let i = 0; i < NC; i++) {
    cTone[i] = 1 + 0.06 * (r() - 0.5);
    cRough[i] = 0.08 * (r() - 0.5);
    cDome[i] = 0.75 + 0.5 * r();
  }
  // Todo lo que depende solo de la distancia al surco, en tablas (d en mm,
  // paso 1/160 mm, hasta 6 mm): el pintado no llama a nada por píxel.
  const LUT_K = 160;
  const LUT_N = 6 * LUT_K;
  const prof = new Float32Array(LUT_N); // fondo redondo del surco
  const fTop = new Float32Array(LUT_N); // cuánto es "lomo"
  const fDome = new Float32Array(LUT_N); // el cojín
  const fTone = new Float32Array(LUT_N); // el tono propio de la escama
  const fAlb = new Float32Array(LUT_N); // bruñido del hombro y surco oscuro
  const fRough = new Float32Array(LUT_N); // de áspero (surco) a satinado
  const fAo = new Float32Array(LUT_N);
  for (let i = 0; i < LUT_N; i++) {
    const d = i / LUT_K;
    prof[i] = Math.sqrt(d * d + FONDO * FONDO) - FONDO;
    fTop[i] = sstep(0.2, 0.9, d);
    // Tablilla casi plana: sube 0.09 mm en su primer milímetro y medio (el
    // canto redondo de cada escama coge un filo de luz) y luego no cambia.
    fDome[i] = 0.09 * sstep(0, 1.5, d);
    fTone[i] = sstep(0.1, 0.6, d);
    fAlb[i] = (0.95 + 0.05 * sstep(0.2, 1.2, d)) * (0.82 + 0.18 * sstep(0, 0.24, d));
    // Lomo y hombro satinados (el filo de cada escama coge la luz, fotos 10
    // y p16); solo el fondo del surco, áspero.
    fRough[i] = sstep(0.04, 0.28, d);
    fAo[i] = 255 * (0.74 + 0.26 * sstep(0, 0.28, d));
  }
  // Ondulación suave del lomo (cada escama refleja algo distinto), grano fino
  // y la micro-arruga de la piel curtida: crestas de ~0.5 y ~0.25 mm que
  // rompen el reflejo de cada escama en manchas (sin ella, plástico).
  const nU = valueNoise(r, W, H, 4, 14);
  const nG1 = valueNoise(r, W, H, 32, 110);
  const nK1 = valueNoise(r, W, H, 40, 138);
  const nK2 = valueNoise(r, W, H, 80, 276);
  // El ancho y la hondura de cada surco cambian a lo largo (± 20 %).
  const nW = valueNoise(r, W, H, 6, 26);

  const hgt = new Float32Array(W * H);
  const dist = new Float32Array(W * H);
  const col = new Uint8Array(W * H * 4);
  const nrm = new Uint8Array(W * H * 4);
  const orm = new Uint8Array(W * H * 4);
  const xl = new Float32Array(K);
  const xfl = new Float32Array(K);
  const xfr = new Float32Array(K);
  const BASE = 0.86;
  let sumLin = 0;
  // Tabla sRGB → lineal para la media del albedo.
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) lin[i] = toLin(i / 255);

  for (let py = 0; py < H; py++) {
    const y = (py + 0.5) / ky;
    const yn = py / H;
    nU.row(py);
    nG1.row(py);
    nK1.row(py);
    nK2.row(py);
    nW.row(py);
    for (let k = 0; k < K; k++) {
      xl[k] = surcoC(k, yn);
      xfl[k] = surcoL(k, yn);
      xfr[k] = surcoR(k, yn);
    }
    for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / kx - WMM / 2;
      // Pliegue transversal más cercano y la fila del píxel (la del último
      // pliegue por debajo).
      let dT = 1e9;
      let rowK = K - 1;
      let yRel = 1e9;
      const yo = px * K;
      for (let k = 0; k < K; k++) {
        let t = y - yc[yo + k];
        if (t > T / 2) t -= T;
        else if (t < -T / 2) t += T;
        const a = t < 0 ? -t : t;
        if (a < dT) dT = a;
        if (t >= 0 && t < yRel) {
          yRel = t;
          rowK = k;
        }
      }
      const row = CROCO_ROWS[rowK];
      // Surcos largos de la fila.
      const dC = Math.abs(x - xl[rowK]);
      const dFl = Math.abs(x - xfl[rowK]);
      const dFr = Math.abs(x - xfr[rowK]);
      const dF = dFl < dFr ? dFl : dFr;
      // Columna (0 flanco izq., 1 y 2 escamas grandes, 3 flanco der.) y cortes
      // de las escamas pequeñas.
      let cIdx: number;
      let dS = 1e9;
      let sub = 0;
      if (x < xfl[rowK] || x > xfr[rowK]) {
        const left = x < xfl[rowK];
        cIdx = left ? 0 : 3;
        const cuts = left ? row.subL : row.subR;
        // Los cortes van algo sesgados (± 0.12 mm por mm hacia el canto).
        const ex = left ? xfl[rowK] - x : x - xfr[rowK];
        for (let j = 0; j < cuts.length; j++) {
          const yy = cuts[j] + (j % 2 ? 0.12 : -0.12) * ex;
          const a = Math.abs(yRel - yy);
          if (a < dS) dS = a;
          if (yRel > yy) sub = j + 1;
        }
      } else cIdx = x < xl[rowK] ? 1 : 2;
      // La distancia al borde de la escama (esquinas redondeadas también donde
      // un corte llega al surco del flanco) y el perfil del surco, mezclado
      // por cercanía entre TODAS las clases: con "el surco más cercano manda",
      // el hondo y el hombro saltaban en la bisectriz de cada cruce y salía un
      // pico triangular (revisión de realismo, junto al pespunte).
      const dLong = smin(dC, smin(dF, dS, ESQUINA), ESQUINA);
      let d = smin(dT, dLong, ESQUINA);
      if (d < 0) d = 0;
      const wT = 1 / (dT * dT + 0.04);
      const wCc = 1 / (dC * dC + 0.04);
      const wF = 1 / (dF * dF + 0.04);
      const wS = 1 / (dS * dS + 0.04);
      const wSum = wT + wCc + wF + wS;
      const vw = 1 + 0.2 * nW.at(px);
      const D = ((SURCO.trans.D * wT + SURCO.largo.D * wCc + SURCO.flanco.D * wF + SURCO.corte.D * wS) / wSum) * (0.9 + 0.1 * vw);
      const Wsh = ((SURCO.trans.W * wT + SURCO.largo.W * wCc + SURCO.flanco.W * wF + SURCO.corte.W * wS) / wSum) * vw;
      // Perfil: fondo redondo, pared empinada y hombro que se redondea.
      const li = d * LUT_K;
      const di = li < LUT_N - 1 ? li | 0 : LUT_N - 1;
      const dd = li < LUT_N - 1 ? prof[di] : d - FONDO;
      const s = dd < Wsh ? dd / Wsh : 1;
      const g = D * (1 - s) * (1 - s) * Math.sqrt(1 - s);
      const cell = rowK * 16 + cIdx * 4 + (sub > 3 ? 3 : sub);
      const top = fTop[di];
      const g1 = nG1.at(px);
      // Micro-arruga: crestas (1 − |ruido|)², solo en el lomo. A la mitad de
      // la de antes: con más, partía el reflejo del estudio en garabatos
      // brillantes (vinilo mojado, revisión de realismo).
      const k1 = 1 - Math.abs(nK1.at(px));
      const k2 = 1 - Math.abs(nK2.at(px));
      const kr = 0.65 * k1 * k1 + 0.35 * k2 * k2;
      const i = py * W + px;
      hgt[i] = -g + cDome[cell] * fDome[di] + top * (0.022 * nU.at(px) + 0.0019 * k1 * k1 + 0.0009 * k2 * k2) + 0.002 * g1;
      dist[i] = d;
      // Albedo: el lomo con su tono (± 3 %), el hombro algo bruñido, el surco
      // oscuro (nunca negro: es piel teñida).
      const a = BASE * (1 + (cTone[cell] - 1) * fTone[di]) * fAlb[di] * (1 - 0.012 * g1) * (1 - 0.02 * top * kr);
      const ab = (255 * (a > 1 ? 1 : a) + 0.5) | 0;
      const o = i * 4;
      col[o] = col[o + 1] = col[o + 2] = ab;
      col[o + 3] = 255;
      sumLin += lin[ab];
      // Rugosidad: lomo ≈ .53 ± .04 (algo más áspero entre arrugas), surco ≈
      // .85: becerro grabado SEMIMATE (fotos 5, 9 y 10). Con el lomo a .3 la
      // cara era vinilo mojado con las luces del estudio dibujadas encima.
      orm[o] = (fAo[di] + 0.5) | 0;
      const rg = 0.85 + (0.5 + cRough[cell] + 0.06 * (1 - kr) - 0.85) * fRough[di];
      orm[o + 1] = (255 * rg + 0.5) | 0;
      orm[o + 3] = 255;
    }
  }
  // — Poro: hoyitos de 0.1 mm apenas más oscuros, solo en el lomo (ninguno en
  //   el surco); pocos y someros: con más, la escama parecía llena de polvo —
  const nPores = Math.round(WMM * T * 0.9);
  const pr = Math.max(1, Math.round(0.05 * kx));
  for (let n = 0; n < nPores; n++) {
    const cx = Math.floor(r() * W);
    const cy = Math.floor(r() * H);
    if (dist[cy * W + cx] < 0.45) continue;
    const depth = 0.001 + 0.0015 * r();
    for (let oy = -pr; oy <= pr; oy++) {
      const yy = (cy + oy + H) % H;
      for (let ox = -pr; ox <= pr; ox++) {
        const xx = cx + ox;
        if (xx < 0 || xx >= W) continue;
        const w = 1 - (ox * ox + oy * oy) / ((pr + 0.5) * (pr + 0.5));
        if (w <= 0) continue;
        const i = yy * W + xx;
        hgt[i] -= depth * w;
        const o = i * 4;
        const c0 = col[o];
        const c1 = Math.round(c0 * (1 - 0.025 * w));
        sumLin += lin[c1] - lin[c0];
        col[o] = col[o + 1] = col[o + 2] = c1;
      }
    }
  }
  // — Normales (diferencias centrales en mm; se repite en v, tope en u) ————
  for (let py = 0; py < H; py++) {
    const up = ((py + 1) % H) * W;
    const dn = ((py - 1 + H) % H) * W;
    const me = py * W;
    for (let px = 0; px < W; px++) {
      const xa = px > 0 ? px - 1 : 0;
      const xb = px < W - 1 ? px + 1 : W - 1;
      const nx = -((hgt[me + xb] - hgt[me + xa]) * kx) / (xb - xa);
      const ny = -((hgt[up + px] - hgt[dn + px]) * ky) / 2;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = (me + px) * 4;
      nrm[o] = (nx * l * 127.5 + 128) | 0;
      nrm[o + 1] = (ny * l * 127.5 + 128) | 0;
      nrm[o + 2] = (l * 127.5 + 128) | 0;
      nrm[o + 3] = 255;
    }
  }
  const color = dataTexture(col, W, H, true, maxAniso);
  const normal = dataTexture(nrm, W, H, false, maxAniso);
  const ormT = dataTexture(orm, W, H, false, maxAniso);
  for (const t of [color, normal, ormT]) {
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return {
    color,
    normal,
    orm: ormT,
    gain: (W * H) / sumLin,
    ms: performance.now() - t0,
    dispose() {
      color.dispose();
      normal.dispose();
      ormT.dispose();
    },
  };
}

export interface LisaMaps {
  /** Moteado del becerro en gris (sRGB, ≈ 0.96 ± 2 %). */
  color: THREE.DataTexture;
  normal: THREE.DataTexture;
  /** G = rugosidad (satinado ≈ .6). */
  rough: THREE.DataTexture;
  dispose(): void;
}

/** Piel LISA de becerro: el forro crema (p07, p09), las trabillas y el canto.
 *  Grano fino arrugado (crestas de ruido) + moteado suave, en una repetición
 *  de 8 mm. Ya trae la repetición de la cara (u = 20 mm, v = 69 mm). */
export function lisaMaps(maxAniso: number, N = 512): LisaMaps {
  const r = rng(29);
  const k = N / LISA_TILE_MM;
  const hgt = new Float32Array(N * N);
  const col = new Uint8Array(N * N * 4);
  const rgh = new Uint8Array(N * N * 4);
  const nrm = new Uint8Array(N * N * 4);
  const a = valueNoise(r, N, N, 9, 9);
  // Crestas de ~0.18 mm: con 0.36 se leían como un mosaico de grietas.
  const b = valueNoise(r, N, N, 44, 44);
  const c = valueNoise(r, N, N, 56, 56);
  const m = valueNoise(r, N, N, 3, 3);
  const m2 = valueNoise(r, N, N, 12, 12);
  for (let py = 0; py < N; py++) {
    a.row(py);
    b.row(py);
    c.row(py);
    m.row(py);
    m2.row(py);
    for (let px = 0; px < N; px++) {
      const i = py * N + px;
      // Crestas finas (1 − |ruido|): el grano arrugado del becerro.
      const ridge = 1 - Math.abs(b.at(px));
      hgt[i] = 0.005 * a.at(px) + 0.0035 * ridge * ridge + 0.002 * c.at(px);
      const v = 0.955 + 0.022 * m.at(px) + 0.01 * m2.at(px) - 0.007 * ridge * ridge;
      const o = i * 4;
      col[o] = col[o + 1] = col[o + 2] = Math.round(255 * v);
      col[o + 3] = 255;
      rgh[o] = 255;
      rgh[o + 1] = Math.round(255 * (0.6 + 0.05 * m2.at(px) + 0.04 * ridge * ridge));
      rgh[o + 3] = 255;
    }
  }
  for (let py = 0; py < N; py++) {
    const up = ((py + 1) % N) * N;
    const dn = ((py - 1 + N) % N) * N;
    const me = py * N;
    for (let px = 0; px < N; px++) {
      const nx = -((hgt[me + ((px + 1) % N)] - hgt[me + ((px - 1 + N) % N)]) * k) / 2;
      const ny = -((hgt[up + px] - hgt[dn + px]) * k) / 2;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = (me + px) * 4;
      nrm[o] = Math.round(nx * l * 127.5 + 127.5);
      nrm[o + 1] = Math.round(ny * l * 127.5 + 127.5);
      nrm[o + 2] = Math.round(l * 127.5 + 127.5);
      nrm[o + 3] = 255;
    }
  }
  const color = dataTexture(col, N, N, true, maxAniso);
  const normal = dataTexture(nrm, N, N, false, maxAniso);
  const rough = dataTexture(rgh, N, N, false, maxAniso);
  for (const t of [color, normal, rough]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(CROCO_WIDTH_MM / LISA_TILE_MM, CROCO_TILE_MM / LISA_TILE_MM);
  }
  return {
    color,
    normal,
    rough,
    dispose() {
      color.dispose();
      normal.dispose();
      rough.dispose();
    },
  };
}

// ===========================================================================
// Caucho: el acabado del molde (normal + rugosidad, 512², cada 2 mm)
// ===========================================================================
/** Lado de la baldosa del acabado del caucho (mm). Las bandas llevan UV en
 *  mm/6, así que la textura se repite × 6/2 (grano de molde satinado; con 4
 *  mm se leía como piel de naranja). */
export const RUBBER_TILE_MM = 2;

export interface RubberMaps {
  /** Micro-relieve del molde (hoyitos de 0.01–0.05 mm, como un granallado
   *  fino: de lejos no se ve, solo ablanda el brillo; de cerca, un grano). */
  normal: THREE.CanvasTexture;
  /** Rugosidad (canal G, multiplica la del material): 0.62–1.0, con un
   *  moteado apenas visible de 0.7 mm y lo hondo de cada hoyito más mate. */
  rough: THREE.CanvasTexture;
  dispose(): void;
}

/** FKM moldeado (PLAN-REALISMO-V3 §2.1): satinado, con un micro-grano mate que
 *  rompe el brillo de cerca y de lejos lo deja en un reflejo ancho y suave.
 *  Ruido de valor periódico (octavas de 0.05, 0.025 y 0.0125 mm) → normales
 *  (Sobel) y rugosidad. Unos 30 ms en escritorio (una vez por escena). */
export function rubberMaps(maxAniso: number): RubberMaps {
  const N = 512;
  const r = rng(77);
  const h = new Float32Array(N * N);
  const mot = new Float32Array(N * N);
  // Ruido de valor periódico de `cells` celdas por lado, sumado a `out`.
  const oct = (out: Float32Array, cells: number, amp: number) => {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = r();
    for (let y = 0; y < N; y++) {
      const fy = (y / N) * cells;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % cells) * cells;
      const r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * cells;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const c0 = x0 % cells;
        const c1 = (x0 + 1) % cells;
        const top = g[r0 + c0] + (g[r0 + c1] - g[r0 + c0]) * sx;
        const bot = g[r1 + c0] + (g[r1 + c1] - g[r1 + c0]) * sx;
        out[y * N + x] += amp * (top + (bot - top) * sy);
      }
    }
  };
  oct(h, 80, 0.5);
  oct(h, 160, 0.3);
  oct(h, 320, 0.2);
  oct(mot, 6, 1);
  const nCanvas = document.createElement("canvas");
  const rCanvas = document.createElement("canvas");
  nCanvas.width = nCanvas.height = rCanvas.width = rCanvas.height = N;
  const nc = nCanvas.getContext("2d");
  const rc = rCanvas.getContext("2d");
  if (!nc || !rc) throw new Error("Canvas 2D no disponible");
  const ni = nc.createImageData(N, N);
  const ri = rc.createImageData(N, N);
  const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 3;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 3;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * N + x) * 4;
      ni.data[i] = Math.round((-dx / l) * 127.5 + 127.5);
      ni.data[i + 1] = Math.round((dy / l) * 127.5 + 127.5);
      ni.data[i + 2] = Math.round((1 / l) * 127.5 + 127.5);
      ni.data[i + 3] = 255;
      // Lo hondo (h bajo) algo más mate; el moteado, muy suave.
      const k = 0.86 + 0.025 * (2 * mot[y * N + x] - 1) - 0.14 * (h[y * N + x] - 0.5);
      const g = Math.round(255 * Math.max(0.62, Math.min(1, k)));
      ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = g;
      ri.data[i + 3] = 255;
    }
  }
  nc.putImageData(ni, 0, 0);
  rc.putImageData(ri, 0, 0);
  const rep = 6 / RUBBER_TILE_MM;
  const make = (c: HTMLCanvasElement) => {
    const t = canvasTexture(c, false, maxAniso);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, rep);
    return t;
  };
  const normal = make(nCanvas);
  const rough = make(rCanvas);
  return {
    normal,
    rough,
    dispose: () => {
      normal.dispose();
      rough.dispose();
    },
  };
}

// ===========================================================================
// Aplique: normales de su canto (Sobel del alfa desenfocado, 256 px)
// ===========================================================================
/** Normales del aplique PY a partir del alfa de su foto (desenfoque de caja
 *  dos veces y Sobel): redondea el canto de la cara de arriba. */
export function logoNormalMap(img: HTMLImageElement, maxAniso: number, N = 256): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D no disponible");
  ctx.drawImage(img, 0, 0, N, N);
  const src = ctx.getImageData(0, 0, N, N).data;
  let a = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) a[i] = src[i * 4 + 3] / 255;
  const blur = (inp: Float32Array, r: number) => {
    const tmp = new Float32Array(N * N);
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let s = 0;
        let n = 0;
        for (let k = -r; k <= r; k++) {
          const xx = x + k;
          if (xx < 0 || xx >= N) continue;
          s += inp[y * N + xx];
          n++;
        }
        tmp[y * N + x] = s / n;
      }
    }
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let s = 0;
        let n = 0;
        for (let k = -r; k <= r; k++) {
          const yy = y + k;
          if (yy < 0 || yy >= N) continue;
          s += tmp[yy * N + x];
          n++;
        }
        out[y * N + x] = s / n;
      }
    }
    return out;
  };
  a = blur(blur(a, 2), 2);
  const at = (x: number, y: number) => a[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
  const img2 = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      const nx = -gx * 1.4;
      const ny = gy * 1.4;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * N + x) * 4;
      img2.data[i] = Math.round((nx / l) * 127.5 + 127.5);
      img2.data[i + 1] = Math.round((ny / l) * 127.5 + 127.5);
      img2.data[i + 2] = Math.round((1 / l) * 127.5 + 127.5);
      img2.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img2, 0, 0);
  return canvasTexture(c, false, maxAniso);
}
