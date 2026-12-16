import {SpotlightCard} from '../SpotlightCard';
import {AnimatedNumber} from '../AnimatedNumber';
import { useEffect, useState } from 'react';
import { apiJson } from '../../services/api';
import type { AnalyticsReport, ArtifactItem, CalendarTaskItem, CourseRecord, ErrorBookEntry, HkRoute, LearnerWeakTopic, PerspectiveProps, WeeklyTracker } from '../../types';
import { IconAnalyticsRadar, IconCalendarPlan, IconCompassBook, IconErrorBookmark, IconShieldLock, IconSpeakerPlay, IconTimelineFlow, IconVaultBox } from '../EduIcons';
import { MathText } from '../MathText';

export interface HomePulseProps {
  userRole: PerspectiveProps['userRole'];
  artifacts: ArtifactItem[];
  weeklyTracker: WeeklyTracker | null;
  onOpenVault: () => void;
  onOpenMistakes: () => void;
}

type Props = HomePulseProps & {
  courses: CourseRecord[];
  weakTopics: LearnerWeakTopic[];
  onNavigate: (route: HkRoute) => void;
};

function Metric({ icon, title, value, children, action }: {
  icon: React.ReactNode;
  title: string;
  value: React.ReactNode;
  children: React.ReactNode;
  action: () => void;
}) {
  return <SpotlightCard as="button" type="button" className="home-metric hk-stagger-item hk-hover-lift hk-pressable" onClick={action}>
    <span className="home-metric-label">{icon}{title}<span aria-hidden="true">↗</span></span>
    <strong>{value}</strong>
    <span className="home-metric-detail">{children}</span>
  </SpotlightCard>;
}

type Item = AnalyticsReport['stats']['item_metrics'][number];

function TeacherPulse({ artifacts, courses, onOpenVault, onNavigate }: Props) {
  const [weak, setWeak] = useState<Item | null>();
  useEffect(() => {
    let current = true;
    apiJson<{ reports: AnalyticsReport[] }>('/api/analytics/reports')
      .then(({ reports }) => {
        const metrics = reports[0]?.stats?.item_metrics ?? [];
        const weakest = metrics.filter(m => Number.isFinite(m.mastery_pct))
          .sort((a, b) => a.mastery_pct - b.mastery_pct)[0];
        if (current) setWeak(weakest ?? null);
      }).catch(() => { if (current) setWeak(null); });
    return () => { current = false; };
  }, [artifacts]);

  const verified = artifacts.filter(a => ['verified', 'teacher_verified'].includes(a.verified_status)).length;
  const teaching = artifacts.filter(a => ['pptx', 'docx_exam_student', 'docx_exam_teacher', 'docx_analytics'].includes(a.category)
    || (a.category === 'docx_lesson' && !a.meta?.plan_id));
  const recent = [...courses].sort((a, b) => b.updated_at - a.updated_at)[0];
  const topic = weak?.item?.replace(/^Q\d+[_\s]*/i, '').replace(/[（(]\d+(?:\.\d+)?分[）)]$/, '');
  return <>
    <Metric title="待讲评薄弱考点" icon={<IconAnalyticsRadar size={16} />} action={() => onNavigate('tool_analytics')}
      value={<MathText inline text={topic || (weak === undefined ? '读取中…' : '含参导数分类讨论')} />}>
      {weak ? <>掌握度 <b>{weak.mastery_pct}%</b></> : weak === null ? '示范 · 待诊断' : '正在读取最近报告'}
    </Metric>
    <Metric title="核验与审定达标率" icon={<IconShieldLock size={16} color="var(--success)" />} action={onOpenVault}
      value={artifacts.length ? <AnimatedNumber value={100*verified/artifacts.length} decimals={1} suffix="%" /> : '暂无记录'}>
      {artifacts.length ? `${verified} / ${artifacts.length} 份资产 · 含教师审定` : '查看教学资产库'}
    </Metric>
    <Metric title="教研资产累计" icon={<IconVaultBox size={16} />} action={onOpenVault}
      value={<><AnimatedNumber value={teaching.length} /> <small>份</small></>}>教案、课件、试卷与报告</Metric>
    <Metric title="活跃授课课程" icon={<IconCompassBook size={16} />} action={() => onNavigate('courses')}
      value={<><AnimatedNumber value={courses.length} /> <small>门</small></>}>{recent?.title || '前往课程空间开始备课'}</Metric>
  </>;
}

