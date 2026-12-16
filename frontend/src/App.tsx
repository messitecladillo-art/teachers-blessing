import {RoleSweep} from './components/RoleSweep';
import { flushSync } from 'react-dom';
import { sweepFrom, sweepPage } from './components/liquid-glass/glass-sweep';
import { DOMAIN_QUICK_PRESETS } from './data/disciplineTaxonomy';
import type { Target } from './components/roadshow/Director';
import './components/roadshow/director.css';
import './components/edu-harness-benchmark.css';
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { apiJson } from './services/api';
import {
  AgentLinkedItem,
  AgentThread,
  ArtifactItem,
  CheatsheetData,
  CourseRecord,
  HkRoute,
  HomeTab,
  LLMStatusSummary,
  MindMapRecord,
  PedagogyTopic,
  SandboxPresetConfig,
  SourceDocMeta,
  TeachTab,
  TeachingTransferPayload,
  TutorSubTab,
  WeeklyTracker,
} from './types';
import { HkSidebar } from './components/HkSidebar';
import { applyThemePreference, getSavedThemePreference } from './utils/motion';
import { HkTopBar } from './components/HkTopBar';
import { NeuralVoiceDock } from './components/NeuralVoiceDock';
import { HkHomeView } from './views/HkHomeView';

const EduHarnessBenchmarkDrawer = lazy(() =>
  import('./components/EduHarnessBenchmarkDrawer').then(m => ({ default: m.EduHarnessBenchmarkDrawer }))
);
const HkSettingsModal = lazy(() =>
  import('./components/HkSettingsModal').then((m) => ({ default: m.HkSettingsModal }))
);
const HkChangelogModal = lazy(() =>
  import('./components/HkChangelogModal').then((m) => ({ default: m.HkChangelogModal }))
);
const ArtifactVaultDrawer = lazy(() =>
  import('./components/ArtifactVaultDrawer').then((m) => ({ default: m.ArtifactVaultDrawer }))
);
const SurveyInsightsModal = lazy(() =>
  import('./components/SurveyInsightsModal').then((m) => ({ default: m.SurveyInsightsModal }))
);
const PedagogyVaultModal = lazy(() =>
  import('./components/PedagogyVaultModal').then((m) => ({ default: m.PedagogyVaultModal }))
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);
const RoadshowDirectorDock = lazy(() =>
  import('./components/roadshow/Director').then((m) => ({ default: m.RoadshowDirectorDock }))
);

const HkMyCoursesView = lazy(() =>
  import('./views/HkMyCoursesView').then((m) => ({ default: m.HkMyCoursesView }))
);
const HkCourseSpaceView = lazy(() =>
  import('./views/HkCourseSpaceView').then((m) => ({ default: m.HkCourseSpaceView }))
);
const HkCheatsheetView = lazy(() =>
  import('./views/HkCheatsheetView').then((m) => ({ default: m.HkCheatsheetView }))
);
const HkLearningFeedView = lazy(() =>
  import('./views/HkLearningFeedView').then((m) => ({ default: m.HkLearningFeedView }))
);
const HkMarketplaceView = lazy(() =>
  import('./views/HkMarketplaceView').then((m) => ({ default: m.HkMarketplaceView }))
);
const HkHistoryView = lazy(() =>
  import('./views/HkHistoryView').then((m) => ({ default: m.HkHistoryView }))
);
const HkKnowledgeBaseView = lazy(() =>
  import('./views/HkKnowledgeBaseView').then((m) => ({ default: m.HkKnowledgeBaseView }))
);

type LinkedItemOpener = (item: AgentLinkedItem, mode?: 'take' | 'view') => void;

const HkWhiteboardView = lazy(() =>
  import('./views/HkWhiteboardView').then((m) => ({
    default: m.HkWhiteboardView as unknown as React.ComponentType<
      Omit<React.ComponentProps<typeof m.HkWhiteboardView>, 'onOpenLinkedItem' | 'onArtifactsChanged'> & {
        onOpenLinkedItem?: LinkedItemOpener;
        onArtifactsChanged?: () => void;
      }
    >,
  }))
);
const MindMapDrawioWorkbench = lazy(() =>
  import('./components/MindMapDrawioWorkbench').then((m) => ({ default: m.MindMapDrawioWorkbench }))
);
const TutorWorkspace = lazy(() =>
  import('./workspaces/TutorWorkspace').then((m) => ({ default: m.TutorWorkspace }))
);
const LessonWorkspace = lazy(() =>
  import('./workspaces/LessonWorkspace').then((m) => ({ default: m.LessonWorkspace }))
);
const PptStudioWorkspace = lazy(() =>
  import('./workspaces/PptStudioWorkspace').then((m) => ({ default: m.PptStudioWorkspace }))
);
const ExamBuilderWorkspace = lazy(() =>
  import('./workspaces/ExamBuilderWorkspace').then((m) => ({
    default: m.ExamBuilderWorkspace as unknown as React.ComponentType<
      Omit<React.ComponentProps<typeof m.ExamBuilderWorkspace>, 'onOpenLinkedItem'> & {
        onOpenLinkedItem?: LinkedItemOpener;
      }
    >,
  }))
);
const AnalyticsWorkspace = lazy(() =>
  import('./workspaces/AnalyticsWorkspace').then((m) => ({
    default: m.AnalyticsWorkspace as unknown as React.ComponentType<
      Omit<React.ComponentProps<typeof m.AnalyticsWorkspace>, 'onOpenLinkedItem'> & {
        onOpenLinkedItem?: LinkedItemOpener;
      }
    >,
  }))
);

interface ParsedHashState {
  route: HkRoute;
  homeTab: HomeTab;
  courseId?: string;
  lectureId?: string;
  threadId?: string;
}

const VALID_TOOL_ROUTES = new Set<string>(['tutor', 'lesson', 'ppt', 'exam', 'analytics', 'mindmap']);

function resolveSafeBackRoute(cur: HkRoute, prev: HkRoute, hasCourse: boolean): HkRoute {
  if (cur === 'whiteboard') return hasCourse ? 'course_space' : 'courses';
  let dest: HkRoute = prev === cur ? 'home' : prev;
  if (cur === 'course_space' && dest === 'whiteboard') dest = 'courses';
  if ((dest === 'course_space' || dest === 'whiteboard') && !hasCourse) dest = 'courses';
  return dest;
}

