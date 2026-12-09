// ---------------------------------------------------------------------------
// CORREAS en el ESPACIO LOCAL de la correa (s a lo largo desde el asa, u a lo
// ancho, v hacia fuera de la muñeca). Se construyen UNA vez "en recto"
// (x = u, y = s, z = v) y se colocan con ../pose.ts (cerrada en la muñeca de
// 17 cm o abierta boca abajo).
//   caucho  la de la FOTO 1 del dueño (decisión 19): extremo con muesca y dos
//           puntas, panel hundido entre rieles con costillas a lo ancho cada
//           1.5 mm, canto en dos niveles, 10 ranuras a lo ancho que ATRAVIESAN
//           la correa, una trabilla acanalada y punta en ojiva con almohadilla;
//   piel    la de las fotos 5, 9 y 10: acolchada (meseta de 0.95), grabado
//           cocodrilo "bambú" (tex/maps.ts), pespunte hundido a 1.9 del canto
//           que asoma también por el forro crema, canto pintado.
//   Las dos nacen en la muesca del asa, que llena un bloque de metal en el
//   acabado de la caja (endLinkGeometry, PLAN-REALISMO-V3 2.2).
// El brazalete está en ./bracelet.ts y los cierres en ./clasp.ts.
//
// La banda es una malla de TIRAS a lo largo: cada tira tiene sus vértices (las
// aristas entre tiras quedan vivas) y su sombra propia en el color de vértice
// (lo hondo de las ranuras, el escalón del canto, la pared de un agujero: luz
// que el cuarto no puede dar). En la punta, cada arista del canto es la curva
// PARALELA de la ojiva (no un estrechamiento de la sección): el escalón da la
// vuelta con el mismo ancho.
// L = L_BOTTOM: arco del asa al punto de abajo (≈ 83.0 mm).
// Grupos de material de una banda: 0 = cara vista; 1 = forro (contra la
// muñeca); 2 = cantos (la piel los pinta); 3 = paredes de los agujeros.
// ---------------------------------------------------------------------------
import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CASE_DIM } from "./outline";
import { CROCO_TILE_MM, CROCO_WIDTH_MM } from "../tex/maps";
import { L_BOTTOM, toStrapSpace } from "../pose";

export type StrapKind = "caucho" | "piel" | "brazalete";
export type ClaspKind = "puas" | "desplegable" | "brazalete";
type Soft = Exclude<StrapKind, "brazalete">;

export const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Largo (arco) de la muesca del extremo: de ahí para fuera empieza el panel. */
export const NOTCH_S = 2.5;
/** Media anchura de la muesca de la correa: la de la caja menos un pelo (el
 *  bloque de metal entra con 0.12 por lado). */
const NOTCH_HALF = CASE_DIM.notchHalfW - 0.08;
/** Dentro de la muesca (s < NOTCH_S) el corte es MÁS ESTRECHO que el bloque
 *  de metal (media anchura notchHalfW − 0.11, con 0.22 de bisel): sus paredes
 *  quedan dentro del bloque y por detrás no asoma una rendija de color en las
 *  esquinas (hallazgo realismo 10, rojo sobre PVD). */
const NOTCH_CUT = CASE_DIM.notchHalfW - 0.2;

/** Costillas del caucho (foto 1 rectificada y renders 13 y 19: SIEMPRE a lo
 *  ancho). La escala de la foto 1 tiene ±6–8 % de error: todo son constantes. */
export const RIB = {
  s0: NOTCH_S,
  s1: 31,
  period: 1.5,
  /** Hondo de la ranura bajo el listón y cuánto baja el listón del riel. */
  depth: 0.45,
  drop: 0.1,
  /** Ranura: fondo y cada pared (a lo largo). */
  floor: 0.2,
  wall: 0.14,
  /** Corona del listón y su filo. */
  crown: 0.05,
  edge: 0.1,
  /** Ranura oscura entre el listón y la pared del riel (a lo ancho). */
  side: 0.15,
  /** Media anchura del panel / ancho de la correa: nace de la muesca. */
  panel: NOTCH_HALF / 22,
} as const;

/** Canto del caucho en dos niveles: riel plano hasta hw − rail, chaflán hasta
 *  (hw − step, −chamfer), pared hasta la repisa y pared baja redondeada. */
const CANTO = { rail: 1.0, step: 0.35, chamfer: 0.65, wall: 0.55, r: 0.4 } as const;

/** Agujeros que atraviesan: los del caucho son ranuras A LO ANCHO (foto 1);
 *  los de la piel, redondos (fotos 5 y 9). [ancho, largo, radio de esquina]. */
const HOLE: Readonly<Record<Soft, readonly [number, number, number]>> = {
  caucho: [3.5, 1.9, 0.6],
  piel: [2.0, 2.0, 1.0],
};
/** Bisel del borde de un agujero. */
const HOLE_BEVEL = 0.18;
/** Media anchura de la franja central donde se abren los agujeros. */
const HOLE_U = 2.6;
/** La ranura de la púa en el extremo de las 12 (hallazgo realismo 3; foto 5):
 *  2.6 de ancho, desde 1.8 mm antes de la barra hasta el final. Por ella sale
 *  el ojo de la púa, que abraza la barra (geo/clasp.ts). */
export const SLOT = { u: 1.3, back: 1.8 } as const;

/** Cómo acaba la piel junto a la caja: con terminal de metal (refs 5, 9) o
 *  con muesca sin terminal (ref 10). Pregunta Q2 al dueño. */
export const PIEL: { final: "terminal" | "muesca" } = { final: "terminal" };

/** Largos (mm de arco desde el asa). */
export const STRAP_LEN = {
  /** Hebilla: la de las 12 abraza la barra del marco. */
  hebilla12: L_BOTTOM - 7,
  /** Brazalete: las placas llegan a la barra lisa del cierre (9 mm, va con la
   *  mitad de las 12) y, por las 6, a la junta de 0.3 por donde se abre. */
  eslabones: { "12": L_BOTTOM - 4.5, "6": L_BOTTOM - 4.8 },
} as const;

/** La barra de la hebilla queda dentro del extremo redondeado de la de las
 *  12, a esta distancia de su final (mm). */
export const BAR_BACK = 0.95;

/** Lo propio de cada correa de agujeros: largo de la de las 6, agujeros (la
 *  púa entra en s = 85) y trabillas sobre la de las 12. */
export const STRAP_HOLES: Readonly<
  Record<Soft, { len6: number; holes: readonly number[]; keepers: readonly { s: number; len: number }[] }>
> = {
  // Foto 1: 10 ranuras cada 6.9–7 mm (dos quedan tras el marco y la trabilla)
  // y UNA trabilla de 9 mm.
  caucho: { len6: 125, holes: [36, 43, 50, 57, 64, 71, 78, 85, 92, 99], keepers: [{ s: 65, len: 9 }] },
  // Fotos 5 y 9: 7 agujeros y dos trabillas juntas cerca de la hebilla.
  // (0.6 mm entre las dos, casi tocándose como en las fotos 5 y 10.)
  piel: { len6: 122.5, holes: [57, 64, 71, 78, 85, 92, 99], keepers: [{ s: 64.5, len: 5.6 }, { s: 58.3, len: 5.6 }] },
};

/** Las trabillas con cada cierre. Caucho con hebilla (foto 1, las cinco
 *  correas): la trabilla acanalada empieza donde acaban los pies de la hebilla
 *  (s 74.4), así que va de 64.8 a 73.8; con el puente se queda en 65 (sus hojas
 *  empiezan en L_BOTTOM − 12). La piel lleva las mismas con los dos cierres. */
export function keepersFor(kind: Soft, clasp: ClaspKind): readonly { s: number; len: number }[] {
  if (kind === "caucho" && clasp === "puas") return [{ s: 69.3, len: 9 }];
  return STRAP_HOLES[kind].keepers;
}

/** Altura (y) del suelo: el punto más bajo de la correa por fuera (la línea
 *  media llega a −38.1; medio grueso 1.6–1.8, el eslabón con su corona 2.05)
 *  y un pelo de aire para la sombra de contacto. */
export const FLOOR_Y = -40.4;

// ===========================================================================
// Ancho, grueso y perfil
// ===========================================================================
const WIDTH: Readonly<Record<Soft, (s: number) => number>> = {
  // Ancho MEDIDO en correa-caucho-*-1200.webp (vista de frente, R1.4): un
  // hombro rápido al salir del asa (22 → 20.4 en 7 mm) y luego 20.4 → 18.
  caucho: (s) => 22.0 - 1.6 * smooth(0, 7, s) - 2.4 * smooth(7, 40, s),
  // Medido en correa-piel-*-1200.webp: hombro de 0.6 mm en 7 mm y luego
  // hasta 18.8. Nace con el ancho PLANO del asa (22.0): con 22.6 la esquina
  // asomaba por fuera de la caja (revisión parte 2).
  piel: (s) => 22.0 - 0.6 * smooth(0, 7, s) - 2.6 * smooth(7, 45, s),
};
const THICK: Readonly<Record<Soft, (s: number) => number>> = {
  caucho: (s) => 3.8 - 0.6 * smooth(0, 30, s),
  piel: (s) => 2.65 - 0.2 * smooth(0, 30, s),
};
/** Punta en ojiva: largo y radio de la nariz. */
const TIP: Readonly<Record<Soft, { L: number; r: number }>> = {
  caucho: { L: 12, r: 0.6 },
  piel: { L: 11.5, r: 1.5 },
};

/** Acolchado de la piel: alto de la meseta en el arco s (nace plano en el
 *  rollo del asa y baja hacia la punta) y hombros coseno que mueren 0.5 mm
 *  antes del pespunte. */
const PAD = { h0: 0.95, h1: 0.35, foot: 2.4, shoulder: 1.6, stitch: 1.9 } as const;
// Plano hasta s = 1.5 (el extremo queda recto contra el asa) y sube hasta 8.
const padHeight = (s: number) => (PAD.h0 - (PAD.h0 - PAD.h1) * smooth(30, 58, s)) * smooth(1.5, 8, s);
const padShape = (d: number) => {
  const t = Math.max(0, Math.min(1, (d - PAD.foot) / PAD.shoulder));
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
};

/** Ancho de la correa en el arco s (sin la punta). */
export function strapWidth(kind: Soft, s: number): number {
  return WIDTH[kind](s);
}

export function strapThick(kind: Soft, s: number): number {
  return THICK[kind](s);
}

/** La cara vista sobre la línea media, en el centro, en el arco s. */
export function strapTop(kind: Soft, s: number): number {
  return THICK[kind](s) / 2 + (kind === "piel" ? padHeight(s) : 0);
}

// ===========================================================================
// El constructor de bandas
// ===========================================================================
interface Pt {
  u: number;
  s: number;
  v: number;
  /** Sombra propia (multiplica el color). */
  ao: number;
}

/** Una fila de la banda. `t` < 0: tramo recto; 0…1: la punta. */
interface Row {
  s: number;
  t: number;
  /** Alto y sombra del listón en esta fila (solo el panel del caucho). */
  rib: number;
  ribAo: number;
  /** Fondo de la ranura en esta fila (0 fuera del panel). */
  floor: number;
}

type ColFn = (r: Row) => Pt;

