import RAPIER from '@dimforge/rapier3d-compat';
import {
  Award,
  CheckCircle2,
  Compass,
  HelpCircle,
  Magnet,
  Move,
  RotateCcw,
  Undo2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getExhibitById, READY_EXHIBITS } from '../../data';
import { tText } from '../../i18n/translations';
import {
  getAssemblyScores,
  saveAssemblyScore,
} from '../../storage/museumDb';
import { useMuseumStore } from '../../store/useMuseumStore';
import type { AssemblyRecord } from '../../types/museum';

const SNAP_CAPTURE_RADIUS_M = 0.042; // 42 mm datum capture tolerance
const ANGLE_TOLERANCE_DEG = 8.0; // ±8° keyway/bolt-circle orientation tolerance

export default function AssemblyWorkbench() {
  const locale = useMuseumStore((s) => s.locale);
  const activeExhibitId = useMuseumStore((s) => s.activeExhibitId);
  const assemblyInstalled = useMuseumStore((s) => s.assemblyInstalled);
  const assemblyCandidate = useMuseumStore((s) => s.assemblyCandidate);
  const assemblyDragPos = useMuseumStore((s) => s.assemblyDragPos);
  const assemblyAngleErrorDeg = useMuseumStore((s) => s.assemblyAngleErrorDeg);
  const assemblyMistakes = useMuseumStore((s) => s.assemblyMistakes);
  const assemblyStartedAt = useMuseumStore((s) => s.assemblyStartedAt);
  const assemblyLastFeedback = useMuseumStore((s) => s.assemblyLastFeedback);

  const resetAssemblySession = useMuseumStore((s) => s.resetAssemblySession);
  const pickAssemblyCandidate = useMuseumStore((s) => s.pickAssemblyCandidate);
  const setAssemblyDragTransform = useMuseumStore((s) => s.setAssemblyDragTransform);
  const commitAssemblyPart = useMuseumStore((s) => s.commitAssemblyPart);
  const recordAssemblyMistake = useMuseumStore((s) => s.recordAssemblyMistake);
  const undoAssemblyStep = useMuseumStore((s) => s.undoAssemblyStep);
  const setAppMode = useMuseumStore((s) => s.setAppMode);

  const exhibit = useMemo(() => getExhibitById(activeExhibitId), [activeExhibitId]);
  const assemblyCases = useMemo(
    () => READY_EXHIBITS.filter((e) => e.supportsAssemblyMode),
    []
  );

  const [rapierReady, setRapierReady] = useState(false);
  const [rapierSensorHit, setRapierSensorHit] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [historyScores, setHistoryScores] = useState<AssemblyRecord[]>([]);
  const savedCompletionRef = useRef(false);

  const rapierWorldRef = useRef<RAPIER.World | null>(null);
  const partBodyRef = useRef<RAPIER.RigidBody | null>(null);
  const partColRef = useRef<RAPIER.Collider | null>(null);
  const datumColRef = useRef<RAPIER.Collider | null>(null);

  // Initialize Rapier 3D Physics World for Datum Sensor Intersection Checking
  useEffect(() => {
    let active = true;
    (async () => {
      await RAPIER.init();
      if (!active) return;
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });

      // Datum target sensor sphere at assembly origin (0, 0, 0)
      const datumBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const datumCol = world.createCollider(
        RAPIER.ColliderDesc.ball(SNAP_CAPTURE_RADIUS_M).setSensor(true),
        datumBody
      );

      // Candidate dynamic/kinematic rigid body
      const partBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.12, 0.24)
      );
      const partCol = world.createCollider(
        RAPIER.ColliderDesc.ball(0.008),
        partBody
      );

      rapierWorldRef.current = world;
      datumColRef.current = datumCol;
      partBodyRef.current = partBody;
      partColRef.current = partCol;
      setRapierReady(true);
    })();

    return () => {
      active = false;
      rapierWorldRef.current?.free();
      rapierWorldRef.current = null;
    };
  }, []);

  // Step Rapier world whenever candidate position updates
  useEffect(() => {
    if (
      !rapierReady ||
      !rapierWorldRef.current ||
      !partBodyRef.current ||
      !partColRef.current ||
      !datumColRef.current
    ) {
      return;
    }
    partBodyRef.current.setNextKinematicTranslation({
      x: assemblyDragPos[0],
      y: assemblyDragPos[1],
      z: assemblyDragPos[2],
    });
    rapierWorldRef.current.step();
    const intersecting = rapierWorldRef.current.intersectionPair(
      datumColRef.current,
      partColRef.current
    );
    setRapierSensorHit(intersecting);
  }, [assemblyDragPos, rapierReady]);

  // Load IndexedDB score history
  useEffect(() => {
    getAssemblyScores(exhibit.id).then(setHistoryScores);
    savedCompletionRef.current = false;
  }, [exhibit.id, assemblyStartedAt]);

  const candidateSpec = useMemo(
    () => exhibit.parts.find((p) => p.nodeName === assemblyCandidate) ?? null,
    [exhibit, assemblyCandidate]
  );

  const distMm = useMemo(() => {
    return (
      Math.hypot(assemblyDragPos[0], assemblyDragPos[1], assemblyDragPos[2]) *
      1000
    );
  }, [assemblyDragPos]);

  const allCompleted =
    exhibit.parts.length > 0 &&
    assemblyInstalled.length === exhibit.parts.length;

  const finalScore = useMemo(() => {
    const elapsedSec = Math.max(1, Math.round((Date.now() - assemblyStartedAt) / 1000));
    const timePenalty = Math.max(0, Math.floor((elapsedSec - 90) / 15));
    return Math.max(40, 100 - assemblyMistakes * 8 - timePenalty);
  }, [assemblyMistakes, assemblyStartedAt, assemblyInstalled.length]);

  useEffect(() => {
    if (allCompleted && !savedCompletionRef.current) {
      savedCompletionRef.current = true;
      const durationSec = Math.max(
        1,
        Math.round((Date.now() - assemblyStartedAt) / 1000)
      );
      saveAssemblyScore({
        exhibitId: exhibit.id,
        score: finalScore,
        durationSec,
        mistakes: assemblyMistakes,
        completedAt: new Date().toISOString(),
      }).then(() => getAssemblyScores(exhibit.id).then(setHistoryScores));
    }
  }, [allCompleted, exhibit.id, finalScore, assemblyMistakes, assemblyStartedAt]);

  const handleDatumAutoSnap = () => {
    // Snap directly onto assembly datum (0, 0, 0) & zero angular error
    setAssemblyDragTransform([0, 0, 0], 0);
  };

  const handleVerifyAndInstall = () => {
    if (!candidateSpec) return;

    // 1. Check Shop-Floor Prerequisite Assembly Order!
    const missingPrereqs = candidateSpec.assemblyPrereqs.filter(
      (req) => !assemblyInstalled.includes(req)
    );
    if (missingPrereqs.length > 0) {
      const missingNames = missingPrereqs
        .map((id) => {
          const p = exhibit.parts.find((x) => x.nodeName === id);
          return p ? tText(p.name, locale) : id;
        })
        .join('、');
      recordAssemblyMistake({
        zh: `工序顺序错误：安装【${candidateSpec.name.zh}】前，必须先装配基准前置件：${missingNames}！`,
        en: `Sequence Error: Before [${candidateSpec.name.en}], you must first install prerequisite(s): ${missingNames}!`,
      });
      return;
    }

    // 2. Check Rapier Spatial Datum Capture Tolerance!
    const inSpatialZone =
      rapierSensorHit ||
      Math.hypot(assemblyDragPos[0], assemblyDragPos[1], assemblyDragPos[2]) <=
        SNAP_CAPTURE_RADIUS_M;

    if (!inSpatialZone) {
      recordAssemblyMistake({
        zh: `空间位置超差：当前偏离装配基准中心 ${distMm.toFixed(
          0
        )} mm（允许捕获公差 ≤42 mm）。请拖动零件靠近蓝色线框基准或点击【基准自动吸附】！`,
        en: `Datum Offset Error: Part is ${distMm.toFixed(
          0
        )} mm away from target datum (tolerance ≤42 mm). Move closer to wireframe datum or click [Auto-Snap]!`,
      });
      return;
    }

    // 3. Check Axial Keyway / Flange Orientation Alignment!
    if (Math.abs(assemblyAngleErrorDeg) > ANGLE_TOLERANCE_DEG) {
      recordAssemblyMistake({
        zh: `周向姿态角超差：当前键槽/螺栓孔角度偏差 ${assemblyAngleErrorDeg.toFixed(
          0
        )}°（允许范围 ±8°）。请校正安装角度至 0° 附近！`,
        en: `Orientation Error: Angular misalignment is ${assemblyAngleErrorDeg.toFixed(
          0
        )}° (must be within ±8°). Align angle slider near 0°!`,
      });
      return;
    }

    // Passed all 3 engineering checks!
    commitAssemblyPart(candidateSpec.nodeName, {
      ok: true,
      zh: `工序 #${candidateSpec.assemblyStep}【${candidateSpec.name.zh}】基准校验通过，已完成精密压装！`,
      en: `Step #${candidateSpec.assemblyStep} [${candidateSpec.name.en}] verified and seated onto datum!`,
    });
    setShowHint(false);
  };

  return (
    <section className="z-20 w-full bg-[#0b1018]/96 border-t border-amber-500/40 px-3 py-2.5 backdrop-blur-md">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* Left 4 cols: Assembly Case Switcher & Parts Bin */}
        <div className="lg:col-span-4 border border-slate-800 bg-[#080b10] p-2.5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5" />
              {locale === 'zh' ? '虚拟机械装配实训台' : 'Virtual Assembly Workbench'}
            </span>
            <select
              value={exhibit.id}
              onChange={(e) => resetAssemblySession(e.target.value)}
              className="bg-[#11161f] border border-slate-700 px-2 py-0.5 text-[11px] text-slate-200"
            >
              {assemblyCases.map((c) => (
                <option key={c.id} value={c.id}>
                  {tText(c.name, locale)}
                </option>
              ))}
            </select>
          </div>

          <div className="text-[10px] text-slate-400 mb-1.5 flex items-center justify-between">
            <span>
              {locale === 'zh'
                ? '零件库（点击选择待装零件，注意工艺先后顺序）：'
                : 'Parts Bin (select part in valid shop-floor sequence):'}
            </span>
            <span className="font-mono-tech text-sky-300">
              {assemblyInstalled.length} / {exhibit.parts.length}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 max-h-28 overflow-y-auto pr-1">
            {exhibit.parts.map((part) => {
              const installed = assemblyInstalled.includes(part.nodeName);
              const active = assemblyCandidate === part.nodeName && !installed;
              return (
                <button
                  key={part.nodeName}
                  type="button"
                  disabled={installed}
                  onClick={() => {
                    pickAssemblyCandidate(part.nodeName);
                    // Introduce realistic initial angular alignment challenge on non-base parts
                    const initErr = part.assemblyStep % 2 === 0 ? 18 : 0;
                    const app = part.assemblyApproach;
                    setAssemblyDragTransform(
                      [app[0] * 0.20, app[1] * 0.20 + 0.03, app[2] * 0.20],
                      initErr
                    );
                  }}
                  className={`px-2 py-1 text-left text-[10px] border truncate flex items-center gap-1 ${
                    installed
                      ? 'bg-emerald-950/35 border-emerald-600/40 text-emerald-300/80 cursor-default'
                      : active
                      ? 'bg-sky-500/25 border-sky-400 text-sky-100 font-semibold'
                      : 'bg-[#101620] border-slate-800 text-slate-300 hover:border-amber-400/60'
                  }`}
                >
                  {installed ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="font-mono-tech text-slate-500 shrink-0">
                      •
                    </span>
                  )}
                  <span className="truncate">{tText(part.name, locale)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center 5 cols: 3D Datum Positioning, Orientation & Rapier Snap Controls */}
        <div className="lg:col-span-5 border border-slate-800 bg-[#080b10] p-2.5 flex flex-col justify-between">
          {allCompleted ? (
            <div className="flex items-center justify-between gap-3 h-full px-2">
              <div className="flex items-center gap-3">
                <Award className="w-9 h-9 text-amber-400 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-emerald-300">
                    {locale === 'zh'
                      ? '全部零件精密合装完成！已自动启动运转验收！'
                      : 'Full Assembly Verified! Live Test-Run Engaged!'}
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5 font-mono-tech">
                    {locale === 'zh'
                      ? `工程评分：${finalScore} / 100 分 · 失误 ${assemblyMistakes} 次`
                      : `Engineering Score: ${finalScore} / 100 · Mistakes: ${assemblyMistakes}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => resetAssemblySession()}
                className="px-3 py-1.5 bg-amber-500 text-slate-950 font-semibold text-xs shrink-0"
              >
                {locale === 'zh' ? '再次挑战' : 'Assemble Again'}
              </button>
            </div>
          ) : candidateSpec ? (
            <>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono-tech text-sky-400 mr-2">
                    {locale === 'zh' ? '当前待装件' : 'ACTIVE PART'}:
                  </span>
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {tText(candidateSpec.name, locale)}
                  </span>
                </div>
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-mono-tech border shrink-0 ${
                    rapierSensorHit && Math.abs(assemblyAngleErrorDeg) <= ANGLE_TOLERANCE_DEG
                      ? 'border-emerald-400 bg-emerald-950/50 text-emerald-300'
                      : 'border-amber-500/50 bg-amber-950/30 text-amber-300'
                  }`}
                >
                  Δd={distMm.toFixed(0)}mm | Δθ={assemblyAngleErrorDeg.toFixed(0)}°
                </span>
              </div>

              {/* X / Y / Z Position & Angle Sliders */}
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 my-1">
                {(
                  [
                    { label: 'X', idx: 0 },
                    { label: 'Y', idx: 1 },
                    { label: 'Z', idx: 2 },
                  ] as const
                ).map((ax) => (
                  <div key={ax.label} className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono-tech text-slate-400 w-4">
                      {ax.label}
                    </span>
                    <input
                      type="range"
                      min={-0.28}
                      max={0.28}
                      step={0.005}
                      value={assemblyDragPos[ax.idx]}
                      onChange={(e) => {
                        const next: [number, number, number] = [...assemblyDragPos];
                        next[ax.idx] = parseFloat(e.target.value);
                        setAssemblyDragTransform(next);
                      }}
                      className="flex-1 industrial-slider"
                    />
                  </div>
                ))}

                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono-tech text-amber-400 w-4">
                    θ°
                  </span>
                  <input
                    type="range"
                    min={-60}
                    max={60}
                    step={2}
                    value={assemblyAngleErrorDeg}
                    onChange={(e) =>
                      setAssemblyDragTransform(
                        assemblyDragPos,
                        parseFloat(e.target.value)
                      )
                    }
                    className="flex-1 industrial-slider"
                  />
                </div>
              </div>

              {/* Snap & Install Action Row */}
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={handleDatumAutoSnap}
                  className="px-2.5 py-1 bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/60 text-[11px] text-sky-200 flex items-center gap-1"
                >
                  <Magnet className="w-3.5 h-3.5" />
                  {locale === 'zh' ? '基准自动吸附' : 'Datum Auto-Snap'}
                </button>

                <button
                  type="button"
                  onClick={handleVerifyAndInstall}
                  className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1"
                >
                  <Move className="w-3.5 h-3.5" />
                  {locale === 'zh' ? '校验顺序与姿态并压装' : 'Verify & Install Part'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowHint(!showHint)}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300 flex items-center gap-1"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                  {locale === 'zh' ? '提示' : 'Hint'}
                </button>
              </div>
            </>
          ) : null}
        </div>

        {/* Right 3 cols: Real-Time Inspection Feedback, Undo, Reset & Scoreboard */}
        <div className="lg:col-span-3 border border-slate-800 bg-[#080b10] p-2.5 flex flex-col justify-between">
          <div className="space-y-1.5">
            {showHint && candidateSpec && (
              <div className="p-2 bg-amber-950/35 border border-amber-500/40 text-[11px] text-amber-200 leading-snug">
                {tText(candidateSpec.assemblyHint, locale)}
              </div>
            )}

            {assemblyLastFeedback ? (
              <div
                className={`p-2 border text-[11px] leading-snug flex items-start gap-1.5 ${
                  assemblyLastFeedback.ok
                    ? 'bg-emerald-950/30 border-emerald-500/45 text-emerald-200'
                    : 'bg-rose-950/35 border-rose-500/50 text-rose-200'
                }`}
              >
                {assemblyLastFeedback.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                )}
                <span>
                  {locale === 'zh'
                    ? assemblyLastFeedback.zh
                    : assemblyLastFeedback.en}
                </span>
              </div>
            ) : (
              <div className="p-2 bg-[#10151e] border border-slate-800 text-[11px] text-slate-400 leading-snug">
                {locale === 'zh'
                  ? 'Rapier 物理基准检测已就绪：请按真实装配工序选择零件、对准蓝色线框基准 (Δd≤42mm, Δθ≤8°) 后执行压装。'
                  : 'Rapier datum sensor active: pick parts in valid order, align to wireframe datum (Δd≤42mm, Δθ≤8°), and install.'}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-800/80 mt-2">
            <div className="text-[10px] font-mono-tech text-slate-400">
              {historyScores.length > 0
                ? `${locale === 'zh' ? '最高纪录' : 'Best'}: ${historyScores[0].score}pts`
                : `${locale === 'zh' ? '失误' : 'Errors'}: ${assemblyMistakes}`}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={undoAssemblyStep}
                disabled={assemblyInstalled.length === 0}
                title="Undo Last Installed Part"
                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[10px] text-slate-200 border border-slate-700 flex items-center gap-1"
              >
                <Undo2 className="w-3 h-3" />
                {locale === 'zh' ? '撤销' : 'Undo'}
              </button>
              <button
                type="button"
                onClick={() => resetAssemblySession()}
                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 border border-slate-700 flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                {locale === 'zh' ? '重装' : 'Reset'}
              </button>
              <button
                type="button"
                onClick={() => setAppMode('explore')}
                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-[10px] text-amber-300 border border-amber-500/40 flex items-center gap-1"
              >
                <Compass className="w-3 h-3" />
                {locale === 'zh' ? '退出' : 'Exit'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
