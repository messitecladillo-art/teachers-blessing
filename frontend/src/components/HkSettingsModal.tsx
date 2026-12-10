import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiJson } from '../services/api';
import { BillingSummary, LLMStatusSummary, LearnerWeakTopic, TeacherPreferences } from '../types';
import {
  ThemePreference,
  applyThemePreference,
  cleanUserFacingText,
  getSavedThemePreference,
  useAnimatedNumber,
  useAnimatedPresence,
  useAutoDismiss,
} from '../utils/motion';
import {
  IconCloseX,
  IconDiamondGem,
  IconGiftCheckin,
  IconHintBulb,
  IconSpeakerPlay,
  IconStopSquare,
} from './EduIcons';
import { HkScholarAvatar } from './HkAssets';
import { LECTURER_PERSONAS, neuralSpeech, useNeuralSpeech } from '../services/neuralSpeechPlayer';

interface HkSettingsModalProps {
  open: boolean;
  initialTab?: 'general' | 'memory' | 'model';
  llmStatus: LLMStatusSummary | null;
  onClose: () => void;
  onLlmUpdated: (next: LLMStatusSummary) => void;
  onStartRemediationExam: (examId: string) => void;
  onStartWeakTutor?: (topicTag: string, subject?: string, gradeLevel?: string) => void;
}

function formatLedgerTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  const nowSec = Date.now() / 1000;
  const diffSec = Math.max(0, Math.round(nowSec - ts));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  const dt = new Date(ts * 1000);
  return `${dt.getMonth() + 1}月${dt.getDate()}日`;
}