class Band {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: [number[], number[], number[], number[]] = [[], [], [], []];
  constructor(
    /** UV de un punto; `group` dice en qué superficie cae (ver arriba). */
    private uvOf: (p: Pt, group: number) => [number, number],
    /** Sombra horneada del asa en (u, s): solo por fuera (v > 0), el forro va
     *  contra la muñeca. (La de la cola y las trabillas cambia: ver
     *  setContactShadow.) */
    private shade: (u: number, s: number) => number = () => 1,
    /** Cuánto del grueso queda en el arco s (el extremo redondeado). */
    private squash: (s: number) => number = () => 1,
  ) {}

  vert(p: Pt, group = 0, uv?: readonly [number, number]): number {
    const i = this.pos.length / 3;
    this.pos.push(p.u, p.s, p.v * this.squash(p.s));
    const [a, b] = uv ?? this.uvOf(p, group);
    this.uv.push(a, b);
    const c = p.ao * (p.v > 0 ? this.shade(p.u, p.s) : 1);
    this.col.push(c, c, c);
    return i;
  }

  /** Tira de columnas `cols` (de izquierda a derecha vista desde fuera) a lo
   *  largo de las filas; lisa por dentro, viva con las de al lado. */
  run(rows: readonly Row[], cols: readonly ColFn[], group: 0 | 1 | 2, active?: (i: number, j: number) => boolean) {
    const base: number[][] = rows.map((r) => cols.map((c) => this.vert(c(r), group)));
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let j = 0; j + 1 < cols.length; j++) {
        if (active && !active(i, j)) continue;
        const a = base[i][j];
        const b = base[i][j + 1];
        const c = base[i + 1][j + 1];
        const d = base[i + 1][j];
        // u crece, s crece: u × s = +v (mira hacia fuera).
        this.idx[group].push(a, b, c, a, c, d);
      }
    }
  }

  quad(a: Pt, b: Pt, c: Pt, d: Pt, group: 0 | 1 | 2) {
    const i = [a, b, c, d].map((p) => this.vert(p, group));
    this.idx[group].push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx.flat());
    let o = 0;
    this.idx.forEach((l, k) => {
      if (l.length) g.addGroup(o, l.length, k);
      o += l.length;
    });
    g.computeVertexNormals();
    return g;
  }
}

/** Un punto del contorno de la punta desplazado `d` hacia dentro (curva
 *  paralela de la ojiva con nariz), en t ∈ [0, 1]: [u, x desde su arranque]. */
function tipPoint(h: number, tip: { L: number; r: number }, d: number, t: number): [number, number] {
  const rho = (h * h + tip.L * tip.L) / (2 * h);
  const k = rho - h;
  if (d < tip.r) {
    const xc = Math.sqrt((rho - tip.r) ** 2 - k * k);
    const thT = Math.asin(xc / (rho - tip.r));
    const T1 = 0.8;
    if (t <= T1) {
      const th = (thT * t) / T1;
      return [(rho - d) * Math.cos(th) - k, (rho - d) * Math.sin(th)];
    }
    const ph = thT + (Math.PI / 2 - thT) * ((t - T1) / (1 - T1));
    return [(tip.r - d) * Math.cos(ph), xc + (tip.r - d) * Math.sin(ph)];
  }
  const thM = Math.acos(Math.min(1, k / (rho - d)));
  // El arco ocupa t 0…0.8 también aquí (como en la rama de la nariz): con dos
  // reparticiones distintas salían triángulos del revés junto a la punta.
  const th = thM * Math.min(1, t / 0.8);
  return [Math.max(0, (rho - d) * Math.cos(th) - k), (rho - d) * Math.sin(th)];
}

/** Largo real de la punta (hasta la nariz). */
function tipLength(h: number, tip: { L: number; r: number }): number {
  return tipPoint(h, tip, 0, 1)[1];
}

/** La sombra del asa en el arranque (fija, horneada en el color). */
const lugShade = (_u: number, s: number) => 0.62 + 0.38 * smooth(0.3, 2.2, s);

/** Sombra de contacto que el cuarto de luz no da (multiplica el color): la de
 *  la punta de la cola sobre la correa de las 12 y la de las trabillas sobre
 *  la cola. Con la correa abierta no hay nada encima: la apaga
 *  setContactShadow. */
function contactShade(kind: Soft, punta: boolean, keepers: readonly { s: number; len: number }[]): (u: number, s: number) => number {
  const { len6 } = STRAP_HOLES[kind];
  if (punta) {
    return (_u, s) => {
      let f = 1;
      for (const k of keepers) {
        const d = Math.abs(s - (2 * L_BOTTOM - k.s)) - k.len / 2;
        f *= d < 0 ? 0.45 : 1 - 0.5 * Math.exp(-d / 0.75);
      }
      return f;
    };
  }
  // El contorno de la cola puesto sobre la de las 12 (s12 = 2L − s6).
  const h = WIDTH[kind](len6) / 2;
  const tip = TIP[kind];
  const L = tipLength(h, tip);
  const sT = 2 * L_BOTTOM - (len6 - L);
  const line: [number, number][] = [];
  for (let k = 0; k <= 24; k++) {
    const [u, x] = tipPoint(h, tip, 0, k / 24);
    line.push([u, sT - x]);
  }
  return (u, s) => {
    const a = Math.abs(u);
    let f = 1;
    if (s < sT - L - 8) return f;
    let inside = false;
    let d = 99;
    if (s >= sT) {
      inside = a < h;
      d = Math.abs(a - h);
    } else {
      for (let k = 0; k < line.length; k++) {
        d = Math.min(d, Math.hypot(a - line[k][0], s - line[k][1]));
        if (k > 0 && s <= line[k - 1][1] && s >= line[k][1]) inside = a < line[k][0];
      }
    }
    f *= inside ? 0.5 : 1 - 0.5 * Math.exp(-d / 1.0);
    return f;
  };
}

/** Pone (o cambia) la sombra de contacto de una banda: la de las trabillas del
 *  cierre `clasp` sobre la cola, o la de la punta de la cola sobre la de las
 *  12, por `k` (1 = cerrada, 0 = abierta: nada encima). Reescribe el color de
 *  vértice desde la sombra propia guardada; no rehace la banda (cambiar de
 *  cierre no la vuelve a construir, hallazgos código 1 y realismo 9). */
export function setContactShadow(g: THREE.BufferGeometry, clasp: ClaspKind, k: number): void {
  const ud = g.userData as { band?: { kind: Soft; punta: boolean }; ao?: Float32Array; dark?: Float32Array; clasp?: ClaspKind; k?: number };
  if (!ud.band) return;
  const col = g.getAttribute("color") as THREE.BufferAttribute;
  const loc = g.getAttribute("aLocal") as THREE.BufferAttribute;
  const n = col.count;
  if (!ud.ao) {
    ud.ao = new Float32Array(n);
    for (let i = 0; i < n; i++) ud.ao[i] = col.getX(i);
  }
  if (!ud.dark || ud.clasp !== clasp) {
    const f = contactShade(ud.band.kind, ud.band.punta, keepersFor(ud.band.kind, clasp));
    const dark = (ud.dark ??= new Float32Array(n));
    // aLocal = (s, u, v): solo por fuera.
    for (let i = 0; i < n; i++) dark[i] = loc.getZ(i) > 0 ? 1 - f(loc.getY(i), loc.getX(i)) : 0;
    ud.clasp = clasp;
    ud.k = undefined;
  }
  if (ud.k === k) return;
  ud.k = k;
  const a = col.array as Float32Array;
  for (let i = 0, o = 0; i < n; i++, o += 3) a[o] = a[o + 1] = a[o + 2] = ud.ao[i] * (1 - ud.dark[i] * k);
  col.needsUpdate = true;
}

/** UV del caucho en mm/6 (el acabado del molde, tex/maps.ts rubberMaps). En
 *  la cara y el forro, (u, s); en los cantos, s y el camino alrededor del canto
 *  (|u| − v); en la pared de un agujero, su contorno y v. Con (u, s) en una
 *  superficie vertical la textura se estiraba en rayas. */
function rubberUv(p: Pt, group: number): [number, number] {
  if (group === 2) return [p.s / 6, (Math.abs(p.u) - p.v) / 6];
  if (group === 3) return [(p.u + p.s) / 6, p.v / 6];
  return [p.u / 6, p.s / 6];
}

/** UV de la piel. Cara y forro: u de canto a canto (0…1, el grabado) y s en
 *  repeticiones de 69 mm (CROCO_TILE_MM). Cantos y paredes: como el caucho,
 *  en mm de la cara (/20, /69, la repetición de 8 mm de la piel lisa) y
 *  siguiendo la superficie: con (u, s) en una superficie vertical el grano se
 *  estiraba en rayas a todo el grueso (revisión de código). */
function pielUv(width: (s: number) => number, sTip: number, shift: number) {
  return (p: Pt, group: number): [number, number] => {
    if (group === 2) return [(Math.abs(p.u) - p.v) / CROCO_WIDTH_MM, p.s / CROCO_TILE_MM];
    if (group === 3) return [(p.u + p.s) / CROCO_WIDTH_MM, p.v / CROCO_TILE_MM];
    return [0.5 + p.u / width(Math.min(p.s, sTip)), (p.s + shift) / CROCO_TILE_MM];
  };
}

/** Banda de caucho o piel, lista para posar. `fin`: "punta" (la de las 6, con
 *  sus agujeros) o "recto". `shift`: dónde cae el grabado (mm). */
