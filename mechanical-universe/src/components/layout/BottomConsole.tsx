import {
  Eye,
  EyeOff,
  Expand,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useMemo } from 'react';
import { getExhibitById } from '../../data';
import { tText, UI_TEXT } from '../../i18n/translations';
import { useMuseumStore } from '../../store/useMuseumStore';
import type { ExplosionMode } from '../../types/museum';

const EXPLODE_MODES: ExplosionMode[] = [
  'axial',
  'radial',
  'layered',
  'modular',
  'sequence',
  'isolated',
];

export function BottomConsole() {
  const locale = useMuseumStore((s) => s.locale);
  const activeExhibitId = useMuseumStore((s) => s.activeExhibitId);

  const explodeAmount = useMuseumStore((s) => s.explodeAmount);
  const explodeMode = useMuseumStore((s) => s.explodeMode);
  const explodeSpeed = useMuseumStore((s) => s.explodeSpeed);

  const motionPlaying = useMuseumStore((s) => s.motionPlaying);
  const motionSpeed = useMuseumStore((s) => s.motionSpeed);
  const shellTransparent = useMuseumStore((s) => s.shellTransparent);
  const hideOuterShell = useMuseumStore((s) => s.hideOuterShell);
  const globalOpacity = useMuseumStore((s) => s.globalOpacity);

  const section = useMuseumStore((s) => s.section);

  const setExplodeAmount = useMuseumStore((s) => s.setExplodeAmount);
  const startAutoExplode = useMuseumStore((s) => s.startAutoExplode);
  const stepExplosion = useMuseumStore((s) => s.stepExplosion);
  const setExplodeMode = useMuseumStore((s) => s.setExplodeMode);
  const setExplodeSpeed = useMuseumStore((s) => s.setExplodeSpeed);

  const setMotionPlaying = useMuseumStore((s) => s.setMotionPlaying);
  const setMotionSpeed = useMuseumStore((s) => s.setMotionSpeed);
  const setShellTransparent = useMuseumStore((s) => s.setShellTransparent);
  const setHideOuterShell = useMuseumStore((s) => s.setHideOuterShell);
  const setGlobalOpacity = useMuseumStore((s) => s.setGlobalOpacity);

  const updateSection = useMuseumStore((s) => s.updateSection);
  const resetSection = useMuseumStore((s) => s.resetSection);

  const exhibit = useMemo(() => getExhibitById(activeExhibitId), [activeExhibitId]);
  const b = exhibit.sectionBounds;

  if (exhibit.status !== 'ready') return null;

  return (
    <section className="z-20 w-full bg-[#0c1017]/95 border-t border-slate-700/50 px-3 py-2 backdrop-blur-md">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* 1. Explosion Disassembly System (5 cols) */}
        <div className="lg:col-span-5 border border-slate-800 bg-[#090c11] p-2">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5">
              <Expand className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                {tText(UI_TEXT.bottomBar.explodeTitle, locale)}
              </span>
              <span className="text-xs font-mono-tech text-amber-400 font-bold ml-1">
                {Math.round(explodeAmount * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepExplosion(-0.1)}
                title={tText(UI_TEXT.bottomBar.stepBack, locale)}
                className="px-1.5 py-0.5 bg-slate-800/80 hover:bg-slate-700 text-[10px] text-slate-200 border border-slate-700"
              >
                <SkipBack className="w-3 h-3 inline" /> -10%
              </button>
              <button
                type="button"
                onClick={() => startAutoExplode(explodeAmount > 0.5 ? 0 : 1)}
                className="px-2 py-0.5 bg-amber-500/20 hover:bg-amber-500/35 text-[10px] text-amber-300 border border-amber-500/50 font-medium"
              >
                {explodeAmount > 0.5
                  ? tText(UI_TEXT.bottomBar.autoAssemble, locale)
                  : tText(UI_TEXT.bottomBar.autoExplode, locale)}
              </button>
              <button
                type="button"
                onClick={() => stepExplosion(0.1)}
                title={tText(UI_TEXT.bottomBar.stepForward, locale)}
                className="px-1.5 py-0.5 bg-slate-800/80 hover:bg-slate-700 text-[10px] text-slate-200 border border-slate-700"
              >
                +10% <SkipForward className="w-3 h-3 inline" />
              </button>
            </div>
          </div>

          {/* 0-100% Continuous Slider */}
          <div className="flex items-center gap-2 mb-2">
            <input
              type="range"
              min={0}
              max={1}
              step={0.005}
              value={explodeAmount}
              onChange={(e) => setExplodeAmount(parseFloat(e.target.value))}
              className="w-full industrial-slider"
            />
            <select
              value={explodeSpeed}
              onChange={(e) => setExplodeSpeed(parseFloat(e.target.value))}
              title="Disassembly Speed"
              className="bg-[#11161f] border border-slate-700 px-1 py-0.5 text-[10px] font-mono-tech text-slate-300"
            >
              <option value={0.5}>0.5×</option>
              <option value={1.0}>1.0×</option>
              <option value={2.0}>2.0×</option>
            </select>
          </div>

          {/* 6 Disassembly Modes */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
            {EXPLODE_MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setExplodeMode(m)}
                className={`px-1 py-0.5 text-[10px] truncate border transition-colors ${
                  explodeMode === m
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                    : 'bg-[#10151e] text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                {tText(UI_TEXT.bottomBar.explodeModes[m], locale)}
              </button>
            ))}
          </div>
        </div>

        {/* 2. Kinematics & X-Ray Shell Controls (3 cols) */}
        <div className="lg:col-span-3 border border-slate-800 bg-[#090c11] p-2">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
              {tText(UI_TEXT.bottomBar.motionTitle, locale)}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMotionPlaying(!motionPlaying)}
                className={`flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold border ${
                  motionPlaying
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                    : 'bg-amber-500 text-slate-950 border-amber-400'
                }`}
              >
                {motionPlaying ? (
                  <>
                    <Pause className="w-3 h-3" />
                    <span>{locale === 'zh' ? '暂停' : 'Pause'}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />
                    <span>{locale === 'zh' ? '运行' : 'Play'}</span>
                  </>
                )}
              </button>
              <select
                value={motionSpeed}
                onChange={(e) => setMotionSpeed(parseFloat(e.target.value))}
                className="bg-[#11161f] border border-slate-700 px-1 py-0.5 text-[10px] font-mono-tech text-slate-300"
              >
                <option value={0.25}>0.25×</option>
                <option value={0.5}>0.5×</option>
                <option value={1.0}>1.0×</option>
                <option value={1.5}>1.5×</option>
                <option value={2.5}>2.5×</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 mb-1.5">
            <button
              type="button"
              onClick={() => setShellTransparent(!shellTransparent)}
              className={`flex items-center justify-center gap-1 py-1 text-[10px] border ${
                shellTransparent
                  ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-medium'
                  : 'bg-[#10151e] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>{tText(UI_TEXT.bottomBar.shellXray, locale)}</span>
            </button>

            <button
              type="button"
              onClick={() => setHideOuterShell(!hideOuterShell)}
              className={`flex items-center justify-center gap-1 py-1 text-[10px] border ${
                hideOuterShell
                  ? 'bg-rose-500/25 border-rose-400 text-rose-200 font-medium'
                  : 'bg-[#10151e] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <EyeOff className="w-3 h-3" />
              <span>{tText(UI_TEXT.bottomBar.hideShell, locale)}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] text-slate-400 shrink-0">
              {tText(UI_TEXT.bottomBar.globalOpacity, locale)}
            </span>
            <input
              type="range"
              min={0.15}
              max={1.0}
              step={0.05}
              value={globalOpacity}
              onChange={(e) => setGlobalOpacity(parseFloat(e.target.value))}
              className="w-full industrial-slider"
            />
            <span className="text-[10px] font-mono-tech text-slate-300 w-8 text-right">
              {Math.round(globalOpacity * 100)}%
            </span>
          </div>
        </div>

        {/* 3. Multi-Plane Sectioning & Custom Angle Cutaway (4 cols) */}
        <div className="lg:col-span-4 border border-slate-800 bg-[#090c11] p-2">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-1.5">
              <Scissors className="w-3.5 h-3.5 text-sky-400" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                {tText(UI_TEXT.bottomBar.sectionTitle, locale)}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => updateSection({ stencilCap: !section.stencilCap })}
                className={`px-1.5 py-0.5 text-[10px] border ${
                  section.stencilCap
                    ? 'border-amber-500/50 text-amber-300 bg-amber-500/10'
                    : 'border-slate-700 text-slate-500'
                }`}
              >
                {tText(UI_TEXT.bottomBar.sectionCap, locale)}
              </button>
              <button
                type="button"
                onClick={() => updateSection({ enabled: !section.enabled })}
                className={`px-2 py-0.5 text-[10px] font-semibold border ${
                  section.enabled
                    ? 'bg-sky-500 text-slate-950 border-sky-300'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {section.enabled ? 'ON' : 'OFF'}
              </button>
              {section.enabled && (
                <button
                  type="button"
                  onClick={resetSection}
                  title="Reset Section Planes"
                  className="p-0.5 text-slate-400 hover:text-slate-200"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            {/* X, Y, Z Multi-Plane Toggles & Sliders */}
            {(
              [
                {
                  axis: 'X',
                  enKey: 'xEnabled' as const,
                  offKey: 'xOffset' as const,
                  bounds: b.x,
                  color: 'text-amber-400',
                },
                {
                  axis: 'Y',
                  enKey: 'yEnabled' as const,
                  offKey: 'yOffset' as const,
                  bounds: b.y,
                  color: 'text-sky-400',
                },
                {
                  axis: 'Z',
                  enKey: 'zEnabled' as const,
                  offKey: 'zOffset' as const,
                  bounds: b.z,
                  color: 'text-emerald-400',
                },
              ]
            ).map((row) => (
              <div key={row.axis} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateSection({
                      enabled: true,
                      [row.enKey]: !section[row.enKey],
                    })
                  }
                  className={`w-5 h-4 text-[10px] font-mono-tech border flex items-center justify-center ${
                    section.enabled && section[row.enKey]
                      ? `${row.color} border-current bg-slate-800`
                      : 'text-slate-500 border-slate-800 bg-[#0d1118]'
                  }`}
                >
                  {row.axis}
                </button>
                <input
                  type="range"
                  min={row.bounds[0]}
                  max={row.bounds[1]}
                  step={0.004}
                  value={section[row.offKey]}
                  onChange={(e) =>
                    updateSection({
                      enabled: true,
                      [row.enKey]: true,
                      [row.offKey]: parseFloat(e.target.value),
                    })
                  }
                  className="flex-1 industrial-slider"
                />
                <span className="text-[10px] font-mono-tech text-slate-400 w-12 text-right">
                  {(section[row.offKey] * 1000).toFixed(0)}mm
                </span>
              </div>
            ))}

            {/* Custom Angled Plane Toggle & Yaw */}
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  updateSection({
                    enabled: true,
                    customEnabled: !section.customEnabled,
                  })
                }
                className={`px-1.5 h-4 text-[9px] font-mono-tech border ${
                  section.enabled && section.customEnabled
                    ? 'text-amber-300 border-amber-400 bg-amber-950/40'
                    : 'text-slate-500 border-slate-800'
                }`}
              >
                {tText(UI_TEXT.bottomBar.customPlane, locale)}
              </button>
              <input
                type="range"
                min={-180}
                max={180}
                step={5}
                value={section.customYawDeg}
                onChange={(e) =>
                  updateSection({
                    enabled: true,
                    customEnabled: true,
                    customYawDeg: parseFloat(e.target.value),
                  })
                }
                className="flex-1 industrial-slider"
              />
              <span className="text-[10px] font-mono-tech text-slate-400 w-12 text-right">
                {section.customYawDeg.toFixed(0)}°
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
