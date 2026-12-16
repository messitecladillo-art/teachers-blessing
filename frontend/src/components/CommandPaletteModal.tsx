import type { PerspectiveProps } from '../types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiJson, handleSafeDownload, resolveApiUrl } from '../services/api';
import { AgentThread, ArtifactItem, CourseRecord, ErrorBookEntry, HkRoute, HomeTab, PedagogyTopic, SourceDocMeta, TeachTab, TutorSubTab } from '../types';
import { applyThemePreference, useAnimatedPresence, useResolvedTheme } from '../utils/motion';
import { MathText } from './MathText';
import {
  IconCloseX,
  IconCommandK,
  IconCompassBook,
  IconDownloadBox,
  IconSparkPulse,
  IconLessonDoc,
  IconSlideDeck,
} from './EduIcons';

interface CommandPaletteModalProps extends PerspectiveProps {
  roadshowOpen: boolean;
  onToggleRoadshow: () => void;
  open: boolean;
  initialShowShortcuts?: boolean;
  shortcutsNonce?: number;
  onClose: () => void;
  artifacts: ArtifactItem[];
  courses?: CourseRecord[];
  threads?: AgentThread[];
  onOpenArtifact?: (art: ArtifactItem) => void;
  onOpenDoc?: (docId: string) => void;
  onOpenThread?: (tid: string) => void;
  onAskInstant?: (prompt: string) => void;
  onNavigateRoute?: (r: HkRoute, tab?: HomeTab) => void;
  onOpenCourseSpace?: (cid: string) => void;
  onOpenWhiteboard?: (cid: string, lid?: string) => void;
  onNavigateAgent: () => void;
  onNavigateTutor: (tab: TutorSubTab) => void;
  onNavigateTeach: (tab: TeachTab) => void;
  onApplyPedagogyToTutor: (topic: PedagogyTopic) => void;
  onApplyPedagogyToLesson?: (topic: PedagogyTopic) => void;
  onApplyPedagogyToPpt: (topic: PedagogyTopic) => void;
  onOpenErrorItem?: (errorId: string) => void;
  onOpenSettings?: (tab?: 'model' | 'memory') => void;
  onOpenInsights?: () => void;
  onOpenBenchmarks?: () => void;
}

interface WorkbenchCmdItem {
  id: string;
  label: string;
  sub: string;
  kind: 'route' | 'agent' | 'tutor' | 'teach' | 'action';
  route?: HkRoute;
  homeTab?: HomeTab;
  target?: string;
  control?: () => void;
  actionId?: 'toggle_theme' | 'open_checkin' | 'open_privacy';
}

const WORKBENCH_COMMANDS: WorkbenchCmdItem[] = [
  { id: 'v5_home_craft', label: '首页·打造课程', sub: '输入主题或上传讲义，打造多单元互动白板课程', kind: 'route', route: 'home', homeTab: 'craft' },
  { id: 'v5_home_instant', label: '首页·即时协助', sub: '多步规划备课、跨模块联动修改、查讲义与薄弱点记忆', kind: 'route', route: 'home', homeTab: 'instant' },
  { id: 'v5_courses', label: '我的课程', sub: '查看课程学习进度、单元讲次与本周节次统计', kind: 'route', route: 'courses' },
  { id: 'v5_marketplace', label: '课程集市', sub: '浏览学科精选示范专题与教研备课模板', kind: 'route', route: 'marketplace' },
  { id: 'v5_calendar', label: '学习动态', sub: '月历任务待办、7日复习计划与到期薄弱点强化', kind: 'route', route: 'calendar' },
  { id: 'v5_kb', label: '个人知识库', sub: '管理本地讲义资料、检索章节片段与一键建课', kind: 'route', route: 'kb' },
  { id: 'v5_history', label: '历史会话', sub: '回顾历史对话、白板课堂、教案课件与测验学情', kind: 'route', route: 'history' },
  { id: 'v5_cheatsheet', label: '学科速查表', sub: '多栏高密度核心公式、反例避坑与打印导出', kind: 'route', route: 'cheatsheet' },
  { id: 'v5_mindmap', label: '结构导图与画板', sub: '思维导图节点编辑、二维函数与三维曲面实验台', kind: 'route', route: 'tool_mindmap' },
  { id: 'cmd_solve', label: '题目答疑与算式验算', sub: '分步提示、连续追问与函数作图', kind: 'tutor', target: 'solve' },
  { id: 'cmd_err', label: '错题本与熟练度标记', sub: '记录错因与要点，按阶段重做复习', kind: 'tutor', target: 'errorbook' },
  { id: 'cmd_lesson', label: '教案设计', sub: '编写教学目标、过程与板书并导出文档', kind: 'teach', target: 'lesson' },
  { id: 'cmd_ppt', label: '课件制作', sub: '生成可编辑幻灯片并支持试讲配音', kind: 'teach', target: 'ppt' },
  { id: 'cmd_exam', label: '试卷组卷', sub: '题库选题或自定义出题，在线作答自动批改', kind: 'teach', target: 'exam' },
  { id: 'cmd_ana', label: '成绩分析', sub: '姓名学号自动脱敏、分布统计与讲评建议', kind: 'teach', target: 'analytics' },
  { id: 'act_theme', label: '切换深色 / 浅色外观', sub: '一键在温暖浅色纸面与夜间深色模式之间切换', kind: 'action', actionId: 'toggle_theme' },
  { id: 'act_checkin', label: '偏好设置与每日签到', sub: '每日签到领 +30 学习积分、设置默认学科与记忆', kind: 'action', actionId: 'open_checkin' },
  { id: 'act_privacy', label: '使用统计与清理本地数据', sub: '查看各模块使用频次或一键重置本地演示存档', kind: 'action', actionId: 'open_privacy' },
];