export function bandGeometry(kind: Soft, S: number, fin: "punta" | "recto", shift = 0): THREE.BufferGeometry {
  const caucho = kind === "caucho";
  const width = WIDTH[kind];
  const thick = THICK[kind];
  const tip = TIP[kind];
  const punta = fin === "punta";
  const hEnd = width(S) / 2;
  const sTip = punta ? S - tipLength(hEnd, tip) : S;
  const holes = punta ? STRAP_HOLES[kind].holes : [];
  // El extremo de las 12 (bajo la hebilla): redondeado en un cuarto de elipse
  // de BAR_BACK de largo, con la barra en su centro, como el pliegue que la
  // abraza; y la ranura por la que sale la púa (antes, un corte recto de grueso
  // entero con la púa naciendo del aire).
  const cEnd = S - BAR_BACK;
  const slot0 = cEnd - SLOT.back;
  const squash = punta ? undefined : (s: number) => (s <= cEnd ? 1 : Math.sqrt(Math.max(0, 1 - ((s - cEnd) / BAR_BACK) ** 2)));

  // — Filas ————————————————————————————————————————————————————————————
  const rows: Row[] = [];
  const plain = (s: number, t = -1): Row => ({ s, t, rib: 0, ribAo: 1, floor: 0 });
  /** Las costillas se van apagando hacia el final del panel (foto 1). */
  const fade = (s: number) => 1 - 0.5 * smooth(22, 31, s);
  const rib = (s: number, q: "floor" | "lip" | "edge" | "top"): Row => {
    const f = fade(s);
    const floor = -(RIB.drop + RIB.depth) * f;
    const v = q === "floor" ? floor : (-RIB.drop + (q === "lip" ? -0.07 : q === "top" ? RIB.crown : 0)) * f;
    return { s, t: -1, rib: v, ribAo: q === "floor" ? lerp(0.72, 0.3, f) : q === "lip" ? 0.82 : 1, floor };
  };
  if (caucho) {
    rows.push(plain(0), plain(1.3));
    const n = Math.round((RIB.s1 - RIB.s0) / RIB.period);
    const P = RIB.period;
    for (let k = 0; k < n; k++) {
      const b = RIB.s0 + k * P;
      const a0 = RIB.floor + RIB.wall;
      const a1 = P - RIB.wall;
      rows.push(rib(b, "floor"), rib(b + RIB.floor, "floor"));
      rows.push(rib(b + a0, "lip"), rib(b + a0 + RIB.edge, "edge"));
      rows.push(rib(b + (a0 + a1) / 2, "top"));
      rows.push(rib(b + a1 - RIB.edge, "edge"), rib(b + a1, "lip"));
    }
    rows.push(rib(RIB.s1, "floor"), rib(RIB.s1 + RIB.floor, "floor"), plain(RIB.s1 + 0.5));
  } else {
    for (const s of [0, 0.8, 1.6, NOTCH_S, 3.2, 4, 5, 6, 7, 8]) rows.push(plain(s));
  }
  // El resto: cada ≈1 mm, con filas exactas en el borde de cada agujero.
  {
    const marks = [rows[rows.length - 1].s];
    for (const h of holes) marks.push(h - 1.6, h + 1.6);
    marks.push(...(punta ? [sTip] : [slot0, cEnd]));
    // Filas propias donde cae una sombra de contacto (fuera de los agujeros).
    const free = (s: number) => s < sTip - 0.4 && !holes.some((h) => Math.abs(s - h) < 1.9);
    // (las trabillas de los dos cierres: la banda es la misma con los dos).
    if (punta)
      for (const k of [...keepersFor(kind, "puas"), ...keepersFor(kind, "desplegable")])
        for (const s of [-k.len / 2 - 1.2, -k.len / 2, k.len / 2, k.len / 2 + 1.2].map((d) => 2 * L_BOTTOM - k.s + d)) if (free(s) && !marks.some((m) => Math.abs(m - s) < 0.05)) marks.push(s);
    marks.sort((a, b) => a - b);
    for (let i = 0; i + 1 < marks.length; i++) {
      const n = Math.max(1, Math.ceil((marks[i + 1] - marks[i]) / 1.05));
      for (let k = 1; k <= n; k++) rows.push(plain(lerp(marks[i], marks[i + 1], k / n)));
    }
    if (punta) for (let k = 1; k <= 24; k++) rows.push(plain(sTip, k / 24));
    else for (let k = 1; k <= 8; k++) rows.push(plain(cEnd + BAR_BACK * Math.sin((Math.PI / 2) * (k / 8))));
  }

  // — Dónde cae cada columna ———————————————————————————————————————————
  const hwAt = (r: Row) => (r.t < 0 ? width(r.s) / 2 : hEnd);
  // En t 0.8…1 las columnas ya llegaron a la nariz: alto constante.
  const thAt = (r: Row) => thick(r.s) * (r.t < 0 ? 1 : 1 - 0.22 * smooth(0, 0.8, r.t));
  /** Columna a `d` mm del canto (curva paralela en la punta). */
  const off = (r: Row, d: number, side: 1 | -1): { u: number; s: number } => {
    if (r.t < 0) return { u: side * (width(r.s) / 2 - d), s: r.s };
    const [u, x] = tipPoint(hEnd, tip, d, r.t);
    return { u: side * u, s: sTip + x };
  };
  /** Borde interior liso (de ahí al centro, columnas fijas en u). */
  const dIn = caucho ? CANTO.rail + 0.1 : PAD.foot + PAD.shoulder;
  const inner = (r: Row, u: number): { u: number; s: number } => {
    if (r.t < 0) return { u, s: r.s };
    const [w, x] = tipPoint(hEnd, tip, dIn, r.t);
    return { u: (u * w) / (hEnd - dIn), s: sTip + x };
  };

  const band = new Band(caucho ? rubberUv : pielUv(width, sTip, shift), lugShade, squash);
  const panelHalf = (r: Row) => Math.min(RIB.panel * 2 * hwAt(r), NOTCH_HALF);
  /** Borde de la muesca y, más allá, la columna que la sigue. */
  const notchU = (r: Row) =>
    r.s < NOTCH_S - 1e-6 ? Math.min(NOTCH_CUT, hwAt(r) - dIn - 0.05) : caucho ? panelHalf(r) : Math.min(NOTCH_HALF, hwAt(r) - dIn - 0.05);
  const iNotch = rows.findIndex((r) => r.s >= NOTCH_S - 1e-6);
  const inNotch = (i: number) => i < iNotch;
  // Celdas con agujero: la franja |u| < HOLE_U entre h − 1.6 y h + 1.6.
  const holed = new Set<number>();
  /** Celdas de la ranura de la púa (|u| < SLOT.u desde slot0). */
  const slotted = (i: number) => !punta && rows[i].s >= slot0 - 1e-6;
  rows.forEach((r, i) => {
    if (i + 1 < rows.length && r.t < 0 && rows[i + 1].t < 0)
      for (const h of holes) if (r.s >= h - 1.6 - 1e-6 && rows[i + 1].s <= h + 1.6 + 1e-6) holed.add(i);
  });

  const top = (r: Row) => thAt(r) / 2;
  // Columnas del centro (más finas en la de las 12: ahí cae la sombra de la
  // punta de la cola) y cuál de sus celdas se abre para los agujeros.
  const midU = holes.length ? [-4.2, -HOLE_U, HOLE_U, 4.2] : [-4.2, -HOLE_U, -SLOT.u, 0, SLOT.u, HOLE_U, 4.2];
  const jHole = 1;
  if (caucho) {
    // — Cara: riel · pared · ranura lateral · listones · … ————————————————
    for (const side of [-1, 1] as const) {
      const ord = (a: ColFn[]) => (side < 0 ? a : [...a].reverse());
      // (en la muesca, el riel llega hasta su corte)
      const P = (r: Row) => (r.s < NOTCH_S - 1e-6 ? notchU(r) : panelHalf(r));
      const railOut: ColFn = (r) => ({ ...off(r, dIn, side), v: top(r), ao: 1 });
      const railIn: ColFn = (r) => ({ ...inner(r, side * P(r)), v: top(r), ao: 1 });
      band.run(rows, ord([railOut, railIn]), 0);
      // La pared del riel y la ranura oscura junto al listón (solo en el panel).
      const inPanel = (i: number) => !inNotch(i) && (rows[i].floor < 0 || rows[i + 1].floor < 0);
      const wallB: ColFn = (r) => ({ ...inner(r, side * (P(r) - 0.02)), v: top(r) + r.floor, ao: 0.34 });
      band.run(rows, ord([(r) => ({ ...railIn(r), ao: 0.92 }), wallB]), 0, inPanel);
      const floorIn: ColFn = (r) => ({ ...inner(r, side * (P(r) - RIB.side)), v: top(r) + r.floor, ao: 0.3 });
      band.run(rows, ord([wallB, floorIn]), 0, inPanel);
      const slatB: ColFn = (r) => ({ ...inner(r, side * (P(r) - RIB.side)), v: top(r) + r.floor, ao: 0.32 });
      const slatT: ColFn = (r) => ({ ...inner(r, side * (P(r) - RIB.side - 0.07)), v: top(r) + r.rib, ao: r.ribAo });
      band.run(rows, ord([slatB, slatT]), 0, inPanel);
    }
    const slat =
      (u: (r: Row) => number): ColFn =>
      (r) => ({ ...inner(r, u(r)), v: top(r) + r.rib, ao: r.ribAo });
    const edgeU = (r: Row) => panelHalf(r) - RIB.side - 0.07;
    band.run(
      rows,
      [slat((r) => -edgeU(r)), ...midU.map((u) => slat(() => u)), slat((r) => edgeU(r))],
      0,
      (i, j) => !inNotch(i) && !(j === 1 + jHole && holed.has(i)) && !(slotted(i) && (j === 3 || j === 4)),
    );
    // Fuera del panel, los 0.22 mm de la ranura lateral son cara lisa.
    for (const side of [-1, 1] as const) {
      const a: ColFn = (r) => ({ ...inner(r, side * panelHalf(r)), v: top(r), ao: 1 });
      const b: ColFn = (r) => ({ ...inner(r, side * edgeU(r)), v: top(r), ao: 1 });
      band.run(rows, side < 0 ? [a, b] : [b, a], 0, (i) => !inNotch(i) && rows[i].floor === 0 && rows[i + 1].floor === 0);
    }
    // — Canto en dos niveles ————————————————————————————————————————————
    const C = CANTO;
    for (const side of [1, -1] as const) {
      const ord = (a: ColFn[]) => (side > 0 ? a : [...a].reverse());
      const e =
        (d: number, dv: number, ao: number): ColFn =>
        (r) => ({ ...off(r, d, side), v: top(r) + dv, ao });
      const y2 = -(C.chamfer + C.wall);
      band.run(rows, ord([e(dIn, 0, 1), e(C.rail, -0.035, 1), e(C.step + 0.05, -C.chamfer + 0.04, 0.98), e(C.step, -C.chamfer - 0.06, 0.94)]), 2);
      band.run(rows, ord([e(C.step, -C.chamfer - 0.06, 0.9), e(C.step, y2 + 0.12, 0.6), e(C.step - 0.03, y2, 0.42)]), 2);
      band.run(rows, ord([e(C.step - 0.03, y2, 0.5), e(0.09, y2 - 0.01, 0.92), e(0, y2 - 0.1, 1)]), 2);
      const low: ColFn[] = [e(0, y2 - 0.1, 1)];
      const b =
        (a: number): ColFn =>
        (r) => ({ ...off(r, C.r * (1 - Math.cos(a)), side), v: -top(r) + C.r * (1 - Math.sin(a)), ao: lerp(0.96, 0.86, a / (Math.PI / 2)) });
      for (let k = 0; k <= 4; k++) low.push(b((Math.PI / 2) * (k / 4)));
      band.run(rows, ord(low), 2);
    }
  } else {
    // — Piel: cara acolchada de una sola tira (lisa) ————————————————————————
    const ds = [0.42, 0.9, 1.35, 1.62, PAD.stitch, 2.18, PAD.foot, 2.7, 3.05, 3.4, 3.75, PAD.foot + PAD.shoulder];
    const face = (d: number, r: Row) => {
      const pad = padHeight(r.s) * (r.t < 0 ? 1 : 1 - 0.5 * Math.min(1, r.t / 0.8));
      // El pespunte tira de la piel: un surco de 0.1 a su paso.
      const groove = 0.11 * Math.exp(-(((d - PAD.stitch) / 0.28) ** 2)) * (r.s > 3 ? 1 : 0);
      // El canto baja un poco (la piel se adelgaza para coserla).
      const skive = 0.12 * (1 - smooth(0.4, 1.7, d));
      return top(r) + pad * padShape(d) - groove - skive;
    };
    const aoOf = (d: number) => 1 - 0.22 * Math.exp(-(((d - PAD.stitch) / 0.3) ** 2)) - 0.1 * Math.exp(-(((d - PAD.foot) / 0.35) ** 2));
    const L: ColFn[] = ds.map((d) => (r) => ({ ...off(r, d, -1), v: face(d, r), ao: aoOf(d) }));
    const R: ColFn[] = ds.map((d): ColFn => (r) => ({ ...off(r, d, 1), v: face(d, r), ao: aoOf(d) })).reverse();
    const flat =
      (u: (r: Row) => number): ColFn =>
      (r) => ({ ...inner(r, u(r)), v: face(99, r), ao: 1 });
    const mid: ColFn[] = [flat((r) => -notchU(r)), ...midU.map((u) => flat(() => u)), flat(notchU)];
    const cols = [...L, ...mid, ...R];
    const jm = L.length; // cols[jm] = el borde izquierdo de la muesca
    // En la muesca faltan las celdas del centro; con agujero, la suya.
    band.run(rows, cols, 0, (i, j) =>
      inNotch(i) ? j < jm || j > jm + mid.length - 2 : !(j === jm + 1 + jHole && holed.has(i)) && !(slotted(i) && (j === jm + 3 || j === jm + 4)),
    );
    // — Canto pintado: redondo arriba y abajo, recto en medio ——————————————
    const r0 = 0.42;
    const r1 = 0.3;
    for (const side of [1, -1] as const) {
      const c: ColFn[] = [];
      for (let k = 0; k <= 4; k++) {
        const a = (Math.PI / 2) * (k / 4);
        c.push((r) => ({ ...off(r, r0 * (1 - Math.sin(a)), side), v: face(r0, r) - r0 * (1 - Math.cos(a)), ao: 1 }));
      }
      for (let k = 0; k <= 3; k++) {
        const a = (Math.PI / 2) * (k / 3);
        c.push((r) => ({ ...off(r, r1 * (1 - Math.cos(a)), side), v: -top(r) + r1 * (1 - Math.sin(a)), ao: lerp(1, 0.85, k / 3) }));
      }
      band.run(rows, side > 0 ? c : [...c].reverse(), 2);
    }
  }

  // — Forro ————————————————————————————————————————————————————————————
  {
    const dB = caucho ? CANTO.r : 0.3;
    const bot = (r: Row) => -top(r);
    const P = notchU;
    // En la de las 12, dos columnas más a los lados de la ranura.
    const mids = punta ? [HOLE_U, -HOLE_U] : [HOLE_U, SLOT.u, -SLOT.u, -HOLE_U];
    // Piel: el surco que aprieta el pespunte en el forro (donde hay hilo).
    const conHilo = (r: Row) => r.s > 3.2 && (punta || r.s < S - 2.8);
    const surco: ColFn[] = caucho
      ? []
      : [PAD.stitch - FORRO_SURCO.W, PAD.stitch, PAD.stitch + FORRO_SURCO.W].map(
          (d, k): ColFn =>
            (r) => ({ ...off(r, d, 1), v: bot(r) + (k === 1 && conHilo(r) ? FORRO_SURCO.D : 0), ao: k === 1 && conHilo(r) ? 0.86 : 1 }),
        );
    const mirror = (f: ColFn): ColFn => (r) => {
      const q = f(r);
      return { ...q, u: -q.u };
    };
    const ns = surco.length;
    const c: ColFn[] = [
      (r) => ({ ...off(r, dB, 1), v: bot(r), ao: 0.95 }),
      ...surco,
      (r) => ({ ...inner(r, P(r)), v: bot(r), ao: 1 }),
      ...mids.map((u): ColFn => (r) => ({ ...inner(r, u), v: bot(r), ao: 1 })),
      (r) => ({ ...inner(r, -P(r)), v: bot(r), ao: 1 }),
      ...[...surco].reverse().map(mirror),
      (r) => ({ ...off(r, dB, -1), v: bot(r), ao: 0.95 }),
    ];
    band.run(rows, c, 1, (i, j) =>
      inNotch(i) ? j <= ns || j >= c.length - 2 - ns : !(j === 2 + ns && holed.has(i)) && !(j === 3 + ns && slotted(i)),
    );
  }

  // — La muesca: sus dos costados y el fondo ————————————————————————————————
  {
    const nr = rows.slice(0, iNotch + 1);
    const edgeTop = (r: Row) => (caucho ? top(r) : top(r) + padHeight(r.s) * padShape(hwAt(r) - NOTCH_HALF));
    for (const side of [1, -1] as const) {
      const P = notchU;
      const a: ColFn = (r) => ({ u: side * P(r), s: r.s, v: edgeTop(r), ao: 0.9 });
      const b: ColFn = (r) => ({ u: side * P(r), s: r.s, v: -top(r), ao: 0.7 });
      band.run(nr, side > 0 ? [b, a] : [a, b], 2);
    }
    const r = rows[iNotch];
    const P = notchU(r);
    const vt = caucho ? top(r) + r.floor : top(r) + padHeight(r.s);
    const p = (u: number, v: number, ao: number): Pt => ({ u, s: r.s, v, ao });
    band.quad(p(P, vt, 0.5), p(-P, vt, 0.5), p(-P, -top(r), 0.6), p(P, -top(r), 0.6), 2);
  }
  // — La ranura de la púa: sus dos paredes y el fondo (el extremo redondeado
  //   ya cierra la banda: sin tapa) ——————————————————————————————————————————
  if (!punta) {
    const sr = rows.filter((r) => r.s >= slot0 - 1e-6);
    const vF = (r: Row) => top(r) + (caucho ? 0 : padHeight(r.s));
    for (const side of [1, -1] as const) {
      const a: ColFn = (r) => ({ u: side * SLOT.u, s: r.s, v: vF(r), ao: 0.8 });
      const b: ColFn = (r) => ({ u: side * SLOT.u, s: r.s, v: -top(r), ao: 0.55 });
      band.run(sr, side > 0 ? [b, a] : [a, b], 2);
    }
    const r = sr[0];
    const p = (u: number, v: number, ao: number): Pt => ({ u, s: r.s, v, ao });
    band.quad(p(-SLOT.u, vF(r), 0.6), p(SLOT.u, vF(r), 0.6), p(SLOT.u, -top(r), 0.45), p(-SLOT.u, -top(r), 0.45), 2);
  }

  // — Agujeros que atraviesan: parche con hueco arriba y abajo, bisel y pared —
  // La sombra va SOLO en el bisel y la pared (que siguen la forma del agujero):
  // con el borde del hueco más oscuro que el contorno del parche, el color se
  // interpolaba por sus triángulos grandes y cada agujero llevaba una caja
  // cuadrada de sombra (revisión de realismo). La piel, redonda de verdad (40
  // lados) y con su corte a la vista: arriba la capa pintada (canto), abajo
  // el forro crema.
  for (const h of holes) {
    const [hw, hl, hr] = HOLE[kind];
    const seg = caucho ? 4 : 10;
    const ring = (w: number, l: number, rr: number) =>
      roundRect2(w, l, rr, seg)
        .filter((q, k, a) => k === 0 || q.distanceTo(a[k - 1]) > 1e-6)
        .filter((q, k, a) => k < a.length - 1 || q.distanceTo(a[0]) > 1e-6)
        .map((q) => new THREE.Vector2(q.x, q.y + h));
    const out = ring(hw + 2 * HOLE_BEVEL, hl + 2 * HOLE_BEVEL, hr + HOLE_BEVEL);
    const ins = ring(hw, hl, hr);
    const zone = rows.filter((r) => r.t < 0 && r.s >= h - 1.6 - 1e-6 && r.s <= h + 1.6 + 1e-6).map((r) => r.s);
    const contour = [...zone.map((s) => new THREE.Vector2(HOLE_U, s)), ...[...zone].reverse().map((s) => new THREE.Vector2(-HOLE_U, s))];
    const vTop = (s: number) => thick(s) / 2 + (caucho ? 0 : padHeight(s));
    const vBot = (s: number) => -thick(s) / 2;
    // Solo para triangular: los puntos intermedios del borde, un pelo hacia
    // dentro (si están alineados, earcut se los salta y el parche deja juntas
    // en T que se abren al posar: grietas junto a cada agujero). Los vértices
    // conservan su sitio exacto.
    const tri = contour.map((q) => new THREE.Vector2(Math.sign(q.x) * (HOLE_U - 0.01 * (1 - ((q.y - h) / 1.6) ** 2)), q.y));
    const plate = (hole: THREE.Vector2[], v: (s: number) => number, group: 0 | 1, up: boolean) => {
      const faces = THREE.ShapeUtils.triangulateShape(tri, [[...hole].reverse()]);
      const all = [...contour, ...[...hole].reverse()];
      const ids = all.map((q) => band.vert({ u: q.x, s: q.y, v: v(q.y), ao: 1 }, group));
      for (const [a, b, c] of faces) {
        const A = all[a];
        const B = all[b];
        const C = all[c];
        const ccw = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0;
        if (ccw === up) band.idx[group].push(ids[a], ids[b], ids[c]);
        else band.idx[group].push(ids[a], ids[c], ids[b]);
      }
    };
    plate(out, vTop, 0, true);
    plate(ins, vBot, 1, false);
    // Bisel (cara) y pared (miran hacia dentro del agujero). Piel: el 60 % de
    // arriba con el canto pintado (grupo 2) y el 40 % de abajo, forro (1).
    const n = ins.length;
    const vCut = (s: number) => vBot(s) + 0.4 * (vTop(s) - vBot(s));
    const per: number[] = [0];
    for (let k = 1; k <= n; k++) per.push(per[k - 1] + ins[k % n].distanceTo(ins[k - 1]));
    type Ring = { pts: THREE.Vector2[]; v: (s: number) => number; ao: number };
    const tramos: { a: Ring; b: Ring; g: 0 | 1 | 2 | 3 }[] = [
      { a: { pts: out, v: vTop, ao: 0.97 }, b: { pts: ins, v: (s) => vTop(s) - 0.14, ao: 0.8 }, g: 0 },
    ];
    if (caucho) {
      tramos.push(
        { a: { pts: ins, v: (s) => vTop(s) - 0.14, ao: 0.72 }, b: { pts: ins, v: (s) => vTop(s) - 0.7, ao: 0.55 }, g: 3 },
        { a: { pts: ins, v: (s) => vTop(s) - 0.7, ao: 0.55 }, b: { pts: ins, v: vBot, ao: 0.62 }, g: 3 },
      );
    } else {
      tramos.push(
        { a: { pts: ins, v: (s) => vTop(s) - 0.14, ao: 0.75 }, b: { pts: ins, v: vCut, ao: 0.5 }, g: 2 },
        { a: { pts: ins, v: vCut, ao: 0.55 }, b: { pts: ins, v: vBot, ao: 0.8 }, g: 1 },
      );
    }
    for (const { a: A, b: B, g } of tramos) {
      // UV de la pared: su contorno y su alto, en mm de la cara.
      const uvOf = (k: number, v: number): [number, number] | undefined =>
        g === 0 ? undefined : caucho ? [per[k] / 6, v / 6] : [per[k] / CROCO_WIDTH_MM, v / CROCO_TILE_MM];
      const ia: number[] = [];
      const ib: number[] = [];
      for (let k = 0; k <= n; k++) {
        const p = A.pts[k % n];
        const q = B.pts[k % n];
        ia.push(band.vert({ u: p.x, s: p.y, v: A.v(p.y), ao: A.ao }, g, uvOf(k, A.v(p.y))));
        ib.push(band.vert({ u: q.x, s: q.y, v: B.v(q.y), ao: B.ao }, g, uvOf(k, B.v(q.y))));
      }
      for (let k = 0; k < n; k++) band.idx[g].push(ia[k], ia[k + 1], ib[k + 1], ia[k], ib[k + 1], ib[k]);
    }
  }

  // — Almohadilla de la punta (caucho): cuña en forma de púa ————————————————
  if (caucho && punta) {
    // La cara de la punta adelgaza hasta un 22 % (thAt): la almohadilla sigue
    // la de verdad (antes flotaba hasta 0.14 mm sobre ella, hallazgo código 6).
    const tt: [number, number][] = [];
    for (let k = 0; k <= 48; k++) tt.push([sTip + tipPoint(hEnd, tip, dIn, k / 48)[1], k / 48]);
    const tOf = (s: number) => {
      if (s <= sTip) return 0;
      let k = 1;
      while (k < tt.length - 1 && tt[k][0] < s) k++;
      const [s0, t0] = tt[k - 1];
      const [s1, t1] = tt[k];
      return t0 + ((t1 - t0) * (s - s0)) / (s1 - s0 || 1);
    };
    tipPad(band, S - 9.2, (s) => (s <= sTip ? thick(s) / 2 : (thick(sTip) / 2) * (1 - 0.22 * smooth(0, 1, tOf(s)))));
  }

  const g = toStrapSpace(band.geometry());
  // La sombra de contacto va aparte (cambia con el cierre y al abrir).
  g.userData.band = { kind, punta };
  setContactShadow(g, "puas", 1);
  return g;
}

