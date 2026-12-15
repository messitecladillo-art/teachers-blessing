import type { PerspectiveProps } from '../types';
import React, { useEffect, useState } from 'react';
import { AgentThread, HkRoute, WeeklyTracker } from '../types';
import { UI_LABELS } from '../utils/i18n';
import { useAnimatedPresence } from '../utils/motion';
import { HkBrandLogo, HkIcon } from './HkAssets';

interface HkSidebarProps extends PerspectiveProps {
  route: HkRoute;
  activeThreadId?: string | null;
  collapsed: boolean;
  mobileOpen: boolean;
  weeklyTracker: WeeklyTracker | null;
  threads: AgentThread[];
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNavigate: (route: HkRoute) => void;
  onOpenContinueWhiteboard: () => void;
  onOpenThread: (threadId: string) => void;
  onOpenChangelog: () => void;
}

export const HkSidebar: React.FC<HkSidebarProps> = ({
  route, userRole,
  activeThreadId = null,
  collapsed,
  mobileOpen,
  weeklyTracker,
  threads,
  onToggleCollapse,
  onCloseMobile,
  onNavigate,
  onOpenContinueWhiteboard,
  onOpenThread,
  onOpenChangelog,
}) => {
  const [studiosExpanded, setStudiosExpanded] = useState(true);
  const [recentExpanded, setRecentExpanded] = useState(true);
  const { mounted: mobileMounted, phase: mobilePhase } = useAnimatedPresence(mobileOpen, 220);
  const t = UI_LABELS.zh;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const teacher = userRole === 'teacher';
  const links = {
    home: ['home', '首页'], courses: ['courses', '我的课程'], marketplace: ['market', '课程集市'],
    calendar: ['calendar', '学习动态'], kb: ['kb', '个人知识库'], tool_tutor: ['solve', '题目答疑'],
    tool_exam: ['quiz', '试卷组卷'], tool_ppt: ['whiteboard', '课件制作'], tool_lesson: ['lesson', '教案设计'],
    tool_mindmap: ['visual', '结构导图'], cheatsheet: ['cheatsheet', '学科速查表'], tool_analytics: ['analytics', '成绩分析'],
  } as const;
  const groups: (keyof typeof links)[][] = teacher ? [
    ['home', 'tool_analytics', 'tool_lesson', 'tool_ppt', 'tool_exam', 'kb'],
    ['courses', 'marketplace', 'tool_tutor', 'tool_mindmap', 'cheatsheet', 'calendar'],
  ] : [
    ['home', 'courses', 'tool_tutor', 'calendar', 'cheatsheet', 'tool_mindmap'],
    ['marketplace', 'tool_exam', 'kb', 'tool_analytics', 'tool_lesson', 'tool_ppt'],
  ];
  const renderLink = (key: keyof typeof links, secondary: boolean) => {
    const [icon, label] = links[key];
    const active = key === route || (key === 'courses' && (route === 'course_space' || route === 'whiteboard'));
    return <button key={key} type="button" title={label} aria-current={active ? 'page' : undefined}
      className={`${secondary ? 'hk-studio-item' : 'hk-nav-item'} ${active ? 'active' : ''}`}
      onClick={() => handleNav(key)}>
      <span className="hk-nav-item-left"><HkIcon name={icon} size={secondary ? 16 : 18} /><span>{label}</span></span>
    </button>;
  };

  const handleNav = (r: HkRoute) => {
    onNavigate(r);
    onCloseMobile();
  };



  return (
    <>
      {mobileMounted && <div className={`hk-mobile-overlay ${mobilePhase}`} onClick={onCloseMobile} />}
      <aside
        aria-hidden={(collapsed && !mobileOpen) || undefined}
        className={`hk-sidebar ${collapsed ? 'collapsed' : ''} ${mobileMounted ? 'mobile-animating' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
      >
        <div>
          <div className="hk-sidebar-brand">
            <div
              className="hk-brand-left"
              role="button"
              tabIndex={0}
              aria-label={`${t.brandName} · 返回首页`}
              onClick={() => handleNav('home')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleNav('home');
                }
              }}
            >
              <HkBrandLogo size={26} />
              <span className="hk-brand-title">{t.brandName}</span>
            </div>
            <button
              type="button"
              className="hk-collapse-btn"
              title="收起侧边栏 (Ctrl+\)"
              aria-label="收起侧边栏 (Ctrl+\)"
              onClick={onToggleCollapse}
              data-testid="sidebar-collapse-btn"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 17l-5-5 5-5" />
                <path d="M18 17l-5-5 5-5" />
              </svg>
            </button>
          </div>

          <div className="hk-role-stamp">{teacher ? '教师教研工作台' : '学生个性化空间'}</div>
          <nav className="hk-nav-list" aria-label="主导航">
            <div className="hk-sidebar-section-label">{teacher ? '核心教研工作流' : '个性化学习空间'}</div>
            {groups[0].map(key => renderLink(key, false))}
          </nav>
          <div className="hk-sidebar-divider" />
          <button type="button" className="hk-sidebar-section-label hk-secondary-toggle" aria-expanded={studiosExpanded}
            onClick={() => setStudiosExpanded(v => !v)}>
            {teacher ? '课堂与导学工具' : '课程与评测资源'}
            <span className={`hk-chevron-rot ${studiosExpanded ? 'open' : ''}`}>▸</span>
          </button>
          <div className={`hk-accordion-wrap ${studiosExpanded ? 'open' : ''}`} inert={!studiosExpanded}>
            <nav className="hk-accordion-inner hk-secondary-links">{groups[1].map(key => renderLink(key, true))}</nav>
          </div>

          {/* Continue Learning Card */}
          {weeklyTracker?.continue_learning && (
            <div style={{ marginTop: 10 }}>
              <div className="hk-sidebar-section-label" style={{ cursor: 'default' }}>
                <span>{t.continueLearning}</span>
              </div>
              <button
                type="button"
                className="hk-continue-card"
                onClick={() => {
                  onOpenContinueWhiteboard();
                  onCloseMobile();
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
                  <span className="hk-badge-lecture">{t.lectureTag}</span>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--ink-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {weeklyTracker.continue_learning.lecture_title}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--ink-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {weeklyTracker.continue_learning.course_title}
                </div>
              </button>
            </div>
          )}

          {/* Recent Activity */}
          <div>
            <div className="hk-sidebar-section-label" style={{ cursor: 'default' }}>
              <button
                type="button"
                aria-expanded={recentExpanded}
                onClick={() => setRecentExpanded((v) => !v)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  color: 'inherit',
                  font: 'inherit',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <span>{t.recentActivity}</span>
                <span className={`hk-chevron-rot ${recentExpanded ? 'open' : ''}`} style={{ fontSize: 10 }}>
                  ▸
                </span>
              </button>
              <button
                type="button"
                className={`hk-section-link ${route === 'history' ? 'active' : ''}`}
                onClick={() => handleNav('history')}
              >
                {t.viewAllHistory} ›
              </button>
            </div>
            <div className={`hk-accordion-wrap ${recentExpanded ? 'open' : ''}`}>
              <div className="hk-accordion-inner">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {threads.length === 0 ? (
                    <div style={{ padding: '10px 8px', textAlign: 'center', fontSize: 12, color: 'var(--ink-faint)' }}>
                      <div style={{ fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 3 }}>{t.noActivity}</div>
                      <div>{t.noActivitySub}</div>
                    </div>
                  ) : (
                    threads.slice(0, 5).map((th) => {
                      const isCurrentThread = route === 'home' && activeThreadId === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          className={`hk-recent-item ${isCurrentThread ? 'active' : ''}`}
                          aria-current={isCurrentThread ? 'page' : undefined}
                          title={th.title}
                          onClick={() => {
                            onOpenThread(th.id);
                            onCloseMobile();
                          }}
                        >
                          {th.title}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="hk-sidebar-footer">
          <button
            type="button"
            title={collapsed ? t.changelogBtn : undefined}
            className="hk-nav-item"
            style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '7px 10px' }}
            onClick={() => {
              onOpenChangelog();
              onCloseMobile();
            }}
          >
            <span className="hk-nav-item-left">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v4l2.5 2.5" />
              </svg>
              <span>{t.changelogBtn}</span>
            </span>
          </button>
        </div>
      </aside>
    </>
  );
};
