import { useEffect, useRef, useCallback } from 'react';
import {
  BeamGeometry,
  BeamMaterials,
  BeamLoads,
  BeamReinforcement,
  BeamResults,
  getMomentAtX,
  getShearAtX,
  getConcreteProps,
  getAs,
} from '../../utils/beamCalculations';

interface Props {
  geom: BeamGeometry;
  mats: BeamMaterials;
  loads: BeamLoads;
  reinf: BeamReinforcement;
  results: BeamResults;
  loadFactor: number; // 0..1
  viewMode: 'cracks' | 'strain' | 'stirrups';
}

// Color scale: blue -> cyan -> green -> yellow -> red
function valueToColor(v: number, alpha = 1): string {
  const t = Math.max(0, Math.min(1, v));
  let r, g, b;
  if (t < 0.25) {
    const s = t / 0.25;
    r = 0; g = Math.round(s * 255); b = 255;
  } else if (t < 0.5) {
    const s = (t - 0.25) / 0.25;
    r = 0; g = 255; b = Math.round((1 - s) * 255);
  } else if (t < 0.75) {
    const s = (t - 0.5) / 0.25;
    r = Math.round(s * 255); g = 255; b = 0;
  } else {
    const s = (t - 0.75) / 0.25;
    r = 255; g = Math.round((1 - s) * 255); b = 0;
  }
  return `rgba(${r},${g},${b},${alpha})`;
}

// Isometric projection
function iso(x: number, y: number, z: number, ox: number, oy: number, scale: number) {
  const angle = 30 * (Math.PI / 180);
  const sx = (x - y) * Math.cos(angle) * scale + ox;
  const sy = -(z * scale) + (x + y) * Math.sin(angle) * scale + oy;
  return { sx, sy };
}

function isoPoints(pts: [number, number, number][], ox: number, oy: number, scale: number) {
  return pts.map(([x, y, z]) => iso(x, y, z, ox, oy, scale));
}

function drawPoly(
  ctx: CanvasRenderingContext2D,
  pts: { sx: number; sy: number }[],
  fill: string,
  stroke?: string
) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
}

