import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAnimatedPresence } from '../utils/motion';
import { IconCloseX } from './EduIcons';

export const HkChangelogModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { mounted, phase } = useAnimatedPresence(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div className={`modal-backdrop ${phase}`} onClick={onClose}>
      <div
        className={`modal-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-label="版本更新 · v7.5"
        style={{ maxWidth: 650 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <span className="badge badge-info">版本更新 · v7.5</span>
            <h2 style={{ margin: '6px 0 0', fontSize: 20 }}>知学工作台 v7.5 更新说明</h2>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="关闭">
            <IconCloseX size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>1. 解题答疑随时停止恢复、错题笔记原地编辑与复习计划复制</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              分步答疑过程中可随时停止解答并无损恢复输入草稿与上一份解析；已收录错题自动识别防重，错题本支持原地编辑错因与要点总结，7 日复习计划支持一键复制全文或移除。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>2. 学科速查表页内查找定位与学习动态月历交互升级</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              多栏学科速查表新增页内关键词实时筛选、章节胶囊一键速跳与深色高对比荧光标签；学习动态月历支持薄弱点组卷防连点保护、弹性勾选动效与键盘方向选日。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>3. 浅色 / 深色 / 跟随系统三态实时同步与全站无障碍细节</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              设置中心新增浅色、深色与跟随系统三态切换并与顶栏及几何画板实时联动；头像菜单、文件抽屉与数据统计面板全面补齐丝滑过渡、清理确认回执与键盘焦点保护。
            </div>
          </div>

          <div
            style={{
              marginTop: 4,
              paddingTop: 12,
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="badge badge-neutral">既往亮点</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>核心教学体验</span>
            </div>
            <div className="card-compact" style={{ background: 'var(--bg-subtle)' }}>
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ink-muted)', lineHeight: 1.65, fontSize: 13 }}>
                <li>
                  <strong style={{ color: 'var(--ink-primary)' }}>板书与画图同屏：</strong>
                  互动板书与函数几何画板同屏联动，支持课堂语音领读、手写批注与重点回看。
                </li>
                <li>
                  <strong style={{ color: 'var(--ink-primary)' }}>全局 Ctrl+K 快速跳转：</strong>
                  随时搜索全站功能、在学课程、学科专题与已生成文件。
                </li>
                <li>
                  <strong style={{ color: 'var(--ink-primary)' }}>会员权益与学习积分：</strong>
                  支持每日签到领积分、会员日常答疑免扣积分与清晰账单记录。
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
