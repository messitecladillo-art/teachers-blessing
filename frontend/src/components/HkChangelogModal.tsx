import React, { useEffect } from 'react';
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

  if (!mounted) return null;

  return (
    <div className={`modal-backdrop ${phase}`} onClick={onClose}>
      <div
        className={`modal-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-label="版本更新 · v7.3"
        style={{ maxWidth: 650 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <span className="badge badge-info">版本更新 · v7.3</span>
            <h2 style={{ margin: '6px 0 0', fontSize: 20 }}>知学工作台 v7.3 更新说明</h2>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="关闭">
            <IconCloseX size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>1. 课程集市已入库状态直达与历史记录精准联动</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              课程集市自动识别已在课程库中的专题并显示实时学习进度，一键直达课程空间避免重复加入；历史记录与文件库支持精准打开指定学情报告，对话搜索覆盖会话正文。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>2. 白板随堂检验回看防丢、教案全章节精修与自动存稿</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              随堂检验中途回看对应板书再返回时完整保留已选答案，并提示未答题目数；教案编辑覆盖随堂练习与试讲核验清单全部六大板块，局部重写前自动保存未存修改。
            </div>
          </div>
          <div className="card-compact">
            <strong style={{ color: 'var(--ink-primary)' }}>3. 思维导图全操作撤销防丢与学情多学科自适应讲评</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.6 }}>
              思维导图支持跨分支虚线连线一键移除、未保存切换提醒与快捷键保存撤销；学情看板自动识别成绩单所属学科与学段生成讲评巩固包，深浅色视觉细节全面统一。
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
    </div>
  );
};
