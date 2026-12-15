import type { PerspectiveProps } from '../types';
import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { apiJson } from '../services/api';
import { BillingSummary, HkRoute, HomeTab, LLMStatusSummary, WeeklyTracker } from '../types';
import { UI_LABELS } from '../utils/i18n';
import { applyThemePreference, getSavedThemePreference, useAnimatedNumber, useAnimatedPresence } from '../utils/motion';
import { HkScholarAvatar } from './HkAssets';
import {
  IconCalendarPlan,
  IconCompassBook,
  IconDiamondGem,
  IconGatewaySliders,
  IconMoonNight,
  IconSearchGlass,
  IconSparkPulse,
  IconSunDay,
  IconSurveyChart,
  IconVaultBox,
  IconVerifyCheck,
} from './EduIcons';
import { LiquidSegmentedTabs } from './LiquidSegmentedTabs';
import { sweepFrom, sweepPage } from './liquid-glass/glass-sweep';

interface HkTopBarProps extends PerspectiveProps {
  route: HkRoute;
  homeTab: HomeTab;
  sidebarCollapsed: boolean;
  llmStatus: LLMStatusSummary | null;
  artifactCount: number;
  hasUnseenArtifacts?: boolean;
  continueLearning?: WeeklyTracker['continue_learning'];
  backLabel?: string;
  onExpandSidebar: () => void;
  onOpenMobileMenu: () => void;
  onChangeHomeTab: (tab: HomeTab) => void;
  onOpenVault: () => void;
  onOpenSettings: (tab?: 'general' | 'memory' | 'model') => void;
  onNavigate: (route: HkRoute) => void;
  onOpenPedagogy: () => void;
  onOpenInsights: () => void;
  onOpenContinueWhiteboard?: () => void;
  onBackFromTool?: () => void;
  onOpenCommandPalette?: () => void;
  onLlmUpdated?: (next: LLMStatusSummary) => void;
  roadshowActive?: boolean;
  onToggleRoadshow?: () => void;
}

const TOPBAR_ROUTE_TITLES: Partial<Record<HkRoute, string>> = {
  courses: '我的课程',
  course_space: '课程空间',
  cheatsheet: '学科速查表',
  calendar: '学习动态',
  marketplace: '课程集市',
  history: '历史记录',
  kb: '个人知识库',
  tool_tutor: '题目答疑',
  tool_lesson: '教案设计',
  tool_ppt: '课件制作',
  tool_exam: '试卷组卷',
  tool_analytics: '成绩分析',
  tool_mindmap: '结构导图',
};

