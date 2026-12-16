import {SpotlightCard} from '../SpotlightCard';
import type { CSSProperties } from 'react';
import type { HkRoute, PerspectiveProps } from '../../types';
import { IconAnalyticsRadar, IconExamPaper, IconSlideDeck, IconTutorPrism, IconCalendarPlan, IconCompassBook } from '../EduIcons';

const workflows = {
  teacher: [
    { title: '学情驱动 · 高二导数全闭环示范', icon: IconAnalyticsRadar, target: 'tool_analytics',
      steps: ['学情诊断', '靶向备课', '动态白板', '分步阅卷'] },
    { title: '智能组卷与分步采分阅卷', icon: IconExamPaper, target: 'tool_exam',
      text: '从人教题库选题，用 SymPy 验算，按高考采分点逐步讲评。' },
    { title: '教案与原生 PPT 课件工坊', icon: IconSlideDeck, target: 'tool_ppt',
      text: '按教学策略编排课堂，导出可编辑的 PPTX 与配套讲义。' },
  ],
  student: [
    { title: '苏格拉底分步答疑与错因攻克', icon: IconTutorPrism, target: 'tool_tutor',
      steps: ['三级启发提示', '符号验算推导', '变式题闯关'] },
    { title: '互动白板沉浸听讲与随堂测', icon: IconCompassBook, target: 'whiteboard',
      text: '跟着语音讲解探索 2D / 3D 函数图像，随堂检测掌握情况。' },
    { title: '考前学科速查表 & 7天复习日历', icon: IconCalendarPlan, target: 'cheatsheet',
      text: '提炼常考定理与公式，按遗忘曲线安排 7 天间隔复习。' },
  ],
} as const;

export function HomeQuickWorkflowCards({ userRole, onNavigate }: {
  userRole: PerspectiveProps['userRole'];
  onNavigate: (route: HkRoute) => void;
}) {
  return <section className="home-workflows home-enter" aria-label="快捷工作流">
    {workflows[userRole].map(({ title, icon: Icon, target, ...detail },i) =>
      <SpotlightCard as="button" tilt key={target} type="button" className="home-flow hk-stagger-item hk-hover-lift hk-pressable" style={{'--stagger-index':i} as CSSProperties} onClick={() => onNavigate(target)}>
        <span className="home-flow-top">
          <span className="home-flow-icon"><Icon size={20} color="currentColor" /></span>
          {'steps' in detail && <span className="home-demo-tag">示范闭环</span>}
          <span className="home-go" aria-hidden="true">↗</span>
        </span>
        <strong>{title}</strong>
        {'steps' in detail ? <span className="home-steps">{detail.steps.map(step => <span key={step}>{step}</span>)}</span>
          : <span className="home-description">{detail.text}</span>}
      </SpotlightCard>
    )}
  </section>;
}
