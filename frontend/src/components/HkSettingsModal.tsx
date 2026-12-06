import React, { useEffect, useState } from 'react';
import { apiJson } from '../services/api';
import { BillingSummary, LLMStatusSummary, LearnerWeakTopic, TeacherPreferences } from '../types';
import { HkScholarAvatar } from './HkAssets';

interface HkSettingsModalProps {
  open: boolean;
  initialTab?: 'general' | 'memory' | 'model';
  llmStatus: LLMStatusSummary | null;
  onClose: () => void;
  onLlmUpdated: (s: LLMStatusSummary) => void;
  onStartRemediationExam: (examId: string) => void;
}

export const HkSettingsModal: React.FC<HkSettingsModalProps> = ({
  open,
  initialTab = 'general',
  llmStatus,
  onClose,
  onLlmUpdated,
  onStartRemediationExam,
}) => {
  const [tab, setTab] = useState<'general' | 'memory' | 'model'>(initialTab);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [weakTopics, setWeakTopics] = useState<LearnerWeakTopic[]>([]);
  const [prefs, setPrefs] = useState<TeacherPreferences>({
    preferred_subject: '高中数学',
    preferred_grade: '高二年级',
    preferred_lesson_type: '45分钟新授课',
    preferred_slide_count: '6',
    preferred_theme: 'porcelain_daylight',
    preferred_difficulty: '均衡梯度',
    memory_enabled: 'true',
  });
  const [billing, setBilling] = useState<BillingSummary | null>(llmStatus?.billing || null);
  const [saving, setSaving] = useState(false);
  const [makingQuiz, setMakingQuiz] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setTab(initialTab);
    setNotice('');
  }, [initialTab, open]);

  const syncBillingToParent = (nextBilling: BillingSummary) => {
    setBilling(nextBilling);
    if (llmStatus) {
      onLlmUpdated({ ...llmStatus, billing: nextBilling });
    }
  };

  useEffect(() => {
    if (!open) return;
    apiJson<{ weak_topics: LearnerWeakTopic[]; preferences: TeacherPreferences }>('/api/agent/memory')
      .then((res) => {
        setWeakTopics(res.weak_topics || []);
        if (res.preferences) {
          setPrefs(res.preferences);
          setMemoryEnabled(String(res.preferences.memory_enabled ?? 'true').toLowerCase() !== 'false');
        }
      })
      .catch(() => {});
    apiJson<{ billing: BillingSummary }>('/api/system/billing')
      .then((res) => {
        if (res.billing) syncBillingToParent(res.billing);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const savePrefs = async (next: TeacherPreferences) => {
    setSaving(true);
    setNotice('');
    try {
      await apiJson('/api/agent/memory/preferences', {
        method: 'PUT',
        body: JSON.stringify({ preferences: next }),
      });
      setNotice('偏好已保存');
    } catch {
      setNotice('保存遇到问题');
    } finally {
      setSaving(false);
    }
  };

  const handleDailyCheckin = async () => {
    setSaving(true);
    setNotice('');
    try {
      const res = await apiJson<{ already_checked_in: boolean; added: number; billing: BillingSummary }>(
        '/api/system/billing/checkin',
        { method: 'POST', body: JSON.stringify({}) }
      );
      if (res.billing) syncBillingToParent(res.billing);
      setNotice(res.already_checked_in ? '今日已签到领取过积分啦' : `签到成功！已到账 +${res.added} 算力积分`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '签到请求失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSubscribeOrTopup = async (itemId: string) => {
    setSaving(true);
    setNotice('');
    try {
      const res = await apiJson<{ message: string; billing: BillingSummary }>(
        '/api/system/billing/subscribe',
        { method: 'POST', body: JSON.stringify({ item_id: itemId }) }
      );
      if (res.billing) syncBillingToParent(res.billing);
      setNotice(res.message || '订阅或兑换成功');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSaving(false);
    }
  };

  const handleRemediationQuiz = async () => {
    setMakingQuiz(true);
    setNotice('');
    try {
      const res = await apiJson<{ exam_record: { id: string } }>('/api/agent/memory/remediation-quiz', {
        method: 'POST',
        body: JSON.stringify({ topics: weakTopics.slice(0, 3).map((w) => w.topic_tag), count: 4 }),
      });
      if (res.exam_record?.id) {
        onClose();
        onStartRemediationExam(res.exam_record.id);
      }
    } catch {
      setNotice('强化小测生成失败，请稍后重试');
    } finally {
      setMakingQuiz(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel hk-settings-split"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hk-settings-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="hk-settings-nav">
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#6b7280', padding: '0 8px 4px' }}>账户</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px 14px', borderBottom: '1px solid #eef0f3', marginBottom: 8 }}>
            <HkScholarAvatar size={36} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#181a1f' }}>知学研习者</div>
              <div style={{ fontSize: 11.5, color: '#3b4f7d', fontWeight: 600 }}>
                {billing?.plan_name || '免费体验版'}
              </div>
            </div>
          </div>

          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#6b7280', padding: '0 8px 4px' }}>中心</div>
          <button
            type="button"
            className={`hk-nav-item ${tab === 'model' ? 'active' : ''}`}
            onClick={() => setTab('model')}
            data-testid="settings-tab-billing"
          >
            <span>💎 订阅与积分</span>
          </button>
          <button
            type="button"
            className={`hk-nav-item ${tab === 'general' ? 'active' : ''}`}
            onClick={() => setTab('general')}
          >
            <span>常规偏好</span>
          </button>
          <button
            type="button"
            className={`hk-nav-item ${tab === 'memory' ? 'active' : ''}`}
            onClick={() => setTab('memory')}
          >
            <span>学习记忆</span>
          </button>
        </div>

        <div className="hk-settings-body">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #eef0f3', paddingBottom: 12, marginBottom: 18 }}>
            <h2 id="hk-settings-modal-title" style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
              {tab === 'general' ? '常规偏好' : tab === 'memory' ? '学习记忆' : '订阅套餐与算力积分'}
            </h2>
            <button type="button" className="hk-collapse-btn" onClick={onClose} aria-label="关闭设置">
              ✕
            </button>
          </div>

          {notice && (
            <div className="callout-verified" style={{ marginBottom: 14, fontSize: 12.5 }}>
              {notice}
            </div>
          )}

          {tab === 'general' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 14, borderBottom: '1px solid #eef0f3' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>对话与薄弱点记忆</div>
                  <div style={{ fontSize: 12.5, color: '#6b7280', marginTop: 2 }}>
                    {memoryEnabled ? '已开启：学习轨迹与错因记忆将自动贴合讲解难度' : '已关闭：问答与课程策划不再主动注入个人薄弱点记录'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !memoryEnabled;
                    setMemoryEnabled(nextVal);
                    const nextPrefs = { ...prefs, memory_enabled: nextVal ? 'true' : 'false' };
                    setPrefs(nextPrefs);
                    savePrefs(nextPrefs);
                  }}
                  aria-label="切换学习记忆"
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 999,
                    border: 'none',
                    background: memoryEnabled ? '#3b4f7d' : '#d1d5db',
                    position: 'relative',
                    cursor: 'pointer',
                    transition: 'background 0.16s ease',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 3,
                      left: memoryEnabled ? 23 : 3,
                      width: 18,
                      height: 18,
                      borderRadius: '999px',
                      background: '#ffffff',
                      transition: 'left 0.16s ease',
                    }}
                  />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">默认学科</label>
                  <input
                    className="input"
                    value={prefs.preferred_subject}
                    onChange={(e) => setPrefs({ ...prefs, preferred_subject: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">默认学段</label>
                  <input
                    className="input"
                    value={prefs.preferred_grade}
                    onChange={(e) => setPrefs({ ...prefs, preferred_grade: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">备课常用课型</label>
                  <input
                    className="input"
                    value={prefs.preferred_lesson_type}
                    onChange={(e) => setPrefs({ ...prefs, preferred_lesson_type: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">习题难度梯度</label>
                  <input
                    className="input"
                    value={prefs.preferred_difficulty}
                    onChange={(e) => setPrefs({ ...prefs, preferred_difficulty: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() => savePrefs({ ...prefs, memory_enabled: memoryEnabled ? 'true' : 'false' })}
                >
                  保存常规偏好
                </button>
              </div>
            </div>
          )}

          {tab === 'memory' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ fontSize: 13, color: '#6b7280' }}>
                  系统自动记录练习错因与掌握度，随时可组卷强化。
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={makingQuiz}
                  onClick={handleRemediationQuiz}
                >
                  {makingQuiz ? '正在组卷…' : '生成靶向巩固卷'}
                </button>
              </div>

              {weakTopics.length === 0 ? (
                <div className="card-compact" style={{ color: '#6b7280', fontSize: 13 }}>
                  暂无薄弱知识点记录，在课程随堂小测或题库练习提交后会自动收录。
                </div>
              ) : (
                weakTopics.map((w) => (
                  <div key={w.id} className="card-compact">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <strong style={{ fontSize: 13.5 }}>{w.topic_tag}</strong>
                      <span className="badge badge-info">掌握度 {Math.round(w.mastery_score)}%</span>
                    </div>
                    <div style={{ height: 6, background: '#f1f3f6', borderRadius: 999, overflow: 'hidden', marginBottom: 8 }}>
                      <div style={{ width: `${Math.min(100, Math.max(8, w.mastery_score))}%`, height: '100%', background: '#3b4f7d' }} />
                    </div>
                    {w.mistake_patterns.length > 0 && (
                      <div style={{ fontSize: 12, color: '#6b7280' }}>
                        高频易错点：{w.mistake_patterns.join('；')}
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
                  background: 'linear-gradient(135deg, #eff6ff 0%, #f8faff 100%)',
                  border: '1px solid #bfdbfe',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, color: '#3b4f7d', fontWeight: 700 }}>当前可用算力积分</span>
                    <span className="badge badge-info">{billing?.plan_name || '免费体验版'}</span>
                    {billing?.unlimited_omniedu && (
                      <span className="badge badge-verified">OmniEdu 导学免积分</span>
                    )}
                  </div>
                  <div className="mono-num" style={{ fontSize: 28, fontWeight: 800, color: '#1e3a8a', marginTop: 4 }} data-testid="billing-balance-num">
                    {billing?.balance ?? 360}
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn ${billing?.checked_in_today ? 'btn-surface' : 'btn-primary'} btn-sm`}
                  disabled={saving || Boolean(billing?.checked_in_today)}
                  onClick={handleDailyCheckin}
                  data-testid="btn-billing-checkin"
                >
                  {billing?.checked_in_today ? '✓ 今日已签到' : `🎁 每日签到 +${billing?.daily_checkin_reward ?? 30} 积分`}
                </button>
              </div>

              {/* Managed Dual-Engine Status (Zero user config needed) */}
              <div className="card-compact" style={{ background: '#f8fafc' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <strong style={{ fontSize: 13 }}>内置双核智能引擎（云端统一托管 · 免配置即用）</strong>
                  <span className="badge badge-verified">双核在线</span>
                </div>
                <div style={{ fontSize: 12, color: '#4b5563', lineHeight: 1.65 }}>
                  <div>• <strong>教育导学专模（OmniEdu-Pro）</strong>：负责分步启发提示、反剧透追问、手写草稿首错诊断与课标图谱锚定（订阅会员免积分畅享）。</div>
                  <div>• <strong>深度推理引擎（DeepSeek）</strong>：负责多步 ReAct 工具编排、多单元白板建课、原生课件编译与考后全闭环。</div>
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
                          border: `1.5px solid ${isCurrent ? '#3b4f7d' : '#e5e7eb'}`,
                          borderRadius: 12,
                          padding: '12px 13px',
                          background: isCurrent ? '#f8faff' : '#ffffff',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                            <strong style={{ fontSize: 13.5 }}>{pl.name}</strong>
                            <span style={{ fontSize: 10.5, color: '#3b4f7d', fontWeight: 700 }}>{pl.badge}</span>
                          </div>
                          <div className="mono-num" style={{ fontSize: 16, fontWeight: 800, color: '#181a1f', margin: '6px 0' }}>
                            {pl.price_label}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#6b7280', lineHeight: 1.5 }}>
                            {pl.features.map((f, i) => (
                              <div key={i}>• {f}</div>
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
                          {isCurrent ? '当前生效方案' : '立即订阅开通'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top-up Credit Packs */}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>独立算力加油包（永久有效 · 不过期）</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {(billing?.packs || []).map((pk) => (
                    <button
                      key={pk.id}
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={saving}
                      onClick={() => handleSubscribeOrTopup(pk.id)}
                      data-testid={`btn-topup-${pk.id}`}
                    >
                      ⚡ {pk.name}（+{pk.credits} 积分 · {pk.price_label}）
                    </button>
                  ))}
                </div>
              </div>

              {/* Recent Credit Ledger */}
              {billing?.ledger && billing.ledger.length > 0 && (
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>最近积分变动明细</div>
                  <div style={{ border: '1px solid #eef0f3', borderRadius: 10, overflow: 'hidden' }}>
                    {billing.ledger.slice(0, 6).map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '7px 12px',
                          fontSize: 12,
                          borderBottom: '1px solid #f3f4f6',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <span style={{ color: '#181a1f', fontWeight: 500 }}>{item.reason}</span>
                          {item.engine_tag && (
                            <span style={{ marginLeft: 6, fontSize: 11, color: '#6b7280' }}>[{item.engine_tag}]</span>
                          )}
                        </div>
                        <span
                          className="mono-num"
                          style={{
                            fontWeight: 700,
                            color: item.delta > 0 ? '#16a34a' : item.delta < 0 ? '#b45309' : '#3b4f7d',
                            flexShrink: 0,
                          }}
                        >
                          {item.delta > 0 ? `+${item.delta}` : item.delta === 0 ? '免扣 (0)' : item.delta}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