export const HkTopBar: React.FC<HkTopBarProps> = ({
  route, userRole, onChangeRole, presentationMode, onTogglePresentationMode,
  homeTab,
  sidebarCollapsed,
  llmStatus,
  artifactCount,
  hasUnseenArtifacts = false,
  continueLearning = null,
  backLabel = '返回首页',
  onExpandSidebar,
  onOpenMobileMenu,
  onChangeHomeTab,
  onOpenVault,
  onOpenSettings,
  onNavigate,
  onOpenPedagogy,
  onOpenInsights,
  onOpenContinueWhiteboard,
  onBackFromTool,
  onOpenCommandPalette,
  onLlmUpdated,
  roadshowActive = false,
  onToggleRoadshow,
}) => {
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinFloatDelta, setCheckinFloatDelta] = useState<number | null>(null);
  const [checkinFloatNonce, setCheckinFloatNonce] = useState(0);
  const prevBalanceRef = useRef<number | null>(null);
  const { mounted: avatarMenuMounted, phase: avatarMenuPhase } = useAnimatedPresence(avatarMenuOpen, 140, false);
  const avatarMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const avatarBtnRef = useRef<HTMLButtonElement | null>(null);
  const avatarMenuRef = useRef<HTMLDivElement | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined' && document.documentElement.dataset.theme) {
      return document.documentElement.dataset.theme === 'dark';
    }
    const pref = getSavedThemePreference();
    return (
      pref === 'dark' ||
      (pref === 'system' &&
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches))
    );
  });

  const t = UI_LABELS.zh;
  const isToolRoute = route.startsWith('tool_');
  const rawBalance = llmStatus?.billing?.balance ?? 360;
  const { value: animatedCredits, pulsing: creditsPulsing } = useAnimatedNumber(rawBalance, 360);

  useEffect(() => {
    if (llmStatus?.billing?.balance === undefined) return;
    const prev = prevBalanceRef.current;
    const cur = llmStatus.billing.balance;
    prevBalanceRef.current = cur;
    if (prev !== null && cur > prev) {
      const diff = cur - prev;
      setCheckinFloatDelta(diff);
      setCheckinFloatNonce((n) => n + 1);
      const timer = window.setTimeout(() => setCheckinFloatDelta(null), 1500);
      return () => window.clearTimeout(timer);
    }
  }, [llmStatus?.billing?.balance]);

  useEffect(() => {
    const syncFromDom = () => {
      if (typeof document !== 'undefined' && document.documentElement.dataset.theme) {
        setIsDark(document.documentElement.dataset.theme === 'dark');
      }
    };
    window.addEventListener('eduforge:theme-change', syncFromDom);
    let obs: MutationObserver | null = null;
    if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
      obs = new MutationObserver(syncFromDom);
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    return () => {
      window.removeEventListener('eduforge:theme-change', syncFromDom);
      obs?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!avatarMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setAvatarMenuOpen(false);
        avatarBtnRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = Array.from(
          avatarMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') || []
        );
        if (!items.length) return;
        e.preventDefault();
        const curIdx = items.indexOf(document.activeElement as HTMLButtonElement);
        const nextIdx =
          curIdx < 0
            ? e.key === 'ArrowDown'
              ? 0
              : items.length - 1
            : (curIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[nextIdx]?.focus();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!avatarMenuWrapRef.current?.contains(e.target as Node | null)) {
        setAvatarMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [avatarMenuOpen]);

  const handleQuickCheckin = async () => {
    if (checkingIn || llmStatus?.billing?.checked_in_today) return;
    setCheckingIn(true);
    try {
      const res = await apiJson<{ billing?: BillingSummary }>('/api/system/billing/checkin', { method: 'POST' });
      if (res.billing && llmStatus && onLlmUpdated) {
        onLlmUpdated({ ...llmStatus, billing: res.billing });
      }
    } catch {
      onOpenSettings('model');
      setAvatarMenuOpen(false);
    } finally {
      setCheckingIn(false);
    }
  };

  const themeBtnRef = useRef<HTMLButtonElement | null>(null);

  const toggleTheme = () => {
    const next = isDark ? 'light' : 'dark';
    const commitTheme = () => {
      applyThemePreference(next);
      setIsDark(next === 'dark');
    };
    const btn = themeBtnRef.current;
    if (btn && typeof window !== 'undefined') {
      const colors =
        next === 'dark'
          ? (['#1e3a8a', '#3b82f6', '#60a5fa', '#dbeafe'] as const)
          : (['#b45309', '#f59e0b', '#fcd34d', '#fef3c7'] as const);
      const played = sweepPage({
        ...sweepFrom(btn, 'center'),
        from: 'center',
        colors,
        tune: { gather: 95, snap: 135, beat: 0, run: 860, hold: 0.14, strike: 0.2 },
        work: Promise.resolve(),
        change: () => {
          flushSync(() => {
            commitTheme();
          });
        },
      });
      if (!played) {
        commitTheme();
      }
      return;
    }
    commitTheme();
  };

  return (
    <header className="hk-topbar">
      <div className="hk-topbar-left">
        <button
          type="button"
          className="hk-icon-square-btn hk-mobile-menu-btn"
          aria-label="打开导航菜单"
          onClick={onOpenMobileMenu}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>

        {sidebarCollapsed && (
          <button
            type="button"
            className="hk-icon-square-btn hk-hide-mobile"
            aria-label="展开侧边栏 (Ctrl+\)"
            title="展开侧边栏 (Ctrl+\)"
            onClick={onExpandSidebar}
            data-testid="topbar-expand-sidebar-btn"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13 17l5-5-5-5" />
              <path d="M6 17l5-5-5-5" />
            </svg>
          </button>
        )}

        {sidebarCollapsed && !isToolRoute && continueLearning && onOpenContinueWhiteboard && (
          <button
            type="button"
            className="hk-pill-control hk-hide-mobile hk-stage-swap"
            title={`继续学习：${continueLearning.course_title} · ${continueLearning.lecture_title}`}
            onClick={onOpenContinueWhiteboard}
            data-testid="topbar-continue-lecture-btn"
          >
            <span aria-hidden="true" style={{ color: 'var(--accent)', fontSize: 11 }}>▶</span>
            <span style={{ maxWidth: 132, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              继续课堂
            </span>
          </button>
        )}

        {isToolRoute && onBackFromTool && (
          <button type="button" className="hk-pill-control" onClick={onBackFromTool}>
            <span>←</span>
            <span>{backLabel}</span>
          </button>
        )}

        <LiquidSegmentedTabs<PerspectiveProps['userRole']> className="hk-role-picker" size="sm"
          value={userRole} onChange={onChangeRole} ariaLabel="工作台视角" options={[
            { value: 'teacher', title: '教师教研', label: <span className="hk-role-label">教师教研</span>,
              icon: <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 4h13v12h-7M12 11l5-4M3 21v-4a4 4 0 0 1 8 0v4"/><circle cx="7" cy="9" r="2.5"/></svg> },
            { value: 'student', title: '学生学习', label: <span className="hk-role-label">学生学习</span>,
              icon: <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m2 9 10-5 10 5-10 5zM6 11v5q6 5 12 0v-5M22 9v7"/></svg> },
          ]} />
        {onToggleRoadshow && (
          <button
            type="button"
            className="hk-pill-control"
            data-testid="topbar-roadshow-btn"
            title="开启或关闭四分钟路演答辩自动演示台 (Alt+D)"
            onClick={onToggleRoadshow}
            style={
              roadshowActive
                ? {
                    backgroundColor: '#3b4f7d',
                    color: '#ffffff',
                    borderColor: '#3b4f7d',
                  }
                : undefined
            }
          >
            <IconSparkPulse size={14} color={roadshowActive ? '#ffffff' : 'var(--accent)'} />
            <span>{roadshowActive ? '路演进行中' : '路演演示'}</span>
          </button>
        )}
      </div>

      <div className="hk-topbar-center">
        {route === 'home' ? (
          <LiquidSegmentedTabs<HomeTab>
            ariaLabel="首页工作模式"
            value={homeTab}
            onChange={onChangeHomeTab}
            size="md"
            options={[
              { value: 'craft', label: t.modeCraft },
              { value: 'instant', label: t.modeInstant },
            ]}
          />
        ) : TOPBAR_ROUTE_TITLES[route] ? (
          <span
            key={route}
            className={`hk-topbar-route-title hk-stage-swap ${sidebarCollapsed ? 'is-collapsed' : ''}`}
            data-testid="topbar-route-title"
          >
            {TOPBAR_ROUTE_TITLES[route]}
          </span>
        ) : null}
      </div>

      <div className="hk-topbar-right">
        {onOpenCommandPalette && (
          <button
            type="button"
            className="hk-pill-control"
            data-testid="topbar-cmdk-btn"
            title="全局搜索与快速跳转 (Ctrl+K)"
            aria-label="快速跳转 Ctrl+K"
            onClick={onOpenCommandPalette}
          >
            <IconSearchGlass size={14} color="var(--ink-muted)" />
            <span className="hk-cmdk-text">快速跳转</span>
            <kbd
              className="mono-num hk-cmdk-text"
              style={{
                background: 'var(--bg-muted)',
                border: '1px solid var(--border-strong)',
                padding: '1px 6px',
                borderRadius: 6,
                fontSize: 11,
                color: 'var(--ink-muted)',
              }}
            >
              Ctrl+K
            </kbd>
          </button>
        )}

        <div style={{ position: 'relative', display: 'inline-flex' }}>
          <button
            type="button"
            className={`hk-pill-control hk-hide-mobile ${creditsPulsing ? 'hk-num-pulse' : ''}`}
            data-testid="topbar-credits-btn"
            title="查看会员权益与学习积分明细"
            onClick={() => onOpenSettings('model')}
            style={{ gap: 6 }}
          >
            <IconDiamondGem size={14} color="var(--accent)" />
            <span className="mono-num" style={{ fontWeight: 700, color: 'var(--accent)' }}>
              {animatedCredits} 积分
            </span>
            {llmStatus?.billing?.plan_id && llmStatus.billing.plan_id !== 'free' && (
              <span
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  padding: '1px 6px',
                  borderRadius: 999,
                  fontSize: 10.5,
                  fontWeight: 700,
                }}
              >
                {llmStatus.billing.plan_name.replace('知学', '')}
              </span>
            )}
          </button>
          {checkinFloatDelta !== null && (
            <span
              key={checkinFloatNonce}
              className="hk-credit-float-badge mono-num hk-hide-mobile"
              data-testid="topbar-checkin-float-badge"
            >
              +{checkinFloatDelta}
            </span>
          )}
        </div>

        {artifactCount > 0 && (
          <button
            type="button"
            className="hk-pill-control hk-hide-mobile hk-view-enter hk-vault-trigger" title="教学资产库"
            onClick={onOpenVault}
          >
            <IconVaultBox size={14} color="var(--ink-muted)" />
            <span>{t.exportVault}</span>
            <span className="mono-num" style={{ background: 'var(--bg-muted)', padding: '1px 6px', borderRadius: 999, fontSize: 11 }}>
              {artifactCount}
            </span>
          </button>
        )}

        <button type="button" className="hk-icon-square-btn hk-projector" title="投影大屏高对比度模式"
          aria-label="投影大屏高对比度模式" aria-pressed={presentationMode} onClick={onTogglePresentationMode}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4M8 21h8"/></svg>
        </button>
        <button
          ref={themeBtnRef}
          type="button"
          className="hk-icon-square-btn"
          title={isDark ? '切换为浅色外观' : '切换为深色外观'}
          aria-label={isDark ? '切换为浅色外观' : '切换为深色外观'}
          onClick={toggleTheme}
          data-testid="topbar-theme-toggle"
        >
          <span key={isDark ? 'sun' : 'moon'} className="hk-stage-swap" aria-hidden="true" style={{ display: 'inline-flex', color: isDark ? '#FBBF24' : 'var(--accent)' }}>
            {isDark ? <IconSunDay size={16} /> : <IconMoonNight size={16} />}
          </span>
        </button>

        <div ref={avatarMenuWrapRef} style={{ position: 'relative' }}>
          <button
            ref={avatarBtnRef}
            type="button"
            aria-label="用户账户与设置"
            aria-haspopup="menu"
            aria-expanded={avatarMenuOpen}
            data-testid="topbar-avatar-btn"
            style={{ position: 'relative', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', display: 'flex', borderRadius: '999px' }}
            onClick={() => setAvatarMenuOpen((v) => !v)}
          >
            <HkScholarAvatar size={34} />
            {hasUnseenArtifacts && (
              <span
                data-testid="topbar-unseen-artifact-dot"
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  width: 9,
                  height: 9,
                  borderRadius: '999px',
                  background: 'var(--accent)',
                  border: '2px solid var(--bg-canvas)',
                }}
              />
            )}
          </button>

          {avatarMenuMounted && (
            <div ref={avatarMenuRef} role="menu" className={`hk-popover-menu right ${avatarMenuPhase}`} style={{ minWidth: 220 }}>
              <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border-hairline)', marginBottom: 4 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink-primary)' }}>知学研习者</div>
                <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>{llmStatus?.billing?.plan_name || '免费体验版'} · 剩余 {animatedCredits} 积分</span>
                  {checkinFloatDelta !== null && (
                    <span
                      key={checkinFloatNonce}
                      className="mono-num hk-stage-swap"
                      data-testid="avatar-menu-checkin-float"
                      style={{
                        background: 'var(--success-soft)',
                        color: 'var(--success)',
                        fontWeight: 800,
                        fontSize: 10.5,
                        padding: '1px 6px',
                        borderRadius: 999,
                      }}
                    >
                      +{checkinFloatDelta}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                role="menuitem"
                className="hk-popover-row tabular-nums"
                disabled={checkingIn || Boolean(llmStatus?.billing?.checked_in_today)}
                style={{
                  color: llmStatus?.billing?.checked_in_today ? 'var(--success)' : 'var(--accent)',
                  fontWeight: 600,
                }}
                onClick={() => void handleQuickCheckin()}
                data-testid="topbar-menu-checkin-btn"
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  {llmStatus?.billing?.checked_in_today ? <IconVerifyCheck size={14} /> : <IconCalendarPlan size={14} />}
                  <span>
                    {checkingIn
                      ? '正在签到…'
                      : llmStatus?.billing?.checked_in_today
                      ? '今日已签到 (+30)'
                      : '每日签到领 +30 积分'}
                  </span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="hk-popover-row"
                style={{ color: 'var(--accent)', fontWeight: 600 }}
                onClick={() => {
                  setAvatarMenuOpen(false);
                  onOpenSettings('model');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <IconDiamondGem size={14} />
                  <span>会员权益与学习积分</span>
                </span>
              </button>
                <button
                  type="button"
                  role="menuitem"
                  className="hk-popover-row"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onOpenSettings('general');
                  }}
                >
                  <span>常规偏好</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="hk-popover-row"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onOpenSettings('memory');
                  }}
                >
                  <span>学习记忆与薄弱点</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="hk-popover-row tabular-nums"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onOpenVault();
                  }}
                >
                  <span>已生成文件 ({artifactCount})</span>
                  {hasUnseenArtifacts && (
                    <span className="badge badge-info" style={{ fontSize: 10.5, padding: '1px 6px' }}>
                      新
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="hk-popover-row"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onNavigate('kb');
                  }}
                >
                  <span>个人知识库</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="hk-popover-row"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onOpenPedagogy();
                  }}
                >
                  <span>学科专题知识库</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="hk-popover-row"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onOpenInsights();
                  }}
                >
                  <span>隐私清理与使用统计</span>
                </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