export const HkSettingsModal: React.FC<HkSettingsModalProps> = ({
  open,
  initialTab = 'general',
  llmStatus,
  onClose,
  onLlmUpdated,
  onStartRemediationExam,
  onStartWeakTutor,
}) => {
  const { mounted, phase } = useAnimatedPresence(open);
  const speechState = useNeuralSpeech();
  const [tab, setTab] = useState<'general' | 'memory' | 'model'>(initialTab);
  const [weakTopics, setWeakTopics] = useState<LearnerWeakTopic[]>([]);
  const [prefs, setPrefs] = useState<TeacherPreferences>({
    preferred_subject: '高中数学',
    preferred_grade: '高二年级',
    preferred_theme: 'porcelain_daylight',
    preferred_slide_count: '7',
    preferred_lesson_type: '45分钟新授课',
    preferred_difficulty: '阶梯递进',
  });
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [themePref, setThemePref] = useState<ThemePreference>(() => getSavedThemePreference());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeSeq, setNoticeSeq] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  useAutoDismiss(notice, () => setNotice(''), 3600, noticeSeq);

  const pushNotice = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setNoticeSeq((n) => n + 1);
  };
  const [makingQuiz, setMakingQuiz] = useState(false);
  const [remediatingWeakId, setRemediatingWeakId] = useState<string | null>(null);
  const [confirmDismissWeakId, setConfirmDismissWeakId] = useState<string | null>(null);
  const [dismissingWeakId, setDismissingWeakId] = useState<string | null>(null);
  const [pendingItemId, setPendingItemId] = useState<string>('');
  const [billing, setBilling] = useState<BillingSummary | null>(llmStatus?.billing || null);
  const [showAllLedger, setShowAllLedger] = useState(false);
  useAutoDismiss(confirmDismissWeakId, () => setConfirmDismissWeakId(null), 4000);
  const settingsBodyRef = useRef<HTMLDivElement | null>(null);
  const tabBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const suppressReturnFocusRef = useRef(false);
  const focusedOnOpenRef = useRef(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      suppressReturnFocusRef.current = false;
      focusedOnOpenRef.current = false;
    } else if (!open && wasOpenRef.current) {
      focusedOnOpenRef.current = false;
      const shouldRestore = !suppressReturnFocusRef.current;
      suppressReturnFocusRef.current = false;
      const returnEl = prevFocusRef.current;
      prevFocusRef.current = null;
      if (shouldRestore && returnEl) {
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
      tabBtnRefs.current[initialTab]?.focus();
    });
  }, [open, mounted, initialTab]);

  const { value: animatedBalance, pulsing: balancePulsing } = useAnimatedNumber(billing?.balance ?? 360, 380);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    settingsBodyRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  useEffect(() => {
    if (llmStatus?.billing) {
      setBilling(llmStatus.billing);
    }
  }, [llmStatus]);

  const syncBillingToParent = (nextBilling: BillingSummary) => {
    setBilling(nextBilling);
    if (llmStatus) {
      onLlmUpdated({ ...llmStatus, billing: nextBilling });
    }
  };

  useEffect(() => {
    if (!open) return;
    setNotice('');
    setErrorMsg('');
    setThemePref(getSavedThemePreference());
    apiJson<{ weak_topics: LearnerWeakTopic[]; preferences: TeacherPreferences }>('/api/agent/memory')
      .then((res) => {
        setWeakTopics(res.weak_topics || []);
        if (res.preferences) {
          const rawDiff = String(res.preferences.preferred_difficulty || '');
          const normDiff =
            rawDiff === '均衡梯度' || !['夯实基础', '阶梯递进', '综合拔高'].includes(rawDiff)
              ? '阶梯递进'
              : rawDiff;
          setPrefs((prev) => ({
            ...prev,
            ...res.preferences,
            preferred_difficulty: normDiff,
          }));
          setMemoryEnabled(res.preferences.memory_enabled !== 'false');
        }
      })
      .catch(() => {});
    apiJson<{ billing: BillingSummary }>('/api/system/billing')
      .then((res) => {
        if (res.billing) syncBillingToParent(res.billing);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const syncPref = () => setThemePref(getSavedThemePreference());
    window.addEventListener('eduforge:theme-change', syncPref);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        saving ||
        makingQuiz ||
        Boolean(remediatingWeakId) ||
        Boolean(dismissingWeakId)
      ) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (confirmDismissWeakId) {
          setConfirmDismissWeakId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('eduforge:theme-change', syncPref);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, saving, makingQuiz, remediatingWeakId, dismissingWeakId, confirmDismissWeakId, onClose]);

  if (!mounted || typeof document === 'undefined') return null;

  const savePrefs = async (next: TeacherPreferences) => {
    setSaving(true);
    setErrorMsg('');
    try {
      await apiJson('/api/agent/memory/preferences', {
        method: 'PUT',
        body: JSON.stringify({ preferences: next }),
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('eduforge:prefs-updated', { detail: next }));
      }
      pushNotice('✓ 已自动保存并同步到各工坊');
    } catch {
      setErrorMsg('保存偏好遇到问题，请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  const handlePrefField = (key: keyof TeacherPreferences, val: string) => {
    const nextPrefs = { ...prefs, [key]: val, memory_enabled: memoryEnabled ? 'true' : 'false' };
    setPrefs(nextPrefs);
    void savePrefs(nextPrefs);
  };

  const handleDailyCheckin = async () => {
    setSaving(true);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ already_checked_in: boolean; added: number; billing: BillingSummary }>(
        '/api/system/billing/checkin',
        { method: 'POST', body: JSON.stringify({}) }
      );
      if (res.billing) syncBillingToParent(res.billing);
      pushNotice(res.already_checked_in ? '今日已签到领取过积分啦' : `签到成功！已到账 +${res.added} 学习积分`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '签到请求失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSubscribeOrTopup = async (itemId: string) => {
    setSaving(true);
    setPendingItemId(itemId);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ message: string; billing: BillingSummary }>(
        '/api/system/billing/subscribe',
        { method: 'POST', body: JSON.stringify({ item_id: itemId }) }
      );
      if (res.billing) syncBillingToParent(res.billing);
      pushNotice(cleanUserFacingText(res.message) || '开通成功');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSaving(false);
      setPendingItemId('');
    }
  };

  const handleRemediationQuiz = async () => {
    setMakingQuiz(true);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ exam_record: { id: string } }>('/api/agent/memory/remediation-quiz', {
        method: 'POST',
        body: JSON.stringify({ topics: weakTopics.slice(0, 3).map((w) => w.topic_tag), count: 4 }),
      });
      if (res.exam_record?.id) {
        suppressReturnFocusRef.current = true;
        onClose();
        onStartRemediationExam(res.exam_record.id);
      }
    } catch {
      setErrorMsg('练习生成失败，请稍后重试');
    } finally {
      setMakingQuiz(false);
    }
  };

  const handleSingleWeakQuiz = async (w: LearnerWeakTopic) => {
    if (makingQuiz || remediatingWeakId) return;
    setRemediatingWeakId(w.id);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ exam_record?: { id: string } }>('/api/agent/memory/remediation-quiz', {
        method: 'POST',
        body: JSON.stringify({ topics: [w.topic_tag], count: 4 }),
      });
      if (res.exam_record?.id) {
        suppressReturnFocusRef.current = true;
        onClose();
        onStartRemediationExam(res.exam_record.id);
      }
    } catch {
      setErrorMsg('专项练习生成失败，请稍后重试');
    } finally {
      setRemediatingWeakId(null);
    }
  };

  const handleDismissWeakTopic = async (w: LearnerWeakTopic) => {
    if (dismissingWeakId) return;
    setDismissingWeakId(w.id);
    setErrorMsg('');
    try {
      await apiJson(`/api/agent/memory/weak-topics/${w.id}`, { method: 'DELETE' });
      setConfirmDismissWeakId(null);
      setWeakTopics((prev) => prev.filter((item) => item.id !== w.id));
      window.dispatchEvent(
        new CustomEvent('eduforge:memory-updated', { detail: { dismissedWeakId: w.id } })
      );
      pushNotice(`✓ 已将「${w.topic_tag}」移出待强化列表`);
    } catch {
      setErrorMsg('移除薄弱点记录失败，请稍后重试');
    } finally {
      setDismissingWeakId(null);
    }
  };

  const isModalBusy =
    saving || makingQuiz || Boolean(remediatingWeakId) || Boolean(dismissingWeakId);

  return createPortal(
    <div
      className={`modal-backdrop ${phase}`}
      onClick={() => {
        if (!isModalBusy) onClose();
      }}
    >
      <div
        className={`hk-settings-split modal-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hk-settings-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="hk-settings-nav"
          role="tablist"
          aria-label="设置分类"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            const order: ('model' | 'general' | 'memory')[] = ['model', 'general', 'memory'];
            if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
              e.preventDefault();
              const curIdx = Math.max(0, order.indexOf(tab));
              const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
              const nextTab = order[(curIdx + delta + order.length) % order.length];
              setTab(nextTab);
              window.requestAnimationFrame(() => tabBtnRefs.current[nextTab]?.focus());
            }
          }}
        >
          <div className="hk-settings-nav-meta" style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', padding: '0 8px 4px' }}>
            账户
          </div>
          <div
            className="hk-settings-nav-meta"
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px 14px', borderBottom: '1px solid var(--border-hairline)', marginBottom: 8 }}
          >
            <HkScholarAvatar size={36} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink-primary)' }}>知学研习者</div>
              <div style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 600 }}>
                {billing?.plan_name || '免费体验版'}
              </div>
            </div>
          </div>

          <div className="hk-settings-nav-meta" style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', padding: '0 8px 4px' }}>
            中心
          </div>
          <button
            ref={(el) => {
              tabBtnRefs.current.model = el;
            }}
            type="button"
            role="tab"
            aria-selected={tab === 'model'}
            tabIndex={tab === 'model' ? 0 : -1}
            className={`hk-nav-item ${tab === 'model' ? 'active' : ''}`}
            onClick={() => setTab('model')}
            data-testid="settings-tab-billing"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <IconDiamondGem size={14} color="var(--accent)" />
              <span>订阅与积分</span>
            </span>
          </button>
          <button
            ref={(el) => {
              tabBtnRefs.current.general = el;
            }}
            type="button"
            role="tab"
            aria-selected={tab === 'general'}
            tabIndex={tab === 'general' ? 0 : -1}
            className={`hk-nav-item ${tab === 'general' ? 'active' : ''}`}
            onClick={() => setTab('general')}
          >
            <span>常规偏好</span>
          </button>
          <button
            ref={(el) => {
              tabBtnRefs.current.memory = el;
            }}
            type="button"
            role="tab"
            aria-selected={tab === 'memory'}
            tabIndex={tab === 'memory' ? 0 : -1}
            className={`hk-nav-item ${tab === 'memory' ? 'active' : ''}`}
            onClick={() => setTab('memory')}
          >
            <span>学习记忆</span>
          </button>
        </div>

        <div ref={settingsBodyRef} className="hk-settings-body">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-hairline)', paddingBottom: 12, marginBottom: 18 }}>
            <h2 id="hk-settings-modal-title" style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
              {tab === 'general' ? '常规偏好' : tab === 'memory' ? '学习记忆' : '会员权益与学习积分'}
            </h2>
            <button type="button" className="btn btn-ghost btn-sm" disabled={isModalBusy} onClick={onClose} aria-label="关闭设置">
              <IconCloseX size={18} />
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

          <div key={tab} className="hk-stage-swap">
          {tab === 'general' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingBottom: 14, borderBottom: '1px solid var(--border-hairline)' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>界面外观模式</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                    实时同步工作台、互动板书与函数三维几何画板配色
                  </div>
                </div>
                <div
                  className="hk-segmented"
                  role="tablist"
                  aria-label="界面外观模式"
                  style={{
                    '--seg-count': 3,
                    '--seg-index': themePref === 'light' ? 0 : themePref === 'dark' ? 1 : 2,
                  } as React.CSSProperties}
                  data-testid="settings-theme-segmented"
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                    e.preventDefault();
                    const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)'));
                    if (tabs.length < 2) return;
                    const curIdx = Math.max(0, tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true'));
                    const nextIdx = (curIdx + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
                    tabs[nextIdx]?.click();
                    tabs[nextIdx]?.focus();
                  }}
                >
                  {(
                    [
                      { id: 'light', label: '浅色' },
                      { id: 'dark', label: '深色' },
                      { id: 'system', label: '跟随系统' },
                    ] as { id: ThemePreference; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={themePref === opt.id}
                      tabIndex={themePref === opt.id ? 0 : -1}
                      className={`hk-segmented-btn ${themePref === opt.id ? 'active' : ''}`}
                      style={{ padding: '5px 12px', fontSize: 12.5 }}
                      onClick={() => {
                        setThemePref(opt.id);
                        applyThemePreference(opt.id);
                      }}
                      data-testid={`settings-theme-${opt.id}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 14, borderBottom: '1px solid var(--border-hairline)' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>对话与薄弱点记忆</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {memoryEnabled ? '已开启：学习轨迹与错题记录会自动贴合讲解深度' : '已关闭：问答与建课不再主动带入过往薄弱点记录'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={memoryEnabled}
                  onClick={() => {
                    const nextVal = !memoryEnabled;
                    setMemoryEnabled(nextVal);
                    const nextPrefs = { ...prefs, memory_enabled: nextVal ? 'true' : 'false' };
                    setPrefs(nextPrefs);
                    void savePrefs(nextPrefs);
                  }}
                  aria-label="切换学习记忆"
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 999,
                    border: 'none',
                    background: memoryEnabled ? 'var(--accent)' : 'var(--border-strong)',
                    position: 'relative',
                    cursor: 'pointer',
                    flexShrink: 0,
                    transition: 'background-color 0.2s var(--ease-out-expo)',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 3,
                      left: 3,
                      width: 18,
                      height: 18,
                      borderRadius: '999px',
                      background: '#ffffff',
                      transform: `translate3d(${memoryEnabled ? 20 : 0}px, 0, 0)`,
                      transition: 'transform 0.22s var(--ease-spring)',
                    }}
                  />
                </button>
              </div>

              <div className="hk-wb-grid-2" style={{ gap: 12 }}>
                <div>
                  <label className="field-label">常用学科</label>
                  <select
                    className="select"
                    value={prefs.preferred_subject}
                    onChange={(e) => handlePrefField('preferred_subject', e.target.value)}
                  >
                    {['高中数学', '高中物理', '高中化学', '高中生物', '高中语文', '高中英语', '初中数学', '大学基础课'].map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">常用学段</label>
                  <select
                    className="select"
                    value={prefs.preferred_grade}
                    onChange={(e) => handlePrefField('preferred_grade', e.target.value)}
                  >
                    {['初二年级', '初三年级', '高一年级', '高二年级', '高三年级', '大学本科'].map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">备课常用课型</label>
                  <select
                    className="select"
                    value={prefs.preferred_lesson_type}
                    onChange={(e) => handlePrefField('preferred_lesson_type', e.target.value)}
                  >
                    {['45分钟新授课', '15分钟微格试讲', '单元复习讲评课', '跨学科主题课'].map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">练习难度梯度</label>
                  <select
                    className="select"
                    value={prefs.preferred_difficulty}
                    onChange={(e) => handlePrefField('preferred_difficulty', e.target.value)}
                  >
                    {['夯实基础', '阶梯递进', '综合拔高'].map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">默认课件页数</label>
                  <select
                    className="select"
                    value={prefs.preferred_slide_count || '7'}
                    onChange={(e) => handlePrefField('preferred_slide_count', e.target.value)}
                    data-testid="settings-pref-slide-count"
                  >
                    {[
                      { val: '5', label: '5 页（微格精讲）' },
                      { val: '6', label: '6 页（标准导入）' },
                      { val: '7', label: '7 页（均衡展开）' },
                      { val: '8', label: '8 页（完整授课）' },
                    ].map((opt) => (
                      <option key={opt.val} value={opt.val}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">默认课件主题</label>
                  <select
                    className="select"
                    value={prefs.preferred_theme || 'porcelain_daylight'}
                    onChange={(e) => handlePrefField('preferred_theme', e.target.value)}
                    data-testid="settings-pref-theme"
                  >
                    {[
                      { val: 'porcelain_daylight', label: '宣白松烟 · 讲席刊印' },
                      { val: 'azure_scholar', label: '云海霁蓝 · 现代教研' },
                      { val: 'emerald_chalkboard', label: '松烟黑板 · 微格讲堂' },
                      { val: 'rational_blueprint', label: '星轨蓝图 · 数理推演' },
                      { val: 'warm_academy', label: '缃帙朱墨 · 书院讲义' },
                    ].map((opt) => (
                      <option key={opt.val} value={opt.val}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--border-hairline)',
                  paddingTop: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink-primary)' }}>课堂拟人讲师音色</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                      用于互动板书领读、课件试讲配音、分步推导精讲与重点速查串讲
                    </div>
                  </div>
                  <span className="badge badge-info">支持随时切换与试听</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                  {LECTURER_PERSONAS.map((p) => {
                    const active = speechState.voiceId === p.id;
                    const auditioning =
                      speechState.status !== 'idle' && speechState.activeKey === `audition:${p.id}`;
                    return (
                      <div
                        key={p.id}
                        onClick={() => neuralSpeech.setVoice(p.id)}
                        role="radio"
                        aria-checked={active}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            neuralSpeech.setVoice(p.id);
                          }
                        }}
                        data-testid={`settings-voice-card-${p.id}`}
                        style={{
                          border: active ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
                          background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          borderRadius: 12,
                          padding: '10px 12px',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                          transition: 'border-color 180ms ease, background 180ms ease',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary)' }}>
                            {p.label}
                          </span>
                          <button
                            type="button"
                            className={`btn btn-sm ${auditioning ? 'btn-danger-soft' : 'btn-surface'}`}
                            style={{ padding: '2px 8px', fontSize: 11.5 }}
                            data-testid={`settings-voice-audition-${p.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (auditioning) {
                                neuralSpeech.stop();
                              } else {
                                neuralSpeech.auditionVoice(p.id);
                              }
                            }}
                          >
                            {auditioning ? <IconStopSquare size={11} /> : <IconSpeakerPlay size={13} />}
                            <span>{auditioning ? '停止' : '试听'}</span>
                          </button>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.45 }}>
                          {p.scene}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                更改选项后将自动保存并应用到后续新建任务。
              </div>
            </div>
          )}

          {tab === 'memory' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                  系统会在日常作答与答疑时自动记录错因与掌握度。
                </div>
                {weakTopics.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={makingQuiz}
                    onClick={handleRemediationQuiz}
                  >
                    {makingQuiz ? '正在出题…' : '针对薄弱点练一组'}
                  </button>
                )}
              </div>

              {weakTopics.length === 0 ? (
                <div className="card-compact" style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
                  暂无薄弱知识点记录，在课程随堂小测或题库练习提交后会自动收录。
                </div>
              ) : (
                weakTopics.map((w) => (
                  <div key={w.id} className="card-compact" data-testid={`settings-weak-card-${w.id}`}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 13.5 }}>{w.topic_tag}</strong>
                        <span className="badge badge-info mono-num">掌握度 {Math.round(w.mastery_score)}%</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {onStartWeakTutor && (
                          <button
                            type="button"
                            className="btn btn-surface btn-sm"
                            style={{ padding: '2px 9px', fontSize: 11.5 }}
                            disabled={makingQuiz || Boolean(remediatingWeakId)}
                            onClick={() => {
                              suppressReturnFocusRef.current = true;
                              onClose();
                              onStartWeakTutor(
                                w.topic_tag,
                                w.subject || prefs.preferred_subject,
                                w.grade_level || prefs.preferred_grade
                              );
                            }}
                            data-testid={`settings-tutor-weak-${w.id}`}
                          >
                            <IconHintBulb size={13} color="var(--accent)" />
                            <span>去答疑</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          style={{ padding: '2px 9px', fontSize: 11.5 }}
                          disabled={makingQuiz || Boolean(remediatingWeakId)}
                          onClick={() => void handleSingleWeakQuiz(w)}
                          data-testid={`settings-practice-weak-${w.id}`}
                        >
                          {remediatingWeakId === w.id ? '出题中…' : '练此项 →'}
                        </button>
                        {confirmDismissWeakId === w.id ? (
                          <span className="hk-inline-confirm">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              style={{ padding: '2px 8px', fontSize: 11.5 }}
                              disabled={dismissingWeakId === w.id}
                              onClick={() => void handleDismissWeakTopic(w)}
                              data-testid={`settings-confirm-dismiss-weak-${w.id}`}
                            >
                              {dismissingWeakId === w.id ? '移除中…' : '确认移除'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 6px', fontSize: 11.5 }}
                              onClick={() => setConfirmDismissWeakId(null)}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 7px', fontSize: 11.5, color: 'var(--seal)' }}
                            onClick={() => setConfirmDismissWeakId(w.id)}
                            data-testid={`settings-dismiss-weak-${w.id}`}
                          >
                            移除
                          </button>
                        )}
                      </div>
                    </div>
                    <div style={{ height: 6, background: 'var(--bg-muted)', borderRadius: 999, overflow: 'hidden', marginBottom: 8 }}>
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          background: 'var(--accent)',
                          transformOrigin: 'left center',
                          transform: `scaleX(${Math.min(1, Math.max(0.08, w.mastery_score / 100))})`,
                          transition: 'transform 0.32s var(--ease-out-expo)',
                        }}
                      />
                    </div>
                    {w.mistake_patterns.length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        常见易错点：{w.mistake_patterns.join('；')}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'model' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Wallet Hero Banner */}
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: 14,
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--border-strong)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>当前可用学习积分</span>
                    <span className="badge badge-info">{billing?.plan_name || '免费体验版'}</span>
                    {billing?.unlimited_omniedu && (
                      <span className="badge badge-verified">日常答疑免扣积分</span>
                    )}
                  </div>
                  <div
                    className={`mono-num ${balancePulsing ? 'hk-num-pulse' : ''}`}
                    style={{ fontSize: 28, fontWeight: 800, color: 'var(--ink-primary)', marginTop: 4, display: 'inline-block', transformOrigin: 'left center' }}
                    data-testid="billing-balance-num"
                  >
                    {animatedBalance}
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn ${billing?.checked_in_today ? 'btn-surface' : 'btn-primary'} btn-sm`}
                  disabled={saving || Boolean(billing?.checked_in_today)}
                  onClick={handleDailyCheckin}
                  data-testid="btn-billing-checkin"
                >
                  {billing?.checked_in_today ? (
                    '✓ 今日已签到'
                  ) : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <IconGiftCheckin size={14} />
                      <span>每日签到 +{billing?.daily_checkin_reward ?? 30} 积分</span>
                    </span>
                  )}
                </button>
              </div>

              {/* Clean Service Ready Strip (Zero tech stack jargon) */}
              <div className="card-compact" style={{ background: 'var(--bg-subtle)', padding: '10px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                    知学云端辅导与备课服务已就绪，无需任何额外设置，订阅会员日常解题答疑与草稿批改不扣积分。
                  </span>
                  <span className="badge badge-verified">免配置即用</span>
                </div>
              </div>

              {/* Subscription Plans */}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>会员订阅方案</div>
                <div className="hk-wb-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                  {(billing?.plans || []).map((pl) => {
                    const isCurrent = billing?.plan_id === pl.id;
                    return (
                      <div
                        key={pl.id}
                        style={{
                          border: `1.5px solid ${isCurrent ? 'var(--accent)' : 'var(--border-strong)'}`,
                          borderRadius: 12,
                          padding: '12px 13px',
                          background: isCurrent ? 'var(--accent-soft)' : 'var(--bg-paper)',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                            <strong style={{ fontSize: 13.5 }}>{pl.name}</strong>
                            <span style={{ fontSize: 10.5, color: 'var(--accent)', fontWeight: 700 }}>{pl.badge}</span>
                          </div>
                          <div className="mono-num" style={{ fontSize: 16, fontWeight: 800, color: 'var(--ink-primary)', margin: '6px 0' }}>
                            {pl.price_label}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.55 }}>
                            {pl.features.map((f, i) => (
                              <div key={i}>• {cleanUserFacingText(f)}</div>
                            ))}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`btn ${isCurrent ? 'btn-surface' : 'btn-primary'} btn-sm`}
                          disabled={saving || isCurrent}
                          onClick={() => handleSubscribeOrTopup(pl.id)}
                          data-testid={`btn-subscribe-${pl.id}`}
                        >
                          {pendingItemId === pl.id ? '开通中…' : isCurrent ? '当前生效方案' : '立即订阅开通'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top-up Credit Packs */}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>独立积分加油包（长期有效 · 不过期）</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {(billing?.packs || []).map((pk) => (
                    <button
                      key={pk.id}
                      type="button"
                      className="btn btn-surface btn-sm tabular-nums"
                      disabled={saving}
                      onClick={() => handleSubscribeOrTopup(pk.id)}
                      data-testid={`btn-topup-${pk.id}`}
                    >
                      {pendingItemId === pk.id
                        ? '充值中…'
                        : `+ ${cleanUserFacingText(pk.name)}（+${pk.credits} 积分 · ${pk.price_label}）`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Recent Credit Ledger */}
              {billing?.ledger && billing.ledger.length > 0 && (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 700 }}>最近积分变动明细</span>
                    {billing.ledger.length > 6 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm tabular-nums"
                        style={{ padding: '2px 8px', fontSize: 11.5 }}
                        onClick={() => setShowAllLedger((v) => !v)}
                        data-testid="billing-ledger-toggle"
                      >
                        {showAllLedger ? '收起明细 ▴' : `展开全部 ${billing.ledger.length} 条明细 ▾`}
                      </button>
                    )}
                  </div>
                  <div style={{ border: '1px solid var(--border-hairline)', borderRadius: 10, overflow: 'hidden' }}>
                    {(showAllLedger ? billing.ledger : billing.ledger.slice(0, 6)).map((item) => {
                      const relTime = formatLedgerTime(item.created_at);
                      return (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            padding: '7px 12px',
                            fontSize: 12,
                            borderBottom: '1px solid var(--border-hairline)',
                          }}
                        >
                          <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ color: 'var(--ink-primary)', fontWeight: 500 }}>{cleanUserFacingText(item.reason)}</span>
                            {relTime && (
                              <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--ink-faint)' }}>
                                {relTime}
                              </span>
                            )}
                          </div>
                          <span
                            className="mono-num"
                            style={{
                              fontWeight: 700,
                              color: item.delta > 0 ? 'var(--success)' : item.delta < 0 ? 'var(--warn)' : 'var(--accent)',
                              flexShrink: 0,
                            }}
                          >
                            {item.delta > 0 ? `+${item.delta}` : item.delta === 0 ? '免扣 (0)' : item.delta}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