/** La almohadilla de la punta (foto 1): nace a ras por su lado ancho y sube
 *  0.5 mm hasta el pico, con el borde vivo. Centrada en s = c. */
function tipPad(band: Band, c: number, top: (s: number) => number) {
  const sh = new THREE.Shape();
  sh.moveTo(-2.9, -3.6);
  sh.lineTo(2.9, -3.6);
  sh.quadraticCurveTo(4.1, -3.6, 3.8, -2.3);
  sh.quadraticCurveTo(3.1, 1.4, 1.0, 3.35);
  sh.quadraticCurveTo(0, 4.15, -1.0, 3.35);
  sh.quadraticCurveTo(-3.1, 1.4, -3.8, -2.3);
  sh.quadraticCurveTo(-4.1, -3.6, -2.9, -3.6);
  const pts = sh.getPoints(7).slice(0, -1);
  const H = (y: number) => 0.06 + 0.46 * smooth(-3.6, 2.2, y);
  const rings: { k: number; f: number; ao: number }[] = [
    { k: 1, f: 0, ao: 0.62 },
    { k: 0.965, f: 0.55, ao: 0.85 },
    { k: 0.92, f: 0.9, ao: 1 },
    { k: 0.86, f: 1, ao: 1 },
    { k: 0.45, f: 1, ao: 1 },
  ];
  const ids = rings.map(({ k, f, ao }) =>
    pts.map((q) => {
      const s = c + q.y * k;
      return band.vert({ u: q.x * k, s, v: top(s) * 0.985 + (f === 0 ? -0.06 : H(q.y * k) * f) + 0.02, ao });
    }),
  );
  const ctr = band.vert({ u: 0, s: c, v: top(c) * 0.985 + H(0) + 0.02, ao: 1 });
  const n = pts.length;
  for (let r = 0; r + 1 < ids.length; r++)
    for (let j = 0; j < n; j++) {
      const m = (j + 1) % n;
      band.idx[0].push(ids[r][j], ids[r][m], ids[r + 1][m], ids[r][j], ids[r + 1][m], ids[r + 1][j]);
    }
  const last = ids[ids.length - 1];
  for (let j = 0; j < n; j++) band.idx[0].push(last[j], last[(j + 1) % n], ctr);
}

