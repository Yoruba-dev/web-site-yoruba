// ---------------------------------------------------------------------------
// LOS CIERRES en metal (en el acabado de la caja):
//   hebilla      U ABIERTA con cabeza de pentágono macizo (fotos 1, 5, 7, 9):
//                24.3 en los hombros, pies a 0.88, 19 de alto, faceta frontal
//                de 1.2 × 0.7 en las dos aguas del tejado; barra Ø1.5 escondida
//                en el pliegue de la correa de las 12; púa de facetas planas
//                que sale por un agujero de la cola y monta 2.4 en la cabeza;
//   desplegable  el PUENTE de la foto 10: marco en U de 24 × 15.7 por encima de
//                la cola (que conserva punta, agujeros y trabillas), panel
//                central en un escalón, pasador con un pulsador por lado y, por
//                dentro, las hojas con su ranura;
//   brazalete    una barra lisa de 9 mm (ver geo/bracelet.ts), dos medias lunas
//                pulidas que asoman por los flancos y dos hojas por dentro.
// Todo lo rígido va en el marco de la pista "base" de las 12 en L_BOTTOM (x a
// lo ancho, y hacia las 6, z hacia fuera de la muñeca) y se apoya en la cola
// REAL (colaSurface): si cambia la curva de la muñeca, el cierre la sigue.
// Las hojas van en el espacio de la correa (se doblan con la pose).
// ---------------------------------------------------------------------------
import * as THREE from "three";
import { DS, L_BOTTOM, SAMPLES, SLIDE, frameMatrix, integratePose, newFrames, toStrapSpace, trackTables, type Frames } from "../pose";
import { BAR_HALF, braceletWidth } from "./bracelet";
import { finishSolid, gridSolid, joinSolids, rodX } from "./solids";
import { BAR_BACK, STRAP_HOLES, STRAP_LEN, strapThick, strapTop, strapWidth, type StrapKind } from "./strap";

export type BandKind = Exclude<StrapKind, "brazalete">;

// ===========================================================================
// La cola (la correa de las 6 sobre la de las 12), en el marco del cierre
// ===========================================================================
export interface ColaSurface {
  /** Cara vista y forro de la cola (z local) a la altura y. */
  top(y: number): number;
  bot(y: number): number;
  /** Altura y del punto s de la correa de las 6 (en su cara vista). */
  yOf(s6: number): number;
  /** La línea media de la correa de las 12 (z local). */
  base(y: number): number;
}

let closedFrames: { base: Frames; cola: Frames } | null = null;

function framesClosed(): { base: Frames; cola: Frames } {
  return (closedFrames ??= {
    base: integratePose(trackTables("base").closed, newFrames()),
    cola: integratePose(trackTables("cola").closed, newFrames()),
  });
}

/** El perfil de la cola CERRADA en el marco del cierre. */
export function colaSurface(kind: BandKind): ColaSurface {
  const { base, cola } = framesClosed();
  const inv = frameMatrix(base, L_BOTTOM).invert();
  const p = new THREE.Vector3();
  const rows = (v: (s: number) => number, fr: Frames, mirror: boolean): [y: number, z: number][] => {
    const out: [number, number][] = [];
    for (let i = Math.round((L_BOTTOM - 24) / DS); i < Math.min(SAMPLES, Math.round((L_BOTTOM + 24) / DS)); i++) {
      const s = i * DS;
      const d = v(s);
      p.set(0, (mirror ? -1 : 1) * (fr.py[i] - d * fr.tz[i]), fr.pz[i] + d * fr.ty[i]).applyMatrix4(inv);
      out.push([p.y, p.z]);
    }
    return out.sort((a, b) => a[0] - b[0]);
  };
  const lerp = (t: [number, number][]) => (y: number) => {
    let i = 0;
    while (i < t.length - 2 && t[i + 1][0] < y) i++;
    const [a, b] = [t[i], t[i + 1]];
    return a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0] || 1);
  };
  const top = (s: number) => strapTop(kind, s);
  return {
    top: lerp(rows(top, cola, true)),
    bot: lerp(rows((s) => -strapThick(kind, s) / 2, cola, true)),
    base: lerp(rows(() => 0, base, false)),
    yOf: (s6) => {
      const i = Math.min(SAMPLES - 1, Math.round(s6 / DS));
      const d = top(s6);
      return p.set(0, -(cola.py[i] - d * cola.tz[i]), cola.pz[i] + d * cola.ty[i]).applyMatrix4(inv).y;
    },
  };
}

