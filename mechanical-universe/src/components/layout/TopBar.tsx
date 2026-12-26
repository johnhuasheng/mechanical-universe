import {
  Compass,
  Cpu,
  Film,
  Globe,
  Maximize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ALL_EXHIBITS, HALLS } from '../../data';
import { tText, UI_TEXT } from '../../i18n/translations';
import { useMuseumStore } from '../../store/useMuseumStore';
import type { AppMode, QualityTier } from '../../types/museum';

export function TopBar() {
  const locale = useMuseumStore((s) => s.locale);
  const quality = useMuseumStore((s) => s.quality);
  const appMode = useMuseumStore((s) => s.appMode);
  const activeHallId = useMuseumStore((s) => s.activeHallId);
  const activeExhibitId = useMuseumStore((s) => s.activeExhibitId);
  const globalSearchQuery = useMuseumStore((s) => s.globalSearchQuery);
  const leftPanelOpen = useMuseumStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useMuseumStore((s) => s.rightPanelOpen);
  const bottomBarOpen = useMuseumStore((s) => s.bottomBarOpen);

  const setLocale = useMuseumStore((s) => s.setLocale);
  const setQuality = useMuseumStore((s) => s.setQuality);
  const setAppMode = useMuseumStore((s) => s.setAppMode);
  const selectHall = useMuseumStore((s) => s.selectHall);
  const selectExhibit = useMuseumStore((s) => s.selectExhibit);
  const selectPart = useMuseumStore((s) => s.selectPart);
  const setGlobalSearch = useMuseumStore((s) => s.setGlobalSearch);
  const togglePanel = useMuseumStore((s) => s.togglePanel);

  const [searchFocused, setSearchFocused] = useState(false);

  // Unified search across exhibits AND individual mechanical parts
  const searchResults = useMemo(() => {
    const q = globalSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{
      kind: 'exhibit' | 'part';
      exhibitId: string;
      partNode?: string;
      title: string;
      sub: string;
      ready: boolean;
    }> = [];

    for (const ex of ALL_EXHIBITS) {
      if (
        ex.name.zh.toLowerCase().includes(q) ||
        ex.name.en.toLowerCase().includes(q) ||
        ex.codeName.toLowerCase().includes(q)
      ) {
        hits.push({
          kind: 'exhibit',
          exhibitId: ex.id,
          title: tText(ex.name, locale),
          sub: ex.codeName,
          ready: ex.status === 'ready',
        });
      }
      for (const p of ex.parts) {
        if (
          p.name.zh.toLowerCase().includes(q) ||
          p.name.en.toLowerCase().includes(q) ||
          p.material.zh.toLowerCase().includes(q) ||
          p.material.code.toLowerCase().includes(q)
        ) {
          hits.push({
            kind: 'part',
            exhibitId: ex.id,
            partNode: p.nodeName,
            title: tText(p.name, locale),
            sub: `${tText(ex.name, locale)} · ${p.material.code}`,
            ready: true,
          });
        }
      }
      if (hits.length >= 12) break;
    }
    return hits.slice(0, 10);
  }, [globalSearchQuery, locale]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <header className="relative z-30 h-12 w-full bg-[#0c1016]/95 border-b border-slate-700/45 px-3 flex items-center justify-between gap-2 backdrop-blur-md">
      {/* Brand Identity */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="w-7 h-7 bg-amber-500/15 border border-amber-500/60 flex items-center justify-center">
          <Cpu className="w-4 h-4 text-amber-400" />
        </div>
        <div className="leading-tight">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-bold tracking-wider text-slate-100">
              {tText(UI_TEXT.appTitle, locale)}
            </span>
            <span className="hidden xl:inline text-[10px] font-mono-tech uppercase tracking-widest text-amber-400/90">
              MECHANICAL UNIVERSE
            </span>
          </div>
          <p className="hidden md:block text-[10px] text-slate-400">
            {tText(UI_TEXT.appSubtitle, locale)}
          </p>
        </div>
      </div>

      {/* 5 Exhibition Halls Selector */}
      <nav className="hidden lg:flex items-center bg-[#090c10] border border-slate-700/45 p-0.5">
        {HALLS.map((hall) => {
          const active = hall.id === activeHallId;
          return (
            <button
              key={hall.id}
              type="button"
              onClick={() => {
                selectHall(hall.id);
                // Switch to first ready exhibit in that hall if current exhibit is in another hall
                const curEx = ALL_EXHIBITS.find((e) => e.id === activeExhibitId);
                if (!curEx || curEx.hallId !== hall.id) {
                  const firstReady = ALL_EXHIBITS.find(
                    (e) => e.hallId === hall.id && e.status === 'ready'
                  );
                  if (firstReady) selectExhibit(firstReady.id);
                }
              }}
              className={`px-2.5 py-1 text-xs font-medium transition-colors border-b-2 ${
                active
                  ? 'bg-slate-800/90 text-amber-300 border-amber-400'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              {tText(hall.name, locale)}
            </button>
          );
        })}
      </nav>

      {/* Global Exhibit & Part Search */}
      <div className="relative flex-1 max-w-xs">
        <div className="flex items-center bg-[#080a0e] border border-slate-700/55 px-2 h-8 focus-within:border-amber-500/70">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-1.5" />
          <input
            type="text"
            value={globalSearchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder={tText(UI_TEXT.searchPlaceholder, locale)}
            className="w-full bg-transparent text-xs text-slate-200 placeholder-slate-500 focus:outline-none"
          />
          {globalSearchQuery && (
            <button
              type="button"
              onClick={() => setGlobalSearch('')}
              className="text-slate-500 hover:text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {searchFocused && searchResults.length > 0 && (
          <div className="absolute left-0 right-0 top-9 bg-[#0e131b] border border-slate-600/60 shadow-2xl max-h-72 overflow-y-auto z-50">
            {searchResults.map((item, i) => (
              <button
                key={`${item.exhibitId}-${item.partNode ?? 'ex'}-${i}`}
                type="button"
                onMouseDown={() => {
                  selectExhibit(item.exhibitId);
                  if (item.partNode) {
                    setTimeout(() => selectPart(item.partNode!, false), 120);
                  }
                  setGlobalSearch('');
                }}
                className="w-full text-left px-3 py-2 border-b border-slate-800/80 hover:bg-slate-800/70 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs text-slate-100 truncate">{item.title}</div>
                  <div className="text-[10px] text-slate-400 truncate">{item.sub}</div>
                </div>
                <span
                  className={`shrink-0 text-[10px] font-mono-tech px-1.5 py-0.5 border ${
                    item.kind === 'part'
                      ? 'border-sky-500/40 text-sky-300 bg-sky-950/40'
                      : item.ready
                      ? 'border-amber-500/40 text-amber-300 bg-amber-950/40'
                      : 'border-slate-600 text-slate-400'
                  }`}
                >
                  {item.kind === 'part'
                    ? locale === 'zh'
                      ? '零件'
                      : 'PART'
                    : item.ready
                    ? locale === 'zh'
                      ? '展品'
                      : '3D'
                    : locale === 'zh'
                    ? '待完善'
                    : 'PLAN'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Mode Switcher: Explore / Assembly / Cruise */}
      <div className="flex items-center bg-[#090c10] border border-slate-700/50 p-0.5 shrink-0">
        {(
          [
            { id: 'explore', icon: Compass, label: UI_TEXT.modes.explore },
            { id: 'assembly', icon: Wrench, label: UI_TEXT.modes.assembly },
            { id: 'cruise', icon: Film, label: UI_TEXT.modes.cruise },
          ] as Array<{ id: AppMode; icon: typeof Compass; label: { zh: string; en: string } }>
        ).map((m) => {
          const Icon = m.icon;
          const active = appMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setAppMode(m.id)}
              className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none ${
                active
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tText(m.label, locale)}</span>
            </button>
          );
        })}
      </div>

      {/* Right Utility Controls: Quality, Language, Panel Toggles, Fullscreen */}
      <div className="flex items-center gap-1.5 shrink-0">
        <select
          aria-label="Graphics Quality"
          value={quality}
          onChange={(e) => setQuality(e.target.value as QualityTier)}
          className="h-7 bg-[#090c10] border border-slate-700/60 px-1.5 text-[11px] text-slate-200 focus:outline-none focus:border-amber-500"
        >
          <option value="low">{tText(UI_TEXT.quality.low, locale)}</option>
          <option value="medium">{tText(UI_TEXT.quality.medium, locale)}</option>
          <option value="high">{tText(UI_TEXT.quality.high, locale)}</option>
          <option value="ultra">{tText(UI_TEXT.quality.ultra, locale)}</option>
        </select>

        <button
          type="button"
          onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}
          title="Switch Language"
          className="h-7 px-2 bg-[#090c10] border border-slate-700/60 hover:border-amber-400/60 text-[11px] font-mono-tech text-slate-200 flex items-center gap-1"
        >
          <Globe className="w-3 h-3 text-amber-400" />
          <span>{locale === 'zh' ? 'EN' : '中文'}</span>
        </button>

        <div className="hidden md:flex items-center border border-slate-700/50 bg-[#090c10]">
          <button
            type="button"
            onClick={() => togglePanel('left')}
            title="Toggle Left Catalog & Part Tree"
            className={`p-1.5 ${leftPanelOpen ? 'text-amber-400' : 'text-slate-500 hover:text-slate-300'}`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => togglePanel('bottom')}
            title="Toggle Bottom Console"
            className={`p-1.5 border-x border-slate-800 ${bottomBarOpen ? 'text-amber-400' : 'text-slate-500 hover:text-slate-300'}`}
          >
            <PanelBottom className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => togglePanel('right')}
            title="Toggle Right Engineering Panel"
            className={`p-1.5 ${rightPanelOpen ? 'text-amber-400' : 'text-slate-500 hover:text-slate-300'}`}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={toggleFullscreen}
          title={tText(UI_TEXT.views.fullscreen, locale)}
          className="h-7 px-2 bg-[#090c10] border border-slate-700/60 hover:border-sky-400/60 text-slate-300 hover:text-sky-300 flex items-center"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