export default function BeamCanvas3D({
  geom,
  mats,
  loads,
  reinf,
  results,
  loadFactor,
  viewMode,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const cProps = getConcreteProps(mats.concreteClass);
    const fctm = cProps.fctm;
    const fyd = 450 / 1.15;

    // Beam normalized dimensions in "model space"
    const BL = 10; // beam length in model units
    const BW = 1.6; // beam width
    const BH = BL * (geom.h / (geom.L * 1000)); // beam height proportional to span
    const clampH = Math.max(0.8, Math.min(BH, 2.5));

    const scale = Math.min(W, H) * 0.07;
    const ox = W * 0.35;
    const oy = H * 0.62;

    const SEGS = 24;
    const LAYERS = 8;

    // Compute internal forces and state at each segment
    const { g, q, P } = loads;
    const Fd_sls = (g + q) * loadFactor;
    const Fp_sls = P * loadFactor;
    const fck = cProps.fck;
  
    const { b, h, cover } = geom;
    const { dBotBar, nBotBars, dStirrup } = reinf;
    const d = h - cover - dStirrup - dBotBar / 2;
    const As1 = getAs(nBotBars, dBotBar);
    const alpha_e = 200000 / cProps.Ecm;
    const A = b / 2;
    const B = alpha_e * As1;
    const C = -alpha_e * As1 * d;
    const xSLS = (-B + Math.sqrt(B ** 2 - 4 * A * C)) / (2 * A);
    const Icr = b * xSLS ** 3 / 3 + alpha_e * As1 * (d - xSLS) ** 2;
    const Igross = b * h ** 3 / 12;
    const Mcr_Nmm = fctm * Igross / (h / 2);
    const Mcr = Mcr_Nmm / 1e6;

    // Segment values
    type SegState = {
      crackV: number;
      strainV: number;
      stirrupV: number;
      hasCrack: boolean;
      hasShearCrack: boolean;
    };
    const segStates: SegState[] = [];
    for (let i = 0; i <= SEGS; i++) {
      const xi = (i / SEGS) * geom.L;
      const Msls = getMomentAtX(xi, geom.L, Fd_sls, Fp_sls);
      const Vsls = Math.abs(getShearAtX(xi, geom.L, Fd_sls, Fp_sls));
      const cracked = Msls > Mcr;
      let sig_s = 0;
      if (cracked && Msls > 0) {
        sig_s = alpha_e * Msls * 1e6 * (d - xSLS) / Icr;
      }
      const sig_s_max = fyd;
      const crackIntensity = cracked ? Math.min(sig_s / sig_s_max, 1) : 0;
      const concrStrain = cracked ? Math.min(Msls / results.MEd, 1) * 0.8 : Msls / (results.MEd + 0.001) * 0.3;
      const rho1 = Math.min(As1 / (b * d), 0.02);
      const k = Math.min(1 + Math.sqrt(200 / d), 2.0);
      const VRdc = (0.18 / 1.5) * k * (100 * rho1 * fck) ** (1 / 3) * b * d / 1000;
      const stirrupStrain = Math.min(Vsls / Math.max(VRdc * 2, 0.01), 1);
      const distFromSupport = Math.min(xi, geom.L - xi) / geom.L;
      const hasShearCrack = Vsls > VRdc * 0.7 && distFromSupport < 0.35;
      segStates.push({
        crackV: crackIntensity,
        strainV: concrStrain,
        stirrupV: stirrupStrain,
        hasCrack: cracked,
        hasShearCrack,
      });
    }

    // Draw beam segments (front face and top face)
    for (let i = 0; i < SEGS; i++) {
      const x0 = (i / SEGS) * BL;
      const x1 = ((i + 1) / SEGS) * BL;
      const s0 = segStates[i];
      const s1 = segStates[i + 1];

      // Get value for color
      const v0 = viewMode === 'cracks' ? s0.crackV : viewMode === 'strain' ? s0.strainV : s0.stirrupV;
      const v1 = viewMode === 'cracks' ? s1.crackV : viewMode === 'strain' ? s1.strainV : s1.stirrupV;
      const vm = (v0 + v1) / 2;

      // Draw layer by layer for gradient effect
      for (let lyr = 0; lyr < LAYERS; lyr++) {
        const z0 = (lyr / LAYERS) * clampH;
        const z1 = ((lyr + 1) / LAYERS) * clampH;

        // Vertical gradient: bottom has more strain/cracks
        const layerFactor = viewMode === 'cracks'
          ? vm * (1 - lyr / LAYERS) * 1.5
          : viewMode === 'strain'
          ? vm * (0.3 + 0.7 * (1 - lyr / LAYERS))
          : v0;

        const col = valueToColor(Math.min(layerFactor, 1), 0.85);

        // Front face
        const frontPts = isoPoints([
          [x0, BW, z0],
          [x1, BW, z0],
          [x1, BW, z1],
          [x0, BW, z1],
        ], ox, oy, scale);
        drawPoly(ctx, frontPts, col, '#ffffff22');

        // Side face (right side only for last segment)
        if (i === SEGS - 1) {
          const sidePts = isoPoints([
            [x1, 0, z0],
            [x1, BW, z0],
            [x1, BW, z1],
            [x1, 0, z1],
          ], ox, oy, scale);
          const sideCol = valueToColor(Math.min(layerFactor * 0.7, 1), 0.85);
          drawPoly(ctx, sidePts, sideCol, '#ffffff22');
        }
        if (i === 0) {
          const sidePts = isoPoints([
            [x0, 0, z0],
            [x0, BW, z0],
            [x0, BW, z1],
            [x0, 0, z1],
          ], ox, oy, scale);
          const sideCol = valueToColor(Math.min(layerFactor * 0.7, 1), 0.85);
          drawPoly(ctx, sidePts, sideCol, '#ffffff22');
        }
      }

      // Top face
      const topPts = isoPoints([
        [x0, 0, clampH],
        [x1, 0, clampH],
        [x1, BW, clampH],
        [x0, BW, clampH],
      ], ox, oy, scale);
      drawPoly(ctx, topPts, '#cccccc88', '#ffffff44');
    }

    // Draw cracks
    if (viewMode === 'cracks') {
      ctx.save();
      for (let i = 0; i < SEGS; i++) {
        const s = segStates[i];
        if (!s.hasCrack && !s.hasShearCrack) continue;
        const xi = ((i + 0.5) / SEGS) * BL;

        if (s.hasCrack) {
          const crackHeight = clampH * s.crackV * 0.7;
          const p0 = iso(xi, BW, 0, ox, oy, scale);
          const p1 = iso(xi, BW, crackHeight, ox, oy, scale);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx + (Math.random() - 0.5) * 2, p1.sy - crackHeight * scale * 0.1);
          ctx.strokeStyle = `rgba(220,20,20,${Math.min(s.crackV * 2, 0.9)})`;
          ctx.lineWidth = 1 + s.crackV * 2;
          ctx.stroke();
        }

        if (s.hasShearCrack) {
          const angle = 40 * (Math.PI / 180);
          const crackLen = clampH * 0.5 * Math.min(s.stirrupV + 0.3, 1);
          const p0 = iso(xi, BW, clampH * 0.1, ox, oy, scale);
          const dx = crackLen * Math.cos(angle) * scale * 0.5;
          const dz = crackLen * Math.sin(angle) * scale;
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p0.sx - dx, p0.sy - dz);
          ctx.strokeStyle = `rgba(200,50,0,0.7)`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Draw reinforcement bars (bottom and top)
    const barColors = ['#FFA500', '#FFD700'];
    const barDiameter = 0.06;
    const barCount = reinf.nBotBars;
    const spacing = BW / (barCount + 1);
    const botZ = 0.04 + barDiameter / 2;
    const topZ = clampH - 0.04 - barDiameter / 2;

    for (let bar = 0; bar < barCount; bar++) {
      const yBar = spacing * (bar + 1);
      // Bottom bar
      for (let i = 0; i < SEGS; i++) {
        const x0 = (i / SEGS) * BL;
        const x1 = ((i + 1) / SEGS) * BL;
        const p0 = iso(x0, yBar, botZ, ox, oy, scale);
        const p1 = iso(x1, yBar, botZ, ox, oy, scale);
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.strokeStyle = barColors[0];
        ctx.lineWidth = barDiameter * scale * 1.5;
        ctx.stroke();
      }
    }

    // Top bars
    for (let bar = 0; bar < Math.min(reinf.nTopBars, 2); bar++) {
      const yBar = BW * (bar === 0 ? 0.3 : 0.7);
      for (let i = 0; i < SEGS; i++) {
        const x0 = (i / SEGS) * BL;
        const x1 = ((i + 1) / SEGS) * BL;
        const p0 = iso(x0, yBar, topZ, ox, oy, scale);
        const p1 = iso(x1, yBar, topZ, ox, oy, scale);
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.strokeStyle = barColors[1];
        ctx.lineWidth = barDiameter * scale;
        ctx.stroke();
      }
    }

    // Draw stirrups
    const stirrupSpacingModel = (reinf.sStirrup / 1000) / geom.L * BL;
    const numStirrups = Math.floor(BL / stirrupSpacingModel);
    for (let s = 0; s <= numStirrups; s++) {
      const xi = s * stirrupSpacingModel;
      if (xi > BL) break;
      const sIdx = Math.floor((xi / BL) * SEGS);
      const stirrupStrain = segStates[Math.min(sIdx, SEGS - 1)].stirrupV;
      const stirrupColor = viewMode === 'stirrups'
        ? valueToColor(stirrupStrain, 0.9)
        : '#888888';

      // Stirrup rectangle
      const corners: [number, number, number][] = [
        [xi, 0.05, 0.05],
        [xi, BW - 0.05, 0.05],
        [xi, BW - 0.05, clampH - 0.05],
        [xi, 0.05, clampH - 0.05],
        [xi, 0.05, 0.05],
      ];
      ctx.beginPath();
      corners.forEach((pt, idx) => {
        const p = iso(pt[0], pt[1], pt[2], ox, oy, scale);
        idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy);
      });
      ctx.strokeStyle = stirrupColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Draw supports (triangles)
    const supportZ = -0.2;
    ctx.save();
    [[0, BW / 2], [BL, BW / 2]].forEach(([xi, yi]) => {
      const p0 = iso(xi, yi, 0, ox, oy, scale);
      const p1 = iso(xi - 0.3, yi, supportZ, ox, oy, scale);
      const p2 = iso(xi + 0.3, yi, supportZ, ox, oy, scale);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.closePath();
      ctx.fillStyle = '#555577';
      ctx.fill();
    });
    ctx.restore();

    // Draw load arrows
    if (loads.g + loads.q > 0) {
      const arrowSpacing = BL / 8;
      for (let a = 1; a < 8; a++) {
        const xi = a * arrowSpacing;
        const p0 = iso(xi, BW / 2, clampH + 0.3 + loadFactor * 0.15, ox, oy, scale);
        const p1 = iso(xi, BW / 2, clampH + 0.05, ox, oy, scale);
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.strokeStyle = '#4488ff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // Arrowhead
        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p1.sx - 4, p1.sy - 8);
        ctx.lineTo(p1.sx + 4, p1.sy - 8);
        ctx.closePath();
        ctx.fillStyle = '#4488ff';
        ctx.fill();
      }
    }
    if (loads.P > 0) {
      const xi = BL / 2;
      const p0 = iso(xi, BW / 2, clampH + 0.5 + loadFactor * 0.2, ox, oy, scale);
      const p1 = iso(xi, BW / 2, clampH + 0.05, ox, oy, scale);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.strokeStyle = '#ff4444';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p1.sx - 6, p1.sy - 12);
      ctx.lineTo(p1.sx + 6, p1.sy - 12);
      ctx.closePath();
      ctx.fillStyle = '#ff4444';
      ctx.fill();
    }

    // Draw deformed shape overlay
    const deflScale = Math.min(0.4, 0.4);
    const defl0 = (loads.g + loads.q) * geom.L ** 4 * 1e12 / (384 * cProps.Ecm * (geom.b * geom.h ** 3 / 12));
    const maxDefl = Math.max(defl0, results.delta) * loadFactor;
    if (maxDefl > 0.1) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= SEGS; i++) {
        const xi = (i / SEGS) * BL;
        const t = xi / BL;
        const deflNorm = 4 * t * (1 - t); // parabolic
        const dz = -deflNorm * deflScale * loadFactor;
        const p = iso(xi, BW / 2, dz, ox, oy, scale);
        i === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy);
      }
      ctx.strokeStyle = 'rgba(0,200,255,0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Color legend
    drawLegend(ctx, W, H, viewMode);

    // Axis indicator
    drawAxis(ctx, 40, H - 60, scale * 0.3);
  }, [geom, mats, loads, reinf, results, loadFactor, viewMode]);

  useEffect(() => {
    draw();
  }, [draw]);

  return (
    <canvas
      ref={canvasRef}
      width={800}
      height={420}
      className="w-full h-full rounded-lg"
      style={{ background: 'linear-gradient(135deg, #0a0a1a 0%, #1a1a2e 100%)' }}
    />
  );
}