/** El agujero más cercano a la altura y (mm de arco de la de las 6). */
function holeNear(kind: BandKind, c: ColaSurface, y: number): number {
  return [...STRAP_HOLES[kind].holes].sort((a, b) => Math.abs(c.yOf(a) - y) - Math.abs(c.yOf(b) - y))[0];
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// ===========================================================================
// La hebilla
// ===========================================================================
/** Medidas de la hebilla (mm) sobre el ancho de la correa. El alto, 19, está
 *  entre los 18.1 de la foto 7 y los 20.5 de la foto 1: calibre pendiente. */
export const BUCKLE = {
  shoulders: 6.3,
  feet: 3.4,
  length: 19,
  apex: 4.9,
  head: 5.0,
  arm: 3.0,
  foot: 1.5,
  hHead: 2.6,
  hFoot: 1.6,
  facet: [1.2, 0.7],
  /** La barra (muelle) dentro del extremo redondeado: Ø1.3 cabe en el pie
   *  (1.6 de alto) con margen; con 1.5 asomaba por los dos brazos. */
  bar: 1.3,
  tongue: [2.0, 1.5],
  over: 2.4,
} as const;

export interface Buckle {
  frame: THREE.BufferGeometry;
  tongue: THREE.BufferGeometry;
  /** El eje de la barra: ahí giran el marco y la púa al abrir. */
  pivot: THREE.Vector3;
}

// — Cómo se abre la hebilla (lo usan WatchModel y check-watch-data) ———————————
/** Lo que gira la hebilla hacia fuera sobre su barra: del todo ANTES de que la
 *  cola se mueva (pose.ts SLIDE), y cómo vuelve. */
export const buckleSwing = (t: number): number =>
  THREE.MathUtils.degToRad(62) * THREE.MathUtils.smoothstep(t, 0, SLIDE.t0) * (1 - 0.85 * THREE.MathUtils.smoothstep(t, 0.7, 1));
/** La púa CAE hacia dentro (hacia la muñeca) por la abertura del marco y se
 *  queda colgando. Está enhebrada en el agujero: por debajo de la cola desde
 *  la barra y por encima de ella hasta la cabeza. Si se levantara con la
 *  hebilla, su vástago atravesaría la cola sobre la barra mientras esta se
 *  desliza (medido: hasta 1.6 mm, t 0.03–0.36). Al caer, el gancho sale del
 *  agujero hacia abajo, por su eje, y el resto queda fuera del camino de la
 *  cola. Las piezas están trabadas (punta sobre la cabeza, cabeza sobre la
 *  cola, cola sobre el vástago): ningún giro rígido las separa sin cruzarse;
 *  así el cruce (la punta por la cabeza, el tramo de encima por la cola) dura
 *  unos 20 ms, un fotograma, en vez de 250 ms con la púa clavada en la cola. */
export const TONGUE_DROP = THREE.MathUtils.degToRad(50);
/** Fin de la caída de la púa (t de la apertura). */
export const TONGUE_T = 0.35 * SLIDE.t0;
export const tongueSwing = (t: number): number => -TONGUE_DROP * THREE.MathUtils.smoothstep(t, 0, TONGUE_T);
const _sw = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
/** Arco de la barra en la correa de las 12 (dentro de su extremo redondeado). */
const S_BAR = STRAP_LEN.hebilla12 - BAR_BACK;
let barK: THREE.Matrix4 | null = null;
/** La hebilla se construye en el marco de L_BOTTOM (correa cerrada) pero va
 *  PRENDIDA a la barra: de su marco en S_BAR al de L_BOTTOM, con la correa
 *  cerrada. (Colocada en L_BOTTOM, con la correa abierta la barra se salía
 *  del extremo: en la piel, más fina, asomaba entera por el forro.) */
function barOffset(): THREE.Matrix4 {
  const { base } = framesClosed();
  return (barK ??= frameMatrix(base, S_BAR).invert().multiply(frameMatrix(base, L_BOTTOM)));
}
/** Marco de la hebilla o de la púa: el de la barra en la pista de las 12,
 *  girado `a` sobre su eje (`pivot`, en el marco de L_BOTTOM). */
export function swungMatrix(fr: Frames, pivot: THREE.Vector3, a: number, out: THREE.Matrix4): THREE.Matrix4 {
  frameMatrix(fr, S_BAR, 0, out).multiply(barOffset());
  if (a === 0) return out;
  const [t0, r, t1] = _sw;
  t0.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(r.makeRotationX(a)).multiply(t1.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  return out.multiply(t0);
}

export function buckleGeometries(kind: BandKind): Buckle {
  const cola = colaSurface(kind);
  const strapW = strapWidth(kind, L_BOTTOM);
  const W = (strapW + BUCKLE.shoulders) / 2;
  const F = (strapW + BUCKLE.feet) / 2;
  // La barra, dentro del extremo redondeado de la correa de las 12 (asoma
  // solo en la ranura de la púa).
  const yBar = STRAP_LEN.hebilla12 - L_BOTTOM - BAR_BACK;
  const yF = yBar - 1.2;
  const yA = yF + BUCKLE.length;
  const yS = yA - BUCKLE.apex;
  // El interior de la U va pegado a la correa (0.2 por lado).
  const xi = Math.max(strapW / 2 + 0.2, F - BUCKLE.foot);
  const yi = yS - 2.1;
  const zBar = cola.base(yBar);

  // — Perfil: el fondo del marco. Bajo la cabeza, la recta que libra la cola;
  //   los brazos bajan desde ahí hasta la barra.
  const air = 0.14;
  const z0 = cola.top(yi + 0.9) + air;
  const z1 = cola.top(yA) + air;
  // El metal no sigue toda la caída de la correa: la cabeza queda más plana y
  // el vértice, un milímetro al aire (como en la foto 1).
  const m1 = Math.max((z1 - z0) / (yA - yi - 0.9), -0.16);
  const zl = (y: number) => z0 + m1 * (y - yi - 0.9);
  const zFoot = zBar - BUCKLE.hFoot / 2;
  // El pie, plano alrededor de la barra (la abraza entera: antes subía con
  // pendiente 0.42 desde el eje y la barra le asomaba arriba y abajo).
  const yB1 = yBar + 0.85;
  const zBot = (y: number) => {
    if (y >= yi) return zl(y);
    // Hermite del pie (plano) al arranque de la recta.
    const d = yi - yB1;
    const t = (y - yB1) / d;
    if (t < 0) return zFoot;
    const m0 = 0.12 * d;
    const mE = m1 * d;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * zFoot + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * zl(yi) + (t3 - t2) * mE;
  };
  const tall = (y: number) => mix(BUCKLE.hFoot, BUCKLE.hHead, ease(yF, yS, y));

  // — Estaciones del lado derecho (del pie al vértice): por fuera y por dentro.
  type Sta = { o: [number, number]; i: [number, number]; fw: number; fh: number; bi: number };
  const st: Sta[] = [];
  const armAt = (y: number): [number, number] => [mix(F, W, (y - yF) / (yS - yF)), y];
  const roofAt = (x: number): [number, number] => [x, yA - (BUCKLE.apex * x) / W];
  const armFacet = { fw: 0.75, fh: 0.5, bi: 0.5 };
  const roofFacet = { fw: BUCKLE.facet[0], fh: BUCKLE.facet[1], bi: 0.42 };
  // Pie redondeado.
  for (const a of [0, 0.35, 0.7, 1]) {
    const k = Math.sqrt(1 - (1 - a) ** 2);
    const y = yF + 0.75 * a;
    const c = (xi + F) / 2;
    const hw = ((F - xi) / 2) * (0.35 + 0.65 * k);
    st.push({ o: [c + hw, y], i: [c - hw, y], fw: 0.3 * (0.3 + 0.7 * k), fh: 0.25, bi: 0.25 });
  }
  // Brazo recto.
  for (let k = 1; k <= 12; k++) {
    const t = k / 12;
    const yO = mix(yF + 0.75, yS - 0.45, t);
    const yI = mix(yF + 0.75, yi - 0.9, t);
    st.push({ o: armAt(yO), i: [xi, yI], fw: mix(0.4, armFacet.fw, t), fh: mix(0.28, armFacet.fh, t), bi: mix(0.28, armFacet.bi, t) });
  }
  // Hombro (r 0.6 por fuera, 0.9 por dentro): curva de Bézier entre las dos rectas.
  const bez = (a: [number, number], c: [number, number], b: [number, number], t: number): [number, number] => [
    (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0],
    (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1],
  ];
  const archTop = yA - BUCKLE.head;
  const arch = (x: number): [number, number] => [x, mix(yi, archTop, Math.sqrt(Math.max(0, 1 - (x / (xi * 1.02)) ** 2)) * 0.45 + (1 - x / xi) * 0.55)];
  const oA = armAt(yS - 0.45);
  const oB = roofAt(W - 0.55);
  const iA: [number, number] = [xi, yi - 0.9];
  const iB = arch(xi - 1.0);
  // (16 estaciones: con 10 un cuadro del hombro quedaba torcido y salía como
  // una rendija oscura en la cabeza; con 5 se veían los tramos.)
  for (let k = 1; k <= 16; k++) {
    const t = k / 16;
    st.push({
      o: bez(oA, [W, yS], oB, t),
      i: bez(iA, [xi, iB[1] - 0.15], iB, t),
      fw: mix(armFacet.fw, roofFacet.fw, t),
      fh: mix(armFacet.fh, roofFacet.fh, t),
      bi: mix(armFacet.bi, roofFacet.bi, t),
    });
  }
  // Agua del tejado, hasta el vértice.
  for (let k = 1; k <= 16; k++) {
    const t = k / 16;
    const x = (W - 0.55) * (1 - t);
    st.push({ o: k === 16 ? [0, yA - 0.1] : roofAt(x), i: arch((xi - 1.0) * (1 - t)), ...roofFacet });
  }

  // — Sección (de dentro abajo, en redondo): en (d, h) = (de dentro a fuera,
  //   desde el fondo), con las aristas en FILETE (r 0.15–0.2, 3 tramos) y la
  //   cara de arriba con 0.12 de corona y la de fuera algo abombada: con
  //   caras planas y aristas vivas el metal pulido reflejaba un gris liso, como
  //   plástico (revisión de realismo, foto 7: brillos y sombras que corren).
  const CORONA = 0.12;
  const fillet = (poly: [number, number][], rad: readonly number[], seg = 3): [number, number][] => {
    const out: [number, number][] = [];
    const n = poly.length;
    for (let k = 0; k < n; k++) {
      const P = poly[k];
      const A = poly[(k - 1 + n) % n];
      const B = poly[(k + 1) % n];
      const la = Math.hypot(A[0] - P[0], A[1] - P[1]);
      const lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
      if (rad[k] <= 0) {
        out.push(P);
        continue;
      }
      const ua = [(A[0] - P[0]) / la, (A[1] - P[1]) / la];
      const ub = [(B[0] - P[0]) / lb, (B[1] - P[1]) / lb];
      const ang = Math.acos(clamp(ua[0] * ub[0] + ua[1] * ub[1], -1, 1));
      const t = Math.min(rad[k] / Math.tan(ang / 2), 0.45 * la, 0.45 * lb);
      const p0 = [P[0] + ua[0] * t, P[1] + ua[1] * t];
      const p1 = [P[0] + ub[0] * t, P[1] + ub[1] * t];
      for (let i = 0; i <= seg; i++) {
        const q = i / seg;
        out.push([
          (1 - q) ** 2 * p0[0] + 2 * q * (1 - q) * P[0] + q * q * p1[0],
          (1 - q) ** 2 * p0[1] + 2 * q * (1 - q) * P[1] + q * q * p1[1],
        ]);
      }
    }
    return out;
  };
  const section = (s: Sta, sx: 1 | -1): [number, number, number][] => {
    const dx = s.o[0] - s.i[0];
    const dy = s.o[1] - s.i[1];
    const w = Math.hypot(dx, dy);
    const yMid = s.i[1] + dy / 2;
    const T = tall(yMid);
    const fw = Math.min(s.fw, w * 0.45);
    const fh = Math.min(s.fh, T * 0.5);
    const bi = Math.min(s.bi, w * 0.3);
    // Contorno antihorario: fondo, canto de fuera (abombado), faceta, cara de
    // arriba (con corona), bisel de dentro y pared de dentro.
    const poly: [number, number][] = [[0, 0], [w, 0]];
    for (const q of [1 / 3, 2 / 3]) poly.push([w + 0.05 * Math.sin(Math.PI * q), (T - fh) * q]);
    poly.push([w, T - fh], [w - fw, T]);
    const topL = w - fw - bi;
    for (const q of [0.25, 0.5, 0.75]) poly.push([w - fw - topL * q, T + CORONA * 4 * q * (1 - q)]);
    poly.push([bi, T], [0, T - bi]);
    const R = [0.15, 0.2, 0, 0, 0.18, 0.15, 0, 0, 0, 0.15, 0.12];
    return fillet(poly, R).map(([d, h]) => {
      const k = d / w;
      const x = s.i[0] + dx * k;
      const y = s.i[1] + dy * k;
      return [sx * x, y, zBot(y) + (h * tall(y)) / T];
    });
  };
  const tris: number[] = [];
  for (const sx of [1, -1] as const) {
    const rings = st.map((s) => section(s, sx));
    const M = rings[0].length;
    const tri = (a: number[], b: number[], c: number[]) => (sx < 0 ? tris.push(...a, ...b, ...c) : tris.push(...a, ...c, ...b));
    for (let r = 0; r + 1 < rings.length; r++) {
      for (let k = 0; k < M; k++) {
        const k1 = (k + 1) % M;
        tri(rings[r][k], rings[r][k1], rings[r + 1][k1]);
        tri(rings[r][k], rings[r + 1][k1], rings[r + 1][k]);
      }
    }
    // La tapa del pie.
    for (let k = 1; k + 1 < M; k++) tri(rings[0][0], rings[0][k + 1], rings[0][k]);
  }
  // La barra acaba 0.4 mm dentro de cada pie (antes llegaba a 0.6 del canto
  // de fuera y lo atravesaba).
  const xBar = xi + 0.4;
  const bar = rodX(
    [
      [-xBar, 0],
      [-xBar, BUCKLE.bar / 2],
      [xBar, BUCKLE.bar / 2],
      [xBar, 0],
    ],
    yBar,
    zBar,
    20,
  );
  // Normales lisas en los filetes (tramos de ≤ 30°); el vértice del tejado
  // (35°) y el fondo quedan vivos.
  const frame = joinSolids([finishSolid(tris, THREE.MathUtils.degToRad(32)), bar]);

  // — La púa: un PASADOR redondo que abraza la barra, pasa por la ranura de
  //   la correa de las 12, entra por el agujero de la cola, sube con una
  //   joroba suave y descansa en la cabeza, afinándose de Ø1.4 a Ø0.9 (foto 7:
  //   un alambre pulido; antes, un bloque facetado) ——————————————————————————
  const yh = cola.yOf(holeNear(kind, cola, yBar + 5));
  const zs = cola.top(yh);
  const th = BUCKLE.tongue[1];
  const yHead = archTop;
  const yTip = yHead + BUCKLE.over;
  const headTop = (y: number) => zBot(y) + tall(y);
  const lie = (y: number) => headTop(y) + 0.03;
  // Radios (ancho, alto) a lo largo: Ø1.4 hasta el agujero, a Ø0.9 en la punta.
  const R0 = 0.7;
  const R1 = 0.45;
  const FL = 0.78; // alto / ancho (algo aplastado, como el alambre de la foto 7)
  const ctl: [number, number][] = [
    [yBar, zBar],
    [mix(yBar, yh - 0.6, 0.5), mix(zBar, zs - 1.75, 0.55)],
    [yh - 0.6, zs - 1.75],
    [yh + 0.1, zs - 0.45],
    [yh + 1.1, Math.max(zs + 0.75, lie(yHead) + th * 0.45)],
    [yHead - 0.9, lie(yHead - 0.9) + R0 * FL * 0.92],
    [yHead + 0.35, lie(yHead + 0.35) + mix(R0, R1, 0.6) * FL],
    [yTip - 0.35, lie(yTip - 0.35) + R1 * FL],
  ];
  // Catmull-Rom (los extremos, repetidos) muestreada fina.
  const cr = (p0: number[], p1: number[], p2: number[], p3: number[], t: number) =>
    [0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t)) as [number, number];
  const line: [number, number][] = [];
  for (let k = 0; k + 1 < ctl.length; k++) {
    const p0 = ctl[Math.max(0, k - 1)];
    const p3 = ctl[Math.min(ctl.length - 1, k + 2)];
    for (let i = 0; i < 8; i++) line.push(cr(p0, ctl[k], ctl[k + 1], p3, i / 8));
  }
  line.push(ctl[ctl.length - 1]);
  const acc = [0];
  for (let k = 1; k < line.length; k++) acc.push(acc[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
  const iHole = line.findIndex((q) => q[0] >= yh);
  const sHole = acc[iHole >= 0 ? iHole : 0];
  const L = acc[acc.length - 1];
  const radius = (a: number) => (a <= sHole ? R0 : mix(R0, R1, ease(sHole, L, a)));
  const SIDES = 12;
  const tube: number[] = [];
  const rings: [number, number, number][][] = [];
  const tanAt = (k: number) => {
    const p = line[Math.max(0, k - 1)];
    const q = line[Math.min(line.length - 1, k + 1)];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  };
  const ring = (c: [number, number], t: number[], r: number): [number, number, number][] => {
    const out: [number, number, number][] = [];
    // N = (−t_z, t_y) en (y, z): hacia arriba de la púa.
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2;
      const u = r * Math.cos(a);
      const n = r * FL * Math.sin(a);
      out.push([u, c[0] - n * t[1], c[1] + n * t[0]]);
    }
    return out;
  };
  line.forEach((c, k) => rings.push(ring(c, tanAt(k), radius(acc[k]))));
  // Punta en cúpula: anillos que se cierran avanzando.
  {
    const k = line.length - 1;
    const t = tanAt(k);
    for (let q = 1; q <= 3; q++) {
      const a = (q / 3) * (Math.PI / 2) * 0.92;
      const c: [number, number] = [line[k][0] + t[0] * R1 * Math.sin(a), line[k][1] + t[1] * R1 * Math.sin(a)];
      rings.push(ring(c, t, R1 * Math.cos(a)));
    }
  }
  const T3 = (a: number[], b: number[], c: number[]) => tube.push(...a, ...c, ...b);
  for (let r = 0; r + 1 < rings.length; r++)
    for (let j = 0; j < SIDES; j++) {
      const j1 = (j + 1) % SIDES;
      T3(rings[r][j], rings[r][j1], rings[r + 1][j1]);
      T3(rings[r][j], rings[r + 1][j1], rings[r + 1][j]);
    }
  // Tapas: la de la punta y la del arranque (dentro del ojo).
  const last = rings[rings.length - 1];
  for (let j = 1; j + 1 < SIDES; j++) T3(last[0], last[j], last[j + 1]);
  for (let j = 1; j + 1 < SIDES; j++) T3(rings[0][0], rings[0][j + 1], rings[0][j]);
  const hook = finishSolid(tube, THREE.MathUtils.degToRad(40));
  // El ojo que abraza la barra: un anillo redondo del ancho del pasador.
  const eye = rodX(
    [
      [-R0, 0],
      [-R0, 0.82],
      [-R0 + 0.12, 0.95],
      [R0 - 0.12, 0.95],
      [R0, 0.82],
      [R0, 0],
    ],
    yBar,
    zBar,
    20,
  );
  return { frame, tongue: joinSolids([hook, eye]), pivot: new THREE.Vector3(0, yBar, zBar) };
}

// ===========================================================================
// El desplegable de puente (foto 10)
// ===========================================================================
/** Medidas del puente (mm). */
export const BRIDGE = { gap: 0.25, arm: 2.75, panel: [15.2, 6.8], step: 0.35, rod: 1.05, button: [1.3, 1.8], across: 30, along: 18 } as const;

export interface Deployant {
  /** Marco, panel, pasador, pulsadores y la lengüeta (todo pulido). */
  bridge: THREE.BufferGeometry;
  /** Las hojas por dentro de la muñeca (espacio de la correa de las 12). */
  blades: THREE.BufferGeometry;
  /** Arco de la de las 6 por el que la cola lleva el marco al abrir. */
  s6: number;
}

export function deployantGeometries(kind: BandKind): Deployant {
  const cola = colaSurface(kind);
  const half = strapWidth(kind, L_BOTTOM - 4) / 2;
  const inX = half + BRIDGE.gap;
  const outX = inX + BRIDGE.arm;
  const pw = BRIDGE.panel[0] / 2;
  // El pasador, justo tras el final de la correa de las 12.
  // (La piel acaba en su vuelta alrededor de la barra, que sale 0.95 más allá
  // del extremo de la banda: el pasador y sus nudillos, detrás de ella.)
  const vuelta = kind === "piel" ? 0.95 : 0;
  const yR = STRAP_LEN.hebilla12 - L_BOTTOM + BRIDGE.rod + 0.2 + vuelta;
  const zR = cola.base(yR);
  const y0 = 1.6;
  const y1 = y0 + BRIDGE.panel[1];
  const yc = (y0 + y1) / 2;
  // Por debajo: la recta que libra la cola de y0 a y1.
  const z0 = cola.top(y0) + 0.16;
  const z1 = cola.top(y1) + 0.16;
  const under = (y: number) => z0 + ((z1 - z0) * (y - y0)) / (y1 - y0);
  // Por encima: combado a lo ancho (R 30) y a lo largo (R 18).
  const sag = (d: number, R: number) => (d * d) / (2 * R);
  const over = (x: number, y: number) => under(y) + 1.85 + sag(y1 - yc, BRIDGE.along) - sag(y - yc, BRIDGE.along) - sag(x, BRIDGE.across);

  // — El panel central —————————————————————————————————————————————————————
  // (Normales lisas hasta 50°: cada chaflán de 45° queda como un canto
  // redondeado que coge la luz; con aristas vivas, de lado el oro rosa eran
  // planos rosas sin reflejo: revisión de realismo.)
  const LISO = THREE.MathUtils.degToRad(50);
  const b = 0.3;
  const px = [-pw, -pw + b, -5, -2.5, 0, 2.5, 5, pw - b, pw];
  const py = [y0, y0 + b, y0 + 1.3, y0 + 2.4, yc, y1 - 2.4, y1 - 1.3, y1 - b, y1];
  const panel = gridSolid({
    xs: px,
    ys: py,
    at: (x0, yy, i, j) => {
      // El canto de fuera, algo combado; las esquinas, matadas.
      const u = x0 / pw;
      const y = yy + (yy > yc ? (-0.45 * u * u * (yy - yc)) / (y1 - yc) : (0.2 * u * u * (yc - yy)) / (yc - y0));
      const corner = (j === 0 || j === py.length - 1) && (i === 0 || i === px.length - 1);
      const x = corner ? x0 * 0.97 : x0;
      const edge = i === 0 || j === 0 || i === px.length - 1 || j === py.length - 1;
      return { x, y, top: over(x, y) - (edge ? b : 0), bot: under(y) + 0.55 * Math.max(0, 1 - u * u) };
    },
  }, LISO)[0];

  // — Un hombro con su brazo (el otro, en espejo) ———————————————————————————
  const yo1 = y1 - 0.75;
  const lug = 1.5;
  const yEnd = yR - lug;
  const ax = [pw - 0.35, inX - 0.12, inX, inX + 0.4, outX - 0.45, outX];
  const ay = [yEnd, yEnd + 0.12, yEnd + 0.4, yEnd + 0.85, yR, yR + 1.6, -2.6, -1, y0 - 1.2, y0 - 0.3, y0, y0 + 0.7, yc - 0.6, yc + 1, yo1 - 0.35, yo1];
  const yShoulder = y0 - 0.3;
  // Cara de arriba: del escalón del puente baja hasta el ojo del pasador.
  const crestAt = (x: number, y: number) => over(x, Math.max(y, y0)) - BRIDGE.step;
  const lugTop = (y: number) => zR + Math.sqrt(Math.max(0.02, lug * lug - Math.min(0, y - yR) ** 2));
  const lugBot = (y: number) => zR - Math.sqrt(Math.max(0.02, lug * lug - Math.min(0, y - yR) ** 2));
  const topAt = (x: number, y: number) => {
    const k = ease(yR - 0.2, yShoulder, y);
    return mix(lugTop(Math.min(y, yR)), crestAt(x, y), k);
  };
  const botAt = (y: number) => mix(lugBot(Math.min(y, yR)), crestAt(outX, yc) - 1.8, ease(yR, yo1, y) * 0.9 + 0.1 * clamp((y - yR) / (yo1 - yR), 0, 1));
  const arm = (sx: 1 | -1) =>
    gridSolid({
      xs: sx > 0 ? ax : ax.map((x) => -x).reverse(),
      ys: ay,
      solid: (i, j) => {
        const k = sx > 0 ? i : ax.length - 2 - i;
        // Entre el panel y el brazo solo hay metal en el hombro.
        return k >= 2 || ay[j] >= yShoulder - 1e-6;
      },
      at: (x0, yy, i, j) => {
        const k = sx > 0 ? i : ax.length - 1 - i;
        const x = Math.abs(x0);
        // El canto de fuera del hombro sube hacia el brazo.
        const cut = ((x - pw) / (outX - pw)) * 1.5;
        const y = yy > yc ? yy - (clamp(cut, 0, 2) * (yy - yc)) / (yo1 - yc) : yy;
        let drop = 0;
        if (k === ax.length - 1) drop = 0.45;
        if (j === ay.length - 1) drop = Math.max(drop, 0.35);
        // Canto vivo del brazo hacia la correa (y del hombro hacia el hueco).
        if (k === 2 && yy < yShoulder) drop = Math.max(drop, 0.3);
        if (yy === yShoulder && k <= 2) drop = Math.max(drop, 0.25);
        return { x: sx * x, y, top: topAt(x, y) - drop, bot: k <= 1 ? Math.min(under(y), topAt(x, y) - 0.25) : botAt(y) + (j === ay.length - 1 ? 0.4 : 0) };
      },
    }, LISO)[0];

  // — Pasador y pulsadores ——————————————————————————————————————————————————
  const [br, bl] = BRIDGE.button;
  const e = outX + bl;
  const rod = rodX(
    [
      [-e, 0],
      [-e, br - 0.2],
      [-e + 0.2, br],
      [-outX + 0.1, br],
      [-outX + 0.1, BRIDGE.rod],
      [outX - 0.1, BRIDGE.rod],
      [outX - 0.1, br],
      [e - 0.2, br],
      [e, br - 0.2],
      [e, 0],
    ],
    yR,
    zR,
    28,
  );
  // — La lengüeta: del pasador al agujero más cercano de la cola ————————————
  const yh = cola.yOf(holeNear(kind, cola, yR + 3));
  const zh = cola.top(yh) + 0.04;
  // Redondo de verdad (32 lados) con cabeza en cúpula: con 16 lados y cono
  // truncado parecía una piedra engastada. Nace en lo alto de la palanca (antes
  // la atravesaba y le mellaba el canto).
  const stud: [number, number][] = [
    [zR + 0.62, 0],
    [zR + 0.62, 0.85],
  ];
  for (let k = 0; k <= 6; k++) {
    const a = (Math.PI / 2) * (k / 6);
    stud.push([zh - 0.42 + 0.42 * Math.sin(a), Math.max(0, 0.85 * Math.cos(a))]);
  }
  const pin = rodX(stud, 0, 0, 32);
  // De x a z (media vuelta de la barra) y a su sitio.
  pin.rotateY(-Math.PI / 2);
  pin.translate(0, yh, 0);
  // Su palanca, del pasador a la lengüeta, por debajo de la cola.
  const lever = gridSolid({
    xs: [-1.6, -1.4, 1.4, 1.6],
    ys: [Math.min(yR, yh) - 0.6, Math.max(yR, yh) + 0.95],
    at: (x, y, i) => ({ x, y, top: zR + 0.7 - (i === 0 || i === 3 ? 0.2 : 0), bot: zR - 0.5 }),
  })[0];
  const bridge = joinSolids([panel, arm(1), arm(-1), rod, pin, lever]);

  // — Las hojas: por dentro de la muñeca, la de la ranura entre las dos de
  //   fuera (foto 10: encajan una en otra al plegarse) ————————————————————————
  const vTop = -strapThick(kind, L_BOTTOM) / 2 - 0.08;
  // Piel: las hojas nacen bajo la nariz de la vuelta de la correa, pegadas a
  // ella (antes entraban en un taco con muesca; debajo del forro va ahora la
  // solapa del pliegue).
  const A = kind === "piel" ? STRAP_LEN.hebilla12 - BAR_BACK + 1.55 : L_BOTTOM - 12;
  const B = L_BOTTOM + 14;
  const blades = bladeGeometry([
    { s0: A, s1: B - 1.6, u0: 4.3, u1: 7.25, v0: vTop - 1.2, v1: vTop },
    { s0: A, s1: B - 1.6, u0: -7.25, u1: -4.3, v0: vTop - 1.2, v1: vTop },
    { s0: A + 1, s1: B, u0: 1.65, u1: 4.05, v0: vTop - 1.2, v1: vTop },
    { s0: A + 1, s1: B, u0: -4.05, u1: -1.65, v0: vTop - 1.2, v1: vTop },
    { s0: A + 1, s1: A + 6, u0: -1.8, u1: 1.8, v0: vTop - 1.1, v1: vTop - 0.1 },
    { s0: B - 4.5, s1: B, u0: -1.8, u1: 1.8, v0: vTop - 1.1, v1: vTop - 0.1 },
    // La hoja de abajo (la otra mitad plegada), con su ranura de 3.3.
    { s0: A + 1.2, s1: B - 1.2, u0: 1.65, u1: 4.4, v0: vTop - 2.3, v1: vTop - 1.2 },
    { s0: A + 1.2, s1: B - 1.2, u0: -4.4, u1: -1.65, v0: vTop - 2.3, v1: vTop - 1.2 },
    { s0: A + 1.2, s1: A + 7.5, u0: -1.8, u1: 1.8, v0: vTop - 2.2, v1: vTop - 1.25 },
    { s0: B - 8, s1: B - 1.2, u0: -1.8, u1: 1.8, v0: vTop - 2.2, v1: vTop - 1.25 },
    // Los dos nudillos que suben al pasador.
    { s0: yR + L_BOTTOM - 1.0, s1: yR + L_BOTTOM + 1.0, u0: 4.3, u1: 7.25, v0: vTop - 0.3, v1: 1.15 },
    { s0: yR + L_BOTTOM - 1.0, s1: yR + L_BOTTOM + 1.0, u0: -7.25, u1: -4.3, v0: vTop - 0.3, v1: 1.15 },
  ], [{ s: B - 0.9, v: vTop - 1.2, r: 1.15, u: 7.25 }]);
  return { bridge, blades, s6: L_BOTTOM - 1 };
}

/** Cómo va el marco del puente cuando la cola lo lleva consigo (en la pista
 *  "cola" de las 6): la matriz de la pista, pasada al lado de las 12, por el
 *  desfase con que está cerrado. */
export function bridgeOffset(s6: number): THREE.Matrix4 {
  const { base, cola } = framesClosed();
  return mirrored(frameMatrix(cola, s6)).invert().multiply(frameMatrix(base, L_BOTTOM));
}

const MIRROR = new THREE.Matrix4().makeScale(1, -1, 1);

/** Una matriz del lado de las 6 vista desde el de las 12 (sin espejar la pieza). */
export function mirrored(m: THREE.Matrix4): THREE.Matrix4 {
  return m.premultiply(MIRROR).multiply(MIRROR);
}

// ===========================================================================
// El plegable del brazalete
// ===========================================================================
/** Debajo de la barra lisa: dos medias lunas pulidas (pulsadores) que asoman
 *  por los flancos, con su taco, en el marco de la barra. Pulsadores de
 *  verdad: cuerda de 6 y 1.6 de saliente, abombados 0.35 por las dos caras y
 *  con el canto redondeado (antes, discos planos de 8 mm, como monedas
 *  pegadas: revisión de realismo). */
export function foldoverPushers(): THREE.BufferGeometry {
  const w = braceletWidth(L_BOTTOM) / 2;
  const R = 3.0;
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [1, -1] as const) {
    const N = 22;
    const bulge = 1.6;
    const xOut = (t: number) => {
      // Arco de círculo por (±R, 0) y (0, bulge).
      const rad = (R * R + bulge * bulge) / (2 * bulge);
      return Math.sqrt(Math.max(0, rad * rad - t * t)) - (rad - bulge);
    };
    const ys = Array.from({ length: N + 1 }, (_, k) => -R + (2 * R * k) / N);
    const zt = -1.4;
    const zb = -2.7;
    const dome = 0.35;
    // Columnas: dentro del flanco (0, 1), la cara abombada (2…5) y el canto
    // redondeado (6, 7).
    const F = [0.25, 0.5, 0.75, 1];
    const xs = [0, 1, 2, 3, 4, 5, 6, 7];
    parts.push(
      gridSolid(
        {
          xs: sx > 0 ? xs : xs.map((x) => -x).reverse(),
          ys,
          at: (_x0, y, i) => {
            const k = sx > 0 ? i : 7 - i;
            const out = w - 0.55 + xOut(y) + 0.55 * ease(R, R - 0.6, Math.abs(y));
            const a = w - 0.9;
            const b = Math.max(w - 0.85, out - 0.3);
            const e = (1 - (y / R) ** 2) ** 0.5;
            let x: number;
            let d = 0;
            let rim = 0;
            if (k === 0) x = w - 1.6;
            else if (k <= 5) {
              const f = k === 1 ? 0 : F[k - 2];
              x = mix(a, b, f);
              d = dome * Math.sin(Math.PI * (0.5 + 0.5 * f)) * e;
            } else if (k === 6) {
              x = Math.max(w - 0.82, out - 0.1);
              rim = 0.12;
            } else {
              x = Math.max(w - 0.8, out);
              rim = 0.3;
            }
            return { x: sx * x, y, top: zt + d - rim, bot: zb - d + rim };
          },
        },
        THREE.MathUtils.degToRad(40),
      )[0],
    );
    // El taco que la lleva, por dentro del flanco.
    parts.push(
      gridSolid({
        xs: [sx > 0 ? 5.75 : -(w - 0.9), sx > 0 ? w - 0.9 : -5.75],
        ys: [-2.6, -2.4, 2.4, 2.6],
        at: (x, y, _i, j) => ({ x, y, top: -1.3, bot: -2.6 + (j === 0 || j === 3 ? 0.2 : 0) }),
      })[0],
    );
  }
  return joinSolids(parts);
}

/** Las dos hojas del plegable, por dentro (en la mitad de las 6): 11 × 28. */
export function foldoverBlades(): THREE.BufferGeometry {
  const A = L_BOTTOM - 14;
  const B = L_BOTTOM + 14;
  return bladeGeometry([
    { s0: A, s1: B, u0: -5.5, u1: 5.5, v0: -2.45, v1: -1.48 },
    { s0: A + 0.9, s1: B - 4, u0: 1.65, u1: 4.6, v0: -3.4, v1: -2.43 },
    { s0: A + 0.9, s1: B - 4, u0: -4.6, u1: -1.65, v0: -3.4, v1: -2.43 },
    { s0: A + 0.9, s1: A + 6.5, u0: -1.8, u1: 1.8, v0: -3.3, v1: -2.43 },
    { s0: B - 10.5, s1: B - 4, u0: -1.8, u1: 1.8, v0: -3.3, v1: -2.43 },
  ], [{ s: A + 0.5, v: -2.45, r: 0.95, u: 5.5 }]);
}

/** La barra del plegable sobre su cuerda; al abrir se voltea hacia el forro
 *  por su bisagra (la junta con la última placa, por dentro). */
export const BAR_HINGE = new THREE.Vector3(0, -BAR_HALF, -2.75);

// ===========================================================================
// Hojas curvas
// ===========================================================================
interface BladePart {
  s0: number;
  s1: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** Láminas con bisel que siguen la muñeca, en el espacio de la correa, y sus
 *  bisagras (un tubo a lo ancho: centro s, v; radio r; media anchura u). */
function bladeGeometry(parts: readonly BladePart[], hinges: readonly { s: number; v: number; r: number; u: number }[] = []): THREE.BufferGeometry {
  const solids = parts.map(({ s0, s1, u0, u1, v0, v1 }) => {
    const b = 0.18;
    const n = Math.max(2, Math.ceil((s1 - s0) / 1.2));
    const ys = [s0, s0 + b];
    for (let k = 1; k < n; k++) ys.push(s0 + ((s1 - s0) * k) / n);
    ys.push(s1 - b, s1);
    const xs = [u0, u0 + b, u1 - b, u1];
    return gridSolid({
      xs,
      ys,
      at: (x, y, i, j) => {
        const e = i === 0 || i === 3 || j === 0 || j === ys.length - 1 ? b : 0;
        return { x, y, top: v1 - e, bot: v0 + e };
      },
    })[0];
  });
  for (const { s, v, r, u } of hinges) {
    solids.push(
      rodX(
        [
          [-u, 0],
          [-u, r],
          [u, r],
          [u, 0],
        ],
        s,
        v,
        18,
      ),
    );
  }
  return toStrapSpace(joinSolids(solids));
}
