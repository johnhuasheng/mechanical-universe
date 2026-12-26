import { ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { MuseumViewport } from './components/canvas/MuseumViewport';
import { AutoCruiseDirector } from './components/cruise/AutoCruiseDirector';
import { BottomConsole } from './components/layout/BottomConsole';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { RightSidebar } from './components/layout/RightSidebar';
import { TopBar } from './components/layout/TopBar';
import { ViewportToolbar } from './components/layout/ViewportToolbar';
import { useMuseumStore } from './store/useMuseumStore';

const AssemblyWorkbench = lazy(
  () => import('./components/assembly/AssemblyWorkbench')
);

export function App() {
  const appMode = useMuseumStore((s) => s.appMode);
  const leftPanelOpen = useMuseumStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useMuseumStore((s) => s.rightPanelOpen);
  const bottomBarOpen = useMuseumStore((s) => s.bottomBarOpen);
  const cruiseHideChrome = useMuseumStore((s) => s.cruiseHideChrome);
  const togglePanel = useMuseumStore((s) => s.togglePanel);

  const hideChrome = appMode === 'cruise' && cruiseHideChrome;

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#090b0e] text-slate-100">
      {/* Top Exhibition Navigation & Search Bar */}
      {!hideChrome && <TopBar />}

      {/* Central Workspace: Collapsible Left Tree + Full-Bleed 3D Viewport + Collapsible Right Spec */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {!hideChrome && leftPanelOpen && (
          <div className="hidden md:flex h-full">
            <LeftSidebar />
          </div>
        )}

        {/* Center 3D Studio Viewport */}
        <main className="relative flex-1 min-w-0 h-full overflow-hidden">
          <MuseumViewport />

          {!hideChrome && <ViewportToolbar />}

          {/* Subtle Collapsed Panel Restore Handles */}
          {!hideChrome && !leftPanelOpen && (
            <button
              type="button"
              onClick={() => togglePanel('left')}
              title="Expand Equipment & Part Tree"
              className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 z-20 bg-[#0d1118]/90 border border-l-0 border-slate-700/60 py-3 px-1 text-slate-400 hover:text-amber-400"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {!hideChrome && !rightPanelOpen && (
            <button
              type="button"
              onClick={() => togglePanel('right')}
              title="Expand Engineering Knowledge & Parameters"
              className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 z-20 bg-[#0d1118]/90 border border-r-0 border-slate-700/60 py-3 px-1 text-slate-400 hover:text-amber-400"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          {!hideChrome && !bottomBarOpen && appMode === 'explore' && (
            <button
              type="button"
              onClick={() => togglePanel('bottom')}
              title="Expand Disassembly & Section Console"
              className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 bg-[#0d1118]/90 border border-slate-700/60 px-4 py-1 text-[11px] text-slate-300 hover:text-amber-300 flex items-center gap-1"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span>展开控制台</span>
            </button>
          )}
        </main>

        {!hideChrome && rightPanelOpen && (
          <div className="hidden md:flex h-full">
            <RightSidebar />
          </div>
        )}
      </div>

      {/* Mode-Specific Bottom Console */}
      {!hideChrome && appMode === 'explore' && bottomBarOpen && <BottomConsole />}
      {!hideChrome && appMode === 'assembly' && (
        <Suspense
          fallback={
            <div className="h-24 bg-[#0b1018] border-t border-amber-500/40 flex items-center justify-center text-xs text-amber-300 font-mono-tech">
              Loading Rapier 3D Physics Assembly Engine...
            </div>
          }
        >
          <AssemblyWorkbench />
        </Suspense>
      )}
      {appMode === 'cruise' && <AutoCruiseDirector />}
    </div>
  );
}

export default App;
