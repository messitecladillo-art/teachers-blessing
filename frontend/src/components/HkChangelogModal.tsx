import React, { useEffect } from 'react';

export const HkChangelogModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="版本更新 · v6.5"
        style={{ maxWidth: 660 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <span className="badge badge-info">版本更新 · v6.5</span>
            <h2 style={{ margin: '6px 0 0', fontSize: 20 }}>知学工作台 v6.5 发布说明</h2>
          </div>
          <button type="button" className="hk-collapse-btn" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5, color: '#374151' }}>
          <div className="card-compact">
            <strong>1. OmniEdu × DeepSeek 托管双核引擎与订阅积分中心</strong>
            <div style={{ color: '#6b7280', marginTop: 4 }}>
              全系内置北大 OmniEdu-Pro 教育导学内核与云端 DeepSeek 深度编排内核，零配置即开即用；上线会员订阅、每日签到领积分与算力账本明细。
            </div>
          </div>
          <div className="card-compact">
            <strong>2. OmniEdu 四大教学微指令协议与多模态手写草稿诊断</strong>
            <div style={{ color: '#6b7280', marginTop: 4 }}>
              答疑台与白板课堂同步支持「两句最小脚手架」「反剧透单问探究」「保对抓首错（ErrorRadar）」「MathFish 课标锚定」，并支持 Ctrl+V 直接粘贴截图或上传手写草稿定位首个错因。
            </div>
          </div>
          <div className="card-compact">
            <strong>3. ReAct 动态重规划、白板内嵌工具总线与考后一键三联闭环</strong>
            <div style={{ color: '#6b7280', marginTop: 4 }}>
              支持 DAG 并行加速（⚡ 并行）、实时中止与单步重试，课堂与考后一键并发产出靶向巩固卷 + 错题讲评 PPT + 7 日复习日程。
            </div>
          </div>

          <div
            style={{
              marginTop: 4,
              paddingTop: 12,
              borderTop: '1px solid #eef0f3',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="badge badge-neutral">历史版本 · v5.0</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#4b5563' }}>核心底座能力沉淀</span>
            </div>
            <div className="card-compact" style={{ background: '#f8fafc' }}>
              <ul style={{ margin: 0, paddingLeft: 18, color: '#6b7280', lineHeight: 1.65, fontSize: 13 }}>
                <li>
                  <strong style={{ color: '#374151' }}>板书+画图同屏（分栏互动讲演台）：</strong>
                  点阵白板与函数/几何画板双舞台同屏联动，支持板书缩放、手写体切换、课堂语音领读、自由画笔批注与锚点定位。
                </li>
                <li>
                  <strong style={{ color: '#374151' }}>全局 Ctrl+K 检索：</strong>
                  顶栏快速跳转与 Ctrl+K 联动，即时检索全站核心路由、在学课程与讲次、学科专题及导出文件。
                </li>
                <li>
                  <strong style={{ color: '#374151' }}>分包瘦身与纯前端离线运行时：</strong>
                  专项工作台与可视化组件按需代码分包（Code-Splitting）瘦身，并内置完整静态快照支持 GitHub Pages 零后端离线体验。
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