function localDate() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function StudentPulse({ weeklyTracker, courses, weakTopics, onNavigate, onOpenMistakes }: Props) {
  const days = weeklyTracker?.days || [];
  const today = days.find(d => d.is_today)?.date || localDate();
  const [due, setDue] = useState<number | null>(null);
  const [mistakes, setMistakes] = useState<string[]>([]);
  useEffect(() => {
    let current = true;
    apiJson<{ tasks: CalendarTaskItem[] }>('/api/tutor/calendar-tasks')
      .then(({ tasks }) => {
        if (current) setDue(tasks.filter(t => !t.completed && t.date_str === today).length);
      }).catch(() => { if (current) setDue(null); });
    apiJson<{ items: ErrorBookEntry[] }>('/api/tutor/error-book')
      .then(({ items }) => {
        if (current) setMistakes(items.filter(i => i.mastery_level < 3).map(i => i.my_mistake || i.topic_tag || ''));
      }).catch(() => { if (current) setMistakes([]); });
    return () => { current = false; };
  }, [today]);
  const counts = new Map<string, number>();
  for (const item of [...mistakes, ...weakTopics.flatMap(w => w.mistake_patterns || [])]) {
    const label = /定义域/.test(item) ? '漏判定义域' : /变号/.test(item) ? '未检验导数变号'
      : /临界/.test(item) ? '临界点讨论不足' : item.trim();
    if (label && !/未作答|无效|未提供有效|待复核|答案不匹配/.test(label)) counts.set(label, (counts.get(label) || 0) + 1);
  }
  const top = [...counts].sort((a,b) => b[1] - a[1])[0];
  const cont = weeklyTracker?.continue_learning;
  const course = courses.find(c => c.id === cont?.course_id) ?? courses[0];
  const max = Math.max(1, ...days.map(d => d.count));
  let streak = 0;
  for (const d of days.filter(d => d.date <= today).reverse()) {
    if (d.date === today && !d.count) continue;
    if (!d.count) break;
    streak++;
  }
  return <>
    <Metric title="今日到期复习" icon={<IconCalendarPlan size={16} />} action={() => onNavigate('calendar')}
      value={due === null ? '查看日历' : <><AnimatedNumber value={due} /> <small>项</small></>}>
      {due === 0 ? '今日任务已清空' : '查看今日未完成任务'}
    </Metric>
    <Metric title="高频待攻克错因" icon={<IconErrorBookmark size={16} />} action={onOpenMistakes}
      value={top ? <span className="home-reason"><MathText inline text={top[0]} /></span> : '暂无错因'}>
      {top ? '打开错题本复习' : '记录第一道错题'}
    </Metric>
    <Metric title="本周学习热力" icon={<IconTimelineFlow size={16} />} action={() => onNavigate('calendar')}
      value={days.length ? <span className="home-heat">{days.map(d => <span key={d.date}
        title={d.date + ' · ' + d.count + ' 次学习'} aria-label={d.date + ' 学习 ' + d.count + ' 次'}
        data-today={d.is_today} style={{ background: d.count ? `color-mix(in srgb, var(--role-accent) ${35 + 65 * d.count / max}%, var(--surface-elevated))` : undefined }} />)}</span> : '暂无记录'}>
      {days.length ? `本周连续 ${streak} 天 · 共 ${weeklyTracker?.total_sessions} 次` : '查看学习动态'}
    </Metric>
    <Metric title="继续互动课堂" icon={<IconSpeakerPlay size={16} />} action={() => onNavigate('whiteboard')}
      value={course ? <AnimatedNumber value={course.progress_pct} decimals={String(course.progress_pct).split('.')[1]?.length||0} suffix="%" /> : '我的课程'}>{course?.title || '选择一门课开始学习'}</Metric>
  </>;
}

export function HomeAcademicPulseStrip(props: Props) {
  return <section className="home-pulse home-enter" aria-label={props.userRole === 'teacher' ? '教研概览' : '学习概览'}>
    {props.userRole === 'teacher' ? <TeacherPulse {...props} /> : <StudentPulse {...props} />}
  </section>;
}
