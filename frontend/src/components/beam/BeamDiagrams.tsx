import { useMemo } from 'react';
import { BeamGeometry, BeamLoads, getBeamDiagramPoints } from '../../utils/beamCalculations';

interface Props {
  geom: BeamGeometry;
  loads: BeamLoads;
  loadFactor: number;
}

export default function BeamDiagrams({ geom, loads, loadFactor }: Props) {
  const pts = useMemo(() => getBeamDiagramPoints(geom, loads), [geom, loads]);

  const scaledLoads: BeamLoads = {
    g: loads.g * loadFactor,
    q: loads.q * loadFactor,
    P: loads.P * loadFactor,
  };
  const scaledPts = useMemo(() => getBeamDiagramPoints(geom, scaledLoads), [geom, scaledLoads]);

  return (
    <div className="grid grid-cols-1 gap-2">
      <DiagramSVG
        label="Momento Flettente M (kNm)"
        color="#f59e0b"
        xs={scaledPts.x}
        ys={scaledPts.M}
        L={geom.L}
        fillBelow
      />
      <DiagramSVG
        label="Taglio V (kN)"
        color="#ef4444"
        xs={scaledPts.x}
        ys={scaledPts.V}
        L={geom.L}
      />
      <DiagramSVG
        label="Deformata (normalizzata)"
        color="#22d3ee"
        xs={pts.x}
        ys={scaledPts.defl.map((v) => -v)}
        L={geom.L}
        fillBelow
        invert
      />
    </div>
  );
}

function DiagramSVG({
  label,
  color,
  xs,
  ys,
  L,
  fillBelow,
  invert,
}: {
  label: string;
  color: string;
  xs: number[];
  ys: number[];
  L: number;
  fillBelow?: boolean;
  invert?: boolean;
}) {
  const W = 300;
  const H = 60;
  const pad = 6;
  const iW = W - pad * 2;
  const iH = H - pad * 2;

  const maxAbs = Math.max(...ys.map(Math.abs), 0.001);

  const toSvgX = (x: number) => pad + (x / L) * iW;
  const toSvgY = (y: number) => {
    const norm = invert ? y / maxAbs : -y / maxAbs;
    return pad + iH / 2 + norm * (iH / 2) * 0.85;
  };

  const baseline = pad + iH / 2;
  const pts = xs.map((x, i) => `${toSvgX(x)},${toSvgY(ys[i])}`).join(' ');
  const firstX = toSvgX(xs[0]);
  const lastX = toSvgX(xs[xs.length - 1]);
  const polyPath = `${firstX},${baseline} ${pts} ${lastX},${baseline}`;

  const maxVal = Math.max(...ys);
  const minVal = Math.min(...ys);
  const maxLabel = maxVal.toFixed(1);
  const minLabel = minVal.toFixed(1);

  return (
    <div className="flex flex-col">
      <span className="text-xs text-gray-400 mb-1 font-medium">{label}</span>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} className="rounded">
        <rect width={W} height={H} fill="#111827" rx="3" />
        {/* Baseline */}
        <line x1={pad} y1={baseline} x2={W - pad} y2={baseline} stroke="#374151" strokeWidth="0.5" />
        {/* Fill */}
        {fillBelow && (
          <polygon
            points={polyPath}
            fill={color}
            fillOpacity="0.2"
          />
        )}
        {/* Line */}
        <polyline
          points={pts}
          fill="none"
          stroke={color}
          strokeWidth="1.5"
        />
        {/* Labels */}
        <text x={pad + 2} y={pad + 8} fontSize="8" fill="#9ca3af">
          max {maxLabel}
        </text>
        <text x={pad + 2} y={H - 2} fontSize="8" fill="#9ca3af">
          min {minLabel}
        </text>
      </svg>
    </div>
  );
}
