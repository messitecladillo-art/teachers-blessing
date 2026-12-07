import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BoardBlock } from '../types';
import { useAnimatedPresence, useAutoDismiss } from '../utils/motion';
import { IconCloseX } from './EduIcons';
import { MathText } from './MathText';

export interface BoardEditorPayload {
  op: 'add_block' | 'update_block' | 'add_page';
  page_index: number;
  block_id?: string;
  block_type: 'concept' | 'derivation' | 'example' | 'trap' | 'summary';
  heading: string;
  lines: string[];
  highlight_note: string;
  narration: string;
  teaching_tip: string;
  visual_expr: string;
  roadmap_title?: string;
}

interface WhiteboardBlockEditorModalProps {
  open: boolean;
  mode: 'add_block' | 'edit_block' | 'add_page';
  pageIndex: number;
  totalPages?: number;
  initialBlock?: BoardBlock | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: BoardEditorPayload) => void;
}

const BLOCK_TYPE_OPTS: { id: BoardEditorPayload['block_type']; label: string }[] = [
  { id: 'concept', label: '核心概念' },
  { id: 'derivation', label: '推导步骤' },
  { id: 'example', label: '典例演算' },
  { id: 'trap', label: '易错反例' },
  { id: 'summary', label: '课堂小结' },
];