function parseHashLocation(hashStr: string): ParsedHashState {
  const clean = (hashStr || '').replace(/^#\/?/, '').trim();
  if (!clean || clean === 'home') return { route: 'home', homeTab: 'craft' };
  const parts = clean.split('/').filter(Boolean);
  if (parts[0] === 'home' && parts[1] === 'instant') {
    return { route: 'home', homeTab: 'instant', threadId: parts[2] };
  }
  if ((parts[0] === 'course' || parts[0] === 'courses') && parts[1]) {
    return { route: 'course_space', homeTab: 'craft', courseId: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === 'courses') return { route: 'courses', homeTab: 'craft' };
  if (parts[0] === 'calendar') return { route: 'calendar', homeTab: 'craft' };
  if (parts[0] === 'history') return { route: 'history', homeTab: 'craft' };
  if (parts[0] === 'marketplace') return { route: 'marketplace', homeTab: 'craft' };
  if (parts[0] === 'kb') return { route: 'kb', homeTab: 'craft' };
  if (parts[0] === 'whiteboard' && parts[1]) {
    return {
      route: 'whiteboard',
      homeTab: 'craft',
      courseId: decodeURIComponent(parts[1]),
      lectureId: parts[2] ? decodeURIComponent(parts[2]) : undefined,
    };
  }
  if (parts[0] === 'cheatsheet') {
    return {
      route: 'cheatsheet',
      homeTab: 'craft',
      courseId: parts[1] ? decodeURIComponent(parts[1]) : undefined,
    };
  }
  if ((parts[0] === 'tool' || parts[0] === 'tools' || parts[0] === 'studio') && parts[1] && VALID_TOOL_ROUTES.has(parts[1])) {
    return { route: `tool_${parts[1]}` as HkRoute, homeTab: 'craft' };
  }
  return { route: 'home', homeTab: 'craft' };
}

export const App: React.FC = () => {
  useEffect(() => {
    applyThemePreference(getSavedThemePreference());
  }, []);
  const initialHash = typeof window !== 'undefined' ? parseHashLocation(window.location.hash) : { route: 'home' as HkRoute, homeTab: 'craft' as HomeTab };
  const [route, setRoute] = useState<HkRoute>(initialHash.route);
  const [prevRoute, setPrevRoute] = useState<HkRoute>('home');
  const [homeTab, setHomeTab] = useState<HomeTab>(initialHash.homeTab);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userRole, setUserRole] = useState<'teacher' | 'student'>(() =>
    localStorage.getItem('eduforge_user_role') === 'student' ? 'student' : 'teacher');
  const [presentationMode, setPresentationMode] = useState(() =>
    localStorage.getItem('eduforge_presentation_mode') === 'true');
  const [roleNotice, setRoleNotice] = useState('');
  useEffect(() => {
    document.documentElement.dataset.role = userRole;
    localStorage.setItem('eduforge_user_role', userRole);
  }, [userRole]);
  useEffect(() => {
    document.documentElement.dataset.presentation = presentationMode ? 'on' : 'off';
    localStorage.setItem('eduforge_presentation_mode', String(presentationMode));
  }, [presentationMode]);
  useEffect(() => {
    if (!roleNotice) return;
    const timer = window.setTimeout(() => setRoleNotice(''), 1800);
    return () => window.clearTimeout(timer);
  }, [roleNotice]);
  const onChangeRole = useCallback((role: 'teacher' | 'student') => {
    if (role === userRole) return;
    const commitRole = () => {
      document.documentElement.dataset.role = role;
      localStorage.setItem('eduforge_user_role', role);
      setUserRole(role);
      setRoleNotice(role === 'teacher' ? '已切换至教师教研视角' : '已切换至学生学习视角');
    };
    const anchor =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[aria-label="工作台视角"] [role="tab"][aria-selected="false"]') ??
          document.querySelector<HTMLElement>('[aria-label="工作台视角"]')
        : null;
    if (anchor && typeof window !== 'undefined') {
      const colors =
        role === 'student'
          ? (['#065f46', '#10b981', '#34d399', '#d1fae5'] as const)
          : (['#1e3a8a', '#3b82f6', '#60a5fa', '#dbeafe'] as const);
      const played = sweepPage({
        ...sweepFrom(anchor, 'center'),
        from: 'center',
        colors,
        tune: { gather: 95, snap: 135, beat: 0, run: 860, hold: 0.14, strike: 0.2 },
        work: Promise.resolve(),
        change: () => {
          flushSync(() => {
            commitRole();
          });
        },
      });
      if (!played) {
        commitRole();
      }
      return;
    }
    commitRole();
  }, [userRole]);
  const onTogglePresentationMode = useCallback(() => setPresentationMode(v => !v), []);
  const perspective = { userRole, onChangeRole, presentationMode, onTogglePresentationMode };
  const [roadshowOpen, setRoadshowOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' && /[?&](demo|roadshow)=1/i.test(`${window.location.search}${window.location.hash}`)
  );

  const [llmStatus, setLlmStatus] = useState<LLMStatusSummary | null>(null);
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [weeklyTracker, setWeeklyTracker] = useState<WeeklyTracker | null>(null);
  const [threads, setThreads] = useState<AgentThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(initialHash.threadId || null);

  const [activeCourse, setActiveCourse] = useState<CourseRecord | null>(null);
  const [activeCourseMaterials, setActiveCourseMaterials] = useState<SourceDocMeta[]>([]);
  const [activeLectureId, setActiveLectureId] = useState<string>(initialHash.lectureId || '');
  const [cheatsheetTopic, setCheatsheetTopic] = useState<string>('函数单调性与导数');
  const [externalCheatsheetData, setExternalCheatsheetData] = useState<CheatsheetData | null>(null);
  const [externalCraftDraft, setExternalCraftDraft] = useState<string | null>(null);
  const [externalInstantPrompt, setExternalInstantPrompt] = useState<string | null>(null);
  const [externalInstantAutoRun, setExternalInstantAutoRun] = useState<boolean>(false);
  const [externalSandboxPreset, setExternalSandboxPreset] = useState<SandboxPresetConfig | null>(null);
  const [restoringDeepRoute, setRestoringDeepRoute] = useState<boolean>(Boolean(initialHash.courseId));

  // Specialist cross-open parameters
  const [tutorTab, setTutorTab] = useState<TutorSubTab>('solve');
  const [externalTutorPrompt, setExternalTutorPrompt] = useState<{ subject: string; grade: string; question: string; draftContext?: import("./types").TutorDraftContext } | null>(null);
  const [externalErrorId, setExternalErrorId] = useState<string | null>(null);
  const [externalMindmap, setExternalMindmap] = useState<MindMapRecord | null>(null);
  const [externalLessonId, setExternalLessonId] = useState<string | null>(null);
  const [externalDeckId, setExternalDeckId] = useState<string | null>(null);
  const [externalDeckSlideNumber, setExternalDeckSlideNumber] = useState<number | null>(null);
  const [externalExamId, setExternalExamId] = useState<string | null>(null);
  const [externalExamView, setExternalExamView] = useState<'student' | 'teacher' | 'take' | 'edit'>('take');
  const [externalReportId, setExternalReportId] = useState<string | null>(null);
  const [homeUpload, setHomeUpload] = useState<{ target: 'tool_tutor' | 'tool_analytics'; file: File } | null>(null);
  const [externalKbDocId, setExternalKbDocId] = useState<string | null>(null);
  const [transferPayload, setTransferPayload] = useState<TeachingTransferPayload | null>(null);

  // Modals & Drawers
  const [vaultOpen, setVaultOpen] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const [pedagogyOpen, setPedagogyOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'memory' | 'model'>('general');
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [cmdkShortcutsNonce, setCmdkShortcutsNonce] = useState(0);
  const [idleModalsWarm, setIdleModalsWarm] = useState(false);

  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const warmup = () => {
      setIdleModalsWarm(true);
      void import('./components/CommandPaletteModal');
      void import('./components/ArtifactVaultDrawer');
      void import('./components/roadshow/Director');
      void import('./views/HkMyCoursesView');
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(warmup, { timeout: 1400 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmup, 900);
    return () => window.clearTimeout(timer);
  }, []);
  const cheatsheetCourseSeqRef = useRef(0);
  const routeRef = useRef<HkRoute>(route);
  routeRef.current = route;
  const prevRouteRef = useRef<HkRoute>(prevRoute);
  prevRouteRef.current = prevRoute;
  const activeCourseRef = useRef<CourseRecord | null>(activeCourse);
  activeCourseRef.current = activeCourse;
  const artifactsHydratedRef = useRef(false);
  const [seenArtifactCount, setSeenArtifactCount] = useState(0);

  const navigateTo = useCallback(
    (next: HkRoute) => {
      setPrevRoute((curr) => (route.startsWith('tool_') ? curr : route));
      setRoute(next);
    },
    [route]
  );

  const refreshSystemAndArtifacts = useCallback(async () => {
    try {
      const [sysRes, artRes] = await Promise.all([
        apiJson<{ llm: LLMStatusSummary }>('/api/system/status'),
        apiJson<{ artifacts: ArtifactItem[] }>('/api/artifacts'),
      ]);
      const nextArts = artRes.artifacts || [];
      setLlmStatus(sysRes.llm);
      setArtifacts(nextArts);
      if (!artifactsHydratedRef.current) {
        artifactsHydratedRef.current = true;
        setSeenArtifactCount(nextArts.length);
      } else {
        setSeenArtifactCount((prev) => (nextArts.length < prev ? nextArts.length : prev));
      }
    } catch {
      /* ignore transient */
    }
  }, []);

  useEffect(() => {
    if (vaultOpen) {
      setSeenArtifactCount(artifacts.length);
    }
  }, [vaultOpen, artifacts.length]);

  const hasUnseenArtifacts =
    artifactsHydratedRef.current && !vaultOpen && artifacts.length > seenArtifactCount;

  const setDesktopSidebarCollapsed = useCallback((updater: boolean | ((prev: boolean) => boolean)) => {
    setSidebarCollapsed((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next === prev) return prev;
      if (typeof document !== 'undefined') {
        const activeEl = document.activeElement as HTMLElement | null;
        if (next) {
          if (activeEl?.closest('.hk-sidebar')) {
            activeEl.blur();
            window.requestAnimationFrame(() => {
              document.querySelector<HTMLButtonElement>('[data-testid="topbar-expand-sidebar-btn"]')?.focus();
            });
          }
        } else if (activeEl?.getAttribute('data-testid') === 'topbar-expand-sidebar-btn') {
          window.requestAnimationFrame(() => {
            document.querySelector<HTMLButtonElement>('[data-testid="sidebar-collapse-btn"]')?.focus();
          });
        }
      }
      return next;
    });
  }, []);

  const refreshCourses = useCallback(async () => {
    try {
      const res = await apiJson<{ courses: CourseRecord[]; weekly_tracker: WeeklyTracker }>('/api/courses');
      setCourses(res.courses || []);
      setWeeklyTracker(res.weekly_tracker || null);
      if (activeCourse) {
        const hit = (res.courses || []).find((c) => c.id === activeCourse.id);
        if (hit) setActiveCourse(hit);
      }
    } catch {
      /* ignore */
    }
  }, [activeCourse?.id]);

  const refreshThreads = useCallback(async () => {
    try {
      const res = await apiJson<{ threads: AgentThread[] }>('/api/agent/threads');
      setThreads(res.threads || []);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshStudioAndCourses = useCallback(() => {
    void refreshSystemAndArtifacts();
    void refreshCourses();
  }, [refreshSystemAndArtifacts, refreshCourses]);

  useEffect(() => {
    refreshSystemAndArtifacts();
    refreshCourses();
    refreshThreads();
  }, [refreshSystemAndArtifacts, refreshCourses, refreshThreads]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkShortcutsNonce(0);
        setCmdkOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === '\\') {
        if (routeRef.current !== 'whiteboard' && !document.querySelector('.modal-backdrop, .drawer-backdrop')) {
          e.preventDefault();
          if (window.innerWidth <= 900) {
            setMobileMenuOpen((v) => !v);
          } else {
            setDesktopSidebarCollapsed((v) => !v);
          }
        }
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key === 'ArrowLeft') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase() || '';
        const isTyping =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          Boolean(target?.isContentEditable);
        if (
          !isTyping &&
          !document.querySelector('.modal-backdrop, .drawer-backdrop, .hk-mobile-overlay, .hk-wb-drawer.mobile-open') &&
          routeRef.current !== 'home'
        ) {
          e.preventDefault();
          const cur = routeRef.current;
          const dest = resolveSafeBackRoute(cur, prevRouteRef.current, Boolean(activeCourseRef.current));
          if (cur === 'whiteboard') {
            void refreshCourses();
          }
          setPrevRoute(dest === 'course_space' ? 'courses' : 'home');
          setRoute(dest);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        const shortcutsShowing = Boolean(document.querySelector('[data-testid="cmdk-shortcuts-panel"]'));
        if (shortcutsShowing) {
          setCmdkShortcutsNonce(0);
          setCmdkOpen(false);
        } else {
          setCmdkShortcutsNonce((n) => n + 1);
          setCmdkOpen(true);
        }
        return;
      }
      if (e.altKey && (e.code === 'KeyD' || e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        setRoadshowOpen((v) => !v);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase() || '';
        const isTyping =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          Boolean(target?.isContentEditable);
        if (!isTyping && !document.querySelector('.modal-backdrop, .drawer-backdrop')) {
          e.preventDefault();
          setCmdkShortcutsNonce((n) => n + 1);
          setCmdkOpen(true);
          return;
        }
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.defaultPrevented) return;
        const target = e.target;
        if (
          target instanceof HTMLButtonElement &&
          target.classList.contains('hk-segmented-btn') &&
          (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End')
        ) {
          const group = target.closest('.hk-segmented');
          if (group) {
            const btns = Array.from(group.querySelectorAll<HTMLButtonElement>('button.hk-segmented-btn:not(:disabled)'));
            const idx = btns.indexOf(target);
            if (idx !== -1 && btns.length > 1) {
              e.preventDefault();
              const nextIdx =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                  ? btns.length - 1
                  : e.key === 'ArrowRight'
                  ? (idx + 1) % btns.length
                  : (idx - 1 + btns.length) % btns.length;
              const nextBtn = btns[nextIdx];
              nextBtn.focus();
              nextBtn.click();
            }
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openCourseSpace = useCallback(async (courseId: string) => {
    try {
      const res = await apiJson<{ course: CourseRecord; materials: SourceDocMeta[] }>(`/api/courses/${courseId}`);
      if (res.course) {
        setActiveCourse(res.course);
        setActiveCourseMaterials(res.materials || []);
        navigateTo('course_space');
        return;
      }
    } catch {
      /* fallback local */
    }
    const local = courses.find((c) => c.id === courseId) || (activeCourse?.id === courseId ? activeCourse : null);
    if (local) {
      if (activeCourse?.id !== courseId) {
        setActiveCourseMaterials([]);
      }
      setActiveCourse(local);
      navigateTo('course_space');
    } else {
      navigateTo('courses');
    }
  }, [activeCourse, courses, navigateTo]);

  const openWhiteboard = useCallback(async (courseId: string, lectureId?: string) => {
    let targetCourse = courses.find((c) => c.id === courseId) || (activeCourse?.id === courseId ? activeCourse : null);
    let appliedRemote = false;
    try {
      const res = await apiJson<{ course: CourseRecord; materials: SourceDocMeta[] }>(`/api/courses/${courseId}`);
      if (res.course) {
        targetCourse = res.course;
        appliedRemote = true;
        setActiveCourse(res.course);
        setActiveCourseMaterials(res.materials || []);
      }
    } catch {
      /* fallback local */
    }
    if (!targetCourse) {
      navigateTo('courses');
      return;
    }
    if (!appliedRemote) {
      if (activeCourse?.id !== courseId) {
        setActiveCourseMaterials([]);
      }
      setActiveCourse(targetCourse);
    }
    const lid =
      lectureId ||
      targetCourse.last_lecture_id ||
      targetCourse.next_lecture?.id ||
      targetCourse.units?.[0]?.lectures?.[0]?.id ||
      '';
    setActiveLectureId(lid);
    navigateTo('whiteboard');
  }, [activeCourse, courses, navigateTo]);

  // Restore deep hash routes (course / whiteboard / cheatsheet) on mount & browser Back/Forward
  useEffect(() => {
    const hydrateFromHash = async (hashStr: string) => {
      const parsed = parseHashLocation(hashStr);
      setHomeTab(parsed.homeTab);
      setActiveThreadId(parsed.threadId || null);
      if (parsed.courseId) {
        setRestoringDeepRoute(true);
        try {
          const res = await apiJson<{ course: CourseRecord; materials: SourceDocMeta[] }>(`/api/courses/${parsed.courseId}`);
          if (res.course) {
            setActiveCourse(res.course);
            setActiveCourseMaterials(res.materials || []);
            if (parsed.route === 'whiteboard') {
              const fallbackLid =
                parsed.lectureId ||
                res.course.last_lecture_id ||
                res.course.next_lecture?.id ||
                res.course.units?.[0]?.lectures?.[0]?.id ||
                '';
              setActiveLectureId(fallbackLid);
            }
            setRoute(parsed.route);
          } else {
            setRoute('courses');
          }
        } catch {
          setRoute('courses');
        } finally {
          setRestoringDeepRoute(false);
        }
      } else {
        if (parsed.route === 'cheatsheet' && !parsed.courseId) {
          setActiveCourse(null);
        }
        setRoute(parsed.route);
      }
    };

    if (initialHash.courseId) {
      hydrateFromHash(window.location.hash);
    }

    const onHashChange = () => {
      hydrateFromHash(window.location.hash);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync reactive app state -> URL hash cleanly without clobbering restoring routes
  useEffect(() => {
    if (restoringDeepRoute) return;
    let nextHash = '#/home';
    if (route === 'home') {
      nextHash =
        homeTab === 'instant'
          ? activeThreadId
            ? `#/home/instant/${encodeURIComponent(activeThreadId)}`
            : '#/home/instant'
          : '#/home';
    } else if (route === 'courses' || route === 'calendar' || route === 'history' || route === 'marketplace' || route === 'kb') {
      nextHash = `#/${route}`;
    } else if (route === 'course_space') {
      if (!activeCourse) return;
      nextHash = `#/course/${encodeURIComponent(activeCourse.id)}`;
    } else if (route === 'whiteboard') {
      if (!activeCourse) return;
      const lid = activeLectureId || activeCourse.last_lecture_id || activeCourse.units?.[0]?.lectures?.[0]?.id || '';
      nextHash = lid
        ? `#/whiteboard/${encodeURIComponent(activeCourse.id)}/${encodeURIComponent(lid)}`
        : `#/course/${encodeURIComponent(activeCourse.id)}`;
    } else if (route === 'cheatsheet') {
      nextHash = activeCourse ? `#/cheatsheet/${encodeURIComponent(activeCourse.id)}` : '#/cheatsheet';
    } else if (route.startsWith('tool_')) {
      nextHash = `#/tool/${route.slice('tool_'.length)}`;
    }

    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, [route, homeTab, activeCourse, activeLectureId, activeThreadId, restoringDeepRoute]);

  const handleOpenContinueWhiteboard = () => {
    const cont = weeklyTracker?.continue_learning;
    if (cont) {
      openWhiteboard(cont.course_id, cont.lecture_id);
      return;
    }
    if (courses[0]) {
      openWhiteboard(courses[0].id);
      return;
    }
    navigateTo('courses');
  };

  const handleEnrollAndOpen = async (marketId: string) => {
    try {
      const res = await apiJson<{ course: CourseRecord }>('/api/courses/enroll', {
        method: 'POST',
        body: JSON.stringify({ market_id: marketId }),
      });
      if (res.course) {
        await refreshCourses();
        setActiveCourse(res.course);
        setActiveCourseMaterials([]);
        navigateTo('course_space');
      }
    } catch {
      navigateTo('marketplace');
    }
  };

  const [notice,setNotice]=useState('');
  const [live,setLive]=useState(0);
  const [cue,setCue]=useState<Target|null>(null);
  useEffect(()=>{
    if(route!=='tool_lesson' && route!=='tool_ppt')setNotice('');
    if(route!=='whiteboard')setLive(0);
  },[route]);
  const demoCourse=activeCourse||courses.find(c=>c.subject?.includes('数学'))||courses[0];
  const teachLive=()=>{
    if(!demoCourse){navigateTo('courses');return}
    setLive(Date.now());
    void openWhiteboard(demoCourse.id);
  };
  function direct(target:Target){
    onChangeRole(['公式键盘与分步阅卷','双栏溯源知识库','艾宾浩斯复习'].includes(target)?'student':'teacher');
    setCue(null);
    switch(target){
      case '学情': return navigateTo('tool_analytics');
      case '影院 PPT':return navigateTo('tool_ppt');
      case '时间轴教案':return navigateTo('tool_lesson');
      case '自修复对比':
        setTutorTab('solve');
        setExternalTutorPrompt({question:DOMAIN_QUICK_PRESETS[0].question,subject:'高中数学',grade:'高二年级'});
        setCue(target);return navigateTo('tool_tutor');
      case '含参白板':return teachLive();
      case '公式键盘与分步阅卷':setCue(target);return navigateTo('tool_exam');
      case '双栏溯源知识库':setCue(target);return navigateTo('kb');
      case '艾宾浩斯复习':return demoCourse?void openCourseSpace(demoCourse.id):navigateTo('courses');
    }
  }
  useEffect(()=>{
    if(route!=='tool_exam'&&route!=='tool_tutor'&&route!=='kb')setCue(null);
  },[route]);

  const handleTransferToTeach = (payload: TeachingTransferPayload) => {
    setNotice(route==='tool_analytics' && payload.context_summary?.startsWith('学情') ? payload.context_summary.split('\n')[0] : '');
    setTransferPayload(payload);
    const mapTab: Record<TeachTab, HkRoute> = {
      lesson: 'tool_lesson',
      ppt: 'tool_ppt',
      exam: 'tool_exam',
      analytics: 'tool_analytics',
    };
    const nextRoute = mapTab[payload.target_tab];
    if (route !== nextRoute) {
      setPrevRoute(route);
    }
    setRoute(nextRoute);
  };

  const handleOpenLinkedItem = async (item: AgentLinkedItem, openMode?: 'take' | 'view') => {
    if (item.kind === 'lesson') {
      setExternalLessonId(item.id);
      navigateTo('tool_lesson');
    } else if (item.kind === 'ppt') {
      setExternalDeckId(item.id);
      setExternalDeckSlideNumber(item.slide_number ?? null);
      navigateTo('tool_ppt');
    } else if (item.kind === 'exam') {
      setExternalExamId(item.id);
      setExternalExamView(openMode === 'take' ? 'take' : 'teacher');
      navigateTo('tool_exam');
    } else if (item.kind === 'mindmap') {
      try {
        const res = await apiJson<{ mindmaps: MindMapRecord[] }>('/api/mindmap/list');
        const found = res.mindmaps.find((m) => m.id === item.id) || res.mindmaps[0];
        if (found) setExternalMindmap(found);
      } catch {
        /* ignore */
      }
      navigateTo('tool_mindmap');
    } else if (item.kind === 'tutor') {
      setExternalTutorPrompt({
        subject: item.subject || '高中数学',
        grade: item.grade_level || '高二年级',
        question: item.question_text || item.title,
      });
      setTutorTab('solve');
      navigateTo('tool_tutor');
    } else if (item.kind === 'course') {
      await refreshCourses();
      await openCourseSpace(item.id);
    } else if (item.kind === 'cheatsheet') {
      setActiveCourse(null);
      setCheatsheetTopic(item.title);
      setExternalCheatsheetData(item.cheatsheet_data || null);
      navigateTo('cheatsheet');
    } else if (item.kind === 'plan') {
      navigateTo('calendar');
    }
  };

  const handleOpenArtifact = useCallback(
    async (art: ArtifactItem) => {
      setVaultOpen(false);
      setCmdkOpen(false);
      setCmdkShortcutsNonce(0);
      const meta = art.meta || {};
      if (art.category === 'pptx' || art.category === 'mp3' || art.module === 'ppt') {
        if (typeof meta.deck_id === 'string' && meta.deck_id) {
          setExternalDeckId(meta.deck_id);
        }
        navigateTo('tool_ppt');
        return;
      }
      if (typeof meta.plan_id === 'string' && meta.plan_id) {
        if (art.category === 'ics') {
          navigateTo('calendar');
        } else {
          setTutorTab('plan');
          navigateTo('tool_tutor');
        }
        return;
      }
      if (art.category === 'docx_lesson' || art.module === 'lesson') {
        if (typeof meta.lesson_id === 'string' && meta.lesson_id) {
          setExternalLessonId(meta.lesson_id);
        }
        navigateTo('tool_lesson');
        return;
      }
      if (art.category === 'docx_exam_student' || art.category === 'docx_exam_teacher' || art.module === 'exam') {
        let examId = typeof meta.exam_id === 'string' ? meta.exam_id : '';
        if (!examId) {
          try {
            const exRes = await apiJson<{ exams: { id: string; student_artifact_id?: string; teacher_artifact_id?: string }[] }>('/api/exam/list');
            const matched = (exRes.exams || []).find(
              (x) => x.student_artifact_id === art.id || x.teacher_artifact_id === art.id
            );
            if (matched) examId = matched.id;
          } catch {
            /* ignore */
          }
        }
        if (examId) setExternalExamId(examId);
        setExternalExamView(art.category === 'docx_exam_student' ? 'take' : 'teacher');
        navigateTo('tool_exam');
        return;
      }
      if (art.category === 'drawio' || art.module === 'mindmap') {
        const mmId = typeof meta.mindmap_id === 'string' ? meta.mindmap_id : '';
        if (mmId) {
          try {
            const res = await apiJson<{ mindmaps: MindMapRecord[] }>('/api/mindmap/list');
            const hit = (res.mindmaps || []).find((m) => m.id === mmId);
            if (hit) setExternalMindmap(hit);
          } catch {
            /* ignore */
          }
        }
        navigateTo('tool_mindmap');
        return;
      }
      if (art.category === 'docx_analytics' || art.module === 'analytics') {
        let repId = typeof meta.report_id === 'string' ? meta.report_id : '';
        if (!repId) {
          try {
            const repRes = await apiJson<{ reports: { id: string; artifact_id?: string }[] }>('/api/analytics/reports');
            const matched = (repRes.reports || []).find((r) => r.artifact_id === art.id);
            if (matched) repId = matched.id;
          } catch {
            /* ignore */
          }
        }
        if (repId) setExternalReportId(repId);
        navigateTo('tool_analytics');
        return;
      }
      if (art.category === 'ics') {
        navigateTo('calendar');
        return;
      }
      navigateTo('tool_tutor');
    },
    [navigateTo]
  );

  const formatPedagogyContext = (t: PedagogyTopic) =>
    `【主题】${t.title}\n【直观模型】${t.intuition_models.map((m) => `${m.name}: ${m.desc}`).join('；')}\n【讲解脉络】${t.teaching_flow.join(' -> ')}\n【微格开场】${t.micro_teaching_hook}\n【易错反例】${t.pitfalls_and_counterexamples.join('；')}\n【板书金句】${t.board_punchline}`;

  const isDotCanvasRoute = route === 'home' || route === 'courses' || route === 'calendar' || route === 'marketplace' || route === 'course_space' || route === 'history' || route === 'kb' || route === 'cheatsheet';
  const showSidebarShell = route !== 'whiteboard';
  const safeBackTarget = resolveSafeBackRoute(route, prevRoute, Boolean(activeCourse));

  useEffect(() => {
    if (!restoringDeepRoute && !activeCourse && (route === 'course_space' || route === 'whiteboard')) {
      setRoute('courses');
    }
  }, [restoringDeepRoute, activeCourse, route]);

  return (
    <div className="hk-shell">
      <RoleSweep role={userRole}/>
      {roleNotice && <div role="status" className="hk-role-notice">{roleNotice}</div>}
      {showSidebarShell && (
        <HkSidebar
          {...perspective}
          route={route}
          activeThreadId={activeThreadId}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          weeklyTracker={weeklyTracker}
          threads={threads}
          onToggleCollapse={() => setDesktopSidebarCollapsed((c) => !c)}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNavigate={(r) => {
            if (r === 'whiteboard') {
              handleOpenContinueWhiteboard();
              return;
            }
            if (r === 'home') {
              setActiveThreadId(null);
            }
            if (r === 'cheatsheet') {
              setExternalCheatsheetData(null);
            }
            navigateTo(r);
          }}
          onOpenContinueWhiteboard={handleOpenContinueWhiteboard}
          onOpenThread={(tid) => {
            setActiveThreadId(tid);
            setHomeTab('instant');
            navigateTo('home');
          }}
          onOpenChangelog={() => setChangelogOpen(true)}
        />
      )}

      <div className={`hk-main-column ${isDotCanvasRoute ? 'hk-dot-canvas' : ''}`}>
        {route !== 'whiteboard' && (
          <HkTopBar
          {...perspective}
            route={route}
            homeTab={homeTab}
            sidebarCollapsed={sidebarCollapsed}
            llmStatus={llmStatus}
            artifactCount={artifacts.length}
            hasUnseenArtifacts={hasUnseenArtifacts}
            continueLearning={weeklyTracker?.continue_learning ?? null}
            onExpandSidebar={() => setDesktopSidebarCollapsed(false)}
            onOpenContinueWhiteboard={handleOpenContinueWhiteboard}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onChangeHomeTab={(tab) => {
              setHomeTab(tab);
              setActiveThreadId(null);
            }}
            onOpenVault={() => setVaultOpen(true)}
            onOpenSettings={(t = 'general') => {
              setSettingsTab(t);
              setSettingsOpen(true);
            }}
            onNavigate={navigateTo}
            onOpenPedagogy={() => setPedagogyOpen(true)}
            onOpenInsights={() => setInsightsOpen(true)}
            backLabel={
              safeBackTarget === 'course_space' || safeBackTarget === 'courses'
                ? '返回课程'
                : safeBackTarget === 'whiteboard'
                ? '返回白板课堂'
                : safeBackTarget === 'calendar'
                ? '返回学习动态'
                : safeBackTarget === 'kb'
                ? '返回知识库'
                : safeBackTarget === 'history'
                ? '返回历史记录'
                : safeBackTarget === 'marketplace'
                ? '返回课程集市'
                : safeBackTarget === 'cheatsheet'
                ? '返回速查表'
                : safeBackTarget === 'tool_exam'
                ? '返回试卷组卷'
                : safeBackTarget === 'tool_lesson'
                ? '返回教案设计'
                : safeBackTarget === 'tool_ppt'
                ? '返回课件制作'
                : safeBackTarget === 'tool_analytics'
                ? '返回成绩分析'
                : safeBackTarget === 'tool_mindmap'
                ? '返回结构导图'
                : safeBackTarget === 'tool_tutor'
                ? '返回题目答疑'
                : '返回首页'
            }
            onBackFromTool={() => {
              const dest = resolveSafeBackRoute(route, prevRoute, Boolean(activeCourse));
              setPrevRoute(dest === 'course_space' ? 'courses' : 'home');
              setRoute(dest);
            }}
            onOpenCommandPalette={() => {
              setCmdkShortcutsNonce(0);
              setCmdkOpen(true);
            }}
            onLlmUpdated={setLlmStatus}
            roadshowActive={roadshowOpen}
            onToggleRoadshow={() => setRoadshowOpen((v) => !v)}
          />
        )}

        {notice && (route==='tool_lesson'||route==='tool_ppt') && <div className="final-context no-print" role="status">已带入{notice}<button aria-label="关闭学情提示" onClick={()=>setNotice('')}>×</button></div>}
        <main key={route} className="hk-route-enter" style={{ flex: 1, minHeight: 0 }}>
          {restoringDeepRoute && (route === 'course_space' || route === 'whiteboard') && !activeCourse && (
            <div className="hk-page-wrap">
              <div className="paper-folio" style={{ padding: 28, textAlign: 'center', color: 'var(--ink-muted)' }}>
                正在恢复课程进度与白板内容…
              </div>
            </div>
          )}

          {route === 'home' && (
            <HkHomeView
              onOpenBenchmarks={() => setBenchmarkOpen(true)}
              userRole={userRole}
              artifacts={artifacts}
              weeklyTracker={weeklyTracker}
              onOpenVault={() => setVaultOpen(true)}
              onOpenMistakes={() => { setTutorTab('errorbook'); navigateTo('tool_tutor'); }}
              onStartCraft={() => { setHomeTab('craft'); setActiveThreadId(null); }}
              onFileRoute={(target, intent) => {
                if (target === 'tool_tutor' || target === 'tool_analytics') {
                  if (target === 'tool_tutor') setTutorTab('solve');
                  setHomeUpload({ target, file: intent.file });
                  navigateTo(target);
                } else if (intent.kind === 'material' && intent.source) {
                  if (target === 'kb') {
                    setExternalKbDocId(intent.source.id);
                    navigateTo('kb');
                  } else {
                    handleTransferToTeach({
                      title: intent.file.name.replace(/\.[^.]+$/, ''),
                      subject: '高中数学', grade_level: '高二年级',
                      context_summary: intent.source.preview, target_tab: 'exam',
                    });
                  }
                }
              }}
              homeTab={homeTab}
              activeThreadId={activeThreadId}
              courses={courses}
              onOpenCourseSpace={(cid) => {
                void openCourseSpace(cid);
              }}
              externalCraftDraft={externalCraftDraft}
              onConsumeCraftDraft={() => setExternalCraftDraft(null)}
              externalInstantPrompt={externalInstantPrompt}
              externalInstantAutoRun={externalInstantAutoRun}
              onConsumeInstantPrompt={() => {
                setExternalInstantPrompt(null);
                setExternalInstantAutoRun(false);
              }}
              externalSandboxPreset={externalSandboxPreset}
              onConsumeSandboxPreset={() => setExternalSandboxPreset(null)}
              onSelectThread={setActiveThreadId}
              onCourseCrafted={async (course) => {
                await refreshCourses();
                setActiveCourse(course);
                setActiveCourseMaterials([]);
                navigateTo('course_space');
              }}
              onOpenMarketplaceCourse={handleEnrollAndOpen}
              onNavigate={(r) => {
                if (r === 'whiteboard') handleOpenContinueWhiteboard();
                else {
                  if (r === 'tool_tutor') setTutorTab('solve');
                  navigateTo(r);
                }
              }}
              onOpenLinkedItem={handleOpenLinkedItem}
              onThreadsChanged={refreshThreads}
              onArtifactsChanged={refreshSystemAndArtifacts}
              onOpenCustomCheatsheet={(topic) => {
                setActiveCourse(null);
                setExternalCheatsheetData(null);
                setCheatsheetTopic(topic);
                navigateTo('cheatsheet');
              }}
            />
          )}

          <Suspense
            fallback={
              <div className="hk-page-wrap">
                <div className="paper-folio" style={{ padding: 28, textAlign: 'center', color: 'var(--ink-muted)' }}>
                  正在载入页面内容…
                </div>
              </div>
            }
          >
          {route === 'courses' && (
            <HkMyCoursesView
              courses={courses}
              weeklyTracker={weeklyTracker}
              onOpenCourseSpace={openCourseSpace}
              onOpenWhiteboard={openWhiteboard}
              onOpenCheatsheet={async (cid) => {
                const reqSeq = ++cheatsheetCourseSeqRef.current;
                setExternalCheatsheetData(null);
                const local = courses.find((c) => c.id === cid) || null;
                if (local) setActiveCourse(local);
                setPrevRoute('courses');
                setRoute('cheatsheet');
                try {
                  const res = await apiJson<{ course: CourseRecord; materials: SourceDocMeta[] }>(`/api/courses/${cid}`);
                  if (reqSeq !== cheatsheetCourseSeqRef.current) return;
                  if (res.course) {
                    setActiveCourse(res.course);
                    setActiveCourseMaterials(res.materials || []);
                  }
                } catch {
                  /* ignore */
                }
              }}
              onOpenMarketplace={() => navigateTo('marketplace')}
              onOpenCalendar={() => navigateTo('calendar')}
              onGoCreateCourse={() => {
                setHomeTab('craft');
                navigateTo('home');
              }}
              onCourseDeleted={(cid) => {
                if (activeCourse?.id === cid) setActiveCourse(null);
                refreshCourses();
              }}
              onCourseUpdated={(updated) => {
                if (activeCourse?.id === updated.id) setActiveCourse(updated);
                refreshCourses();
              }}
            />
          )}

          {route === 'course_space' && activeCourse && (
            <HkCourseSpaceView
              key={activeCourse.id}
              course={activeCourse}
              materials={activeCourseMaterials}
              onBack={() => navigateTo('courses')}
              onCourseUpdated={(updated) => {
                setActiveCourse(updated);
                refreshCourses();
              }}
              onArtifactsChanged={refreshSystemAndArtifacts}
              onRefreshMaterials={async () => {
                try {
                  const res = await apiJson<{ course: CourseRecord; materials: SourceDocMeta[] }>(`/api/courses/${activeCourse.id}`);
                  if (res.materials) setActiveCourseMaterials(res.materials);
                } catch {
                  /* ignore */
                }
              }}
              onOpenWhiteboard={(lid) => openWhiteboard(activeCourse.id, lid)}
              onOpenCheatsheet={() => {
                setExternalCheatsheetData(null);
                navigateTo('cheatsheet');
              }}
              onOpenCalendar={() => navigateTo('calendar')}
              onAskInstantHelp={(prompt) => {
                setHomeTab('instant');
                setActiveThreadId(null);
                setExternalInstantAutoRun(false);
                setExternalInstantPrompt(prompt);
                navigateTo('home');
              }}
              onOpenLinkedTool={async (kind, id) => {
                if (kind === 'exam') {
                  setExternalExamId(id);
                  setExternalExamView('take');
                  setPrevRoute('course_space');
                  setRoute('tool_exam');
                } else if (kind === 'ppt') {
                  setExternalDeckId(id);
                  setPrevRoute('course_space');
                  setRoute('tool_ppt');
                } else if (kind === 'lesson') {
                  setExternalLessonId(id);
                  setPrevRoute('course_space');
                  setRoute('tool_lesson');
                } else if (kind === 'mindmap') {
                  try {
                    const res = await apiJson<{ mindmaps: MindMapRecord[] }>('/api/mindmap/list');
                    const found = (res.mindmaps || []).find((m) => m.id === id) || res.mindmaps?.[0];
                    if (found) setExternalMindmap(found);
                  } catch {
                    /* ignore */
                  }
                  setPrevRoute('course_space');
                  setRoute('tool_mindmap');
                }
              }}
              onOpenErrorBook={() => {
                setTutorTab('errorbook');
                setExternalErrorId(null);
                setPrevRoute('course_space');
                setRoute('tool_tutor');
              }}
            />
          )}

          {route === 'whiteboard' && activeCourse && (
              <HkWhiteboardView liveRequest={live}
                key={activeCourse.id}
                course={activeCourse}
                lectureId={activeLectureId}
                onExit={() => {
                  refreshCourses();
                  setRoute('course_space');
                }}
                onCourseUpdated={(updated) => {
                  setActiveCourse(updated);
                  refreshCourses();
                }}
                onOpenCheatsheet={() => {
                  setExternalCheatsheetData(null);
                  setPrevRoute('whiteboard');
                  setRoute('cheatsheet');
                }}
                onSelectLecture={(lid) => setActiveLectureId(lid)}
                onOpenLinkedItem={handleOpenLinkedItem}
                onOpenErrorBook={() => {
                  setTutorTab('errorbook');
                  setPrevRoute('whiteboard');
                  setRoute('tool_tutor');
                }}
                onArtifactsChanged={refreshSystemAndArtifacts}
              />
          )}

          {route === 'cheatsheet' && (
            <HkCheatsheetView
              course={activeCourse}
              courses={courses}
              initialTopic={cheatsheetTopic}
              initialData={externalCheatsheetData}
              backLabel={
                prevRoute === 'whiteboard' && activeCourse
                  ? '返回白板课堂'
                  : prevRoute === 'courses'
                  ? '返回我的课程'
                  : undefined
              }
              onSelectCourse={(cid) => {
                const reqSeq = ++cheatsheetCourseSeqRef.current;
                setExternalCheatsheetData(null);
                const switching = !cid || cid !== activeCourse?.id;
                if (switching && prevRoute === 'whiteboard') {
                  setPrevRoute('course_space');
                }
                if (!cid) {
                  setActiveCourse(null);
                  setActiveCourseMaterials([]);
                  setActiveLectureId('');
                  return;
                }
                if (switching) {
                  setActiveCourseMaterials([]);
                }
                const local = courses.find((c) => c.id === cid) || null;
                if (local) {
                  setActiveCourse(local);
                  if (switching) {
                    setActiveLectureId(
                      local.last_lecture_id ||
                        local.next_lecture?.id ||
                        local.units?.[0]?.lectures?.[0]?.id ||
                        ''
                    );
                  }
                } else if (switching) {
                  setActiveLectureId('');
                }
                apiJson<{ course: CourseRecord; materials: SourceDocMeta[] }>(`/api/courses/${cid}`)
                  .then((res) => {
                    if (reqSeq !== cheatsheetCourseSeqRef.current) return;
                    if (res.course) {
                      const c = res.course;
                      setActiveCourse(c);
                      setActiveCourseMaterials(res.materials || []);
                      if (switching) {
                        setActiveLectureId(
                          c.last_lecture_id ||
                            c.next_lecture?.id ||
                            c.units?.[0]?.lectures?.[0]?.id ||
                            ''
                        );
                      }
                    }
                  })
                  .catch(() => {});
              }}
              onBack={() => {
                setExternalCheatsheetData(null);
                if (prevRoute === 'whiteboard' && activeCourse) {
                  setRoute('whiteboard');
                } else if (prevRoute === 'courses') {
                  setRoute('courses');
                } else if (activeCourse) {
                  setRoute('course_space');
                } else {
                  setRoute('home');
                }
              }}
              onCourseUpdated={(updated) => {
                setActiveCourse(updated);
                refreshCourses();
              }}
              onPracticeSheet={(subj, grade, prompt) => {
                setExternalTutorPrompt({ subject: subj, grade, question: prompt });
                setTutorTab('solve');
                setPrevRoute('cheatsheet');
                setRoute('tool_tutor');
              }}
              onExportToPpt={(title, subj, grade, material) => {
                setPrevRoute('cheatsheet');
                handleTransferToTeach({
                  title,
                  subject: subj,
                  grade_level: grade,
                  context_summary: material,
                  target_tab: 'ppt',
                });
              }}
              onExportToLesson={(title, subj, grade, material) => {
                setPrevRoute('cheatsheet');
                handleTransferToTeach({
                  title,
                  subject: subj,
                  grade_level: grade,
                  context_summary: material,
                  target_tab: 'lesson',
                });
              }}
            />
          )}

          {route === 'calendar' && (
            <HkLearningFeedView
              onArtifactsChanged={refreshSystemAndArtifacts}
              onOpenCourseSpace={(cid) => {
                setPrevRoute('calendar');
                void openCourseSpace(cid);
              }}
              onPracticeTopic={(topic, subj) => {
                setExternalTutorPrompt({
                  subject: subj || '高中数学',
                  grade: '高二年级',
                  question: `请帮我分步梳理专题「${topic}」的核心概念、判定条件与典型易错反例，并附一道自测变式题。`,
                });
                setTutorTab('solve');
                setPrevRoute('calendar');
                setRoute('tool_tutor');
              }}
              onStartRemediationExam={(examId) => {
                setExternalExamId(examId);
                setExternalExamView('take');
                setPrevRoute('calendar');
                setRoute('tool_exam');
              }}
            />
          )}

          {route === 'marketplace' && (
            <HkMarketplaceView
              courses={courses}
              onOpenExistingCourse={(course) => {
                void openCourseSpace(course.id);
              }}
              onCourseEnrolled={async (course) => {
                await refreshCourses();
                setActiveCourse(course);
                setActiveCourseMaterials([]);
                navigateTo('course_space');
              }}
            />
          )}

          {route === 'history' && (
            <HkHistoryView
              threads={threads}
              courses={courses}
              onNewChat={() => {
                setActiveThreadId(null);
                setHomeTab('instant');
                navigateTo('home');
              }}
              onOpenThread={(tid) => {
                setActiveThreadId(tid);
                setHomeTab('instant');
                navigateTo('home');
              }}
              onThreadDeleted={(tid) => {
                if (activeThreadId === tid) setActiveThreadId(null);
                refreshThreads();
              }}
              onThreadsChanged={refreshThreads}
              onCourseDeleted={(cid) => {
                if (activeCourse?.id === cid) setActiveCourse(null);
                refreshCourses();
              }}
              onArtifactsChanged={refreshStudioAndCourses}
              onOpenCourseSpace={openCourseSpace}
              onOpenCourseWhiteboard={openWhiteboard}
              onOpenSpecialist={(specRoute, itemId, viewMode) => {
                if (specRoute === 'tool_ppt' && itemId) setExternalDeckId(itemId);
                if (specRoute === 'tool_lesson' && itemId) setExternalLessonId(itemId);
                if (specRoute === 'tool_exam' && itemId) {
                  setExternalExamId(itemId);
                  setExternalExamView(viewMode || 'take');
                }
                if (specRoute === 'tool_analytics' && itemId) {
                  setExternalReportId(itemId);
                }
                if (specRoute === 'tool_tutor') {
                  setTutorTab(itemId ? 'errorbook' : 'solve');
                  setExternalErrorId(itemId || null);
                }
                setPrevRoute('history');
                setRoute(specRoute);
              }}
            />
          )}

          {route === 'kb' && (
            <HkKnowledgeBaseView
              inspectFirst={cue==='双栏溯源知识库'} onInspectStarted={()=>setCue(null)}
              externalDocId={externalKbDocId}
              onConsumeExternalDoc={() => setExternalKbDocId(null)}
              onBuildCourseFromDoc={(doc) => {
                setHomeTab('craft');
                setActiveThreadId(null);
                setExternalCraftDraft(`请围绕个人知识库资料《${doc.title}》打造一门结构化课程，自动生成单元讲次、板书路线与巩固测验`);
                navigateTo('home');
              }}
              onAskFromChunk={(docTitle, chapterTitle, snippet) => {
                setHomeTab('instant');
                setActiveThreadId(null);
                setExternalInstantAutoRun(false);
                setExternalInstantPrompt(
                  `请结合知识库讲义《${docTitle}》中的「${chapterTitle}」帮我深入梳理核心要点与易错点：\n${snippet.slice(0, 260)}`
                );
                navigateTo('home');
              }}
              onTransferDocToTeach={(target, doc, snippet) => {
                setPrevRoute('kb');
                handleTransferToTeach({
                  title: doc.title,
                  subject: '高中数学',
                  grade_level: '高二年级',
                  context_summary: snippet,
                  target_tab: target,
                });
              }}
              onSourcesChanged={() => {
                const curCourse = activeCourseRef.current;
                if (!curCourse) return;
                apiJson<{ course: CourseRecord; materials: SourceDocMeta[] }>(`/api/courses/${curCourse.id}`)
                  .then((res) => {
                    if (activeCourseRef.current?.id !== curCourse.id) return;
                    if (res.course) setActiveCourse(res.course);
                    if (res.materials) setActiveCourseMaterials(res.materials);
                  })
                  .catch(() => {});
              }}
            />
          )}

          {/* Embedded Specialist Workspaces (code-split lazy loaded) */}
            {route === 'tool_tutor' && (
              <TutorWorkspace
                externalFile={homeUpload?.target === 'tool_tutor' ? homeUpload.file : null}
                onConsumeFile={() => setHomeUpload(null)}
                activeSubTab={tutorTab}
                onChangeSubTab={setTutorTab}
                onArtifactsChanged={refreshStudioAndCourses}
                onSolutionReady={() => {}}
                onTransferToTeach={handleTransferToTeach}
                repairDemo={cue==='自修复对比'} onDemoStarted={()=>setCue(null)}
                externalPrompt={externalTutorPrompt}
                onConsumeExternalPrompt={() => setExternalTutorPrompt(null)}
                externalErrorId={externalErrorId}
                onConsumeExternalError={() => setExternalErrorId(null)}
                externalMindmap={externalMindmap}
                onConsumeExternalMindmap={() => setExternalMindmap(null)}
                onOpenPedagogyVault={() => setPedagogyOpen(true)}
                onOpenCalendar={() => {
                  setPrevRoute('tool_tutor');
                  setRoute('calendar');
                }}
                onOpenCourseWhiteboard={(cid, lid) => {
                  setPrevRoute('tool_tutor');
                  void openWhiteboard(cid, lid);
                }}
                onStartRemediationExam={(examId) => {
                  setExternalExamId(examId);
                  setExternalExamView('take');
                  setPrevRoute('tool_tutor');
                  setRoute('tool_exam');
                }}
                onOpenInsertedTarget={(target, targetId, _targetTitle, slideNumber) => {
                  setPrevRoute('tool_tutor');
                  if (target === 'lesson') {
                    if (targetId) setExternalLessonId(targetId);
                    setRoute('tool_lesson');
                  } else {
                    if (targetId) setExternalDeckId(targetId);
                    setExternalDeckSlideNumber(slideNumber ?? null);
                    setRoute('tool_ppt');
                  }
                }}
              />
            )}

            {route === 'tool_lesson' && (
              <LessonWorkspace onTeachLive={teachLive}
                transferPayload={transferPayload}
                onConsumeTransfer={() => setTransferPayload(null)}
                externalLessonId={externalLessonId}
                onConsumeExternalLesson={() => setExternalLessonId(null)}
                onArtifactsChanged={refreshStudioAndCourses}
                onGeneratePptFromLesson={(title, subject, grade, material, domain, branch) =>
                  handleTransferToTeach({ title, subject, grade_level: grade, domain, branch, context_summary: material, target_tab: 'ppt' })
                }
                onVerifyExerciseInTutor={(subj, grade, prompt) => {
                  setExternalTutorPrompt({ subject: subj, grade, question: prompt });
                  setTutorTab('solve');
                  setPrevRoute('tool_lesson');
                  setRoute('tool_tutor');
                }}
                onCreateQuizFromExercises={async (topics = [], subj, grade) => {
                  const res = await apiJson<{ exam_record?: { id: string }; exam_id?: string }>(
                    '/api/agent/memory/remediation-quiz',
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        weak_topics: topics,
                        topics,
                        count: 4,
                        ...(subj ? { subject: subj } : {}),
                        ...(grade ? { grade_level: grade } : {}),
                      }),
                    }
                  );
                  const examId = res.exam_record?.id || res.exam_id;
                  if (examId) {
                    setExternalExamId(examId);
                    setExternalExamView('teacher');
                    setPrevRoute('tool_lesson');
                    setRoute('tool_exam');
                    refreshStudioAndCourses();
                  }
                }}
              />
            )}

            {route === 'tool_ppt' && (
              <PptStudioWorkspace onTeachLive={teachLive}
                transferPayload={transferPayload}
                onConsumeTransfer={() => setTransferPayload(null)}
                externalDeckId={externalDeckId}
                externalSlideNumber={externalDeckSlideNumber}
                onConsumeExternalDeck={() => {
                  setExternalDeckId(null);
                  setExternalDeckSlideNumber(null);
                }}
                onArtifactsChanged={refreshStudioAndCourses}
                onExportDeckToLesson={(title, subject, grade, material, domain, branch) =>
                  handleTransferToTeach({
                    title,
                    subject,
                    grade_level: grade,
                    domain,
                    branch,
                    context_summary: material,
                    target_tab: 'lesson',
                  })
                }
                onCreateQuizFromDeck={async (topics = [], subj, grade) => {
                  const res = await apiJson<{ exam_record?: { id: string }; exam_id?: string }>(
                    '/api/agent/memory/remediation-quiz',
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        weak_topics: topics,
                        topics,
                        count: 4,
                        ...(subj ? { subject: subj } : {}),
                        ...(grade ? { grade_level: grade } : {}),
                      }),
                    }
                  );
                  const examId = res.exam_record?.id || res.exam_id;
                  if (examId) {
                    setExternalExamId(examId);
                    setExternalExamView('teacher');
                    setPrevRoute('tool_ppt');
                    setRoute('tool_exam');
                    refreshStudioAndCourses();
                  }
                }}
              />
            )}

            {route === 'tool_exam' && (
              <ExamBuilderWorkspace
                transferPayload={transferPayload}
                onConsumeTransfer={() => setTransferPayload(null)}
                externalExamId={externalExamId}
                takeDemo={cue==='公式键盘与分步阅卷'} onDemoStarted={()=>setCue(null)}
                externalViewMode={externalExamView}
                onConsumeExternalExam={() => setExternalExamId(null)}
                onArtifactsChanged={refreshStudioAndCourses}
                onOpenLinkedItem={handleOpenLinkedItem}
                onOpenErrorBook={() => {
                  setTutorTab('errorbook');
                  setExternalErrorId(null);
                  setPrevRoute('tool_exam');
                  setRoute('tool_tutor');
                }}
                onAskTutorQuestion={(subj, grade, prompt, draftContext) => {
                  setExternalTutorPrompt({ subject: subj, grade, question: prompt, draftContext });
                  setTutorTab('solve');
                  setPrevRoute('tool_exam');
                  setRoute('tool_tutor');
                }}
                onExportExamToPpt={(title, subject, grade, material, domain, branch) =>
                  handleTransferToTeach({ title, subject, grade_level: grade, domain, branch, context_summary: material, target_tab: 'ppt' })
                }
                onExportExamToLesson={(title, subject, grade, material, domain, branch) =>
                  handleTransferToTeach({
                    title,
                    subject,
                    grade_level: grade,
                    domain,
                    branch,
                    lesson_type: '专题复习与讲评课',
                    context_summary: material,
                    target_tab: 'lesson',
                  })
                }
              />
            )}

            {route === 'tool_analytics' && (
              <AnalyticsWorkspace
                onTutorStudent={prompt=>{
                  setExternalTutorPrompt({subject:'高中数学',grade:'高二年级',question:prompt});
                  setTutorTab('solve');setPrevRoute('tool_analytics');setRoute('tool_tutor');
                }}
                externalFile={homeUpload?.target === 'tool_analytics' ? homeUpload.file : null}
                onConsumeFile={() => setHomeUpload(null)}
                externalReportId={externalReportId}
                onConsumeExternalReport={() => setExternalReportId(null)}
                onArtifactsChanged={refreshSystemAndArtifacts}
                onOpenLinkedItem={handleOpenLinkedItem}
                onExportAnalyticsToPpt={(title, subject, grade, material, domain, branch) =>
                  handleTransferToTeach({ title, subject, grade_level: grade, domain, branch, context_summary: material, target_tab: 'ppt' })
                }
                onExportAnalyticsToLesson={(title, subject, grade, material, domain, branch) =>
                  handleTransferToTeach({
                    title,
                    subject,
                    grade_level: grade,
                    domain,
                    branch,
                    lesson_type: '专题复习与讲评课',
                    context_summary: material,
                    target_tab: 'lesson',
                  })
                }
                onCreateRemediationQuiz={async (weakTopics = []) => {
                  try {
                    const res = await apiJson<{ exam_record?: { id: string }; exam_id?: string }>(
                      '/api/agent/memory/remediation-quiz',
                      {
                        method: 'POST',
                        body: JSON.stringify({ weak_topics: weakTopics, topics: weakTopics, count: 4 }),
                      }
                    );
                    const examId = res.exam_record?.id || res.exam_id;
                    if (examId) {
                      setExternalExamId(examId);
                      setExternalExamView('take');
                      setPrevRoute('tool_analytics');
                      setRoute('tool_exam');
                      refreshSystemAndArtifacts();
                    }
                  } catch (err) {
                    throw err;
                  }
                }}
              />
            )}

            {route === 'tool_mindmap' && (
              <div className="hk-page-wrap">
                <MindMapDrawioWorkbench
                  externalMap={externalMindmap}
                  onArtifactsChanged={refreshStudioAndCourses}
                  onTransferToTeach={(targetTab, mapTitle, material, meta) => {
                    setPrevRoute('tool_mindmap');
                    handleTransferToTeach({
                      title: mapTitle,
                      subject: meta?.subject || '高中数学',
                      grade_level: '高二年级',
                      domain: meta?.domainId,
                      branch: meta?.branch,
                      context_summary: material,
                      target_tab: targetTab,
                    });
                  }}
                />
              </div>
            )}
          </Suspense>
        </main>
      </div>

      {/* Global Drawers & Modals (lazy code-split + idle warmed) */}
      <Suspense fallback={null}>
        {(settingsOpen || idleModalsWarm) && (
          <HkSettingsModal
            open={settingsOpen}
            initialTab={settingsTab}
            llmStatus={llmStatus}
            onClose={() => setSettingsOpen(false)}
            onLlmUpdated={setLlmStatus}
            onStartRemediationExam={(examId) => {
              setExternalExamId(examId);
              setExternalExamView('take');
              setPrevRoute(route);
              setRoute('tool_exam');
            }}
            onStartWeakTutor={(topicTag, subj, gradeLevel) => {
              setExternalTutorPrompt({
                subject: subj || '高中数学',
                grade: gradeLevel || '高二年级',
                question: `请针对我的薄弱知识点「${topicTag}」用直观模型梳理核心概念，分步精讲一道典型例题并总结高频易错边界。`,
              });
              setTutorTab('solve');
              setPrevRoute(route);
              setRoute('tool_tutor');
            }}
          />
        )}

        {(changelogOpen || idleModalsWarm) && (
          <HkChangelogModal open={changelogOpen} onClose={() => setChangelogOpen(false)} />
        )}

        {(vaultOpen || idleModalsWarm) && (
          <ArtifactVaultDrawer
            open={vaultOpen}
            onClose={() => setVaultOpen(false)}
            artifacts={artifacts}
            onOpenArtifact={(art) => {
              void handleOpenArtifact(art);
            }}
            onDelete={async (id) => {
              try {
                await apiJson(`/api/artifacts/${id}`, { method: 'DELETE' });
              } catch {
                // ignore transient delete errors and sync latest state
              }
              refreshSystemAndArtifacts();
            }}
          />
        )}

        {(benchmarkOpen || idleModalsWarm) && <EduHarnessBenchmarkDrawer open={benchmarkOpen} onClose={() => setBenchmarkOpen(false)}/> }
        {(insightsOpen || idleModalsWarm) && (
          <SurveyInsightsModal
            open={insightsOpen}
            onClose={() => setInsightsOpen(false)}
            onOpenVault={() => setVaultOpen(true)}
            onPurged={() => {
              refreshSystemAndArtifacts();
              refreshCourses();
              refreshThreads();
            }}
          />
        )}

        {(pedagogyOpen || idleModalsWarm) && (
          <PedagogyVaultModal
            open={pedagogyOpen}
            onClose={() => setPedagogyOpen(false)}
            onCreateMindmap={async (topic) => {
              const res = await apiJson<{ mindmap: MindMapRecord }>('/api/mindmap/from-topic', {
                method: 'POST',
                body: JSON.stringify({ topic_id: topic.id }),
              });
              setExternalMindmap(res.mindmap);
              navigateTo('tool_mindmap');
              refreshSystemAndArtifacts();
            }}
            onCraftCourse={(topic) => {
              setHomeTab('craft');
              setActiveThreadId(null);
              setExternalCraftDraft(
                `请围绕《${topic.title.split('：')[0]}》（${topic.subject} · ${topic.grade_level}）打造一门结构化互动白板课程，融合直观视角“${topic.intuition_models[0]?.name || '几何与生活类比'}”与典型易错反例`
              );
              setPedagogyOpen(false);
              navigateTo('home');
            }}
            onOpenSandbox={(topic) => {
              if (!topic.sandbox_preset) return;
              setHomeTab('instant');
              setActiveThreadId(null);
              setExternalSandboxPreset(topic.sandbox_preset);
              setPedagogyOpen(false);
              navigateTo('home');
            }}
            onApplyToTutor={(topic) => {
              setExternalTutorPrompt({
                subject: topic.subject,
                grade: topic.grade_level,
                question: `请运用“${topic.intuition_models[0]?.name}”等直观视角，系统讲解《${topic.title}》，并剖析以下高频易错点：${topic.pitfalls_and_counterexamples[0]}`,
              });
              setTutorTab('solve');
              setPedagogyOpen(false);
              navigateTo('tool_tutor');
            }}
            onApplyToLesson={(topic) => {
              handleTransferToTeach({
                title: topic.title.split('：')[0],
                subject: topic.subject,
                grade_level: topic.grade_level,
                domain: topic.domain_id,
                branch: topic.branch,
                context_summary: formatPedagogyContext(topic),
                target_tab: 'lesson',
              });
              setPedagogyOpen(false);
            }}
            onApplyToExam={(topic) => {
              handleTransferToTeach({
                title: topic.title.split('：')[0],
                subject: topic.subject,
                grade_level: topic.grade_level,
                domain: topic.domain_id,
                branch: topic.branch,
                context_summary: formatPedagogyContext(topic),
                target_tab: 'exam',
              });
              setPedagogyOpen(false);
            }}
            onApplyToPpt={(topic) => {
              handleTransferToTeach({
                title: topic.title.split('：')[0],
                subject: topic.subject,
                grade_level: topic.grade_level,
                context_summary: formatPedagogyContext(topic),
                target_tab: 'ppt',
              });
              setPedagogyOpen(false);
            }}
          />
        )}

        {(cmdkOpen || idleModalsWarm) && (
          <CommandPaletteModal
            onOpenBenchmarks={() => setBenchmarkOpen(true)}
          {...perspective}
            roadshowOpen={roadshowOpen}
            onToggleRoadshow={() => setRoadshowOpen(v => !v)}
            open={cmdkOpen}
            initialShowShortcuts={cmdkShortcutsNonce > 0}
            shortcutsNonce={cmdkShortcutsNonce}
            onClose={() => {
              setCmdkOpen(false);
              setCmdkShortcutsNonce(0);
            }}
            artifacts={artifacts}
            courses={courses}
            threads={threads}
            onOpenArtifact={(art) => {
              void handleOpenArtifact(art);
            }}
            onOpenDoc={(docId) => {
              setExternalKbDocId(docId);
              navigateTo('kb');
            }}
            onOpenThread={(tid) => {
              setActiveThreadId(tid);
              setHomeTab('instant');
              navigateTo('home');
            }}
            onAskInstant={(prompt) => {
              setHomeTab('instant');
              setActiveThreadId(null);
              setExternalInstantAutoRun(true);
              setExternalInstantPrompt(prompt);
              navigateTo('home');
            }}
            onNavigateRoute={(r, tab) => {
              if (r === 'whiteboard') {
                handleOpenContinueWhiteboard();
                return;
              }
              if (r === 'home') {
                if (tab) setHomeTab(tab);
                setActiveThreadId(null);
              }
              if (r === 'cheatsheet') {
                setExternalCheatsheetData(null);
              }
              navigateTo(r);
            }}
            onOpenCourseSpace={(cid) => {
              void openCourseSpace(cid);
            }}
            onOpenWhiteboard={(cid, lid) => {
              void openWhiteboard(cid, lid);
            }}
            onNavigateAgent={() => {
              setHomeTab('instant');
              navigateTo('home');
            }}
            onNavigateTutor={(tab) => {
              setTutorTab(tab);
              navigateTo('tool_tutor');
            }}
            onNavigateTeach={(tab) => {
              const mapTab: Record<TeachTab, HkRoute> = {
                lesson: 'tool_lesson',
                ppt: 'tool_ppt',
                exam: 'tool_exam',
                analytics: 'tool_analytics',
              };
              navigateTo(mapTab[tab]);
            }}
            onApplyPedagogyToTutor={(topic) => {
              setExternalTutorPrompt({
                subject: topic.subject,
                grade: topic.grade_level,
                question: `请系统讲解《${topic.title}》的直观理解与易错反例。`,
              });
              setTutorTab('solve');
              navigateTo('tool_tutor');
            }}
            onApplyPedagogyToLesson={(topic) =>
              handleTransferToTeach({
                title: topic.title.split('：')[0],
                subject: topic.subject,
                grade_level: topic.grade_level,
                context_summary: formatPedagogyContext(topic),
                target_tab: 'lesson',
              })
            }
            onApplyPedagogyToPpt={(topic) =>
              handleTransferToTeach({
                title: topic.title.split('：')[0],
                subject: topic.subject,
                grade_level: topic.grade_level,
                context_summary: formatPedagogyContext(topic),
                target_tab: 'ppt',
              })
            }
            onOpenErrorItem={(errorId) => {
              setTutorTab('errorbook');
              setExternalErrorId(errorId);
              navigateTo('tool_tutor');
            }}
            onOpenSettings={(tab) => {
              setSettingsTab(tab || 'model');
              setSettingsOpen(true);
            }}
            onOpenInsights={() => {
              setInsightsOpen(true);
            }}
          />
        )}

        {(roadshowOpen || idleModalsWarm) && (
          <RoadshowDirectorDock onOpenBenchmarks={() => setBenchmarkOpen(true)} go={direct} projection={presentationMode} toggle={onTogglePresentationMode}
            open={roadshowOpen}
            onClose={() => setRoadshowOpen(false)}
            courses={courses}
            onNavigateHome={(tab, draftPrompt) => {
              setHomeTab(tab);
              if (draftPrompt) {
                setExternalCraftDraft(draftPrompt);
              }
              navigateTo('home');
            }}
            onOpenWhiteboard={(cid, lid) => {
              void openWhiteboard(cid, lid);
            }}
            onNavigateTutor={(tab) => {
              setTutorTab(tab);
              navigateTo('tool_tutor');
            }}
            onNavigateRoute={(r) => {
              navigateTo(r);
            }}
          />
        )}
      </Suspense>
      <NeuralVoiceDock />
    </div>
  );
};

export default App;