// ===========================================================================
// Trabillas, pespunte y pasadores (también en el espacio de la correa)
// ===========================================================================
/** Una trabilla: el aro alrededor de la correa de las 12 y la cola de la de
 *  las 6, en el espacio de la pista de las 12. La del caucho (foto 1) lleva 9
 *  surcos a lo ancho cada 0.8 de VERDAD en la geometría (0.25 de hondo, fondo
 *  redondo de 0.15) que dan la vuelta por las esquinas y bajan 0.6 por cada
 *  costado: de perfil el canto sale festoneado, como en la foto 1 (antes eran
 *  rayas de sombra sobre una caja). Esquinas r 1.2 y corona de 0.3. La de piel
 *  es otra pieza (pielKeeperGeometry). */
export function keeperGeometry(kind: Soft, s: number, len: number, fondo = 0): THREE.BufferGeometry {
  if (kind === "piel") return pielKeeperGeometry(s, len, fondo);
  const th = strapThick(kind, s);
  const w = strapWidth(kind, s);
  const wall = 1.5;
  // Por dentro: la de las 12 (v = 0) y la cola encima (v = th + 0.3).
  const innerW = w + 0.3;
  const v0 = -th / 2 - 0.15;
  const v1 = 3.5 + strapTop(kind, 118) + 0.15;
  const W = innerW / 2 + wall;
  const zTop = v1 + wall;
  const zBot = v0 - 0.85;
  const rc = 1.2;
  const crown = 0.3;
  const SURCO = { D: 0.25, side: 0.6 };
  // El aro por fuera (u, v) con su normal, antihorario visto desde −s; `g`:
  // cuánto del surco llega a ese punto (1 arriba y en las esquinas de arriba,
  // se apaga 0.6–0.8 mm costado abajo).
  const path: { u: number; v: number; nu: number; nv: number; g: number }[] = [];
  const corner = (cu: number, cv: number, a0: number, g: number) => {
    for (let k = 0; k <= 6; k++) {
      const a = a0 + (Math.PI / 2) * (k / 6);
      path.push({ u: cu + rc * Math.cos(a), v: cv + rc * Math.sin(a), nu: Math.cos(a), nv: Math.sin(a), g });
    }
  };
  const side = (u: number, nu: number, down: boolean) => {
    // Del arranque de la esquina de arriba, costado abajo: 0.3, 0.6 y 0.85.
    const pts = [
      [0.3, 1],
      [SURCO.side, 1],
      [SURCO.side + 0.25, 0],
    ] as const;
    for (const [d, g] of down ? pts : [...pts].reverse()) path.push({ u, v: zTop - rc - d, nu, nv: 0, g });
  };
  side(W, 1, false);
  corner(W - rc, zTop - rc, 0, 1);
  // La cara de arriba (con su corona).
  for (let k = 1; k < 10; k++) {
    const u = (W - rc) * (1 - (2 * k) / 10);
    path.push({ u, v: zTop + crown * (1 - (u / (W - rc)) ** 2), nu: 0, nv: 1, g: 1 });
  }
  corner(-W + rc, zTop - rc, Math.PI / 2, 1);
  side(-W, -1, true);
  corner(-W + rc, zBot + rc, Math.PI, 0);
  corner(W - rc, zBot + rc, (3 * Math.PI) / 2, 0);
  // Filas a lo largo: canto redondeado, surcos y canto redondeado.
  const r = 0.45;
  interface Prof {
    s: number;
    inset: number;
    g: number;
    ao: number;
  }
  const body: Prof[] = [];
  const n = 9;
  const q = 0.8;
  const s0 = -((n - 1) * q) / 2;
  // Fondo redondo de 0.15: profundidad relativa en ±0.08 y ±0.16 del centro.
  for (let k = 0; k < n; k++) {
    const c = s0 + k * q;
    body.push(
      { s: c - 0.27, inset: 0, g: 0, ao: 1 },
      { s: c - 0.16, inset: 0, g: 0.55, ao: 0.82 },
      { s: c - 0.08, inset: 0, g: 0.92, ao: 0.66 },
      { s: c, inset: 0, g: 1, ao: 0.6 },
      { s: c + 0.08, inset: 0, g: 0.92, ao: 0.66 },
      { s: c + 0.16, inset: 0, g: 0.55, ao: 0.82 },
      { s: c + 0.27, inset: 0, g: 0, ao: 1 },
    );
  }
  const head: Prof[] = [];
  for (let k = 0; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    head.push({ s: -len / 2 + r - r * Math.cos(a), inset: r - r * Math.sin(a), g: 0, ao: 1 });
  }
  const tail = head.map((p) => ({ ...p, s: -p.s })).reverse();
  const all = [...head, ...body, ...tail];
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let acc = 0;
  const per: number[] = path.map((p, i) => {
    if (i > 0) acc += Math.hypot(p.u - path[i - 1].u, p.v - path[i - 1].v);
    return acc;
  });
  const ctrV = (zTop + zBot) / 2;
  const N = path.length;
  const push = (u: number, sv: number, v: number, a: number, b: number, ao: number) => {
    pos.push(u, sv, v);
    uv.push(a / 6, b / 6);
    col.push(ao, ao, ao);
    return pos.length / 3 - 1;
  };
  // Cara de fuera (cerrada a lo ancho).
  for (const p of all) {
    for (let j = 0; j <= N; j++) {
      const qq = path[j % N];
      // El canto redondeado encoge el aro hacia su centro.
      const du = Math.sign(qq.u) * Math.min(p.inset, Math.abs(qq.u));
      const dv = Math.sign(qq.v - ctrV) * p.inset;
      const d = SURCO.D * p.g * qq.g;
      push(qq.u - du - d * qq.nu, s + p.s, qq.v - dv - d * qq.nv, j < N ? per[j] : acc + 4, s + p.s, qq.g ? lerp(1, p.ao, qq.g) : 1);
    }
  }
  const M = N + 1;
  for (let i = 0; i + 1 < all.length; i++)
    for (let j = 0; j < N; j++) {
      const a = i * M + j;
      const b = (i + 1) * M + j;
      // El camino va antihorario mirando hacia +s: por fuera, (a, a+1, b+1).
      idx.push(a, b + 1, a + 1, a, b, b + 1);
    }
  // Tapas: el canto del aro (de fuera adentro) en los dos extremos, y por
  // dentro hasta medio largo (lo que se ve asomarse).
  const inU = innerW / 2;
  const innerPt = (qq: { u: number; v: number }) => ({ u: Math.max(-inU, Math.min(inU, qq.u)), v: Math.max(v0, Math.min(v1, qq.v)) });
  for (const end of [0, 1] as const) {
    const p = end ? all[all.length - 1] : all[0];
    const base = end ? (all.length - 1) * M : 0;
    const ia: number[] = [];
    const ib: number[] = [];
    const ic: number[] = [];
    for (let j = 0; j <= N; j++) {
      const qq = path[j % N];
      const o = base + j;
      ia.push(push(pos[o * 3], s + p.s, pos[o * 3 + 2], per[j % N], s, 0.95));
      const nn = innerPt(qq);
      ib.push(push(nn.u, s + p.s, nn.v, per[j % N], s, 0.6));
      ic.push(push(nn.u, s + p.s * 0.2, nn.v, per[j % N], s, 0.3));
    }
    for (let j = 0; j < N; j++) {
      if (end) {
        idx.push(ia[j], ib[j + 1], ia[j + 1], ia[j], ib[j], ib[j + 1]);
        idx.push(ib[j], ic[j + 1], ib[j + 1], ib[j], ic[j], ic[j + 1]);
      } else {
        idx.push(ia[j], ia[j + 1], ib[j + 1], ia[j], ib[j + 1], ib[j]);
        idx.push(ib[j], ib[j + 1], ic[j + 1], ib[j], ic[j + 1], ic[j]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return toStrapSpace(g);
}

/** Trabilla de PIEL (fotos 5, 9 y 10): una tira fina de la MISMA piel grabada
 *  (no un tubo de silicona: revisión de realismo), cortada a escuadra: cara y
 *  costados planos, esquinas vivas (r 0.45 por fuera), 1.2 de pared, apenas
 *  0.1 de corona; los dos bordes en media caña con el canto PINTADO y, por
 *  debajo, el escalón de 0.3 donde se solapan las dos puntas de la tira
 *  (rebajadas y pegadas). Grupos: 0 = cara (el grabado, UV de la cara: u de
 *  canto a canto, v a lo largo, con la misma relación que la correa, para la
 *  misma normalScale), 1 = bordes (canto pintado), 2 = por dentro. Cada
 *  superficie con sus vértices (arista nítida entre la cara y el canto) y
 *  una columna repetida en la costura (de abajo), sin saltos de UV.
 *  `fondo`: lo que baja el interior por debajo (la trabilla fija abraza
 *  también la vuelta de la piel en la barra, ver foldGeometry). */
function pielKeeperGeometry(s: number, len: number, fondo = 0): THREE.BufferGeometry {
  const th = strapThick("piel", s);
  const w = strapWidth("piel", s);
  const wall = 1.2;
  const rc = 0.45;
  const ri = 0.2;
  const crown = 0.1;
  const step = { u: 1.8, h: 0.3 };
  // Por dentro: la de las 12 (v = 0) y la cola encima.
  const inU = (w + 0.3) / 2;
  const v0 = -th / 2 - 0.15 - fondo;
  const v1 = 3.5 + strapTop("piel", 118) + 0.15;
  const W = inU + wall;
  const zTop = v1 + wall;
  const zBot = v0 - wall;
  // Contorno de fuera y de dentro (u, v), antihorario visto desde −s,
  // empezando abajo en el centro; punto a punto (la pared, entre los dos).
  type P2 = { o: [number, number]; i: [number, number]; top: boolean; bot: boolean };
  const path: P2[] = [];
  const line = (o0: [number, number], o1: [number, number], i0: [number, number], i1: [number, number], n: number, top = false, bot = false) => {
    for (let k = 0; k < n; k++) {
      const t = k / n;
      path.push({ o: [lerp(o0[0], o1[0], t), lerp(o0[1], o1[1], t)], i: [lerp(i0[0], i1[0], t), lerp(i0[1], i1[1], t)], top, bot });
    }
  };
  const corner = (co: [number, number], ci: [number, number], a0: number, bot: boolean) => {
    const n = 6;
    for (let k = 0; k < n; k++) {
      const a = a0 + (Math.PI / 2) * (k / n);
      const c = Math.cos(a);
      const sn = Math.sin(a);
      path.push({ o: [co[0] + rc * c, co[1] + rc * sn], i: [ci[0] + ri * c, ci[1] + ri * sn], top: false, bot });
    }
  };
  const Wo = W - rc;
  const Wi = inU - ri;
  line([0, zBot], [Wo, zBot], [0, v0], [Wi, v0], 8, false, true);
  corner([Wo, zBot + rc], [Wi, v0 + ri], -Math.PI / 2, true);
  line([W, zBot + rc], [W, zTop - rc], [inU, v0 + ri], [inU, v1 - ri], 4);
  corner([Wo, zTop - rc], [Wi, v1 - ri], 0, false);
  line([Wo, zTop], [-Wo, zTop], [Wi, v1], [-Wi, v1], 16, true);
  corner([-Wo, zTop - rc], [-Wi, v1 - ri], Math.PI / 2, false);
  line([-W, zTop - rc], [-W, zBot + rc], [-inU, v1 - ri], [-inU, v0 + ri], 4);
  corner([-Wo, zBot + rc], [-Wi, v0 + ri], Math.PI, true);
  line([-Wo, zBot], [0, zBot], [-Wi, v0], [0, v0], 8, false, true);
  path.push({ ...path[0] }); // la costura: columna repetida
  const N = path.length;
  // Corona arriba y escalón del solape abajo (solo la cara de fuera).
  const outer = path.map((p): [number, number] => {
    let [u, v] = p.o;
    if (p.top) v += crown * Math.max(0, 1 - (u / W) ** 2);
    if (p.bot) v -= step.h * smooth(step.u + 0.1, step.u - 0.1, u) * (p.o[1] < zBot + 1e-6 ? 1 : Math.max(0, (zBot + rc - p.o[1]) / rc));
    return [u, v];
  });
  // Perímetro de fuera (mm) y su centro arriba: la u del grabado.
  const per: number[] = [0];
  for (let j = 1; j < N; j++) per.push(per[j - 1] + Math.hypot(outer[j][0] - outer[j - 1][0], outer[j][1] - outer[j - 1][1]));
  const jTop = path.findIndex((p) => p.top && Math.abs(p.o[0]) < 1e-6);
  const pc = jTop >= 0 ? per[jTop] : per[N - 1] / 2;
  // La cara de arriba de canto a canto ocupa u 0.04…0.96 del grabado; los
  // costados vuelven sobre él en espejo (el pliegue cae en la esquina). En v,
  // la misma escala (k mm de cara por mm de grabado), un trozo distinto por
  // trabilla (dos iguales seguidas parecían copia).
  const half = W + 0.1;
  const k = half / 0.46 / CROCO_WIDTH_MM;
  const fila = STRAP_HOLES.piel.keepers.findIndex((q) => q.s === s) === 1 ? 53 : 35.6;
  const faceU = (j: number) => {
    let q = (per[j] - pc) / half; // −1…1 en la cara de arriba
    const f = (((q + 1) % 4) + 4) % 4; // pliega en espejo
    q = f <= 2 ? f - 1 : 3 - f;
    return 0.5 + 0.46 * q;
  };
  // Sección a lo largo de s: cara (δ = 0), borde de las 6 (media caña), dentro
  // (δ = wall) y borde de las 12.
  const re = wall / 2;
  const sa = -len / 2 + re;
  const sb = len / 2 - re;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[][] = [[], [], []];
  const at = (j: number, d: number): [number, number] => {
    const t = d / wall;
    return [lerp(outer[j][0], path[j].i[0], t), lerp(outer[j][1], path[j].i[1], t)];
  };
  /** Una tira: filas (ds, δ) × el contorno entero; normales hacia fuera. */
  const strip = (rows: { ds: number; d: number }[], group: 0 | 1 | 2, uvOf: (j: number, r: { ds: number; d: number }) => [number, number], ao: (j: number, d: number) => number) => {
    const base = pos.length / 3;
    for (const r of rows) {
      for (let j = 0; j < N; j++) {
        const [u, v] = at(j, r.d);
        pos.push(u, s + r.ds, v);
        uv.push(...uvOf(j, r));
        const c = ao(j, r.d);
        col.push(c, c, c);
      }
    }
    for (let i = 0; i + 1 < rows.length; i++)
      for (let j = 0; j + 1 < N; j++) {
        const a0 = base + i * N + j;
        const b0 = a0 + 1;
        const c0 = a0 + N + 1;
        const d0 = a0 + N;
        // El contorno va antihorario visto desde −s: con la tira avanzando en
        // +s por fuera, (a, d, c) mira hacia fuera.
        idx[group].push(a0, d0, c0, a0, c0, b0);
      }
  };
  const ladoAo = (j: number) => (path[j].bot ? 0.82 : 1);
  const face: { ds: number; d: number }[] = [];
  for (let q = 0; q <= 4; q++) face.push({ ds: lerp(sa, sb, q / 4), d: 0 });
  strip(face, 0, (j, r) => [faceU(j), (fila + r.ds / k) / CROCO_TILE_MM], (j) => ladoAo(j));
  const rim = (s0: number, a0: number) => {
    const rows: { ds: number; d: number }[] = [];
    for (let q = 0; q <= 6; q++) {
      const a = a0 + (Math.PI * q) / 6;
      rows.push({ ds: s0 + re * Math.cos(a), d: re + re * Math.sin(a) });
    }
    strip(rows, 1, (j, r) => [per[j] / CROCO_WIDTH_MM, (s + r.ds + r.d) / CROCO_TILE_MM], (j, d) => ladoAo(j) * lerp(0.95, 0.7, d / wall));
  };
  rim(sb, -Math.PI / 2);
  const inner: { ds: number; d: number }[] = [];
  for (let q = 0; q <= 2; q++) inner.push({ ds: lerp(sb, sa, q / 2), d: wall });
  strip(inner, 2, (j, r) => [per[j] / CROCO_WIDTH_MM, (s + r.ds) / CROCO_TILE_MM], () => 0.55);
  rim(sa, Math.PI / 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx.flat());
  let o = 0;
  idx.forEach((l, m) => {
    g.addGroup(o, l.length, m);
    o += l.length;
  });
  g.computeVertexNormals();
  // Con la correa abierta (sin la cola dentro) la trabilla de piel se aplasta
  // sobre la de las 12: la tapa baja hasta 0.3 sobre ella (WatchModel pone k
  // con la apertura; antes quedaba una caja vacía del doble de alto).
  const top12 = strapTop("piel", s);
  g.userData.colapso = { a: top12 + 0.05, b: v1, D: v1 - (top12 + 0.3), k: 0 };
  return toStrapSpace(g);
}

/** La cara de la piel (v) en el arco s a `d` mm del canto: el acolchado, el
 *  surco del pespunte y el canto rebajado (como en bandGeometry, tramo recto). */
function pielFace(s: number, d: number): number {
  const groove = 0.11 * Math.exp(-(((d - PAD.stitch) / 0.28) ** 2)) * (s > 3 ? 1 : 0);
  const skive = 0.12 * (1 - smooth(0.4, 1.7, d));
  return strapTop("piel", s) - padHeight(s) + padHeight(s) * padShape(d) - groove - skive;
}

/** El PLIEGUE de la piel en la hebilla (fotos 5 y 9; revisión de realismo):
 *  la correa de las 12 da la vuelta a la barra y vuelve por el lado del forro
 *  hasta dentro de la trabilla fija, rebajada al final y con una costura a lo
 *  ancho junto a la trabilla. Antes acababa en un taco cortado a escuadra
 *  del que salían el brazo de la hebilla y la raíz de la púa (que asomaba por
 *  el forro). Va POR FUERA del extremo redondeado de la banda (que queda
 *  dentro, sin cambios: el desplegable usa la misma banda) con su ranura para
 *  la púa (`ranura`; con el desplegable, sin ranura: las hojas empiezan pasada
 *  la vuelta). Grupos: 0 = la cara grabada (la vuelta y la solapa), 2 = cantos
 *  pintados, 4 = el hilo de la costura. */
export const PLIEGUE = { tf: 0.9, sf: 62.3, costura: 68.8, rebaje: 2.0, escalon: 0.4 } as const;

export function foldGeometry(S: number, ranura = true, shift = 0): THREE.BufferGeometry {
  const cEnd = S - BAR_BACK;
  const th = (s: number) => THICK.piel(s) / 2;
  const hwAt = (s: number) => WIDTH.piel(s) / 2;
  const hw = hwAt(cEnd);
  const { tf, sf } = PLIEGUE;
  // Fondo de la solapa: tf bajo el forro, rebajada en sus últimos 2 mm.
  const vFb = (s: number) => -th(s) - lerp(PLIEGUE.escalon, tf, smooth(sf, sf + PLIEGUE.rebaje, s));
  const vB = vFb(cEnd);
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[][] = [[], [], [], [], []];
  const V = (u: number, sv: number, v: number, a: number, b: number, ao: number) => {
    pos.push(u, sv, v);
    uv.push(a, b);
    col.push(ao, ao, ao);
    return pos.length / 3 - 1;
  };
  // — La vuelta: media caña en (s, v) por columna de u (su radio sigue el
  //   acolchado de la cara, así empalma con ella sin escalón) ————————————————
  const qs = [-1, -0.985, -0.9, -0.75, -0.55, -0.35, -0.2, -SLOT.u / hw, SLOT.u / hw, 0.2, 0.35, 0.55, 0.75, 0.9, 0.985, 1];
  const us = qs.map((q) => q * hw);
  const geo = us.map((u) => {
    const vt = pielFace(cEnd, hw - Math.abs(u));
    return { Ro: (vt - vB) / 2, vc: (vt + vB) / 2 };
  });
  const NP = 28;
  const phi = (k: number) => Math.PI / 2 - (Math.PI * k) / NP;
  const inSlot = (j: number, k: number) => ranura && j === 7 && phi(k) > -0.35 && phi(k + 1) > -0.35 - Math.PI / NP;
  const arcV = (j: number, k: number) => (cEnd + geo[j].Ro * (Math.PI / 2 - phi(k)) + shift) / CROCO_TILE_MM;
  const shell: number[][] = [];
  for (let k = 0; k <= NP; k++) {
    const row: number[] = [];
    us.forEach((u, j) => {
      const { Ro, vc } = geo[j];
      row.push(V(u, cEnd + Ro * Math.cos(phi(k)), vc + Ro * Math.sin(phi(k)), 0.5 + u / (2 * hw), arcV(j, k), 1));
    });
    shell.push(row);
  }
  for (let k = 0; k < NP; k++)
    for (let j = 0; j + 1 < us.length; j++) {
      if (inSlot(j, k)) continue;
      const a = shell[k][j];
      const b = shell[k][j + 1];
      const c = shell[k + 1][j + 1];
      const d = shell[k + 1][j];
      // Arriba, u crece y s crece: (a, b, c) mira hacia +v (fuera).
      idx[0].push(a, b, c, a, c, d);
    }
  // — La solapa: su cara de abajo (grabado, sigue la vuelta) y su final —————
  const rowsS: number[] = [];
  for (let s = cEnd; s > sf + PLIEGUE.rebaje + 0.01; s -= 1.0) rowsS.push(s);
  for (let k = 0; k <= 6; k++) rowsS.push(sf + PLIEGUE.rebaje * (1 - k / 6));
  const flap: number[][] = rowsS.map((sv) => {
    const h = hwAt(sv);
    const arc = cEnd + geo[7].Ro * Math.PI + (cEnd - sv);
    const ao = lerp(0.93, 1, smooth(sf + 3, sf + 6, sv));
    return qs.map((q) => V(q * h, sv, vFb(sv), 0.5 + q / 2, (arc + shift) / CROCO_TILE_MM, ao));
  });
  for (let i = 0; i + 1 < rowsS.length; i++)
    for (let j = 0; j + 1 < qs.length; j++) {
      const a = flap[i][j];
      const b = flap[i][j + 1];
      const c = flap[i + 1][j + 1];
      const d = flap[i + 1][j];
      // u crece y s decrece: (a, b, c) mira hacia −v (hacia fuera).
      idx[0].push(a, b, c, a, c, d);
    }
  // El escalón del final (canto pintado).
  {
    const h = hwAt(sf);
    const lo = qs.map((q) => V(q * h, sf, vFb(sf), (q * h) / CROCO_WIDTH_MM, 0, 0.8));
    const hi = qs.map((q) => V(q * h, sf, -th(sf), (q * h) / CROCO_WIDTH_MM, PLIEGUE.escalon / CROCO_TILE_MM, 0.7));
    for (let j = 0; j + 1 < qs.length; j++) idx[2].push(lo[j], hi[j], hi[j + 1], lo[j], hi[j + 1], lo[j + 1]);
  }
  // — Los costados (canto pintado): la media luna de la vuelta y la solapa ——
  for (const side of [1, -1] as const) {
    const j = side > 0 ? us.length - 1 : 0;
    const { Ro, vc } = geo[j];
    const outline: THREE.Vector2[] = [];
    for (let k = 0; k <= NP; k++) outline.push(new THREE.Vector2(cEnd + Ro * Math.cos(phi(k)), vc + Ro * Math.sin(phi(k))));
    for (const sv of rowsS.slice(1)) outline.push(new THREE.Vector2(sv, vFb(sv)));
    outline.push(new THREE.Vector2(sf, -th(sf)));
    for (let sv = sf + 1; sv < cEnd - 0.5; sv += 1.5) outline.push(new THREE.Vector2(sv, -th(sv)));
    outline.push(new THREE.Vector2(cEnd, -th(cEnd)));
    const tris = THREE.ShapeUtils.triangulateShape(outline, []);
    const u = side * (hwAt(cEnd) + 0.01);
    const ids = outline.map((p) => V(side * (hwAt(p.x) + 0.01) * (p.x >= cEnd ? 1 : 1), p.x, p.y, p.x / CROCO_WIDTH_MM, p.y / CROCO_TILE_MM, 0.85));
    void u;
    for (const [a, b, c] of tris) {
      // El contorno va de arriba, por delante, a abajo y vuelve: horario visto
      // desde +u; por fuera (+u) hay que darle la vuelta.
      const A = outline[a];
      const B = outline[b];
      const C = outline[c];
      const ccw = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0;
      // En (s, v) visto desde +u, s → derecha y v → arriba es un giro a
      // izquierdas: la normal +u sale de los triángulos horarios en (s, v).
      if (ccw === side < 0) idx[2].push(ids[a], ids[b], ids[c]);
      else idx[2].push(ids[a], ids[c], ids[b]);
    }
  }
  // Sin púa (desplegable), la ranura de la banda se tapa por arriba con la
  // misma cara (la banda es la misma con los dos cierres).
  if (!ranura) {
    const s0 = cEnd - SLOT.back - 0.15;
    const uw = SLOT.u + 0.12;
    const vt = pielFace(cEnd, hw) + 0.004;
    const q = [
      V(-uw, s0, vt, 0.5 - uw / (2 * hw), (s0 + shift) / CROCO_TILE_MM, 1),
      V(uw, s0, vt, 0.5 + uw / (2 * hw), (s0 + shift) / CROCO_TILE_MM, 1),
      V(uw, cEnd, vt, 0.5 + uw / (2 * hw), (cEnd + shift) / CROCO_TILE_MM, 1),
      V(-uw, cEnd, vt, 0.5 - uw / (2 * hw), (cEnd + shift) / CROCO_TILE_MM, 1),
    ];
    idx[0].push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  // — Las paredes de la ranura de la púa en la vuelta (0.5 de hondo) —————————
  for (const jj of ranura ? [7, 8] : []) {
    const side = jj === 7 ? -1 : 1;
    const { Ro, vc } = geo[jj];
    const ks: number[] = [];
    for (let k = 0; k <= NP; k++) if (phi(k) > -0.35 - 1e-6) ks.push(k);
    const outer = ks.map((k) => V(us[jj], cEnd + Ro * Math.cos(phi(k)), vc + Ro * Math.sin(phi(k)), (Ro * phi(k)) / CROCO_WIDTH_MM, 0, 0.6));
    const inner = ks.map((k) => V(us[jj], cEnd + (Ro - 0.5) * Math.cos(phi(k)), vc + (Ro - 0.5) * Math.sin(phi(k)), (Ro * phi(k)) / CROCO_WIDTH_MM, 0.5 / CROCO_TILE_MM, 0.35));
    for (let i = 0; i + 1 < ks.length; i++) {
      // La pared mira hacia el centro de la ranura (−side).
      if (side > 0) idx[2].push(outer[i], inner[i], inner[i + 1], outer[i], inner[i + 1], outer[i + 1]);
      else idx[2].push(outer[i], outer[i + 1], inner[i + 1], outer[i], inner[i + 1], inner[i]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  // — La costura a lo ancho de la solapa (hilo del tono, grupo 4) ——————————
  const hilo: THREE.BufferGeometry[] = [];
  {
    const cap = threadGeometry(10).rotateY(Math.PI);
    const sx = PLIEGUE.costura;
    const h = hwAt(sx) - 1.6;
    const n = Math.round((2 * h) / PASO);
    for (let k = 0; k < n; k++) {
      const u = -h + PASO / 2 + (k * 2 * h) / n;
      const t = cap.clone();
      t.rotateZ(Math.PI / 2 + LADEO);
      t.translate(u, sx, vFb(sx) + HUNDE.cara - 0.03);
      hilo.push(t);
    }
    cap.dispose();
  }
  g.setIndex(idx.slice(0, 4).flat());
  g.computeVertexNormals();
  const st = mergeGeometries(hilo);
  hilo.forEach((x) => x.dispose());
  // (mergeGeometries no conserva los grupos de cada entrada: se ponen a mano,
  // en el orden del índice: cara, cantos y el hilo.)
  const out = mergeGeometries([g, st]);
  let o = 0;
  idx.slice(0, 4).forEach((l, m) => {
    if (l.length) out.addGroup(o, l.length, m);
    o += l.length;
  });
  out.addGroup(o, st.index!.count, 4);
  g.dispose();
  st.dispose();
  return toStrapSpace(out);
}

/** Rectángulo redondeado centrado (puntos antihorarios). */
export function roundRect2(w: number, h: number, r: number, seg = 5): THREE.Vector2[] {
  const rr = Math.min(r, w / 2, h / 2);
  const out: THREE.Vector2[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - rr, -h / 2 + rr, -Math.PI / 2],
    [w / 2 - rr, h / 2 - rr, 0],
    [-w / 2 + rr, h / 2 - rr, Math.PI / 2],
    [-w / 2 + rr, -h / 2 + rr, Math.PI],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((Math.PI / 2) * i) / seg;
      out.push(new THREE.Vector2(cx + rr * Math.cos(a), cy + rr * Math.sin(a)));
    }
  }
  return out;
}

/** El hilo, tirante: su sección se aplasta contra la piel (alto = 0.72 del
 *  ancho) y se hunde en ella (mm, centro del hilo bajo la superficie sin el
 *  surco). Con 0.92 y 0.07 asomaba más de medio hilo: de cerca cada puntada
 *  era una cápsula hinchada ("salchicha") y no un hilo cosido como en las
 *  fotos 5 y 10. Por el forro va en su propio surco de 0.1 (FORRO_SURCO) y
 *  hundido al 55 % de su alto: antes eran pastillas sueltas apoyadas encima. */
const HILO_ALTO = 0.72;
/** Centro del hilo bajo la superficie SIN surco: cara 0.15 (asoma ≈ 40 %);
 *  forro 0.12 = el surco de 0.1 + 0.02 (asoma ≈ 45 %). */
const HUNDE = { cara: 0.15, forro: 0.12 } as const;
/** Surco que el pespunte aprieta en el forro (mm) y su media anchura. */
const FORRO_SURCO = { D: 0.1, W: 0.3 } as const;
/** Paso del pespunte = largo de cada puntada (pespunte de máquina: cada
 *  puntada acaba en el agujero donde nace la siguiente; fotos 5 y 10, paso
 *  medido 2.9–3.1). Antes 2.7 cada 3.0 con un punto negro entre ellas: de
 *  cerca se leía raya-punto (Morse). */
const PASO = 3.0;
/** Lo que se ladea cada puntada (el hilo retorcido entra en diagonal). */
const LADEO = THREE.MathUtils.degToRad(12);

/** Una puntada (a lo largo de y, de −PASO/2 a +PASO/2): hilo de dos cabos
 *  retorcidos, Ø0.58, de sección constante (la torsión la dibuja la raya
 *  oscura entre cabo y cabo, en diagonal, en el color de vértice) que solo se
 *  afina y se mete en la piel en su último cuarto de milímetro: ahí, más
 *  oscura, está el agujero. Indexada (comparte vértices; ver stitchGeometry). */
function threadGeometry(R = 12, k = 9.4): THREE.BufferGeometry {
  // (un pelo más larga que el paso: las puntas de dos puntadas se meten en el
  // mismo agujero y no queda hueco entre ellas)
  const L = PASO / 2 + 0.08;
  // Estaciones a lo largo: densas en las puntas, cada ≈ 0.25 mm en medio.
  const xs: number[] = [];
  for (const d of [0, 0.04, 0.1, 0.17, 0.25]) xs.push(-L + d);
  const mid = 9;
  for (let i = 1; i < mid; i++) xs.push(-L + 0.25 + ((2 * L - 0.5) * i) / mid);
  for (const d of [0.25, 0.17, 0.1, 0.04, 0]) xs.push(L - d);
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  xs.forEach((y, i) => {
    const t = y / L;
    // Afinado y hundido solo en el último 0.25 mm (e = 0 → 1 en la punta).
    const e = Math.max(0, (Math.abs(y) - (L - 0.25)) / 0.25);
    const r = 0.29 * Math.sqrt(Math.max(0.2, 1 - e * e));
    const dip = 0.07 * e * e;
    for (let j = 0; j < R; j++) {
      const a = (j / R) * Math.PI * 2;
      const tw = Math.cos(2 * a - t * k);
      pos.push(r * Math.cos(a), y, HILO_ALTO * r * Math.sin(a) - dip);
      uv.push(0, 0);
      const c = (0.6 + 0.4 * (0.5 + 0.5 * tw) ** 0.6) * (1 - 0.45 * e);
      col.push(c, c, c);
    }
    if (i > 0)
      for (let j = 0; j < R; j++) {
        const a0 = (i - 1) * R + j;
        const b0 = (i - 1) * R + ((j + 1) % R);
        idx.push(a0, i * R + j, b0, b0, i * R + j, i * R + ((j + 1) % R));
      }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Pespunte de la piel (fotos 5, 9 y 10): pespunte de máquina a 1.9 del canto,
 *  puntadas Ø0.58 de PASO (cada una acaba donde empieza la siguiente), medio
 *  hundidas y ladeadas LADEO (simétricas de un canto a otro), siguiendo el
 *  contorno (también la ojiva). El mismo hilo asoma por el FORRO (p07, p09),
 *  hundido en su surco: grupo 0 = cara (hilo del tono), grupo 1 = forro (hilo
 *  crema). Todo indexado: con triángulos sueltos el pespunte era el 90 % de
 *  los vértices de la piel que se re-posan en cada fotograma al abrir. */
export function stitchGeometry(S: number, fin: "punta" | "recto"): THREE.BufferGeometry {
  const top: THREE.BufferGeometry[] = [];
  const bot: THREE.BufferGeometry[] = [];
  const cap = threadGeometry();
  // Por el forro, menos caras alrededor pero la misma torsión.
  const capB = threadGeometry(8).rotateY(Math.PI);
  const tip = TIP.piel;
  const hEnd = WIDTH.piel(S) / 2;
  const sTip = fin === "punta" ? S - tipLength(hEnd, tip) : S - 3;
  // El camino del pespunte de un lado (u, s, t de la punta), muy fino.
  const path: [number, number, number][] = [];
  for (let s = 3.4; s < sTip; s += 0.25) path.push([WIDTH.piel(s) / 2 - PAD.stitch, s, 0]);
  if (fin === "punta")
    for (let k = 0; k <= 60; k++) {
      const [u, x] = tipPoint(hEnd, tip, PAD.stitch, k / 60);
      path.push([u, sTip + x, k / 60]);
    }
  let acc = 0;
  let next = PASO / 2; // centro de la puntada siguiente (arco)
  for (let i = 1; i < path.length; i++) {
    const [u0, s0] = path[i - 1];
    const [u1, s1, t1] = path[i];
    const l = Math.hypot(u1 - u0, s1 - s0);
    acc += l;
    for (; next <= acc; next += PASO) {
      const f = 1 - (acc - next) / (l || 1);
      const u = lerp(u0, u1, f);
      const s = lerp(s0, s1, f);
      const ang = Math.atan2(s1 - s0, u1 - u0) - Math.PI / 2;
      const th = (THICK.piel(s) / 2) * (1 - 0.22 * smooth(0, 0.8, t1));
      for (const side of [-1, 1]) {
        const g = cap.clone();
        g.rotateZ(side * (ang + LADEO));
        g.translate(side * u, s, th - HUNDE.cara);
        top.push(g);
        const b = capB.clone();
        b.rotateZ(side * (ang - LADEO));
        b.translate(side * u, s, -th + HUNDE.forro);
        bot.push(b);
      }
    }
  }
  [cap, capB].forEach((g) => g.dispose());
  const a = mergeGeometries(top);
  const b = mergeGeometries(bot);
  [...top, ...bot].forEach((g) => g.dispose());
  const out = mergeGeometries([a, b], true);
  a.dispose();
  b.dispose();
  return toStrapSpace(out);
}

/** Los pasadores que asoman en los dos cantos junto a la caja (r11, r12, p12):
 *  un disco pulido Ø1.0 en el caucho; en la piel, Ø1.2 con su ranura (dos
 *  medias lunas con 0.2 mm entre ellas, como el tornillo del bloque). */
export function pinGeometry(kind: Soft): THREE.BufferGeometry {
  const r = kind === "caucho" ? 0.5 : 0.6;
  const parts: THREE.BufferGeometry[] = [];
  const s = 1.75;
  const hw = strapWidth(kind, s) / 2;
  for (const side of [1, -1] as const) {
    if (kind === "piel") {
      const g = Math.asin(0.1 / r);
      for (const k of [0, 1]) {
        const half = new THREE.Shape();
        half.absarc(0, 0, r, g, Math.PI - g, false);
        half.closePath();
        const m = new THREE.ExtrudeGeometry(half, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelOffset: -0.04, bevelSegments: 1, curveSegments: 10 });
        // La ranura a lo largo de la correa (s); el disco mira hacia fuera.
        m.rotateZ(k * Math.PI + Math.PI / 2);
        m.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
        m.translate(side * (hw - 0.02), s, -0.25);
        parts.push(m.index ? m.toNonIndexed() : m);
      }
      continue;
    }
    const disc = new THREE.CylinderGeometry(r * 0.86, r, 0.16, 24, 1).toNonIndexed();
    disc.rotateZ(side > 0 ? -Math.PI / 2 : Math.PI / 2);
    disc.translate(side * (hw + 0.04), s, -0.25);
    parts.push(disc);
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return toStrapSpace(g);
}

// ===========================================================================
// El BLOQUE de metal que llena la muesca (caucho y piel; fotos 5 y 9, renders
// 13 y 19, p12), en coordenadas de la caja (fijo).
// ===========================================================================
/** Perfil (y, z) extruido a lo ancho: chaflán corto contra la caja, cara
 *  convexa que rueda sobre la punta del asa y baja hasta la correa; por detrás,
 *  cepillado y a ras del forro, con su tornillo ranurado. Grupos: 0 = pulido,
 *  1 = cepillado (por detrás). */
export function endLinkGeometry(): THREE.BufferGeometry {
  const w = CASE_DIM.notchHalfW * 2 - 0.22;
  const top: [number, number][] = [
    [CASE_DIM.notchY + 0.04, 0.3],
    [21.0, 0.95],
    [22.5, 0.88],
  ];
  // La cara convexa: un arco que sale casi plano y acaba casi vertical.
  const P0 = [22.5, 0.88];
  const P1 = [24.6, 0.7];
  const P2 = [25.5, -1.25];
  for (let k = 1; k <= 10; k++) {
    const t = k / 10;
    const a = (1 - t) ** 2;
    const b = 2 * t * (1 - t);
    const c = t * t;
    top.push([a * P0[0] + b * P1[0] + c * P2[0], a * P0[1] + b * P1[1] + c * P2[1]]);
  }
  const prof: [number, number][] = [...top, [24.72, -4.55], [CASE_DIM.notchY + 0.04, -4.3]];
  const sh = new THREE.Shape(prof.map(([y, z]) => new THREE.Vector2(y, z)));
  const bevel = 0.22;
  const g0 = new THREE.ExtrudeGeometry(sh, {
    depth: w - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 1,
  });
  // (x, y, z) de la extrusión = (y, z, x) de la caja.
  g0.translate(0, 0, -(w - 2 * bevel) / 2);
  const m = new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  g0.applyMatrix4(m);
  const g = toCreasedNormals(g0.index ? g0.toNonIndexed() : g0, THREE.MathUtils.degToRad(32));
  const p = g.getAttribute("position");
  const nor = g.getAttribute("normal");
  const polished: number[] = [];
  const brushed: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const back = (nor.getZ(i) + nor.getZ(i + 1) + nor.getZ(i + 2)) / 3 < -0.85;
    (back ? brushed : polished).push(i, i + 1, i + 2);
  }
  // El tornillo: dos medias lunas (la ranura deja ver el cepillado de debajo).
  const extra: THREE.BufferGeometry[] = [];
  for (const k of [0, 1]) {
    const half = new THREE.Shape();
    half.absarc(0, 0, 1.0, 0.16, Math.PI - 0.16, false);
    half.closePath();
    const disc = new THREE.ExtrudeGeometry(half, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelOffset: -0.05, bevelSegments: 1, curveSegments: 14 });
    disc.rotateZ(k * Math.PI + 0.5);
    disc.translate(0, 22.6, -4.56);
    extra.push(disc.index ? disc.toNonIndexed() : disc);
  }
  const scr = mergeGeometries(extra);
  extra.forEach((e) => e.dispose());
  const out = new THREE.BufferGeometry();
  const take = (src: THREE.BufferGeometry, ids: number[], pos: number[], nn: number[]) => {
    const a = src.getAttribute("position");
    const b = src.getAttribute("normal");
    for (const i of ids) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      nn.push(b.getX(i), b.getY(i), b.getZ(i));
    }
  };
  const pos: number[] = [];
  const nn: number[] = [];
  take(g, polished, pos, nn);
  const scrN = scr.getAttribute("position").count;
  take(scr, Array.from({ length: scrN }, (_, i) => i), pos, nn);
  const n0 = pos.length / 3;
  take(g, brushed, pos, nn);
  const uv: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) uv.push(pos[i * 3], pos[i * 3 + 1]);
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nn, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  out.addGroup(0, n0, 0);
  out.addGroup(n0, pos.length / 3 - n0, 1);
  g0.dispose();
  g.dispose();
  scr.dispose();
  return out;
}
