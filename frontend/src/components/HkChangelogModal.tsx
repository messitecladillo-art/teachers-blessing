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
            <strong style={{ color: 'var(--ink-primary)' }}>1. 答疑引导全闭环升级：拖拽传图、H 键提示、变式红绿对照与 7 日计划智能同步</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              分步答疑支持直接拖入题目配图或草稿、一键清空重填、圆点进度与 H 键逐级解锁提示，并可一键转为演示课件；同类变式题作答后即时红绿标识正误并支持 A–D 键盘选答，多轮追问支持语音朗读与自适应换行，7 日复习计划自动带入薄弱专题并补齐每日预计时长。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>2. 白板课堂三档同屏比例、多题随堂题号导航与板书口播初稿生成</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              板书与画图同屏新增「板书宽 / 均衡 / 画板宽」三档比例与单块板书一键复制，大纲抽屉点击静音定位与单步试听互不干扰；多题随堂检验支持题号快速跳转、A–D 连续选答及批改后「仅看错题」聚焦复盘；板书编辑器支持根据要点一键生成口语讲解初稿。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>3. 电子表格直传学情诊断、讲评教案一键生成与教案试讲自查清单</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              成绩分析支持直接上传或拖入 .xlsx 电子表格自动读取并隐去姓名学号，诊断完成后可一键生成专题讲评教案；教案工坊新增板书与随堂练习两节局部重写、单题跳往答疑验算、一键扩充随堂测验卷，以及可勾选持久化的试讲自查核验清单与省墨打印样式。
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
