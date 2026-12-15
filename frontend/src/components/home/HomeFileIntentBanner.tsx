import { IconCloseX, IconUploadCloud } from '../EduIcons';
import { isStaticDemoMode } from '../../services/api';

export type FileIntent =
  | { kind: 'scores' | 'image'; file: File }
  | { kind: 'material'; file: File; source?: { id: string; preview: string } };

export function detectIntent(file: File): FileIntent | null {
  if (/\.(csv|xlsx?)$/i.test(file.name)) return { kind: 'scores', file };
  if (/\.(pdf|docx|pptx|md)$/i.test(file.name)) return { kind: 'material', file };
  if (/\.(png|jpe?g|webp)$/i.test(file.name)) return { kind: 'image', file };
  return null;
}

export type IntentTarget = 'tool_analytics' | 'tool_tutor' | 'tool_exam' | 'kb' | 'craft' | 'attach';
export function HomeFileIntentBanner({ intent, onChoose, onDismiss, busy }: {
  intent: FileIntent;
  onChoose: (target: IntentTarget) => void;
  onDismiss: () => void;
  busy: boolean;
}) {
  const { kind, file } = intent;
  const label = { scores: '成绩数据表格', image: '题目图片', material: '教学资料' }[kind];
  const legacy = /\.xls$/i.test(file.name);
  const demoBinary = isStaticDemoMode() && /\.(pdf|docx|pptx)$/i.test(file.name);
  return <section className="home-intent" aria-label="文件快捷操作">
    <div>
      <IconUploadCloud size={17} color="var(--role-accent)" />
      <strong aria-live="polite">检测到{label}「{file.name}」</strong>
      <button type="button" aria-label="关闭文件建议" onClick={onDismiss}><IconCloseX size={14} /></button>
    </div>
    {legacy && <small>旧版 XLS 请先另存为 XLSX，再导入分析。</small>}
    {demoBinary && <small>静态演示只记录文件名等信息，解析正文需连接后端。</small>}
    <div className="home-intent-links">
      {kind === 'scores' && <button type="button" onClick={() => onChoose('tool_analytics')}>前往学情测量看板 · 自动脱敏分析 →</button>}
      {kind === 'scores' && !legacy && <button type="button" onClick={() => onChoose('attach')}>作为普通课程资料上传</button>}
      {kind === 'image' && <button type="button" onClick={() => onChoose('tool_tutor')}>进入苏格拉底错题答疑 →</button>}
      {intent.kind === 'material' && <>
        <button type="button" disabled={!intent.source || busy} onClick={() => onChoose('craft')}>生成互动白板课</button>
        <button type="button" disabled={!intent.source || busy} onClick={() => onChoose('kb')}>导入个人知识库</button>
        <button type="button" disabled={!intent.source || busy} onClick={() => onChoose('tool_exam')}>依据资料智能组卷</button>
      </>}
    </div>
  </section>;
}
