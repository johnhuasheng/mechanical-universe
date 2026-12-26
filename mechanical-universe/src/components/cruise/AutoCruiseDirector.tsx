import {
  Eye,
  EyeOff,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { getExhibitById } from '../../data';
import { tText } from '../../i18n/translations';
import { useMuseumStore } from '../../store/useMuseumStore';

export function AutoCruiseDirector() {
  const locale = useMuseumStore((s) => s.locale);
  const activeExhibitId = useMuseumStore((s) => s.activeExhibitId);
  const cruiseStageIndex = useMuseumStore((s) => s.cruiseStageIndex);
  const cruisePlaying = useMuseumStore((s) => s.cruisePlaying);
  const cruiseStageElapsed = useMuseumStore((s) => s.cruiseStageElapsed);
  const cruiseSpeed = useMuseumStore((s) => s.cruiseSpeed);
  const cruiseHideChrome = useMuseumStore((s) => s.cruiseHideChrome);
  const cruiseVoiceEnabled = useMuseumStore((s) => s.cruiseVoiceEnabled);
  const cruiseBgmEnabled = useMuseumStore((s) => s.cruiseBgmEnabled);

  const setCruiseStage = useMuseumStore((s) => s.setCruiseStage);
  const setCruisePlaying = useMuseumStore((s) => s.setCruisePlaying);
  const stopCruise = useMuseumStore((s) => s.stopCruise);
  const setCruiseSpeed = useMuseumStore((s) => s.setCruiseSpeed);
  const setCruiseHideChrome = useMuseumStore((s) => s.setCruiseHideChrome);
  const setCruiseVoiceEnabled = useMuseumStore((s) => s.setCruiseVoiceEnabled);
  const setCruiseBgmEnabled = useMuseumStore((s) => s.setCruiseBgmEnabled);

  const exhibit = useMemo(() => getExhibitById(activeExhibitId), [activeExhibitId]);
  const stages = exhibit.cruiseStages;
  const currentStage = stages[cruiseStageIndex] ?? stages[0];

  // Optional Web Speech API Narration on Stage Change
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (!cruiseVoiceEnabled || !cruisePlaying || !currentStage) return;

    const text = `${tText(currentStage.title, locale)}。${tText(
      currentStage.subtitle,
      locale
    )}`;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = locale === 'zh' ? 'zh-CN' : 'en-US';
    utter.rate = Math.min(1.5, Math.max(0.85, cruiseSpeed));
    window.speechSynthesis.speak(utter);

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [cruiseStageIndex, cruiseVoiceEnabled, cruisePlaying, locale, currentStage, cruiseSpeed]);

  // Optional Procedural Web Audio Studio Documentary Ambient Pad
  const audioCtxRef = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!cruiseBgmEnabled || !cruisePlaying) {
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(0.055, ctx.currentTime + 1.5);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, ctx.currentTime);

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Warm industrial documentary fifth chord (A2=110Hz, E3=164.81Hz, B3=246.94Hz)
    const freqs = [110, 164.81, 220, 246.94];
    const oscs = freqs.map((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      osc.connect(filter);
      osc.start();
      return osc;
    });

    return () => {
      oscs.forEach((o) => {
        try {
          o.stop();
        } catch {
          // ignore
        }
      });
      ctx.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, [cruiseBgmEnabled, cruisePlaying]);

  if (!currentStage) return null;

  const progressPct = Math.min(
    100,
    (cruiseStageElapsed / Math.max(1, currentStage.durationSec)) * 100
  );

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex flex-col items-center px-4">
      {/* Documentary Subtitle & Control Card */}
      <div className="pointer-events-auto w-full max-w-3xl bg-[#090d14]/92 border border-slate-600/50 shadow-2xl backdrop-blur-md p-4">
        {/* Stage Indicator Pills */}
        <div className="flex items-center gap-1.5 mb-2.5">
          {stages.map((st, idx) => {
            const active = idx === cruiseStageIndex;
            const passed = idx < cruiseStageIndex;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setCruiseStage(idx)}
                className="flex-1 group"
                title={tText(st.title, locale)}
              >
                <div className="h-1.5 w-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      active
                        ? 'bg-amber-400'
                        : passed
                        ? 'bg-amber-500/55 w-full'
                        : 'w-0'
                    }`}
                    style={active ? { width: `${progressPct}%` } : undefined}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Documentary Narration Text */}
        <div className="mb-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono-tech font-bold uppercase tracking-wider text-amber-400">
              {tText(currentStage.title, locale)}
            </span>
            <span className="text-[10px] font-mono-tech text-slate-400">
              {cruiseStageIndex + 1} / {stages.length} · {tText(exhibit.name, locale)}
            </span>
          </div>
          <p className="text-sm text-slate-100 leading-relaxed mt-1">
            {tText(currentStage.subtitle, locale)}
          </p>
        </div>

        {/* Playback, Speed, Voice, BGM & Clean Cinema Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCruiseStage(cruiseStageIndex - 1)}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
              title={locale === 'zh' ? '上一站' : 'Previous Station'}
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setCruisePlaying(!cruisePlaying)}
              className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1"
            >
              {cruisePlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>{locale === 'zh' ? '暂停巡航' : 'Pause'}</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>{locale === 'zh' ? '继续巡航' : 'Resume'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCruiseStage(cruiseStageIndex + 1)}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
              title={locale === 'zh' ? '下一站' : 'Next Station'}
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <select
              value={cruiseSpeed}
              onChange={(e) => setCruiseSpeed(parseFloat(e.target.value))}
              className="bg-[#11161f] border border-slate-700 px-1.5 py-1 text-[11px] font-mono-tech text-slate-300"
            >
              <option value={0.6}>0.6×</option>
              <option value={1.0}>1.0×</option>
              <option value={1.5}>1.5×</option>
              <option value={2.0}>2.0×</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCruiseVoiceEnabled(!cruiseVoiceEnabled)}
              className={`px-2 py-1 text-[11px] border flex items-center gap-1 ${
                cruiseVoiceEnabled
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              {cruiseVoiceEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span>{locale === 'zh' ? '语音讲解' : 'Narration'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCruiseBgmEnabled(!cruiseBgmEnabled)}
              className={`px-2 py-1 text-[11px] border flex items-center gap-1 ${
                cruiseBgmEnabled
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>{locale === 'zh' ? '环境配乐' : 'Ambient'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCruiseHideChrome(!cruiseHideChrome)}
              className={`px-2 py-1 text-[11px] border flex items-center gap-1 ${
                cruiseHideChrome
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-slate-100'
              }`}
            >
              {cruiseHideChrome ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>
                {cruiseHideChrome
                  ? locale === 'zh'
                    ? '显示界面'
                    : 'Show UI'
                  : locale === 'zh'
                  ? '纯净模式'
                  : 'Clean UI'}
              </span>
            </button>

            <button
              type="button"
              onClick={stopCruise}
              className="px-2.5 py-1 bg-rose-950/50 hover:bg-rose-900/70 border border-rose-500/50 text-[11px] text-rose-200 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{locale === 'zh' ? '退出巡航' : 'Exit'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
