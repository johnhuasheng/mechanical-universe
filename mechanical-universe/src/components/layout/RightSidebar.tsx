import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Cpu,
  Eye,
  Focus,
  RotateCcw,
  Save,
  Sliders,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildDefaultParams, getExhibitById } from '../../data';
import { tText, UI_TEXT } from '../../i18n/translations';
import { saveParamPreset } from '../../storage/museumDb';
import { useMuseumStore } from '../../store/useMuseumStore';
import { useEngineeringWorker } from '../../workers/useEngineeringWorker';

export function RightSidebar() {
  const locale = useMuseumStore((s) => s.locale);
  const activeExhibitId = useMuseumStore((s) => s.activeExhibitId);
  const rightTab = useMuseumStore((s) => s.rightTab);
  const selectedParts = useMuseumStore((s) => s.selectedParts);
  const hiddenParts = useMuseumStore((s) => s.hiddenParts);
  const isolatedMode = useMuseumStore((s) => s.isolatedMode);
  const engineCycleRad = useMuseumStore((s) => s.engineCycleRad);

  const setRightTab = useMuseumStore((s) => s.setRightTab);
  const setExhibitParam = useMuseumStore((s) => s.setExhibitParam);
  const resetExhibitParams = useMuseumStore((s) => s.resetExhibitParams);
  const setExplodeMode = useMuseumStore((s) => s.setExplodeMode);
  const startAutoExplode = useMuseumStore((s) => s.startAutoExplode);
  const toggleIsolateSelected = useMuseumStore((s) => s.toggleIsolateSelected);
  const togglePartVisibility = useMuseumStore((s) => s.togglePartVisibility);

  const exhibit = useMemo(() => getExhibitById(activeExhibitId), [activeExhibitId]);
  const rawParams = useMuseumStore((s) => s.paramsByExhibit[activeExhibitId]);
  const params = useMemo(
    () => rawParams ?? buildDefaultParams(exhibit),
    [rawParams, exhibit]
  );

  const { readouts } = useEngineeringWorker(activeExhibitId, params, engineCycleRad);
  const [savedToast, setSavedToast] = useState(false);

  const activePartSpec = useMemo(() => {
    if (selectedParts.length === 0) return null;
    const primary = selectedParts[selectedParts.length - 1];
    return exhibit.parts.find((p) => p.nodeName === primary) ?? null;
  }, [selectedParts, exhibit]);

  const handleSavePreset = async () => {
    await saveParamPreset(exhibit.id, 'custom', params);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <aside className="w-80 xl:w-96 shrink-0 h-full bg-[#0d1117]/92 border-l border-slate-700/45 flex flex-col z-20 backdrop-blur-md">
      {/* Exhibit Header Banner */}
      <div className="px-3.5 py-2.5 bg-[#11161f] border-b border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono-tech uppercase tracking-wider text-amber-400">
            {exhibit.codeName}
          </span>
          <span className="text-[10px] text-slate-400 truncate">
            {tText(exhibit.categoryTag, locale)}
          </span>
        </div>
        <h2 className="text-sm font-bold text-slate-100 mt-0.5 leading-snug">
          {tText(exhibit.name, locale)}
        </h2>
      </div>

      {/* 3-Tab Switcher */}
      <div className="grid grid-cols-3 border-b border-slate-800 bg-[#090c11]">
        {(
          [
            {
              id: 'knowledge',
              icon: BookOpen,
              label: UI_TEXT.rightPanel.knowledgeTab,
            },
            {
              id: 'part',
              icon: Cpu,
              label: UI_TEXT.rightPanel.partInspectTab,
              badge: selectedParts.length > 0 ? selectedParts.length : undefined,
            },
            {
              id: 'params',
              icon: Sliders,
              label: UI_TEXT.rightPanel.paramsTab,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = rightTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRightTab(tab.id)}
              className={`py-2 px-1 text-[11px] font-medium flex items-center justify-center gap-1 border-b-2 transition-colors focus:outline-none ${
                active
                  ? 'border-amber-400 text-amber-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate">{tText(tab.label, locale)}</span>
              {'badge' in tab && tab.badge && (
                <span className="px-1 text-[9px] font-mono-tech bg-amber-500 text-slate-950 font-bold">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs">
        {/* TAB 1: ENGINEERING KNOWLEDGE BASE */}
        {rightTab === 'knowledge' && (
          <>
            <p className="text-slate-300 leading-relaxed bg-[#111722] border border-slate-800 p-2.5">
              {tText(exhibit.summary, locale)}
            </p>

            {exhibit.scaleNote && (
              <div className="p-2 bg-sky-950/30 border border-sky-500/30 text-[11px] text-sky-200 leading-relaxed">
                {tText(exhibit.scaleNote, locale)}
              </div>
            )}

            {/* Honest Simulation Boundary Banner */}
            <div className="p-2.5 bg-amber-950/25 border border-amber-500/35 text-[11px] text-amber-200/90 leading-relaxed flex gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>{tText(exhibit.simulationNotice, locale)}</div>
            </div>

            {(
              [
                {
                  title: UI_TEXT.rightPanel.structure,
                  body: exhibit.overviewKnowledge.structure,
                },
                {
                  title: UI_TEXT.rightPanel.principle,
                  body: exhibit.overviewKnowledge.principle,
                },
                {
                  title: UI_TEXT.rightPanel.material,
                  body: exhibit.overviewKnowledge.materials,
                },
                {
                  title: UI_TEXT.rightPanel.applications,
                  body: exhibit.overviewKnowledge.applications,
                },
                {
                  title: UI_TEXT.rightPanel.failureModes,
                  body: exhibit.overviewKnowledge.failureModes,
                },
              ] as const
            ).map((sec, i) => (
              <div key={i} className="border-t border-slate-800/80 pt-2.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 mb-1">
                  {tText(sec.title, locale)}
                </h4>
                <p className="text-slate-300 leading-relaxed">
                  {tText(sec.body, locale)}
                </p>
              </div>
            ))}

            {/* Mathematical Formulas */}
            {exhibit.overviewKnowledge.formulas.length > 0 && (
              <div className="border-t border-slate-800/80 pt-2.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-sky-400 mb-2">
                  {tText(UI_TEXT.rightPanel.formulas, locale)}
                </h4>
                <div className="space-y-2">
                  {exhibit.overviewKnowledge.formulas.map((f, idx) => (
                    <div
                      key={idx}
                      className="bg-[#080b0f] border border-slate-800 p-2.5"
                    >
                      <div className="text-[11px] font-medium text-slate-200 mb-1">
                        {tText(f.label, locale)}
                      </div>
                      <div className="font-mono-tech text-xs text-amber-300 bg-[#10151e] px-2 py-1.5 border border-slate-800/90 overflow-x-auto">
                        {f.expression}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        {tText(f.note, locale)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* References */}
            {exhibit.overviewKnowledge.references.length > 0 && (
              <div className="border-t border-slate-800/80 pt-2.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  {tText(UI_TEXT.rightPanel.references, locale)}
                </h4>
                <ul className="space-y-1.5">
                  {exhibit.overviewKnowledge.references.map((ref, idx) => (
                    <li
                      key={idx}
                      className="bg-[#0a0d13] border border-slate-800/70 p-2 text-[11px]"
                    >
                      <div className="text-slate-200 font-medium">{ref.title}</div>
                      <div className="text-slate-400 text-[10px] mt-0.5">
                        {ref.authorOrStandard} ({ref.year}) — {tText(ref.note, locale)}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {/* TAB 2: SELECTED MECHANICAL PART INSPECTOR */}
        {rightTab === 'part' && (
          <>
            {!activePartSpec ? (
              <div className="p-5 bg-[#10151e] border border-slate-800 text-slate-400 leading-relaxed text-center">
                {tText(UI_TEXT.rightPanel.noPartSelected, locale)}
              </div>
            ) : (
              <div className="space-y-3">
                {selectedParts.length > 1 && (
                  <div className="px-2.5 py-1.5 bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-200">
                    {locale === 'zh'
                      ? `当前已多选 ${selectedParts.length} 个机械零件（以下显示最新选中件详情）`
                      : `${selectedParts.length} parts multi-selected (showing primary part spec)`}
                  </div>
                )}

                <div className="bg-[#111722] border border-amber-500/40 p-3">
                  <div className="flex items-center justify-between text-[10px] font-mono-tech text-amber-400 mb-1">
                    <span>NODE: {activePartSpec.nodeName}</span>
                    <span>STEP #{activePartSpec.assemblyStep}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-100">
                    {activePartSpec.name.zh}
                  </h3>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {activePartSpec.name.en}
                  </div>
                  <div className="mt-2 pt-2 border-t border-slate-800 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setExplodeMode('isolated');
                        startAutoExplode(0.85);
                      }}
                      className="px-2 py-1 text-[10px] bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/50"
                    >
                      <Focus className="w-3 h-3 inline mr-1" />
                      {locale === 'zh' ? '单独拆离该件' : 'Extract Part'}
                    </button>
                    <button
                      type="button"
                      onClick={toggleIsolateSelected}
                      className={`px-2 py-1 text-[10px] border ${
                        isolatedMode
                          ? 'bg-sky-500 text-slate-950 border-sky-300 font-semibold'
                          : 'bg-slate-800 text-sky-300 border-slate-700'
                      }`}
                    >
                      {isolatedMode
                        ? locale === 'zh'
                          ? '恢复整机显示'
                          : 'Show All'
                        : locale === 'zh'
                        ? '单独观察该件'
                        : 'Isolate Part'}
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePartVisibility(activePartSpec.nodeName)}
                      className="px-2 py-1 text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                    >
                      <Eye className="w-3 h-3 inline mr-1" />
                      {hiddenParts.includes(activePartSpec.nodeName)
                        ? locale === 'zh'
                          ? '取消隐藏'
                          : 'Unhide'
                        : locale === 'zh'
                        ? '隐藏该件'
                        : 'Hide'}
                    </button>
                  </div>
                </div>

                {/* Material Badge */}
                <div className="bg-[#090c11] border border-slate-800 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">
                    {tText(UI_TEXT.rightPanel.material, locale)}
                  </div>
                  <div className="font-mono-tech text-xs text-sky-300 font-semibold">
                    {activePartSpec.material.code}
                  </div>
                  <div className="text-slate-300 mt-0.5">
                    {locale === 'zh'
                      ? activePartSpec.material.zh
                      : activePartSpec.material.en}
                  </div>
                </div>

                {(
                  [
                    {
                      label: UI_TEXT.rightPanel.structure,
                      val: activePartSpec.structure,
                    },
                    {
                      label: UI_TEXT.rightPanel.functionDesc,
                      val: activePartSpec.functionDesc,
                    },
                    {
                      label: UI_TEXT.rightPanel.principle,
                      val: activePartSpec.workingPrinciple,
                    },
                    {
                      label: UI_TEXT.rightPanel.relations,
                      val: activePartSpec.relations,
                    },
                    {
                      label: UI_TEXT.rightPanel.applications,
                      val: activePartSpec.applications,
                    },
                    {
                      label: UI_TEXT.rightPanel.failureModes,
                      val: activePartSpec.failureModes,
                    },
                  ] as const
                ).map((item, idx) => (
                  <div key={idx} className="border-t border-slate-800/80 pt-2">
                    <h4 className="text-[11px] font-semibold text-amber-400/90 mb-0.5">
                      {tText(item.label, locale)}
                    </h4>
                    <p className="text-slate-300 leading-relaxed">
                      {tText(item.val, locale)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* TAB 3: INTERACTIVE ENGINEERING PARAMETERS & COMPUTED READOUTS */}
        {rightTab === 'params' && (
          <>
            {exhibit.status !== 'ready' ? (
              <div className="p-4 bg-[#10151e] border border-slate-800 text-slate-400 text-center">
                {locale === 'zh'
                  ? '待完善展品暂无实时运动学参数控制器'
                  : 'Parameters unavailable for planned exhibit'}
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* Computed Readout Matrix */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-400 flex items-center gap-1">
                      <Calculator className="w-3.5 h-3.5" />
                      {locale === 'zh' ? '实时工程计算读数' : 'Live Engineering Readouts'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {readouts.map((r) => (
                      <div
                        key={r.key}
                        className={`bg-[#090c11] border border-slate-800 p-2 flex flex-col justify-between ${
                          r.value.length > 12 ? 'col-span-2' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] text-slate-400 truncate">
                            {tText(r.label, locale)}
                          </span>
                          <span
                            className={`w-1.5 h-1.5 shrink-0 ${
                              r.kind === 'kinematic_calc'
                                ? 'bg-emerald-400'
                                : 'bg-amber-400'
                            }`}
                            title={
                              r.kind === 'kinematic_calc'
                                ? tText(UI_TEXT.rightPanel.kinematicBadge, locale)
                                : tText(UI_TEXT.rightPanel.indicativeBadge, locale)
                            }
                          />
                        </div>
                        <div className="font-mono-tech text-sm font-bold text-slate-100 my-1 truncate">
                          {r.value}{' '}
                          <span className="text-[10px] font-normal text-slate-400">
                            {r.unit}
                          </span>
                        </div>
                        <div className="text-[9px] font-mono-tech text-slate-500 truncate">
                          {r.formula}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Parameter Kind Legend */}
                  <div className="flex flex-wrap items-center gap-3 mt-2 text-[10px] text-slate-400">
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 bg-emerald-400 inline-block" />
                      {tText(UI_TEXT.rightPanel.kinematicBadge, locale)}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 bg-amber-400 inline-block" />
                      {tText(UI_TEXT.rightPanel.indicativeBadge, locale)}
                    </span>
                  </div>
                </div>

                {/* User Input Parameter Sliders */}
                <div className="border-t border-slate-800 pt-3 space-y-3">
                  {exhibit.paramSliders.map((sl) => {
                    const val = params[sl.key] ?? sl.defaultValue;
                    return (
                      <div
                        key={sl.key}
                        className="bg-[#10151e] border border-slate-800/90 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] font-medium text-slate-200">
                            {tText(sl.label, locale)}
                          </span>
                          <span className="font-mono-tech text-xs text-amber-300 font-semibold shrink-0">
                            {val} {sl.unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={sl.min}
                          max={sl.max}
                          step={sl.step}
                          value={val}
                          onChange={(e) =>
                            setExhibitParam(sl.key, parseFloat(e.target.value))
                          }
                          className="w-full industrial-slider my-1"
                        />
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <span className="text-[10px] text-slate-400 leading-snug">
                            {tText(sl.description, locale)}
                          </span>
                          <span
                            className={`shrink-0 px-1 py-0.5 text-[9px] font-mono-tech border ${
                              sl.kind === 'user_input'
                                ? 'border-sky-500/40 text-sky-300'
                                : 'border-amber-500/40 text-amber-300'
                            }`}
                          >
                            {sl.kind === 'user_input'
                              ? tText(UI_TEXT.rightPanel.userInputBadge, locale)
                              : tText(UI_TEXT.rightPanel.indicativeBadge, locale)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Reset & Save to IndexedDB */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={resetExhibitParams}
                    className="flex-1 py-1.5 px-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 flex items-center justify-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {tText(UI_TEXT.rightPanel.resetParams, locale)}
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    className="py-1.5 px-2.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-[11px] text-amber-300 flex items-center gap-1"
                  >
                    <Save className="w-3 h-3" />
                    {savedToast
                      ? locale === 'zh'
                        ? '已存本地库'
                        : 'Saved IDB'
                      : locale === 'zh'
                      ? '保存预设'
                      : 'Save'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
