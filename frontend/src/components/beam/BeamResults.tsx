import { BeamResults as Results, BeamGeometry, BeamReinforcement } from '../../utils/beamCalculations';

interface Props {
  results: Results;
  geom: BeamGeometry;
  reinf: BeamReinforcement;
}

function UtilBar({ ratio, label, value, limit, unit }: {
  ratio: number;
  label: string;
  value: number;
  limit: number;
  unit: string;
}) {
  const pct = Math.min(ratio * 100, 100);
  const color = ratio > 1 ? '#ef4444' : ratio > 0.85 ? '#f59e0b' : '#22c55e';
  const status = ratio > 1 ? 'NON OK' : ratio > 0.85 ? 'ATTENZIONE' : 'OK';
  const statusColor = ratio > 1 ? 'text-red-400' : ratio > 0.85 ? 'text-yellow-400' : 'text-green-400';

  return (
    <div className="mb-3">
      <div className="flex justify-between items-center mb-1">
        <span className="text-xs text-gray-300 font-medium">{label}</span>
        <span className={`text-xs font-bold ${statusColor}`}>{status}</span>
      </div>
      <div className="w-full bg-gray-700 rounded-full h-2 mb-1">
        <div
          className="h-2 rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      <div className="flex justify-between text-xs text-gray-400">
        <span>Ed = {value.toFixed(2)} {unit}</span>
        <span>Rd = {limit.toFixed(2)} {unit}</span>
        <span className="font-mono">{(ratio * 100).toFixed(0)}%</span>
      </div>
    </div>
  );
}

function ResultRow({ label, value, unit, warn }: {
  label: string;
  value: string;
  unit: string;
  warn?: boolean;
}) {
  return (
    <div className={`flex justify-between items-center py-1 border-b border-gray-700 ${warn ? 'text-yellow-400' : ''}`}>
      <span className="text-xs text-gray-400">{label}</span>
      <span className={`text-xs font-mono font-semibold ${warn ? 'text-yellow-400' : 'text-white'}`}>
        {value} <span className="text-gray-500 font-normal">{unit}</span>
      </span>
    </div>
  );
}

export default function BeamResultsPanel({ results, geom, reinf }: Props) {
  const wkLimit = 0.3;
  const deltaLimit = geom.L * 1000 / 250;

  return (
    <div className="space-y-4">
      {/* ULS Checks */}
      <div className="bg-gray-800 rounded-lg p-3">
        <h3 className="text-xs font-bold text-blue-400 uppercase tracking-wider mb-3">
          Verifica ULS
        </h3>
        <UtilBar
          ratio={results.utilizationM}
          label="Flessione MEd / MRd"
          value={results.MEd}
          limit={results.MRd}
          unit="kNm"
        />
        <UtilBar
          ratio={results.utilizationV}
          label="Taglio VEd / VRd"
          value={results.VEd}
          limit={results.VRd}
          unit="kN"
        />
      </div>

      {/* SLS Results */}
      <div className="bg-gray-800 rounded-lg p-3">
        <h3 className="text-xs font-bold text-cyan-400 uppercase tracking-wider mb-3">
          Verifica SLS
        </h3>
        <UtilBar
          ratio={results.wk / wkLimit}
          label={`Larghezza fessura wk (lim. ${wkLimit} mm)`}
          value={results.wk}
          limit={wkLimit}
          unit="mm"
        />
        <UtilBar
          ratio={results.delta / deltaLimit}
          label={`Freccia δ (lim. L/250 = ${deltaLimit.toFixed(0)} mm)`}
          value={results.delta}
          limit={deltaLimit}
          unit="mm"
        />
      </div>

      {/* Detailed results */}
      <div className="bg-gray-800 rounded-lg p-3">
        <h3 className="text-xs font-bold text-purple-400 uppercase tracking-wider mb-3">
          Dettagli Calcolo
        </h3>
        <ResultRow label="MEd (ULS)" value={results.MEd.toFixed(2)} unit="kNm" />
        <ResultRow label="MRd (capacità)" value={results.MRd.toFixed(2)} unit="kNm" />
        <ResultRow label="VEd (ULS)" value={results.VEd.toFixed(2)} unit="kN" />
        <ResultRow label="VRd (capacità)" value={results.VRd.toFixed(2)} unit="kN" />
        <ResultRow label="Mf (SLS)" value={results.MsLS.toFixed(2)} unit="kNm" />
        <ResultRow label="Mcr (fessurazione)" value={results.Mcr.toFixed(2)} unit="kNm" />
        <ResultRow label="σs (SLS)" value={results.sigma_s.toFixed(1)} unit="MPa" warn={results.sigma_s > 360} />
        <ResultRow label="asse neutro x" value={results.neutralAxis.toFixed(1)} unit="mm" />
        <ResultRow label="altezza utile d" value={results.d.toFixed(1)} unit="mm" />
        <ResultRow label="As1 (armatura tesa)" value={(results.As1 / 100).toFixed(2)} unit="cm²" />
        <ResultRow label="As2 (armatura compressa)" value={(results.As2 / 100).toFixed(2)} unit="cm²" />
        <ResultRow label="Asw/s (staffe)" value={(results.Asw / reinf.sStirrup * 10).toFixed(2)} unit="cm²/m" />
        <ResultRow label="Larghezza fessura wk" value={results.wk.toFixed(3)} unit="mm" warn={results.wk > wkLimit} />
        <ResultRow label="Freccia δmax" value={results.delta.toFixed(1)} unit="mm" warn={results.delta > deltaLimit} />
      </div>
    </div>
  );
}
