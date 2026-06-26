import { useState, useEffect, useRef, useCallback } from 'react';
import BeamCanvas3D from '../components/beam/BeamCanvas3D';
import BeamDiagrams from '../components/beam/BeamDiagrams';
import BeamResultsPanel from '../components/beam/BeamResults';
import {
  calculateBeam,
  concreteClasses,
  steelGrades,
  BeamGeometry,
  BeamMaterials,
  BeamLoads,
  BeamReinforcement,
} from '../utils/beamCalculations';

type ViewMode = 'cracks' | 'strain' | 'stirrups';

function NumberInput({
  label,
  value,
  onChange,
  min,
  max,
  step,
  unit,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs text-gray-400 font-medium">
        {label}
        {unit && <span className="text-gray-500 ml-1">({unit})</span>}
      </label>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        min={min}
        max={max}
        step={step ?? 0.1}
        className="bg-gray-700 border border-gray-600 rounded px-2 py-1.5 text-white text-sm w-full focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
      />
    </div>
  );
}

function SelectInput({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs text-gray-400 font-medium">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-gray-700 border border-gray-600 rounded px-2 py-1.5 text-white text-sm focus:outline-none focus:border-blue-500"
      >
        {options.map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    </div>
  );
}

function SectionHeader({ title, color = 'text-blue-400' }: { title: string; color?: string }) {
  return (
    <h3 className={`text-xs font-bold ${color} uppercase tracking-widest mb-2 mt-4 first:mt-0 flex items-center gap-2`}>
      <span className={`inline-block w-2 h-2 rounded-full bg-current`} />
      {title}
    </h3>
  );
}

export default function TravePage() {
  const [geom, setGeom] = useState<BeamGeometry>({ L: 6, b: 300, h: 600, cover: 30 });
  const [mats, setMats] = useState<BeamMaterials>({ concreteClass: 'C25/30', steelGrade: 'B450C' });
  const [loads, setLoads] = useState<BeamLoads>({ g: 15, q: 10, P: 0 });
  const [reinf, setReinf] = useState<BeamReinforcement>({
    nBotBars: 4, dBotBar: 20, nTopBars: 2, dTopBar: 16, dStirrup: 8, sStirrup: 200,
  });

  const [viewMode, setViewMode] = useState<ViewMode>('cracks');
  const [isPlaying, setIsPlaying] = useState(true);
  const [loadFactor, setLoadFactor] = useState(0);
  const [speed, setSpeed] = useState(1);
  const animRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const pausedAtRef = useRef<number>(0);

  const results = calculateBeam(geom, mats, loads, reinf);

  const animate = useCallback((ts: number) => {
    if (startTimeRef.current === null) startTimeRef.current = ts - pausedAtRef.current * 1000 / speed;
    const elapsed = (ts - startTimeRef.current) * speed / 1000;
    const period = 4;
    const t = (elapsed % (period * 2)) / period;
    const lf = t <= 1 ? t : 2 - t;
    setLoadFactor(lf);
    animRef.current = requestAnimationFrame(animate);
  }, [speed]);

  useEffect(() => {
    if (isPlaying) {
      startTimeRef.current = null;
      animRef.current = requestAnimationFrame(animate);
    } else {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    }
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [isPlaying, animate]);

  const handlePauseResume = () => {
    if (isPlaying) {
      pausedAtRef.current = loadFactor;
    }
    setIsPlaying((p) => !p);
  };

  const utilizationColor = (r: number) => r > 1 ? 'text-red-400' : r > 0.85 ? 'text-yellow-400' : 'text-green-400';
  const globalOk = results.utilizationM <= 1 && results.utilizationV <= 1 && results.wk <= 0.3 && results.delta <= geom.L * 1000 / 250;

  return (
    <div className="min-h-screen bg-gray-900 text-white p-3">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div>
          <h1 className="text-xl font-bold text-white">Progettazione Trave in C.A.</h1>
          <p className="text-xs text-gray-400 mt-0.5">Analisi EC2 · Visualizzazione 3D Animata · Fessurazione · Armatura</p>
        </div>
        <div className={`px-3 py-1.5 rounded-full text-xs font-bold border ${globalOk ? 'bg-green-900 border-green-600 text-green-300' : 'bg-red-900 border-red-600 text-red-300'}`}>
          {globalOk ? 'STRUTTURA OK' : 'VERIFICHE FALLITE'}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-3">
        {/* Left panel: controls */}
        <div className="col-span-12 lg:col-span-3 bg-gray-800 rounded-xl p-3 overflow-y-auto max-h-screen">
          <SectionHeader title="Geometria" color="text-blue-400" />
          <div className="grid grid-cols-2 gap-2">
            <NumberInput label="Luce L" value={geom.L} onChange={(v) => setGeom((g) => ({ ...g, L: v }))} min={1} max={20} step={0.5} unit="m" />
            <NumberInput label="Larghezza b" value={geom.b} onChange={(v) => setGeom((g) => ({ ...g, b: v }))} min={100} max={1000} step={10} unit="mm" />
            <NumberInput label="Altezza h" value={geom.h} onChange={(v) => setGeom((g) => ({ ...g, h: v }))} min={200} max={2000} step={10} unit="mm" />
            <NumberInput label="Copriferro c" value={geom.cover} onChange={(v) => setGeom((g) => ({ ...g, cover: v }))} min={15} max={60} step={5} unit="mm" />
          </div>

          <SectionHeader title="Materiali" color="text-purple-400" />
          <div className="grid grid-cols-1 gap-2">
            <SelectInput label="Classe calcestruzzo" value={mats.concreteClass} options={concreteClasses} onChange={(v) => setMats((m) => ({ ...m, concreteClass: v }))} />
            <SelectInput label="Acciaio" value={mats.steelGrade} options={steelGrades} onChange={(v) => setMats((m) => ({ ...m, steelGrade: v }))} />
          </div>

          <SectionHeader title="Forze Agenti" color="text-amber-400" />
          <div className="grid grid-cols-1 gap-2">
            <NumberInput label="Carico perm. g" value={loads.g} onChange={(v) => setLoads((l) => ({ ...l, g: v }))} min={0} max={200} step={1} unit="kN/m" />
            <NumberInput label="Carico var. q" value={loads.q} onChange={(v) => setLoads((l) => ({ ...l, q: v }))} min={0} max={200} step={1} unit="kN/m" />
            <NumberInput label="Forza concentrata P" value={loads.P} onChange={(v) => setLoads((l) => ({ ...l, P: v }))} min={0} max={2000} step={10} unit="kN" />
          </div>

          <SectionHeader title="Armatura" color="text-green-400" />
          <div className="grid grid-cols-2 gap-2">
            <NumberInput label="N° barre inf." value={reinf.nBotBars} onChange={(v) => setReinf((r) => ({ ...r, nBotBars: Math.round(v) }))} min={1} max={10} step={1} />
            <NumberInput label="Ø barre inf." value={reinf.dBotBar} onChange={(v) => setReinf((r) => ({ ...r, dBotBar: v }))} min={8} max={40} step={2} unit="mm" />
            <NumberInput label="N° barre sup." value={reinf.nTopBars} onChange={(v) => setReinf((r) => ({ ...r, nTopBars: Math.round(v) }))} min={0} max={6} step={1} />
            <NumberInput label="Ø barre sup." value={reinf.dTopBar} onChange={(v) => setReinf((r) => ({ ...r, dTopBar: v }))} min={8} max={32} step={2} unit="mm" />
            <NumberInput label="Ø staffe" value={reinf.dStirrup} onChange={(v) => setReinf((r) => ({ ...r, dStirrup: v }))} min={6} max={16} step={2} unit="mm" />
            <NumberInput label="Passo staffe" value={reinf.sStirrup} onChange={(v) => setReinf((r) => ({ ...r, sStirrup: v }))} min={50} max={400} step={25} unit="mm" />
          </div>

          {/* Quick results summary */}
          <div className="mt-4 bg-gray-900 rounded-lg p-2 grid grid-cols-2 gap-1">
            {[
              { label: 'MEd/MRd', v: results.utilizationM },
              { label: 'VEd/VRd', v: results.utilizationV },
              { label: 'wk (mm)', v: results.wk, fmt: (n: number) => n.toFixed(3) },
              { label: 'δ (mm)', v: results.delta, fmt: (n: number) => n.toFixed(1) },
            ].map(({ label, v, fmt }) => (
              <div key={label} className="bg-gray-800 rounded p-2 text-center">
                <div className="text-xs text-gray-400">{label}</div>
                <div className={`text-sm font-bold font-mono ${utilizationColor(label.includes('kN') || label.includes('wk') ? v / 0.3 : v)}`}>
                  {fmt ? fmt(v) : (v * 100).toFixed(0) + '%'}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Center: 3D canvas + controls */}
        <div className="col-span-12 lg:col-span-6 flex flex-col gap-3">
          {/* View mode selector */}
          <div className="flex gap-2 items-center">
            {(['cracks', 'strain', 'stirrups'] as ViewMode[]).map((mode) => {
              const labels: Record<ViewMode, string> = {
                cracks: 'Larghezza Fessure',
                strain: 'Deformaz. Calcestruzzo',
                stirrups: 'Deformaz. Staffe',
              };
              return (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    viewMode === mode
                      ? 'bg-blue-600 text-white shadow-lg'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                >
                  {labels[mode]}
                </button>
              );
            })}
          </div>

          {/* 3D Canvas */}
          <div className="bg-gray-900 rounded-xl overflow-hidden border border-gray-700 shadow-2xl" style={{ aspectRatio: '800/420' }}>
            <BeamCanvas3D
              geom={geom}
              mats={mats}
              loads={loads}
              reinf={reinf}
              results={results}
              loadFactor={loadFactor}
              viewMode={viewMode}
            />
          </div>

          {/* Animation controls */}
          <div className="bg-gray-800 rounded-xl p-3 flex items-center gap-4">
            <button
              onClick={handlePauseResume}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-semibold transition-colors"
            >
              {isPlaying ? (
                <>
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  Pausa
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                  </svg>
                  Play
                </>
              )}
            </button>

            <div className="flex-1">
              <div className="flex justify-between text-xs text-gray-400 mb-1">
                <span>Fattore di carico</span>
                <span className="font-mono font-bold text-white">{(loadFactor * 100).toFixed(0)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={loadFactor}
                onChange={(e) => {
                  setIsPlaying(false);
                  setLoadFactor(parseFloat(e.target.value));
                  pausedAtRef.current = parseFloat(e.target.value);
                }}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="flex flex-col items-center gap-1">
              <span className="text-xs text-gray-400">Velocità</span>
              <div className="flex gap-1">
                {[0.5, 1, 2].map((s) => (
                  <button
                    key={s}
                    onClick={() => { setSpeed(s); startTimeRef.current = null; pausedAtRef.current = loadFactor; }}
                    className={`px-2 py-1 rounded text-xs font-mono ${speed === s ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300'}`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Diagrams */}
          <div className="bg-gray-800 rounded-xl p-3">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Diagrammi Strutturali</h3>
            <BeamDiagrams geom={geom} loads={loads} loadFactor={loadFactor} />
          </div>

          {/* Section cut visualization */}
          <SectionCut geom={geom} reinf={reinf} results={results} />
        </div>

        {/* Right panel: results */}
        <div className="col-span-12 lg:col-span-3 overflow-y-auto max-h-screen">
          <BeamResultsPanel results={results} geom={geom} reinf={reinf} />
        </div>
      </div>
    </div>
  );
}

function SectionCut({
  geom,
  reinf,
  results,
}: {
  geom: BeamGeometry;
  reinf: BeamReinforcement;
  results: ReturnType<typeof calculateBeam>;
}) {
  const W = 280;
  const H = 160;
  const pad = 20;
  const scaleX = (W - pad * 2) / geom.b;
  const scaleY = (H - pad * 2) / geom.h;
  const scale = Math.min(scaleX, scaleY);
  const bW = geom.b * scale;
  const bH = geom.h * scale;
  const ox = (W - bW) / 2;
  const oy = (H - bH) / 2;

  const dBot = geom.cover + reinf.dStirrup + reinf.dBotBar / 2;
  const dTop = geom.cover + reinf.dStirrup + reinf.dTopBar / 2;

  const xBot = (bar: number) => {
    const spacing = geom.b / (reinf.nBotBars + 1);
    return ox + spacing * (bar + 1) * scale;
  };
  const yBot = oy + bH - dBot * scale;
  const yTop = oy + dTop * scale;
  const xTop = (bar: number) => {
    const spacing = geom.b / (reinf.nTopBars + 1);
    return ox + spacing * (bar + 1) * scale;
  };

  const neutralY = oy + results.neutralAxis * scale;
  const rBot = (reinf.dBotBar / 2) * scale;
  const rTop = (reinf.dTopBar / 2) * scale;
  const rStr = (reinf.dStirrup / 2) * scale;

  // Stress block
  const sbHeight = 0.8 * results.neutralAxis * scale;

  return (
    <div className="bg-gray-800 rounded-xl p-3">
      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Sezione Trasversale (mezzeria)</h3>
      <div className="flex gap-4">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {/* Concrete section */}
          <rect x={ox} y={oy} width={bW} height={bH} fill="#6b7280" stroke="#9ca3af" strokeWidth="1" />

          {/* Stress block (compression) */}
          <rect x={ox} y={oy} width={bW} height={sbHeight} fill="rgba(59,130,246,0.3)" />
          <text x={ox + bW + 3} y={oy + sbHeight / 2 + 3} fontSize="7" fill="#60a5fa">bloc.</text>

          {/* Neutral axis */}
          <line x1={ox} y1={neutralY} x2={ox + bW} y2={neutralY} stroke="#fbbf24" strokeWidth="1" strokeDasharray="3,2" />
          <text x={ox - 2} y={neutralY + 3} fontSize="7" fill="#fbbf24" textAnchor="end">NA</text>

          {/* Stirrup */}
          <rect
            x={ox + geom.cover * scale}
            y={oy + geom.cover * scale}
            width={bW - geom.cover * scale * 2}
            height={bH - geom.cover * scale * 2}
            fill="none"
            stroke="#a0a0a0"
            strokeWidth={rStr * 2}
          />

          {/* Bottom bars */}
          {Array.from({ length: reinf.nBotBars }).map((_, i) => (
            <circle key={`bot-${i}`} cx={xBot(i)} cy={yBot} r={Math.max(rBot, 3)} fill="#f59e0b" stroke="#d97706" strokeWidth="0.5" />
          ))}

          {/* Top bars */}
          {Array.from({ length: reinf.nTopBars }).map((_, i) => (
            <circle key={`top-${i}`} cx={xTop(i)} cy={yTop} r={Math.max(rTop, 2.5)} fill="#fcd34d" stroke="#d97706" strokeWidth="0.5" />
          ))}

          {/* Dimensions */}
          <text x={ox + bW / 2} y={H - 3} fontSize="8" fill="#9ca3af" textAnchor="middle">b={geom.b}mm</text>
          <text x={5} y={oy + bH / 2} fontSize="8" fill="#9ca3af" textAnchor="middle" transform={`rotate(-90, 5, ${oy + bH / 2})`}>h={geom.h}mm</text>
        </svg>

        <div className="flex-1 text-xs space-y-1">
          <div className="text-gray-400 font-bold mb-2">Legenda sezione:</div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-yellow-500" />
            <span className="text-gray-300">{reinf.nBotBars}Ø{reinf.dBotBar} (tesa)</span>
          </div>
          {reinf.nTopBars > 0 && (
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-yellow-300" />
              <span className="text-gray-300">{reinf.nTopBars}Ø{reinf.dTopBar} (compr.)</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <div className="w-3 h-2 border border-gray-400" />
            <span className="text-gray-300">Staffe Ø{reinf.dStirrup}/{reinf.sStirrup}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-0.5 bg-yellow-400" style={{ borderStyle: 'dashed' }} />
            <span className="text-gray-300">Asse neutro: {results.neutralAxis.toFixed(0)}mm</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-blue-500 opacity-40" />
            <span className="text-gray-300">Blocco compressioni</span>
          </div>
          <div className="mt-3 text-gray-400">
            <div>As1 = {(results.As1 / 100).toFixed(2)} cm²</div>
            <div>d = {results.d.toFixed(0)} mm</div>
          </div>
        </div>
      </div>
    </div>
  );
}
