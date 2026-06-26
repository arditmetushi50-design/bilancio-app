export interface BeamGeometry {
  L: number;      // span (m)
  b: number;      // width (mm)
  h: number;      // height (mm)
  cover: number;  // concrete cover (mm)
}

export interface BeamMaterials {
  concreteClass: string;
  steelGrade: string;
}

export interface BeamLoads {
  g: number;  // permanent distributed (kN/m)
  q: number;  // variable distributed (kN/m)
  P: number;  // point load at midspan (kN)
}

export interface BeamReinforcement {
  nBotBars: number;
  dBotBar: number;
  nTopBars: number;
  dTopBar: number;
  dStirrup: number;
  sStirrup: number;
}

export interface BeamResults {
  MEd: number;
  VEd: number;
  MRd: number;
  VRd: number;
  wk: number;
  delta: number;
  utilizationM: number;
  utilizationV: number;
  neutralAxis: number;
  As1: number;
  As2: number;
  Asw: number;
  d: number;
  Mcr: number;
  sigma_s: number;
  xSLS: number;
  MsLS: number;
}

const concreteProps: Record<string, { fck: number; fctm: number; Ecm: number }> = {
  'C16/20': { fck: 16, fctm: 1.9, Ecm: 29000 },
  'C20/25': { fck: 20, fctm: 2.2, Ecm: 30000 },
  'C25/30': { fck: 25, fctm: 2.6, Ecm: 31000 },
  'C30/37': { fck: 30, fctm: 2.9, Ecm: 33000 },
  'C35/45': { fck: 35, fctm: 3.2, Ecm: 34000 },
  'C40/50': { fck: 40, fctm: 3.5, Ecm: 35000 },
};

const steelProps: Record<string, { fyk: number; Es: number }> = {
  'B450C': { fyk: 450, Es: 200000 },
  'B500B': { fyk: 500, Es: 200000 },
};

export function getConcreteProps(cls: string) {
  return concreteProps[cls] ?? concreteProps['C25/30'];
}

export function circleArea(d: number) {
  return Math.PI * (d / 2) ** 2;
}

export function getAs(n: number, d: number) {
  return n * circleArea(d);
}

