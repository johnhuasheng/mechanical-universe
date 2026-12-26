import {
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Filter,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { useMemo } from 'react';
import { getExhibitById, getExhibitsByHall, HALLS } from '../../data';
import { tText, UI_TEXT } from '../../i18n/translations';
import { useMuseumStore } from '../../store/useMuseumStore';
import type { HallId, PartSpec } from '../../types/museum';

export function LeftSidebar() {
  const locale = useMuseumStore((s) => s.locale);
  const activeHallId = useMuseumStore((s) => s.activeHallId);
  const activeExhibitId = useMuseumStore((s) => s.activeExhibitId);
  const partTreeFilter = useMuseumStore((s) => s.partTreeFilter);
  const selectedParts = useMuseumStore((s) => s.selectedParts);
  const hiddenParts = useMuseumStore((s) => s.hiddenParts);
  const isolatedMode = useMuseumStore((s) => s.isolatedMode);

  const selectHall = useMuseumStore((s) => s.selectHall);
  const selectExhibit = useMuseumStore((s) => s.selectExhibit);
  const setPartTreeFilter = useMuseumStore((s) => s.setPartTreeFilter);
  const selectPart = useMuseumStore((s) => s.selectPart);
  const setHoveredPart = useMuseumStore((s) => s.setHoveredPart);
  const togglePartVisibility = useMuseumStore((s) => s.togglePartVisibility);
  const showAllParts = useMuseumStore((s) => s.showAllParts);
  const toggleIsolateSelected = useMuseumStore((s) => s.toggleIsolateSelected);

  const hallExhibits = useMemo(
    () => getExhibitsByHall(activeHallId),
    [activeHallId]
  );
  const exhibit = useMemo(
    () => getExhibitById(activeExhibitId),
    [activeExhibitId]
  );

  // Group parts by functional engineering module
  const groupedParts = useMemo(() => {
    const q = partTreeFilter.trim().toLowerCase();
    const groups = new Map<string, { title: string; items: PartSpec[] }>();
    for (const part of exhibit.parts) {
      if (
        q &&
        !part.name.zh.toLowerCase().includes(q) &&
        !part.name.en.toLowerCase().includes(q) &&
        !part.nodeName.toLowerCase().includes(q)
      ) {
        continue;
      }
      const g = groups.get(part.moduleId) ?? {
        title: tText(part.moduleName, locale),
        items: [],
      };
      g.items.push(part);
      groups.set(part.moduleId, g);
    }
    return Array.from(groups.entries());
  }, [exhibit, partTreeFilter, locale]);

  return (
    <aside className="w-72 shrink-0 h-full bg-[#0d1117]/92 border-r border-slate-700/45 flex flex-col z-20 backdrop-blur-md">
      {/* Mobile / Compact Hall Selector */}
      <div className="lg:hidden p-2 border-b border-slate-800">
        <select
          value={activeHallId}
          onChange={(e) => selectHall(e.target.value as HallId)}
          className="w-full bg-[#090c10] border border-slate-700 px-2 py-1 text-xs text-slate-200"
        >
          {HALLS.map((h) => (
            <option key={h.id} value={h.id}>
              {tText(h.name, locale)}
            </option>
          ))}
        </select>
      </div>

      {/* Upper Half: Hall Equipment Directory */}
      <div className="flex flex-col min-h-0 basis-[44%] border-b border-slate-700/50">
        <div className="px-3 py-2 bg-[#11161f] border-b border-slate-800 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            {tText(UI_TEXT.leftPanel.halls, locale)}
          </span>
          <span className="text-[10px] font-mono-tech text-slate-400">
            {hallExhibits.filter((e) => e.status === 'ready').length}/{hallExhibits.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
          {hallExhibits.map((item) => {
            const isSelected = item.id === activeExhibitId;
            const isReady = item.status === 'ready';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectExhibit(item.id)}
                className={`w-full text-left px-3 py-2 transition-colors flex items-start justify-between gap-2 border-l-2 ${
                  isSelected
                    ? 'bg-amber-500/12 border-l-amber-400 text-slate-100'
                    : 'border-l-transparent hover:bg-slate-800/45 text-slate-300'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">
                    {tText(item.name, locale)}
                  </div>
                  <div className="text-[10px] font-mono-tech text-slate-500 truncate mt-0.5">
                    {item.codeName}
                  </div>
                </div>
                <span
                  className={`shrink-0 mt-0.5 px-1.5 py-0.5 text-[9px] font-mono-tech border ${
                    isReady
                      ? 'border-amber-500/45 bg-amber-500/10 text-amber-300'
                      : 'border-slate-700 bg-slate-900/60 text-slate-500'
                  }`}
                >
                  {isReady
                    ? tText(UI_TEXT.leftPanel.readyBadge, locale)
                    : tText(UI_TEXT.leftPanel.plannedBadge, locale)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lower Half: Mechanical Assembly Part Tree */}
      <div className="flex flex-col min-h-0 flex-1">
        <div className="px-3 py-2 bg-[#11161f] border-b border-slate-800 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            {tText(UI_TEXT.leftPanel.partTree, locale)} ({exhibit.parts.length})
          </span>
          <div className="flex items-center gap-1">
            {selectedParts.length > 0 && (
              <button
                type="button"
                onClick={toggleIsolateSelected}
                title={tText(UI_TEXT.leftPanel.isolateSelected, locale)}
                className={`px-1.5 py-0.5 text-[10px] border ${
                  isolatedMode
                    ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                    : 'border-slate-700 text-sky-400 hover:border-sky-400'
                }`}
              >
                <Crosshair className="w-3 h-3 inline mr-0.5" />
                {isolatedMode
                  ? tText(UI_TEXT.leftPanel.exitIsolate, locale)
                  : locale === 'zh'
                  ? '独显'
                  : 'Solo'}
              </button>
            )}
            {(hiddenParts.length > 0 || isolatedMode) && (
              <button
                type="button"
                onClick={showAllParts}
                title={tText(UI_TEXT.leftPanel.showAll, locale)}
                className="px-1.5 py-0.5 text-[10px] border border-slate-700 text-slate-300 hover:border-amber-400"
              >
                <RotateCcw className="w-3 h-3 inline" />
              </button>
            )}
          </div>
        </div>

        {/* Part Filter Input */}
        <div className="p-2 border-b border-slate-800/80 bg-[#0a0d12]">
          <div className="flex items-center bg-[#11161f] border border-slate-700/50 px-2 h-7">
            <Filter className="w-3 h-3 text-slate-500 mr-1.5 shrink-0" />
            <input
              type="text"
              value={partTreeFilter}
              onChange={(e) => setPartTreeFilter(e.target.value)}
              placeholder={tText(UI_TEXT.leftPanel.partFilter, locale)}
              className="w-full bg-transparent text-[11px] text-slate-200 placeholder-slate-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Grouped Tree Nodes */}
        <div className="flex-1 overflow-y-auto p-1.5 space-y-2">
          {groupedParts.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              {exhibit.status === 'planned'
                ? locale === 'zh'
                  ? '该展品三维零件树待完善'
                  : 'Part tree pending verified CAD'
                : locale === 'zh'
                ? '无匹配机械零件'
                : 'No matching parts'}
            </div>
          ) : (
            groupedParts.map(([modId, grp]) => (
              <div key={modId} className="border border-slate-800/80 bg-[#0b0e14]/70">
                <div className="px-2 py-1 bg-[#131923] text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                  <ChevronRight className="w-3 h-3 text-amber-400/80" />
                  <span className="truncate">{grp.title}</span>
                </div>
                <div className="divide-y divide-slate-800/40">
                  {grp.items.map((part) => {
                    const isSel = selectedParts.includes(part.nodeName);
                    const isHid = hiddenParts.includes(part.nodeName);
                    return (
                      <div
                        key={part.nodeName}
                        onMouseEnter={() => setHoveredPart(part.nodeName)}
                        onMouseLeave={() => setHoveredPart(null)}
                        className={`flex items-center justify-between px-2 py-1.5 text-xs transition-colors ${
                          isSel
                            ? 'bg-amber-500/20 text-amber-200'
                            : isHid
                            ? 'text-slate-600 bg-[#080a0e]'
                            : 'text-slate-300 hover:bg-slate-800/50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) =>
                            selectPart(part.nodeName, e.ctrlKey || e.metaKey || e.shiftKey)
                          }
                          className="flex-1 text-left truncate pr-2 flex items-center gap-1.5"
                        >
                          <span className="text-[10px] font-mono-tech text-slate-500 w-4">
                            #{part.assemblyStep}
                          </span>
                          <span className="truncate">{tText(part.name, locale)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePartVisibility(part.nodeName)}
                          title={isHid ? 'Show Part' : 'Hide Part'}
                          className="text-slate-500 hover:text-slate-200 p-0.5 shrink-0"
                        >
                          {isHid ? (
                            <EyeOff className="w-3.5 h-3.5 text-rose-400/80" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
