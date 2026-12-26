import { Box, Camera, Orbit, Tag } from 'lucide-react';
import { tText, UI_TEXT } from '../../i18n/translations';
import { useMuseumStore } from '../../store/useMuseumStore';
import type { CameraPreset } from '../../types/museum';

export function ViewportToolbar() {
  const locale = useMuseumStore((s) => s.locale);
  const cameraPreset = useMuseumStore((s) => s.cameraPreset);
  const orthographic = useMuseumStore((s) => s.orthographic);
  const autoRotate = useMuseumStore((s) => s.autoRotate);
  const showLabels = useMuseumStore((s) => s.showLabels);

  const triggerCameraPreset = useMuseumStore((s) => s.triggerCameraPreset);
  const setOrthographic = useMuseumStore((s) => s.setOrthographic);
  const setAutoRotate = useMuseumStore((s) => s.setAutoRotate);
  const setShowLabels = useMuseumStore((s) => s.setShowLabels);

  return (
    <div className="absolute top-3 right-3 z-10 flex flex-wrap items-center gap-1 bg-[#0b0f16]/88 border border-slate-700/55 p-1 backdrop-blur-md">
      {(
        [
          { id: 'iso', label: UI_TEXT.views.iso },
          { id: 'front', label: UI_TEXT.views.front },
          { id: 'side', label: UI_TEXT.views.side },
          { id: 'top', label: UI_TEXT.views.top },
        ] as Array<{ id: CameraPreset; label: { zh: string; en: string } }>
      ).map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => triggerCameraPreset(v.id)}
          className={`px-2 py-1 text-[10px] font-mono-tech transition-colors ${
            cameraPreset === v.id
              ? 'bg-amber-500/25 text-amber-300 border border-amber-500/50'
              : 'text-slate-300 hover:bg-slate-800 border border-transparent'
          }`}
        >
          {tText(v.label, locale)}
        </button>
      ))}

      <div className="w-px h-4 bg-slate-700/60 mx-0.5" />

      <button
        type="button"
        onClick={() => setOrthographic(!orthographic)}
        title="Switch Perspective / Orthographic Projection"
        className={`px-2 py-1 text-[10px] flex items-center gap-1 border ${
          orthographic
            ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
            : 'text-slate-300 border-transparent hover:bg-slate-800'
        }`}
      >
        {orthographic ? <Box className="w-3 h-3" /> : <Camera className="w-3 h-3" />}
        <span>
          {orthographic
            ? tText(UI_TEXT.bottomBar.orthoCamera, locale)
            : tText(UI_TEXT.bottomBar.perspCamera, locale)}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setAutoRotate(!autoRotate)}
        className={`px-2 py-1 text-[10px] flex items-center gap-1 border ${
          autoRotate
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
            : 'text-slate-300 border-transparent hover:bg-slate-800'
        }`}
      >
        <Orbit className="w-3 h-3" />
        <span>{tText(UI_TEXT.bottomBar.autoRotate, locale)}</span>
      </button>

      <button
        type="button"
        onClick={() => setShowLabels(!showLabels)}
        className={`px-2 py-1 text-[10px] flex items-center gap-1 border ${
          showLabels
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
            : 'text-slate-400 border-transparent hover:bg-slate-800'
        }`}
      >
        <Tag className="w-3 h-3" />
        <span>{tText(UI_TEXT.bottomBar.labelsToggle, locale)}</span>
      </button>
    </div>
  );
}