function drawLegend(
  ctx: CanvasRenderingContext2D,
  W: number,
  _H: number,
  viewMode: string
) {
  const lx = W - 100;
  const ly = 20;
  const lw = 16;
  const lh = 130;

  const labels = viewMode === 'cracks'
    ? { title: 'Larghezza Fessura (mm)', min: '0.000', max: '2.50' }
    : viewMode === 'strain'
    ? { title: 'Deform. Principale (mm/mm)', min: '-0.031', max: '0.006' }
    : { title: 'Deform. Staffe (mm/mm)', min: '0.000', max: '0.108' };

  ctx.save();
  const grad = ctx.createLinearGradient(0, ly, 0, ly + lh);
  grad.addColorStop(0, 'rgba(255,0,0,1)');
  grad.addColorStop(0.25, 'rgba(255,255,0,1)');
  grad.addColorStop(0.5, 'rgba(0,255,0,1)');
  grad.addColorStop(0.75, 'rgba(0,255,255,1)');
  grad.addColorStop(1, 'rgba(0,0,255,1)');
  ctx.fillStyle = grad;
  ctx.fillRect(lx, ly, lw, lh);
  ctx.strokeStyle = '#ffffff66';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(lx, ly, lw, lh);

  ctx.font = '9px monospace';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(labels.max, lx + lw + 4, ly + 8);
  ctx.fillText(labels.min, lx + lw + 4, ly + lh);

  ctx.font = 'bold 9px sans-serif';
  ctx.fillStyle = '#ccccff';
  ctx.textAlign = 'right';
  const words = labels.title.split(' ');
  words.forEach((w, i) => ctx.fillText(w, lx - 2, ly + 14 + i * 12));
  ctx.restore();
}

function drawAxis(ctx: CanvasRenderingContext2D, ox: number, oy: number, scale: number) {
  const axes: [number, number, number, string, string][] = [
    [1, 0, 0, '#ff4444', 'X'],
    [0, 1, 0, '#44ff44', 'Y'],
    [0, 0, 1, '#4444ff', 'Z'],
  ];
  const angle = 30 * (Math.PI / 180);
  axes.forEach(([x, y, z, color, label]) => {
    const ex = (x - y) * Math.cos(angle) * scale + ox;
    const ey = -(z * scale) + (x + y) * Math.sin(angle) * scale + oy;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ex, ey);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, ex + (ex - ox) * 0.3, ey + (ey - oy) * 0.3);
  });
}