interface CourseLectureMatch {
  id: string;
  entryType: 'course' | 'lecture';
  courseId: string;
  lectureId?: string;
  title: string;
  sub: string;
}

const KEYBOARD_SHORTCUT_GROUPS: { title: string; items: { keys: string[]; desc: string }[] }[] = [
  {
    title: '全局导航与搜索',
    items: [
      { keys: ['Ctrl', 'K'], desc: '打开全局搜索与快速跳转' },
      { keys: ['Ctrl', '\\'], desc: '随时收起或展开左侧导航栏腾出画布' },
      { keys: ['Alt', '←'], desc: '安全返回上一工作台或首页' },
      { keys: ['T'], desc: '在学习日历中一键定位回到今天' },
      { keys: ['?'], desc: '查看全局键盘快捷键说明' },
      { keys: ['←', '→'], desc: '在分段切换栏中左右切换选项' },
      { keys: ['Esc'], desc: '清空当前搜索词或关闭浮层面板' },
    ],
  },
  {
    title: '编辑、防丢与保存',
    items: [
      { keys: ['Ctrl', 'S'], desc: '保存教案、课件页、试卷、速查表、学情备注或导图' },
      { keys: ['Ctrl', 'Z'], desc: '撤销思维导图画布或白板批注上一步操作' },
      { keys: ['Ctrl', 'Shift', 'Z'], desc: '重做思维导图画布或白板批注操作' },
      { keys: ['Ctrl', 'Enter'], desc: '提交在线答卷、随堂检验或保存当前段落' },
      { keys: ['双击空白处'], desc: '将思维导图画布缩放与偏移一键居中复位' },
    ],
  },
  {
    title: '白板课堂、答疑与课件试讲',
    items: [
      { keys: ['空格'], desc: '白板课堂播放/暂停讲解，试讲视图翻下一页' },
      { keys: ['←', '→'], desc: '白板课堂上下步骤切换，课件画布前后翻页' },
      { keys: ['H'], desc: '题目答疑中逐级解锁下一条启发提示' },
      { keys: ['A – D'], desc: '随堂测验、在线作答与变式自测键盘快速选答' },
      { keys: ['P'], desc: '课件全屏试讲视图中暂停或继续计时' },
      { keys: ['双击三维图'], desc: '将三维曲面或混沌吸引子视角一键复位' },
    ],
  },
];

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  userRole, onChangeRole, presentationMode, onTogglePresentationMode, roadshowOpen, onToggleRoadshow,
  open,
  initialShowShortcuts = false,
  shortcutsNonce = 0,
  onClose,
  artifacts,
  courses = [],
  threads = [],
  onOpenArtifact,
  onOpenDoc,
  onOpenThread,
  onAskInstant,
  onNavigateRoute,
  onOpenCourseSpace,
  onOpenWhiteboard,
  onNavigateAgent,
  onNavigateTutor,
  onNavigateTeach,
  onApplyPedagogyToTutor,
  onApplyPedagogyToLesson,
  onApplyPedagogyToPpt,
  onOpenErrorItem,
  onOpenSettings,
  onOpenInsights,
  onOpenBenchmarks,
}) => {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'cmd' | 'course' | 'topic' | 'art' | 'doc' | 'thread' | 'error'>('all');
  const [showShortcuts, setShowShortcuts] = useState(false);
  const { mounted, phase } = useAnimatedPresence(open);
  const resolvedTheme = useResolvedTheme();
  const [topics, setTopics] = useState<PedagogyTopic[]>([]);
  const [docs, setDocs] = useState<SourceDocMeta[]>([]);
  const [errorItems, setErrorItems] = useState<ErrorBookEntry[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<Record<number, HTMLElement | null>>({});
  const scopeBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const artifactLinkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const inputRef = useRef<HTMLInputElement | null>(null);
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
      inputRef.current?.focus();
    });
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setScope('all');
    setActiveIndex(0);
    setShowShortcuts(Boolean(initialShowShortcuts || shortcutsNonce > 0));
    apiJson<{ topics: PedagogyTopic[] }>('/api/pedagogy/topics')
      .then((res) => setTopics(res.topics || []))
      .catch(() => {});
    apiJson<{ documents: SourceDocMeta[] }>('/api/sources/list')
      .then((res) => setDocs(res.documents || []))
      .catch(() => {});
    apiJson<{ items: ErrorBookEntry[] }>('/api/tutor/error-book')
      .then((res) => setErrorItems(res.items || []))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (shortcutsNonce > 0) {
      setShowShortcuts(true);
    } else if (!initialShowShortcuts) {
      setShowShortcuts(false);
    }
  }, [open, shortcutsNonce, initialShowShortcuts]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (query) {
          setQuery('');
          setActiveIndex(0);
        } else if (showShortcuts && !initialShowShortcuts) {
          setShowShortcuts(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, query, showShortcuts, initialShowShortcuts]);

  const q = query.trim().toLowerCase();

  const rawCmds = useMemo(() => {
    const priority = userRole === 'teacher' ? ['cmd_ana', 'cmd_lesson', 'cmd_ppt', 'cmd_exam']
      : ['v5_courses', 'cmd_solve', 'v5_calendar', 'v5_cheatsheet'];
    const rank = (id: string) => priority.includes(id) ? priority.indexOf(id) : priority.length;
    const ordered = [...WORKBENCH_COMMANDS].sort((a, b) => rank(a.id) - rank(b.id));
    const controls: WorkbenchCmdItem[] = [
      { id: 'benchmarks', kind: 'action', label: 'Harness 评测与压测基准', sub: '教育 Benchmark · 符号核验 · 在线消融与真实压力测试', control: () => { onClose(); onOpenBenchmarks?.(); } },
      { id: 'teacher', kind: 'action', label: '切换至教师教研视角', sub: '教研工作台', control: () => onChangeRole('teacher') },
      { id: 'student', kind: 'action', label: '切换至学生学习视角', sub: '个性化学习空间', control: () => onChangeRole('student') },
      { id: 'projection', kind: 'action', label: (presentationMode ? '关闭' : '开启') + '投影大屏高对比度模式', sub: '调整字号和对比度', control: onTogglePresentationMode },
      { id: 'director', kind: 'action', label: (roadshowOpen ? '关闭' : '打开') + '路演导演台', sub: 'Alt+D', control: onToggleRoadshow },
    ];
    ordered.splice(priority.length, 0, ...controls);
    return ordered.filter(c => !q || c.label.toLowerCase().includes(q) || c.sub.toLowerCase().includes(q));
  }, [q, userRole, presentationMode, roadshowOpen, onChangeRole, onTogglePresentationMode, onToggleRoadshow, onOpenBenchmarks, onClose]);

  const rawCourseItems = useMemo<CourseLectureMatch[]>(() => {
    const out: CourseLectureMatch[] = [];
    for (const c of courses) {
      const courseMatches =
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q);
      if (courseMatches && out.filter((x) => x.entryType === 'course').length < 4) {
        out.push({
          id: `crs_${c.id}`,
          entryType: 'course',
          courseId: c.id,
          title: c.title,
          sub: `${c.subject} · 进度 ${c.progress_pct}%`,
        });
      }

      if (!q) {
        const defaultLec =
          c.next_lecture ||
          (c.units?.[0]?.lectures?.[0]
            ? {
                id: c.units[0].lectures[0].id,
                title: c.units[0].lectures[0].title,
                unit_index: c.units[0].unit_index,
              }
            : null);
        if (defaultLec && out.filter((x) => x.entryType === 'lecture').length < 3) {
          out.push({
            id: `lec_${c.id}_${defaultLec.id}`,
            entryType: 'lecture',
            courseId: c.id,
            lectureId: defaultLec.id,
            title: defaultLec.title,
            sub: `${c.title} · 直达白板课堂`,
          });
        }
      } else {
        for (const u of c.units || []) {
          for (const lec of u.lectures || []) {
            const lecMatches =
              lec.title.toLowerCase().includes(q) ||
              (lec.summary || '').toLowerCase().includes(q) ||
              c.title.toLowerCase().includes(q);
            if (lecMatches && out.filter((x) => x.entryType === 'lecture').length < 6) {
              out.push({
                id: `lec_${c.id}_${lec.id}`,
                entryType: 'lecture',
                courseId: c.id,
                lectureId: lec.id,
                title: lec.title,
                sub: `${c.title} · 第 ${u.unit_index} 单元 · 直达白板课堂`,
              });
            }
          }
        }
      }
    }
    return out;
  }, [courses, q]);

  const rawTopics = useMemo(
    () =>
      topics
        .filter(
          (t) =>
            !q ||
            t.title.toLowerCase().includes(q) ||
            t.subject.toLowerCase().includes(q) ||
            (t.domain_name || '').toLowerCase().includes(q) ||
            (t.branch || '').toLowerCase().includes(q) ||
            t.keywords.some((k) => k.toLowerCase().includes(q))
        )
        .slice(0, 6),
    [topics, q]
  );

  const rawDocs = useMemo(
    () =>
      docs
        .filter((d) => !q || d.title.toLowerCase().includes(q) || d.filename.toLowerCase().includes(q))
        .slice(0, q ? 4 : 2),
    [docs, q]
  );

  const rawThreads = useMemo(
    () =>
      threads
        .filter(
          (th) =>
            !q ||
            th.title.toLowerCase().includes(q) ||
            (th.messages || []).some((m) => m.content.toLowerCase().includes(q))
        )
        .slice(0, q ? 4 : 2),
    [threads, q]
  );

  const rawArts = useMemo(
    () =>
      artifacts
        .filter((a) => !q || a.title.toLowerCase().includes(q) || a.filename.toLowerCase().includes(q))
        .slice(0, 4),
    [artifacts, q]
  );

  const rawErrors = useMemo(
    () =>
      errorItems
        .filter(
          (err) =>
            !q ||
            err.topic_tag.toLowerCase().includes(q) ||
            err.question_text.toLowerCase().includes(q) ||
            err.subject.toLowerCase().includes(q) ||
            err.my_mistake.toLowerCase().includes(q)
        )
        .slice(0, q ? 4 : 2),
    [errorItems, q]
  );

  const availableScopes = useMemo(() => {
    const rawTotal =
      rawCmds.length +
      rawCourseItems.length +
      rawTopics.length +
      rawArts.length +
      rawDocs.length +
      (onOpenThread ? rawThreads.length : 0) +
      rawErrors.length;
    const list: { id: 'all' | 'cmd' | 'course' | 'topic' | 'art' | 'doc' | 'thread' | 'error'; label: string; count: number }[] = [
      { id: 'all', label: '全部', count: rawTotal },
    ];
    if (rawCmds.length > 0) list.push({ id: 'cmd', label: '功能', count: rawCmds.length });
    if (rawCourseItems.length > 0) list.push({ id: 'course', label: '课程', count: rawCourseItems.length });
    if (rawTopics.length > 0) list.push({ id: 'topic', label: '专题', count: rawTopics.length });
    if (rawArts.length > 0) list.push({ id: 'art', label: '文件', count: rawArts.length });
    if (rawDocs.length > 0) list.push({ id: 'doc', label: '讲义', count: rawDocs.length });
    if (onOpenThread && rawThreads.length > 0) list.push({ id: 'thread', label: '对话', count: rawThreads.length });
    if (rawErrors.length > 0) list.push({ id: 'error', label: '错题', count: rawErrors.length });
    return list;
  }, [rawCmds.length, rawCourseItems.length, rawTopics.length, rawArts.length, rawDocs.length, rawThreads.length, rawErrors.length, onOpenThread]);

  const effectiveScope = availableScopes.some((s) => s.id === scope) ? scope : 'all';
  const matchedCmds = effectiveScope === 'all' || effectiveScope === 'cmd' ? rawCmds : [];
  const matchedCourseItems = effectiveScope === 'all' || effectiveScope === 'course' ? rawCourseItems : [];
  const matchedTopics = effectiveScope === 'all' || effectiveScope === 'topic' ? rawTopics : [];
  const matchedDocs = effectiveScope === 'all' || effectiveScope === 'doc' ? rawDocs : [];
  const matchedThreads = effectiveScope === 'all' || effectiveScope === 'thread' ? rawThreads : [];
  const matchedArts = effectiveScope === 'all' || effectiveScope === 'art' ? rawArts : [];
  const matchedErrors = effectiveScope === 'all' || effectiveScope === 'error' ? rawErrors : [];

  const executeCmd = useCallback(
    (cmd: WorkbenchCmdItem) => {
      if (cmd.control) { cmd.control(); onClose(); return; }
      if (cmd.kind === 'action') {
        if (cmd.actionId === 'toggle_theme') {
          applyThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark');
          onClose();
          return;
        }
        suppressReturnFocusRef.current = true;
        onClose();
        if (cmd.actionId === 'open_checkin') {
          onOpenSettings?.('model');
        } else if (cmd.actionId === 'open_privacy') {
          onOpenInsights?.();
        }
        return;
      }
      suppressReturnFocusRef.current = true;
      if (cmd.kind === 'route' && cmd.route) {
        if (onNavigateRoute) {
          onNavigateRoute(cmd.route, cmd.homeTab);
        } else if (cmd.route === 'home' && cmd.homeTab === 'instant') {
          onNavigateAgent();
        } else if (cmd.route === 'tool_mindmap') {
          onNavigateTutor('mindmap');
        }
      } else if (cmd.kind === 'agent') {
        onNavigateAgent();
      } else if (cmd.kind === 'tutor' && cmd.target) {
        onNavigateTutor(cmd.target as TutorSubTab);
      } else if (cmd.kind === 'teach' && cmd.target) {
        onNavigateTeach(cmd.target as TeachTab);
      }
      onClose();
    },
    [resolvedTheme, onOpenSettings, onOpenInsights, onNavigateRoute, onNavigateAgent, onNavigateTutor, onNavigateTeach, onClose]
  );

  const executeCourseItem = useCallback(
    (item: CourseLectureMatch) => {
      suppressReturnFocusRef.current = true;
      if (item.entryType === 'lecture') {
        onOpenWhiteboard?.(item.courseId, item.lectureId);
      } else {
        onOpenCourseSpace?.(item.courseId);
      }
      onClose();
    },
    [onOpenWhiteboard, onOpenCourseSpace, onClose]
  );

  const hasAskInstantAction = Boolean(onAskInstant && query.trim().length >= 2);

  const navActions = useMemo(() => {
    const actions: (() => void)[] = [];
    for (const cmd of matchedCmds) {
      actions.push(() => executeCmd(cmd));
    }
    for (const ci of matchedCourseItems) {
      actions.push(() => executeCourseItem(ci));
    }
    for (const tp of matchedTopics) {
      actions.push(() => {
        suppressReturnFocusRef.current = true;
        onApplyPedagogyToTutor(tp);
        onClose();
      });
    }
    for (const art of matchedArts) {
      actions.push(() => {
        suppressReturnFocusRef.current = true;
        if (onOpenArtifact) {
          onOpenArtifact(art);
        } else {
          artifactLinkRefs.current[art.id]?.click();
          onClose();
        }
      });
    }
    for (const doc of matchedDocs) {
      actions.push(() => {
        suppressReturnFocusRef.current = true;
        if (onOpenDoc) {
          onOpenDoc(doc.id);
        } else {
          onNavigateRoute?.('kb');
        }
        onClose();
      });
    }
    if (onOpenThread) {
      for (const th of matchedThreads) {
        actions.push(() => {
          suppressReturnFocusRef.current = true;
          onOpenThread(th.id);
          onClose();
        });
      }
    }
    for (const err of matchedErrors) {
      actions.push(() => {
        suppressReturnFocusRef.current = true;
        if (onOpenErrorItem) {
          onOpenErrorItem(err.id);
        } else {
          onNavigateTutor('errorbook');
        }
        onClose();
      });
    }
    if (hasAskInstantAction && onAskInstant) {
      const promptText = query.trim();
      actions.push(() => {
        suppressReturnFocusRef.current = true;
        onAskInstant(promptText);
        onClose();
      });
    }
    return actions;
  }, [
    matchedCmds,
    matchedCourseItems,
    matchedTopics,
    matchedArts,
    matchedDocs,
    matchedThreads,
    matchedErrors,
    hasAskInstantAction,
    query,
    executeCmd,
    executeCourseItem,
    onApplyPedagogyToTutor,
    onOpenArtifact,
    onOpenDoc,
    onNavigateRoute,
    onOpenThread,
    onOpenErrorItem,
    onNavigateTutor,
    onAskInstant,
    onClose,
  ]);

  const totalCount = navActions.length;
  const safeIndex = totalCount > 0 ? Math.min(activeIndex, totalCount - 1) : -1;

  useEffect(() => {
    if (safeIndex >= 0) {
      itemRefs.current[safeIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [safeIndex]);

  if (!mounted || typeof document === 'undefined') return null;

  const cmdOffset = 0;
  const courseOffset = cmdOffset + matchedCmds.length;
  const topicOffset = courseOffset + matchedCourseItems.length;
  const artOffset = topicOffset + matchedTopics.length;
  const docOffset = artOffset + matchedArts.length;
  const threadOffset = docOffset + matchedDocs.length;
  const errorOffset = threadOffset + (onOpenThread ? matchedThreads.length : 0);
  const askInstantOffset = errorOffset + matchedErrors.length;

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (showShortcuts) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (initialShowShortcuts) {
          onClose();
        } else {
          setShowShortcuts(false);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (query) {
          setQuery('');
          setActiveIndex(0);
        } else if (!initialShowShortcuts) {
          setShowShortcuts(false);
        } else {
          onClose();
        }
      }
      return;
    }
    if (e.key === 'Tab' && availableScopes.length > 1) {
      e.preventDefault();
      const curIdx = Math.max(0, availableScopes.findIndex((s) => s.id === effectiveScope));
      const nextIdx = (curIdx + (e.shiftKey ? availableScopes.length - 1 : 1)) % availableScopes.length;
      setScope(availableScopes[nextIdx].id);
      setActiveIndex(0);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalCount > 0) {
        setActiveIndex((prev) => (Math.min(prev, totalCount - 1) + 1) % totalCount);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalCount > 0) {
        setActiveIndex((prev) => (Math.min(prev, totalCount - 1) - 1 + totalCount) % totalCount);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (safeIndex >= 0 && navActions[safeIndex]) {
        navActions[safeIndex]();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (query) {
        setQuery('');
        setActiveIndex(0);
      } else {
        onClose();
      }
    }
  };

  return createPortal(
    <div className={`modal-backdrop ${phase}`} onClick={onClose} data-testid="command-palette-modal">
      <div
        className={`modal-panel hk-modal-scale ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-label="全局搜索与快速跳转"
        style={{ width: 'min(660px, 95vw)', padding: 0, overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid var(--border-hairline)',
          }}
        >
          <IconCommandK size={16} color="var(--accent)" />
          <input
            ref={inputRef}
            autoFocus
            className="input"
            style={{ border: 'none', boxShadow: 'none', padding: '4px 0', fontSize: 14, flex: 1 }}
            placeholder="搜索页面、课程讲次、学科专题、知识库讲义、对话或文件…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
              if (showShortcuts && e.target.value.trim()) {
                setShowShortcuts(false);
              }
            }}
            onKeyDown={handleInputKeyDown}
            data-testid="cmdk-input"
          />
          {query && (
            <button
              type="button"
              className="hk-input-clear-btn"
              style={{ position: 'static', flexShrink: 0 }}
              aria-label="清空搜索词"
              onClick={() => {
                setQuery('');
                setActiveIndex(0);
              }}
            >
              ×
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" aria-label="关闭指令面板" onClick={onClose}>
            <IconCloseX size={16} />
          </button>
        </div>

        {!showShortcuts && availableScopes.length > 1 && (
          <div
            role="tablist"
            aria-label="全局搜索分类筛选"
            data-testid="cmdk-scope-bar"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
              e.preventDefault();
              const curIdx = Math.max(0, availableScopes.findIndex((s) => s.id === effectiveScope));
              const nextIdx = (curIdx + (e.key === 'ArrowRight' ? 1 : availableScopes.length - 1)) % availableScopes.length;
              const nextSc = availableScopes[nextIdx];
              setScope(nextSc.id);
              setActiveIndex(0);
              window.requestAnimationFrame(() => scopeBtnRefs.current[nextSc.id]?.focus());
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderBottom: '1px solid var(--border-hairline)',
              overflowX: 'auto',
              background: 'var(--bg-subtle)',
            }}
          >
            {availableScopes.map((sc) => {
              const isAct = effectiveScope === sc.id;
              return (
                <button
                  key={sc.id}
                  ref={(el) => {
                    scopeBtnRefs.current[sc.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isAct}
                  tabIndex={isAct ? 0 : -1}
                  className={`hk-chip-btn tabular-nums ${isAct ? 'active' : ''}`}
                  style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
                  onClick={() => {
                    setScope(sc.id);
                    setActiveIndex(0);
                    inputRef.current?.focus();
                  }}
                  data-testid={`cmdk-scope-${sc.id}`}
                >
                  {sc.label} ({sc.count})
                </button>
              );
            })}
            <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--ink-faint)', whiteSpace: 'nowrap' }}>
              Tab 切换分类
            </span>
          </div>
        )}

        <div style={{ position: 'relative' }}>
          {showShortcuts ? (
            <div
              key="shortcuts-panel"
              className="hk-stage-swap"
              data-testid="cmdk-shortcuts-panel"
              style={{ maxHeight: '58vh', overflowY: 'auto', padding: '14px 16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-primary)' }}>键盘快捷键一览</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    在上方输入框直接打字即可随时切回全局搜索
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  onClick={() => setShowShortcuts(false)}
                >
                  ← 返回搜索列表
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                {KEYBOARD_SHORTCUT_GROUPS.map((grp) => (
                  <div
                    key={grp.title}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--border-hairline)',
                      background: 'var(--bg-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>{grp.title}</div>
                    {grp.items.map((it, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12 }}>
                        <span style={{ color: 'var(--ink-secondary)' }}>{it.desc}</span>
                        <span style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                          {it.keys.map((k) => (
                            <kbd
                              key={k}
                              className="mono-num"
                              style={{
                                padding: '2px 6px',
                                borderRadius: 5,
                                fontSize: 11,
                                fontWeight: 600,
                                background: 'var(--bg-elevated)',
                                border: '1px solid var(--border-strong)',
                                color: 'var(--ink-primary)',
                              }}
                            >
                              {k}
                            </kbd>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ) : (
          <div key="search-results-panel" className="hk-stage-swap" style={{ maxHeight: '58vh', overflowY: 'auto', padding: '12px 14px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {totalCount === 0 && (
              <div
                data-testid="cmdk-empty-state"
                style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}
              >
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 6 }}>
                  未找到与「{query.trim()}」匹配的功能、课程讲次、专题或文件
                </div>
                <div style={{ fontSize: 12 }}>请尝试更换搜索词，或按 Esc 关闭面板</div>
              </div>
            )}

            {matchedCmds.length > 0 && (
              <div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {matchedCmds.map((cmd, i) => {
                    const flatIdx = cmdOffset + i;
                    const active = flatIdx === safeIndex;
                    return (
                      <React.Fragment key={cmd.id}>
                      {(i === 0 || Boolean(cmd.control) !== Boolean(matchedCmds[i - 1].control)) &&
                        <div className="hk-action-menu-group-label">{cmd.control ? '视角与演示控制' : i ? '其他页面与命令' : '页面导航与专项工坊'}</div>}
                      <button
                        key={cmd.id}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        type="button"
                        className="spine-item"
                        data-active={active ? 'true' : 'false'}
                        style={{
                          padding: '7px 10px',
                          background: active ? 'var(--accent-soft)' : undefined,
                          borderRadius: 8,
                          border: active ? '1px solid var(--accent)' : '1px solid transparent',
                        }}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => executeCmd(cmd)}
                      >
                        <span className="spine-item-left">
                          <IconLessonDoc size={14} color="var(--accent)" />
                          <span>
                            <strong style={{ fontSize: 13 }}>
                              <MathText inline text={cmd.label} highlightQuery={query} />
                            </strong>
                            <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginLeft: 8 }}>
                              <MathText inline text={cmd.sub} highlightQuery={query} />
                            </span>
                          </span>
                        </span>
                      </button></React.Fragment>
                    );
                  })}
                </div>
              </div>
            )}

            {matchedCourseItems.length > 0 && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6, paddingLeft: 4 }}>
                  课程与讲次（{matchedCourseItems.length}）
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {matchedCourseItems.map((ci, i) => {
                    const flatIdx = courseOffset + i;
                    const active = flatIdx === safeIndex;
                    return (
                      <button
                        key={ci.id}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => executeCourseItem(ci)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: active ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                          background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontFamily: 'inherit',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <MathText inline text={ci.title} highlightQuery={query} />
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>{ci.sub}</div>
                        </div>
                        <span className={`badge ${ci.entryType === 'lecture' ? 'badge-info' : 'badge-neutral'}`} style={{ flexShrink: 0 }}>
                          {ci.entryType === 'lecture' ? '进入白板 →' : '课程空间'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {matchedTopics.length > 0 && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6, paddingLeft: 4 }}>
                  学科专题参考（{matchedTopics.length}）
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {matchedTopics.map((t, i) => {
                    const flatIdx = topicOffset + i;
                    const active = flatIdx === safeIndex;
                    return (
                      <div
                        key={t.id}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        data-active={active ? 'true' : 'false'}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: active ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                          background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                        }}
                      >
                        <div
                          style={{ minWidth: 0, flex: 1, cursor: 'pointer' }}
                          onClick={() => {
                            suppressReturnFocusRef.current = true;
                            onApplyPedagogyToTutor(t);
                            onClose();
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <IconCompassBook size={13} color="var(--accent)" />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <MathText inline text={t.title} highlightQuery={query} />
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {t.intuition_models[0]?.name} · {t.subject}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-surface btn-sm"
                            onClick={() => {
                              suppressReturnFocusRef.current = true;
                              onApplyPedagogyToTutor(t);
                              onClose();
                            }}
                          >
                            <IconSparkPulse size={12} /> 答疑
                          </button>
                          {onApplyPedagogyToLesson && (
                            <button
                              type="button"
                              className="btn btn-surface btn-sm"
                              onClick={() => {
                                suppressReturnFocusRef.current = true;
                                onApplyPedagogyToLesson(t);
                                onClose();
                              }}
                              data-testid={`cmdk-topic-lesson-${t.id}`}
                            >
                              <IconLessonDoc size={12} /> 写教案
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              suppressReturnFocusRef.current = true;
                              onApplyPedagogyToPpt(t);
                              onClose();
                            }}
                          >
                            <IconSlideDeck size={12} /> 转为课件
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {matchedArts.length > 0 && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6, paddingLeft: 4 }}>
                  已保存的文件（{matchedArts.length}）
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {matchedArts.map((a, i) => {
                    const flatIdx = artOffset + i;
                    const active = flatIdx === safeIndex;
                    return (
                      <div
                        key={a.id}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        data-active={active ? 'true' : 'false'}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: active ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                          background: active ? 'var(--accent-soft)' : undefined,
                        }}
                      >
                        <span
                          style={{ fontSize: 12.5, fontWeight: 600, flex: 1, minWidth: 0, cursor: onOpenArtifact ? 'pointer' : 'default', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          onClick={() => {
                            if (!onOpenArtifact) return;
                            suppressReturnFocusRef.current = true;
                            onOpenArtifact(a);
                          }}
                        >
                          <MathText inline text={a.title} highlightQuery={query} />
                        </span>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          {onOpenArtifact && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                suppressReturnFocusRef.current = true;
                                onOpenArtifact(a);
                              }}
                            >
                              打开
                            </button>
                          )}
                          {(() => {
                            const keepNative = a.category === 'ics' || a.category === 'audio' || a.category === 'drawio' || /\.(ics|mp3|wav|drawio)$/i.test(a.filename || '');
                            const dlUrl = keepNative
                              ? a.download_url
                              : `${a.download_url}${a.download_url.includes('?') ? '&' : '?'}format=pdf`;
                            const dlName = keepNative
                              ? a.filename
                              : `${String(a.filename || a.title || '导出文档').replace(/\.[^.]+$/, '')}.pdf`;
                            return (
                              <a
                                ref={(el) => {
                                  artifactLinkRefs.current[a.id] = el;
                                }}
                                href={resolveApiUrl(dlUrl)}
                                download={dlName}
                                onClick={(e) => handleSafeDownload(e, dlUrl, dlName)}
                                className="btn btn-surface btn-sm"
                                style={{ textDecoration: 'none' }}
                              >
                                <IconDownloadBox size={12} /> {keepNative ? '下载' : 'PDF'}
                              </a>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {matchedDocs.length > 0 && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6, paddingLeft: 4 }}>
                  个人知识库讲义（{matchedDocs.length}）
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {matchedDocs.map((doc, i) => {
                    const flatIdx = docOffset + i;
                    const active = flatIdx === safeIndex;
                    return (
                      <div
                        key={doc.id}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        data-active={active ? 'true' : 'false'}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: active ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                          background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                        }}
                      >
                        <div
                          style={{ minWidth: 0, flex: 1, cursor: 'pointer' }}
                          onClick={() => {
                            suppressReturnFocusRef.current = true;
                            if (onOpenDoc) {
                              onOpenDoc(doc.id);
                            } else {
                              onNavigateRoute?.('kb');
                            }
                            onClose();
                          }}
                        >
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <MathText inline text={doc.title} highlightQuery={query} />
                          </div>
                          <div className="tabular-nums" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 1 }}>
                            {doc.chunk_count} 个章节段落 · {doc.char_count} 字
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          {onAskInstant && (
                            <button
                              type="button"
                              className="btn btn-surface btn-sm"
                              onClick={() => {
                                suppressReturnFocusRef.current = true;
                                onAskInstant(`请查阅讲义《${doc.title}》并梳理核心定理、易错点与典型例题`);
                                onClose();
                              }}
                            >
                              围绕提问
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            data-testid={`cmdk-open-doc-${doc.id}`}
                            onClick={() => {
                              suppressReturnFocusRef.current = true;
                              if (onOpenDoc) {
                                onOpenDoc(doc.id);
                              } else {
                                onNavigateRoute?.('kb');
                              }
                              onClose();
                            }}
                          >
                            查看讲义
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {matchedThreads.length > 0 && onOpenThread && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6, paddingLeft: 4 }}>
                  近期对话（{matchedThreads.length}）
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {matchedThreads.map((th, i) => {
                    const flatIdx = threadOffset + i;
                    const active = flatIdx === safeIndex;
                    return (
                      <button
                        key={th.id}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => {
                          suppressReturnFocusRef.current = true;
                          onOpenThread(th.id);
                          onClose();
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: active ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                          background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontFamily: 'inherit',
                        }}
                      >
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          <MathText inline text={th.title} highlightQuery={query} />
                        </span>
                        <span className="badge badge-neutral" style={{ flexShrink: 0 }}>
                          继续对话 →
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {matchedErrors.length > 0 && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6, paddingLeft: 4 }}>
                  错题本记录（{matchedErrors.length}）
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {matchedErrors.map((err, i) => {
                    const flatIdx = errorOffset + i;
                    const active = flatIdx === safeIndex;
                    return (
                      <button
                        key={err.id}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        type="button"
                        data-testid={`cmdk-open-error-${err.id}`}
                        data-active={active ? 'true' : 'false'}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => {
                          suppressReturnFocusRef.current = true;
                          if (onOpenErrorItem) {
                            onOpenErrorItem(err.id);
                          } else {
                            onNavigateTutor('errorbook');
                          }
                          onClose();
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: active ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                          background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontFamily: 'inherit',
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <MathText inline text={err.question_text} highlightQuery={query} />
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {err.subject} · {err.topic_tag}
                          </div>
                        </div>
                        <span className="badge badge-neutral" style={{ flexShrink: 0 }}>
                          复盘错题 →
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {hasAskInstantAction && onAskInstant && (() => {
              const active = askInstantOffset === safeIndex;
              return (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6, paddingLeft: 4 }}>
                    即时提问直达
                  </div>
                  <button
                    ref={(el) => {
                      itemRefs.current[askInstantOffset] = el;
                    }}
                    type="button"
                    data-testid="cmdk-ask-instant-btn"
                    data-active={active ? 'true' : 'false'}
                    onMouseEnter={() => setActiveIndex(askInstantOffset)}
                    onClick={() => {
                      suppressReturnFocusRef.current = true;
                      onAskInstant(query.trim());
                      onClose();
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: active ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
                      background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <IconSparkPulse size={14} color="var(--accent)" />
                      <span>直接向即时协助提问：「{query.trim()}」</span>
                    </span>
                    <span className="badge badge-info" style={{ flexShrink: 0 }}>
                      按 Enter 提问 →
                    </span>
                  </button>
                </div>
              );
            })()}
          </div>
          )}
          <div
            style={{
              padding: '8px 16px',
              borderTop: '1px solid var(--border-hairline)',
              background: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 11.5,
              color: 'var(--ink-muted)',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span className="tabular-nums">
              {WORKBENCH_COMMANDS.length} 个功能 · {courses.length} 门课程 · {docs.length} 份讲义 · {errorItems.length} 道错题 · {artifacts.length} 份文件
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '2px 8px', fontSize: 11.5, height: 24 }}
                onClick={() => setShowShortcuts((v) => !v)}
                data-testid="cmdk-shortcuts-toggle"
              >
                {showShortcuts ? '返回搜索' : '快捷键 (?)'}
              </button>
              <span className="mono-num">
                {showShortcuts
                  ? `直接打字搜索 · Esc ${!initialShowShortcuts ? '返回' : '关闭'}`
                  : `↑↓ 移动 · Enter 打开 · Esc ${query ? '清空' : '关闭'}`}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
