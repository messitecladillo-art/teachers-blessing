import type { CSSProperties } from 'react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { VerificationReport } from '../types';
import { cleanUserFacingText } from '../utils/motion';
import { MathText } from './MathText';
import { IconCloseX, IconCrossCircle, IconVerifyCheck } from './EduIcons';

const labels: Record<string, string> = {
  derivative: '求导验算', solve: '方程求解', equality: '恒等变形', integral: '积分验算',
  extrema: '极值判定', evaluate: '代入求值', evidence: 'AI 自检要点',
};

export function describeReport(v: VerificationReport) {
  const checks = v.checks ?? [];
  const assertions = checks.filter(c => c.asserted !== false && typeof c.passed === 'boolean');
  const total = v.asserted_total ?? (checks.some(c => c.asserted === false || c.passed == null)
    ? assertions.length : v.total ?? assertions.length);
  const passed = v.passed ?? assertions.filter(c => c.passed).length;
  const tier = v.verification_tier;
  const rounds = v.repair_rounds || v.repair_history?.length || (v.auto_repaired ? 1 : 0);
  let tone = 'review', title = 'AI 自检要点 · 建议教师复核', method = 'AI 逻辑自检';
  if (tier === 'mismatch' || v.status === 'mismatch') {
    tone = 'danger';
    title = '符号验算发现偏差 · 需人工修正';
    method = 'SymPy 符号推导';
  } else if (tier === 'kb_grounded') {
    tone = 'source';
    title = '教材与知识库已溯源';
    method = '教材与知识库溯源';
  } else if (tier === 'symbolic_verified' || (!tier && v.status === 'verified')) {
    method = 'SymPy 符号推导';
    if (v.status === 'verified' && (v.auto_repaired || v.repair_history?.length)) {
      tone = 'repaired';
      title = '符号引擎拦截偏差并自动纠错通过（共 ' + rounds + ' 轮）';
    } else {
      tone = 'verified';
      title = '符号引擎已核验' + (total ? ' · ' + passed + '/' + total + ' 项断言通过' : '');
    }
  }
  return { tone, title, method, rounds, passed, total };
}

function Text({ value }: { value?: string }) {
  const cleaned = cleanUserFacingText(value);
  // Symbolic checks can return plain powers and products instead of TeX.
  const text = cleaned.includes('$') || cleaned.includes('\\(') || cleaned.includes('\\[')
    ? cleaned : cleaned.replace(/\*\*/g, '^').replace(/\*/g, '·').replace(/==/g, '=').replace(/->/g, '→')
      .replace(/\b([a-zA-Z])\^(-?\d+)\b/g, '$$$1^{$2}$$');
  return <MathText text={text} />;
}

export function BoundaryNote({ note }: { note?: string }) {
  return note && note !== '无歧义' ? <aside className="vr-note"><b>审题与边界提醒</b><Text value={note} /></aside> : null;
}

export function CheckList({ report }: { report: VerificationReport }) {
  return <div className="vr-list">
    {report.detail && <Text value={report.detail} />}
    {report.checks?.map((c, i) => {
      const info = c.asserted === false || c.passed == null;
      return <div className="vr-check" style={{'--stagger-index':i} as CSSProperties} key={i} data-tone={info ? 'source' : c.passed ? 'verified' : 'danger'}>
        <div className="vr-row">
          <span className="vr-tag">{labels[c.type || ''] || '核对记录'}</span>
          <b className="vr-title">{info ? <>ⓘ 仅参考 / 未断言</> : c.passed
            ? <><IconVerifyCheck size={16} />断言通过</> : <><IconCrossCircle size={16} />验算偏差</>}</b>
        </div>
        {c.label && <Text value={c.label} />}
        {c.detail && <Text value={c.detail} />}
      </div>;
    })}
    {!report.detail && !report.checks?.length && '本条记录未保存逐项明细。'}
  </div>;
}

export function VerificationInspectorDrawer({ report, note, onClose }: {
  report: VerificationReport; note?: string; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { title, tone, passed, total, rounds, method } = describeReport(report);
  const history = report.repair_history ?? [];
  const timed = history.length > 0 && history.every(h => h.elapsed_ms != null);
  return createPortal(<dialog className="vr-drawer hk-drawer-slide hk-repair-sequence" ref={ref} aria-label="神经符号核验透视"
    onCancel={e => { e.preventDefault(); onClose(); }}
    onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
    <div className="vr-sheet">
      <header className="vr-row"><h2>神经符号核验透视</h2>
        <button type="button" aria-label="关闭透视抽屉" className="btn btn-ghost" onClick={onClose}><IconCloseX /></button>
      </header>
      <div className="vr-body">
        <section className="vr-stamp" data-tone={tone}>
          <strong className="vr-title">{title}</strong>
          <div className="vr-row">
            <span className="vr-tag">{method}</span>
            {rounds > 0 && <span className="vr-tag">修复 {rounds} 轮{timed && ' · 共 ' + history.reduce((n,h) => n + (h.elapsed_ms ?? 0),0) + ' ms'}</span>}
            <b>{total ? passed + '/' + total + ' 项严格断言通过' : '无严格断言记录'}</b>
          </div>
          {total > 0 && <progress aria-label="断言通过率" value={passed} max={total} />}
        </section>
        {history.length > 0 && <h3>AI 初稿与符号引擎自修复</h3>}
        {history.map((h,i) => {
          const ok = h.after_status ? h.after_status === 'verified' : i === history.length - 1 && tone === 'repaired';
          return <section key={i} className="vr-round">
            <div className="vr-node">第 {h.round} 轮神经符号反思重写{h.elapsed_ms != null && ' · ' + h.elapsed_ms + ' ms'}</div>
            <div className="vr-diff">
              <article data-tone="danger">
                <b className="vr-title">大模型初稿易错结论</b>
                <Text value={h.initial_final_answer || '未记录初稿'} />
                {h.failed_checks?.map((f,j) => <div className="vr-counter" key={j}><Text value={f} /></div>)}
              </article>
              <article data-tone={ok ? 'verified' : 'review'}>
                <b className="vr-title">{ok ? '符号引擎二次验算定稿' : '本轮重写结果'}</b>
                <Text value={h.repaired_final_answer || '未获得重写答案'} />
                <span className="vr-tag">{ok ? '✓ 验算通过' : '仍需复核'}</span>
              </article>
            </div>
          </section>;
        })}
        <h3>核验明细 · {report.checks?.length ?? 0} 项</h3>
        <CheckList report={report} />
        <BoundaryNote note={note} />
      </div>
    </div>
  </dialog>, document.body);
}