export const WhiteboardBlockEditorModal: React.FC<WhiteboardBlockEditorModalProps> = ({
  open,
  mode,
  pageIndex,
  totalPages,
  initialBlock,
  saving,
  onClose,
  onSubmit,
}) => {
  const { mounted, phase } = useAnimatedPresence(open);
  const [blockType, setBlockType] = useState<BoardEditorPayload['block_type']>('concept');
  const [heading, setHeading] = useState('');
  const [linesText, setLinesText] = useState('');
  const [highlightNote, setHighlightNote] = useState('');
  const [narration, setNarration] = useState('');
  const [teachingTip, setTeachingTip] = useState('');
  const [visualExpr, setVisualExpr] = useState('');
  const [roadmapTitle, setRoadmapTitle] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useAutoDismiss(confirmDiscard, () => setConfirmDiscard(false), 4500);

  const initialSnapshotRef = useRef('');
  const headingInputRef = useRef<HTMLInputElement | null>(null);
  const roadmapInputRef = useRef<HTMLInputElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const focusedOnOpenRef = useRef(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      focusedOnOpenRef.current = false;
    } else if (!open && wasOpenRef.current) {
      focusedOnOpenRef.current = false;
      setConfirmDiscard(false);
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
      if (mode === 'add_page') {
        roadmapInputRef.current?.focus();
        roadmapInputRef.current?.select();
      } else {
        headingInputRef.current?.focus();
      }
    });
  }, [open, mounted, mode]);

  useEffect(() => {
    if (!open) return;
    setConfirmDiscard(false);
    if (mode === 'edit_block' && initialBlock) {
      const initSnap = {
        blockType: initialBlock.block_type || 'derivation',
        heading: initialBlock.heading || '',
        linesText: (initialBlock.lines || []).join('\n'),
        highlightNote: initialBlock.highlight_note || '',
        narration: initialBlock.narration || '',
        teachingTip: initialBlock.teaching_tip || '',
        visualExpr: initialBlock.visual_expr || '',
        roadmapTitle: '',
      };
      setBlockType(initSnap.blockType);
      setHeading(initSnap.heading);
      setLinesText(initSnap.linesText);
      setHighlightNote(initSnap.highlightNote);
      setNarration(initSnap.narration);
      setTeachingTip(initSnap.teachingTip);
      setVisualExpr(initSnap.visualExpr);
      setRoadmapTitle(initSnap.roadmapTitle);
      initialSnapshotRef.current = JSON.stringify(initSnap);
    } else {
      const nextPageNum = (typeof totalPages === 'number' && totalPages >= 0 ? totalPages : pageIndex) + 1;
      const initSnap = {
        blockType: (mode === 'add_page' ? 'concept' : 'derivation') as BoardEditorPayload['block_type'],
        heading: '',
        linesText: '',
        highlightNote: '',
        narration: '',
        teachingTip: '',
        visualExpr: '',
        roadmapTitle: `扩展板书 · 第 ${nextPageNum} 页`,
      };
      setBlockType(initSnap.blockType);
      setHeading(initSnap.heading);
      setLinesText(initSnap.linesText);
      setHighlightNote(initSnap.highlightNote);
      setNarration(initSnap.narration);
      setTeachingTip(initSnap.teachingTip);
      setVisualExpr(initSnap.visualExpr);
      setRoadmapTitle(initSnap.roadmapTitle);
      initialSnapshotRef.current = JSON.stringify(initSnap);
    }
  }, [open, mode, initialBlock, pageIndex, totalPages]);

  const isEditorDirty =
    open &&
    Boolean(initialSnapshotRef.current) &&
    JSON.stringify({
      blockType,
      heading,
      linesText,
      highlightNote,
      narration,
      teachingTip,
      visualExpr,
      roadmapTitle,
    }) !== initialSnapshotRef.current;

  const requestSafeClose = () => {
    if (saving) return;
    if (isEditorDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || saving) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (confirmDiscard) {
          setConfirmDiscard(false);
        } else if (isEditorDirty) {
          setConfirmDiscard(true);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, saving, isEditorDirty, confirmDiscard, onClose]);

  if (!mounted || typeof document === 'undefined') return null;

  const lines = linesText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const hasMathSyntax = [heading, linesText, highlightNote].some((s) => /\$|\\[a-zA-Z(|[]/.test(s));

  const canSubmit =
    mode === 'add_page' ? Boolean(roadmapTitle.trim()) : Boolean(heading.trim() || lines.length > 0);

  const handleSubmit = () => {
    if (!canSubmit || saving) return;
    onSubmit({
      op: mode === 'edit_block' ? 'update_block' : mode === 'add_page' ? 'add_page' : 'add_block',
      page_index: pageIndex,
      block_id: initialBlock?.id,
      block_type: blockType,
      heading: heading.trim(),
      lines,
      highlight_note: highlightNote.trim(),
      narration: narration.trim(),
      teaching_tip: teachingTip.trim(),
      visual_expr: visualExpr.trim(),
      roadmap_title: roadmapTitle.trim(),
    });
  };

  return createPortal(
    <div
      className={`modal-backdrop ${phase}`}
      onClick={requestSafeClose}
    >
      <div
        className={`modal-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wb-block-editor-title"
        style={{ maxWidth: 560, maxHeight: '88vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            e.stopPropagation();
            requestSafeClose();
          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            handleSubmit();
          }
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h3 id="wb-block-editor-title" style={{ margin: 0, fontSize: 18 }}>
            {mode === 'edit_block' ? '编辑板书块' : mode === 'add_page' ? '新建白板页面' : `新增板书块（第 ${pageIndex} 页）`}
          </h3>
          <button type="button" className="btn btn-ghost btn-sm" aria-label="关闭" disabled={saving} onClick={requestSafeClose}>
            <IconCloseX size={18} />
          </button>
        </div>

        {confirmDiscard && isEditorDirty && (
          <div
            className="callout-warn hk-stage-swap"
            data-testid="wb-editor-discard-confirm"
            style={{
              marginBottom: 12,
              padding: '9px 12px',
              fontSize: 12.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span style={{ fontWeight: 700 }}>有未保存的板书内容，确定放弃吗？</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-danger-soft btn-sm"
                data-testid="wb-editor-confirm-discard"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
              >
                放弃关闭
              </button>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                onClick={() => setConfirmDiscard(false)}
              >
                继续编辑
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mode === 'add_page' && (
            <div>
              <label className="field-label">新页面路线图标题</label>
              <input
                ref={roadmapInputRef}
                className="input"
                value={roadmapTitle}
                onChange={(e) => {
                  setConfirmDiscard(false);
                  setRoadmapTitle(e.target.value);
                }}
                placeholder="例如：课堂随堂变式板书"
              />
            </div>
          )}

          <div>
            <label className="field-label">板书语义类型</label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {BLOCK_TYPE_OPTS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn btn-sm ${blockType === opt.id ? 'btn-primary' : 'btn-surface'}`}
                  onClick={() => {
                    setConfirmDiscard(false);
                    setBlockType(opt.id);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="field-label">板书标题{mode === 'add_page' ? '（可选首块）' : ''}</label>
            <input
              ref={headingInputRef}
              className="input"
              value={heading}
              onChange={(e) => {
                setConfirmDiscard(false);
                setHeading(e.target.value);
              }}
              placeholder="例如：三、边界极值回代检验"
              data-testid="wb-editor-heading"
            />
          </div>

          <div>
            <label className="field-label">板书要点（每行一条，可直接输入数学算式）</label>
            <textarea
              className="textarea"
              rows={4}
              value={linesText}
              onChange={(e) => {
                setConfirmDiscard(false);
                setLinesText(e.target.value);
              }}
              placeholder={'1. 先确定定义域 $x > 0$\n2. 求导 $f\'(x)=1 - 1/x$\n3. 列表判断左右符号变化'}
              data-testid="wb-editor-lines"
            />
          </div>

          <div className="hk-wb-grid-2">
            <div>
              <label className="field-label">重点提醒标签（可选）</label>
              <input
                className="input"
                value={highlightNote}
                onChange={(e) => {
                  setConfirmDiscard(false);
                  setHighlightNote(e.target.value);
                }}
                placeholder="例如：多段单调区间用“和”连接"
              />
            </div>
            <div>
              <label className="field-label">关联函数图像表达式（可选）</label>
              <input
                className="input"
                value={visualExpr}
                onChange={(e) => {
                  setConfirmDiscard(false);
                  setVisualExpr(e.target.value);
                }}
                placeholder="例如：x^3 - 3*x^2 + 2"
              />
            </div>
          </div>

          <div>
            <label className="field-label">口语讲解稿 / 字幕脚本（留空则自动根据板书生成自然汉语）</label>
            <textarea
              className="textarea"
              rows={2}
              value={narration}
              onChange={(e) => {
                setConfirmDiscard(false);
                setNarration(e.target.value);
              }}
              placeholder="用于「开始讲课」同步口播与底部字幕…"
            />
          </div>

          <div>
            <label className="field-label">教师授课停顿 / 板书提示（教学模式可见）</label>
            <input
              className="input"
              value={teachingTip}
              onChange={(e) => {
                setConfirmDiscard(false);
                setTeachingTip(e.target.value);
              }}
              placeholder="例如：停顿 3 秒请学生先判断临界点导数符号"
            />
          </div>

          {hasMathSyntax && (
            <div
              className="hk-stage-swap"
              data-testid="wb-editor-math-preview"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-hairline)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: 13,
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)' }}>公式排版实时预览</div>
              {heading.trim() && (
                <div style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>
                  <MathText inline text={heading.trim()} />
                </div>
              )}
              {lines.map((ln, idx) => (
                <div key={idx} style={{ color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                  <MathText text={ln} />
                </div>
              ))}
              {highlightNote.trim() && (
                <div style={{ fontSize: 12, color: 'var(--warn)', fontWeight: 600 }}>
                  提醒：<MathText inline text={highlightNote.trim()} />
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 6 }}>
            <button type="button" className="btn btn-surface btn-sm" disabled={saving} onClick={requestSafeClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!canSubmit || saving}
              data-testid="wb-editor-submit"
              title="快捷键 Ctrl+Enter"
              onClick={handleSubmit}
            >
              {saving ? '保存中…' : mode === 'edit_block' ? '保存修改' : mode === 'add_page' ? '创建新页' : '写入板书'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
