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
            <strong style={{ color: 'var(--ink-primary)' }}>1. 首页即刻协助讲义胶囊多选、步骤确认开关与已入课程防重识别</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              即刻协助支持将多份个人知识库讲义添加为可移除引用胶囊，一键直传本地文档无需多级菜单，并在「标准」模式下提供「先确认步骤再执行」快捷开关；首页集市精选卡片自动识别已加入课程并直接进入继续学习。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>2. 课件画布双击直编与全套讲稿复制、题库跨册搜考点与键盘顺畅作答</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              课件工坊支持双击画布文字直达编辑框、Alt+↑/↓ 切换文字项、一键复制全套试讲逐字稿、单页重排快捷方向及试讲模式页码直跳；组卷工坊新增全册考点跨单元即时检索、新增试题自动聚焦选中、单题换题预设，以及在线作答 J / K 键逐题跳转。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>3. 导图大纲复制与节点检索、函数特征点定位及专题直转测验闭环</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              结构导图新增一键复制层级大纲、节点关键词查找定位、空格键折叠展开分支、关联连线说明改写与一键转为测验卷；动态函数实验舱支持驻点与极值点一键吸附定位及参数复位；文件库精准区分学习计划与教案并支持时间/大小排序，专题库与薄弱点设置补齐出测验卷和分步答疑入口。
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
