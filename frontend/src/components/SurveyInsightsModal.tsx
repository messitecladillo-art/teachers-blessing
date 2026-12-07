import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiJson } from '../services/api';
import { TelemetrySummary } from '../types';
import { cleanUserFacingText, useAnimatedNumber, useAnimatedPresence, useAutoDismiss } from '../utils/motion';
import {
  IconCloseX,
  IconVerifyCheck,
  IconAlertWarn,
  IconSparkPulse,
  IconTrashClean,
} from './EduIcons';

interface SurveyInsightsModalProps {
  open: boolean;
  onClose: () => void;
  onPurged: () => void;
  onOpenVault?: () => void;
}

interface TelemetryResp {
  telemetry: TelemetrySummary;
  survey_benchmarks: {
    sample_n: number;
    normal_students_pct: number;
    college_students_pct: number;
    dual_role_overlap_in_normal: string;
    top_concerns: { label: string; pct: number; countermeasure: string }[];
    teaching_high_demand: { label: string; rate: number; mean: number; very_needed?: number }[];
    learning_high_demand: { label: string; rate: number; mean: number }[];
  };
}

export const SurveyInsightsModal: React.FC<SurveyInsightsModalProps> = ({ open, onClose, onPurged, onOpenVault }) => {
  const { mounted, phase } = useAnimatedPresence(open);
  const [data, setData] = useState<TelemetryResp | null>(null);
  const [purgingKind, setPurgingKind] = useState<'restore' | 'purge' | null>(null);
  const purging = purgingKind !== null;
  const [confirmAction, setConfirmAction] = useState<'restore' | 'purge' | null>(null);
  const [notice, setNotice] = useState('');
  const [noticeSeq, setNoticeSeq] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  useAutoDismiss(confirmAction, () => setConfirmAction(null), 4000);
  useAutoDismiss(notice, () => setNotice(''), 4000, noticeSeq);

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const focusedOnOpenRef = useRef(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      focusedOnOpenRef.current = false;
    } else if (!open && wasOpenRef.current) {
      focusedOnOpenRef.current = false;
      const returnEl = prevFocusRef.current;
      prevFocusRef.current = null;
      if (returnEl) {
        window.requestAnimationFrame(() => {
          if (returnEl.isConnected) returnEl.focus();
        });
      }
    }
    wasOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open || !mounted || focusedOnOpenRef.current) return;
    focusedOnOpenRef.current = true;
    window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });
  }, [open, mounted]);

  const tel = data?.telemetry;
  const { value: animTotalArts } = useAnimatedNumber(tel?.total_artifacts ?? 0, 280);
  const { value: animPassRate } = useAnimatedNumber(Math.round(tel?.verification_pass_rate ?? 100), 280);
  const { value: animRevRate } = useAnimatedNumber(Math.round(tel?.human_revision_rate ?? 0), 280);

  useEffect(() => {
    if (!open) {
      setConfirmAction(null);
      return;
    }
    setNotice('');
    setErrorMsg('');
    apiJson<TelemetryResp>('/api/system/telemetry').then(setData).catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || purgingKind !== null) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (confirmAction) {
          setConfirmAction(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, purgingKind, confirmAction, onClose]);

  if (!mounted || typeof document === 'undefined') return null;

  const handlePurge = async (restoreShowcase: boolean) => {
    setPurgingKind(restoreShowcase ? 'restore' : 'purge');
    setNotice('');
    setErrorMsg('');
    try {
      await apiJson(`/api/system/privacy/purge?restore_showcase=${restoreShowcase}`, { method: 'POST' });
      const fresh = await apiJson<TelemetryResp>('/api/system/telemetry');
      setData(fresh);
      onPurged();
      setNotice(
        restoreShowcase
          ? '✓ 已重置并恢复全套示范课程与样本文件'
          : '✓ 已彻底清除全部本机保存记录与生成文件'
      );
      setNoticeSeq((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '数据清理操作失败，请稍后重试');
    } finally {
      setPurgingKind(null);
    }
  };

  const bench = data?.survey_benchmarks;

  return createPortal(
    <div
      className={`modal-backdrop ${phase}`}
      onClick={() => {
        if (!purging) onClose();
      }}
      data-testid="survey-insights-modal"
    >
      <div
        className={`modal-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="survey-insights-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <h2 id="survey-insights-modal-title" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
              使用统计与本地数据管理
            </h2>
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
              实时汇总学习与备课产出，随时导出或一键清理本机记录
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="关闭统计面板"
            disabled={purging}
            onClick={onClose}
          >
            <IconCloseX size={20} />
          </button>
        </div>

        {errorMsg && (
          <div className="callout-danger hk-stage-swap" style={{ marginBottom: 14, fontSize: 12.5 }}>
            {errorMsg}
          </div>
        )}
        {notice && (
          <div className="callout-verified hk-stage-swap" style={{ marginBottom: 14, fontSize: 12.5 }}>
            {notice}
          </div>
        )}

        {/* Live Telemetry Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div
            className="card-compact"
            role={onOpenVault ? 'button' : undefined}
            tabIndex={onOpenVault ? 0 : undefined}
            aria-label={onOpenVault ? '打开已生成文件库' : undefined}
            onClick={
              onOpenVault
                ? () => {
                    onClose();
                    onOpenVault();
                  }
                : undefined
            }
            onKeyDown={
              onOpenVault
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onClose();
                      onOpenVault();
                    }
                  }
                : undefined
            }
            style={{ background: 'var(--accent-soft)', cursor: onOpenVault ? 'pointer' : undefined }}
            data-testid="insights-open-vault-card"
          >
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>已生成文件</span>
              {onOpenVault && <span style={{ color: 'var(--accent)', fontWeight: 700 }}>查看 →</span>}
            </div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--accent)', marginTop: 4 }} className="mono-num tabular-nums">
              {data ? animTotalArts : '—'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>课件 / 教案 / 试卷 / 导图</div>
          </div>
          <div className="card-compact" style={{ background: 'var(--success-soft)' }}>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>计算与版式核对率</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--success)', marginTop: 4 }} className="mono-num tabular-nums">
              {data ? `${animPassRate}%` : '—'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>自动验算与排版检查</div>
          </div>
          <div className="card-compact" style={{ background: 'var(--warn-soft)' }}>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>人工修订比例</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--warn)', marginTop: 4 }} className="mono-num tabular-nums">
              {data ? `${animRevRate}%` : '—'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>支持逐段与画布修改</div>
          </div>
          <div className="card-compact" style={{ background: 'var(--bg-subtle)' }}>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>平均处理耗时</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--ink-primary)', marginTop: 4 }} className="mono-num tabular-nums">
              {data ? `${tel?.avg_generation_sec ?? 0}s` : '—'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>分阶段进度实时展示</div>
          </div>
        </div>

        {/* Survey Pain Points -> Implemented Countermeasures */}
        {bench && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 16, marginBottom: 20 }}>
            <div className="card-compact">
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <IconAlertWarn size={16} color="var(--warn)" />
                核心品质与隐私保障
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {bench.top_concerns.map((item) => (
                  <div key={item.label} style={{ fontSize: 12.5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                      <span>{cleanUserFacingText(item.label)}</span>
                    </div>
                    <div style={{ color: 'var(--ink-muted)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <IconVerifyCheck size={13} color="var(--success)" />
                      <span>{cleanUserFacingText(item.countermeasure)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card-compact">
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <IconSparkPulse size={16} color="var(--accent)" />
                会员与学习积分方案概览
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg-subtle)' }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>免费体验版</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--success)', margin: '4px 0' }}>¥0</div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.5 }}>赠送 360 初始积分 + 每日签到领积分</div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--accent-soft)', border: '1px solid var(--accent-ring)' }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>知学进阶会员</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--accent)', margin: '4px 0' }}>¥19/月</div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>日常答疑免扣积分 + 1,500 备课学习积分</div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg-subtle)' }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>知学教研尊享</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--ink-primary)', margin: '4px 0' }}>¥69/学期</div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.5 }}>日常答疑免扣积分 + 6,000 课程与诊断积分</div>
                </div>
              </div>
              <div style={{ marginTop: 10, fontSize: 11.5, color: 'var(--ink-muted)' }}>
                注：无需任何配置即可开箱使用，可在顶部积分栏随时签到或补充加油包。
              </div>
            </div>
          </div>
        )}

        {/* Privacy Data Purge Controls */}
        <div
          className="card-compact"
          style={{
            background: 'var(--danger-soft)',
            borderColor: 'var(--border-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--danger)' }}>
              数据隐私与本地清理
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
              支持一键彻底清除本地保存的记录、上传资料与生成文件。
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {confirmAction === 'restore' ? (
              <span className="hk-inline-confirm">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={purging}
                  onClick={() => {
                    setConfirmAction(null);
                    void handlePurge(true);
                  }}
                >
                  确认重置为示范内容
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={purging}
                  onClick={() => setConfirmAction(null)}
                >
                  取消
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={purging}
                onClick={() => setConfirmAction('restore')}
              >
                {purgingKind === 'restore' ? '正在恢复示范包…' : '重置并恢复示范包'}
              </button>
            )}
            {confirmAction === 'purge' ? (
              <span className="hk-inline-confirm">
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  disabled={purging}
                  onClick={() => {
                    setConfirmAction(null);
                    void handlePurge(false);
                  }}
                  data-testid="btn-purge-all-data"
                >
                  确认彻底清除
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={purging}
                  onClick={() => setConfirmAction(null)}
                >
                  取消
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-danger-soft btn-sm"
                disabled={purging}
                onClick={() => setConfirmAction('purge')}
                data-testid="btn-purge-all-data"
              >
                <IconTrashClean size={14} /> {purgingKind === 'purge' ? '正在彻底清除…' : '一键彻底清除全部数据'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
