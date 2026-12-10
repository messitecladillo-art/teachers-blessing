import React from 'react';
import { createPortal } from 'react-dom';
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassCard, GlassLens } from './liquid-glass';
import {
  LECTURER_PERSONAS,
  SPEECH_RATE_OPTIONS,
  neuralSpeech,
  useNeuralSpeech,
} from '../services/neuralSpeechPlayer';
import { useAnimatedPresence } from '../utils/motion';

export const NeuralVoiceDock: React.FC = () => {
  const speech = useNeuralSpeech();
  const isVisible = speech.status !== 'idle' && Boolean(speech.activeKey);
  const { mounted, phase } = useAnimatedPresence(isVisible, 240);

  if (!mounted || typeof document === 'undefined') return null;

  const activePersona = LECTURER_PERSONAS.find((p) => p.id === speech.voiceId) || LECTURER_PERSONAS[0];
  const nextRate = () => {
    const idx = SPEECH_RATE_OPTIONS.findIndex((r) => Math.abs(r.value - speech.rate) < 0.03);
    const next = SPEECH_RATE_OPTIONS[(idx + 1) % SPEECH_RATE_OPTIONS.length];
    neuralSpeech.setRate(next.value);
  };

  return createPortal(
    <div
      className={`hk-neural-voice-rail no-print ${phase}`}
      data-testid="neural-voice-dock"
      role="region"
      aria-label="课堂拟人语音领读控制台"
    >
      <GlassCard
        blur={6}
        tint={0.82}
        className="hk-neural-voice-capsule relative isolate rounded-[24px]"
      >
        <div className="hk-neural-voice-top">
          <div className="hk-neural-voice-status">
            <span
              className={`hk-voice-eq ${speech.status === 'playing' ? 'is-playing' : speech.status === 'loading' ? 'is-loading' : ''}`}
              aria-hidden="true"
            >
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="hk-neural-voice-title">{speech.title || '课堂拟人领读'}</span>
            <span className="hk-neural-voice-badge">
              {speech.status === 'loading'
                ? '正在合成音色…'
                : speech.mode === 'neural'
                  ? `${activePersona.shortLabel} · 拟人讲师`
                  : `${activePersona.shortLabel} · 极速朗读`}
            </span>
            {speech.clauses.length > 1 && (
              <span className="hk-neural-voice-step mono-num">
                {Math.min(speech.clauseIndex + 1, speech.clauses.length)}/{speech.clauses.length}
              </span>
            )}
          </div>

          <div className="hk-neural-voice-controls">
            {/* Lecturer persona segmented lens */}
            <div
              role="radiogroup"
              aria-label="切换讲师音色"
              data-glass-host=""
              className="hk-voice-persona-tabs relative isolate inline-flex items-center gap-0.5 rounded-full bg-black/[0.05] p-0.5 dark:bg-white/[0.09]"
            >
              <GlassLens value={speech.voiceId} />
              {LECTURER_PERSONAS.map((p) => {
                const selected = p.id === speech.voiceId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    title={`${p.label}（${p.scene}）`}
                    data-testid={`voice-persona-${p.id}`}
                    onClick={() => neuralSpeech.setVoice(p.id)}
                    className={`hk-voice-persona-pill relative inline-flex cursor-pointer items-center justify-center rounded-full font-semibold whitespace-nowrap select-none ${
                      selected
                        ? 'text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500'
                        : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {selected && (
                      <span
                        aria-hidden="true"
                        data-glass-highlight=""
                        className="absolute inset-0 rounded-full bg-white shadow-xs dark:bg-neutral-700 [[data-glass-moving]_&]:opacity-0"
                      />
                    )}
                    <span className="relative z-20">{p.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Unified Liquid Glass transport group */}
            <GlassButtonGroup size="sm" material="clear" tint={0.55} aria-label="语音播放控制">
              <GlassButtonGroupItem
                aria-label={speech.status === 'paused' ? '继续朗读' : '暂停朗读'}
                data-testid="neural-voice-pause-btn"
                onClick={() => neuralSpeech.togglePause()}
                disabled={speech.status === 'loading'}
              >
                {speech.status === 'paused' ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M7 5.5v13l11-6.5-11-6.5z" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="5" width="4" height="14" rx="1.2" />
                    <rect x="14" y="5" width="4" height="14" rx="1.2" />
                  </svg>
                )}
              </GlassButtonGroupItem>

              <GlassButtonGroupItem
                aria-label={`切换朗读语速，当前 ${speech.rate} 倍速`}
                data-testid="neural-voice-rate-btn"
                onClick={nextRate}
              >
                <span className="mono-num" style={{ fontSize: 12, fontWeight: 700 }}>
                  {speech.rate}x
                </span>
              </GlassButtonGroupItem>

              {speech.canDownload && (
                <>
                  <GlassButtonGroupSeparator />
                  <GlassButtonGroupItem
                    aria-label="下载本段讲师音频"
                    reveal="下载音频"
                    data-testid="neural-voice-download-btn"
                    disabled={speech.downloading}
                    onClick={() => {
                      void neuralSpeech.downloadCurrentMp3();
                    }}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 4v11" />
                      <path d="m7.5 11.5 4.5 4.5 4.5-4.5" />
                      <path d="M5 19.5h14" />
                    </svg>
                  </GlassButtonGroupItem>
                </>
              )}

              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem
                aria-label="停止朗读"
                data-testid="neural-voice-stop-btn"
                onClick={() => neuralSpeech.stop()}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>
        </div>

        {speech.currentClause && (
          <div key={`${speech.activeKey}-${speech.clauseIndex}`} data-glass-in="" className="hk-neural-voice-subtitle">
            {speech.currentClause}
          </div>
        )}
      </GlassCard>
    </div>,
    document.body
  );
};
