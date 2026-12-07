import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CURRENT_APP_VERSION, useAnimatedPresence } from '../utils/motion';
import { IconCloseX } from './EduIcons';

export const HkChangelogModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { mounted, phase } = useAnimatedPresence(open);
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div className={`modal-backdrop ${phase}`} onClick={onClose}>
      <div
        className={`modal-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-label={`版本更新 · ${CURRENT_APP_VERSION}`}
        style={{ maxWidth: 650 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <span className="badge badge-info">版本更新 · {CURRENT_APP_VERSION}</span>
            <h2 style={{ margin: '6px 0 0', fontSize: 20 }}>知学工作台 {CURRENT_APP_VERSION} 更新说明</h2>
          </div>
          <button ref={closeBtnRef} type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="关闭">
            <IconCloseX size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>1. 课程空间掌握度一键撤回、整卡直进课堂、集市大纲预览与行内改名</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              课程空间支持掌握度切换即时撤回、讲次整卡点击直进白板、底部上下单元衔接、参考资料左右翻篇与随堂错题一键追问；我的课程支持行内重命名与快捷新建，课程集市未加入前即可预览完整单元大纲并支持弹窗左右连续浏览。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>2. 历史归档全品类原子清理、知识库多文档连传与速查表所见即所得多栏打印</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              历史页新增教案与课件细分筛选，教案、课件、试卷与学情报告均支持二次确认清理并同步更新文件库；知识库支持多份资料连续导入与一键转课程；学科速查表支持 1 / 2 / 3 栏所见即所得打印及 Markdown 导出。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>3. 学习日历 7 日计划原地展开、薄弱点快捷排期与侧栏收起无障碍焦点保护</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              学习日历支持原地展开 7 日复习每日安排、自动带入薄弱专题快捷标签与已完成任务全量回顾；桌面侧栏收起时彻底隔离隐藏焦点并在顶栏保留「继续课堂」直达胶囊，每日签到新增积分上浮反馈。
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