export function calculateBeam(
  geom: BeamGeometry,
  mats: BeamMaterials,
  loads: BeamLoads,
  reinf: BeamReinforcement
): BeamResults {
  const { L, b, h, cover } = geom;
  const { g, q, P } = loads;
  const { nBotBars, dBotBar, nTopBars, dTopBar, dStirrup, sStirrup } = reinf;

  const cProps = getConcreteProps(mats.concreteClass);
  const sProps = steelProps[mats.steelGrade] ?? steelProps['B450C'];

  const fck = cProps.fck;
  const fctm = cProps.fctm;
  const Ecm = cProps.Ecm;
  const fcd = fck / 1.5;
  const fyd = sProps.fyk / 1.15;
  const Es = sProps.Es;

  const d = h - cover - dStirrup - dBotBar / 2;
  const d2 = cover + dStirrup + dTopBar / 2;

  const As1 = getAs(nBotBars, dBotBar);
  const As2 = getAs(nTopBars, dTopBar);
  const Asw = getAs(2, dStirrup); // two legs per stirrup

  // ULS design loads
  const Fd = 1.35 * g + 1.5 * q;
  const Fp = 1.35 * P;
  const MEd = (Fd * L ** 2) / 8 + (Fp * L) / 4;
  const VEd = (Fd * L) / 2 + Fp / 2;

  // Moment capacity (EC2 rectangular stress block)
  const lambda = 0.8;
  const eta = 1.0;
  let x = (As1 * fyd - As2 * fyd) / (eta * fcd * b * lambda);
  x = Math.max(x, 0);
  x = Math.min(x, 0.45 * d);
  const MRd = (As1 * fyd * (d - lambda * x / 2) - As2 * fyd * (lambda * x / 2 - d2)) / 1e6;

  // Shear capacity
  const rho1 = Math.min(As1 / (b * d), 0.02);
  const k = Math.min(1 + Math.sqrt(200 / d), 2.0);
  const VRdc = (0.18 / 1.5) * k * (100 * rho1 * fck) ** (1 / 3) * b * d;
  const z = 0.9 * d;
  const theta = 35 * (Math.PI / 180);
  const VRds = (Asw / sStirrup) * z * fyd * (1 / Math.tan(theta));
  const VRd = Math.max(VRdc, VRds) / 1000;

  // SLS
  const MsLS = (g + q) * L ** 2 / 8 + P * L / 4;
  const alpha_e = Es / Ecm;
  const A = b / 2;
  const B = alpha_e * As1;
  const C = -alpha_e * As1 * d;
  const xSLS = (-B + Math.sqrt(B ** 2 - 4 * A * C)) / (2 * A);
  const Icr = b * xSLS ** 3 / 3 + alpha_e * As1 * (d - xSLS) ** 2;
  const sigma_s = alpha_e * MsLS * 1e6 * (d - xSLS) / Icr;

  // Crack width (EC2 7.3.4)
  const kt = 0.4;
  const rho_eff = Math.min(As1 / (b * Math.min(2.5 * (h - d), h / 2)), 0.04);
  const eps_diff = Math.max(
    (sigma_s - kt * (fctm / rho_eff) * (1 + alpha_e * rho_eff)) / Es,
    0.6 * sigma_s / Es
  );
  const c_nom = cover;
  const sr_max = 3.4 * c_nom + 0.425 * (0.8 * dBotBar) / (0.8 * rho_eff);
  const wk = Math.max(sr_max * eps_diff, 0);

  // Deflection (SLS, with creep)
  const phi_creep = 2.0;
  const Ece = Ecm / (1 + phi_creep);
  const Igross = b * h ** 3 / 12;
  const Mcr_Nmm = fctm * Igross / (h / 2);
  const Mcr = Mcr_Nmm / 1e6;
  const zeta = MsLS > Mcr ? Math.max(0, 1 - 0.5 * (Mcr / MsLS) ** 2) : 0;
  const Ieff = 1 / ((1 - zeta) / Igross + zeta / Icr);
  const delta_dist = ((g + q) * L ** 4 * 1e12) / (384 * Ece * Ieff);
  const delta_pt = P > 0 ? (P * 1000 * L ** 3 * 1e9) / (48 * Ece * Ieff) : 0;
  const delta = delta_dist + delta_pt;

  return {
    MEd,
    VEd,
    MRd,
    VRd: Math.max(VRd, 0.01),
    wk,
    delta,
    utilizationM: MEd / Math.max(MRd, 0.01),
    utilizationV: VEd / Math.max(VRd * 1, 0.01),
    neutralAxis: x,
    As1,
    As2,
    Asw,
    d,
    Mcr,
    sigma_s,
    xSLS,
    MsLS,
  };
}

export function getMomentAtX(x: number, L: number, Fd: number, Fp: number): number {
  const M_dist = Fd * x * (L - x) / 2;
  const M_pt = x <= L / 2 ? Fp * x / 2 : Fp * (L - x) / 2;
  return M_dist + M_pt;
}

export function getShearAtX(x: number, L: number, Fd: number, Fp: number): number {
  const V_dist = Fd * (L / 2 - x);
  const V_pt = x < L / 2 ? Fp / 2 : -Fp / 2;
  return V_dist + V_pt;
}

export function getBeamDiagramPoints(
  geom: BeamGeometry,
  loads: BeamLoads,
  n = 50
): { x: number[]; M: number[]; V: number[]; defl: number[] } {
  const { L } = geom;
  const { g, q, P } = loads;
  const Fd = g + q;
  const xs = Array.from({ length: n + 1 }, (_, i) => (i / n) * L);
  const M = xs.map((xi) => getMomentAtX(xi, L, Fd, P));
  const V = xs.map((xi) => getShearAtX(xi, L, Fd, P));
  // Simplified elastic deflection
  const EI = 1; // normalized
  const defl = xs.map((xi) => {
    const d1 = (Fd * xi * (L ** 3 - 2 * L * xi ** 2 + xi ** 3)) / (24 * EI);
    const d2 = P > 0 && xi <= L / 2
      ? (P * xi * (3 * L ** 2 - 4 * xi ** 2)) / (48 * EI)
      : P > 0
      ? (P * (L - xi) * (3 * L ** 2 - 4 * (L - xi) ** 2)) / (48 * EI)
      : 0;
    return d1 + d2;
  });
  const maxDefl = Math.max(...defl, 0.001);
  return { x: xs, M, V, defl: defl.map((d) => d / maxDefl) };
}

export const concreteClasses = Object.keys(concreteProps);
export const steelGrades = Object.keys(steelProps);
