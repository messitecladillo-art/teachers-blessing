import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { benchmarkSnapshot, type BenchmarkData, type ComparisonSummary, type SystemSummary } from '../data/benchmarkSnapshot';
import { isStaticDemoMode, resolveApiUrl } from '../services/api';
import { useAnimatedPresence } from '../utils/motion';
import { AnimatedNumber } from './AnimatedNumber';
import { SpotlightCard } from './SpotlightCard';
import './edu-harness-benchmark.css';

const groups: Record<string, { icon: string; subtitle: string; detail: string }> = {
  normal_student: { icon: '01', subtitle: '教案 · 微格 · 板书', detail: '从学习目标到课堂行动，用可观察的量表设计教研。' },
  college_learner: { icon: '02', subtitle: '高数 · 线代 · 概念辨析', detail: '先诊断、再启发；以符号核验守住推理与答案边界。' },
  teacher_student_collab: { icon: '03', subtitle: '推导 · 采分 · 人机仲裁', detail: '把学情、分步反馈与教师复核接成一个协作闭环。' },
};
const pct = (n: number | null) => n == null ? '不适用' : `${(n * 100).toFixed(1)}%`;
const decimal = (n: number | null, places = 2) => n == null ? '暂无记录' : n.toFixed(places);

function ComparisonChart({ report }: { report: ComparisonSummary }) {
  const metrics: { key: keyof SystemSummary; title: string; percent?: boolean; lower?: boolean }[] = [
    { key: 'math_accuracy', title: '数学正确率', percent: true },
    { key: 'grading_mae', title: '批改 MAE', lower: true },
    { key: 'math_repair_trigger_rate', title: '数学修复触发率', percent: true },
    { key: 'math_repair_recovery_rate', title: '触发后的挽回率', percent: true },
    { key: 'pedagogy_contract_rate', title: '教学格式约束通过率', percent: true },
  ];
  return <div className="eh-compare" data-testid="eh-comparison" data-kind={report.kind}>
    {metrics.map(metric => {
      const max = metric.percent ? 1 : Math.max(1, ...report.systems.map(s => Number(s[metric.key]) || 0));
      return <div className="eh-chart-group" key={metric.key}><div className="eh-chart-title">{metric.title}<small>{metric.lower ? '越低越好 · 分' : metric.key.includes('repair') ? '过程指标，不代表越高越好' : ''}</small></div>
        {report.systems.map((system, i) => {
          const value = system[metric.key] as number | null;
          const width = value == null ? 0 : Math.max(0, Math.min(1, value / max)) * 190;
          return <div className="eh-bar-row" key={system.id} data-system={i}>
            <span>{system.label}</span><svg viewBox="0 0 200 12" aria-hidden="true"><rect className="eh-bar-track" width="200" height="12" rx="6"/><rect className="eh-bar-value" width={width} height="12" rx="6"/></svg>
            <b>{metric.percent ? pct(value) : decimal(value)}</b>
          </div>;
        })}
      </div>;
    })}
    <p className="eh-footnote">数学分母包含失败题；MAE只统计已完成判分。无修复触发时挽回率不适用。教学格式通过不代表教师五维质量评分。</p>
    <details className="eh-details"><summary>查看样本数、失败与待复核记录</summary><div className="eh-system-notes">{report.systems.map(s => <p key={s.id}><strong>{s.label}</strong> · {s.records} 条 / {s.errors} 未完成；数学 {s.math_correct}/{s.math_total}；批改已判 {s.grading_scored}、待复核 {s.grading_pending}；修复 {s.math_repair_recovered}/{s.math_repair_triggered} 次挽回。</p>)}</div></details>
  </div>;
}

export function EduHarnessBenchmarkDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { mounted, phase } = useAnimatedPresence(open, 180);
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<BenchmarkData>(benchmarkSnapshot);
  const [source, setSource] = useState('静态快照');
  const [selected, setSelected] = useState<string | null>(null);
  const [mock, setMock] = useState(false);
  const [copied, setCopied] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!mounted) return;
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, [mounted]);
  useEffect(() => {
    if (!open) return;
    setMock(false); setCopied(false);
    if (isStaticDemoMode()) { setData(benchmarkSnapshot); setSource('静态快照'); return; }
    const abort = new AbortController();
    const timeout = window.setTimeout(() => abort.abort(), 6000);
    setSource('读取本地实测报告…');
    fetch(resolveApiUrl('/api/system/benchmarks'), { signal: abort.signal })
      .then(async r => { if (!r.ok) throw new Error('unavailable'); return await r.json() as BenchmarkData; })
      .then(value => {
        if (!value.ok || value.version !== 1 || !Array.isArray(value.samples) || value.samples.length !== 6) throw new Error('invalid');
        if (!abort.signal.aborted) { setData(value); setSource('本地报告 · 已刷新'); }
      })
      .catch(() => { if (open) { setData(benchmarkSnapshot); setSource('接口暂不可用 · 静态快照'); } })
      .finally(() => window.clearTimeout(timeout));
    return () => { abort.abort(); window.clearTimeout(timeout); };
  }, [open, refresh]);
  if (!mounted) return null;
  const comparison = data.live_available && data.live ? data.live : mock ? data.mock : null;
  const date = data.sources.find(s => s.file.includes(data.live_available ? 'live_report' : 'offline_report'))?.date || '来源日期未知';
  const stats = [
    { title: 'SymPy 黄金核验', value: data.offline.golden_passed, suffix: `/${data.offline.golden_total}`, note: `${data.offline.golden_assertions} 条精确断言 · 真实符号引擎` },
    { title: '等价表达式识别', value: data.offline.equivalent_passed, suffix: `/${data.offline.equivalent_total}`, note: '数学等价，不因不同写法误扣分' },
    { title: '无关 / 空白零分安全', value: data.offline.zero_passed, suffix: `/${data.offline.zero_total}`, note: `含 ${data.offline.zero_pending} 条待教师复核临时 0 分` },
    { title: '50 并发合法方程', value: data.offline.pool_50_seconds, suffix: 's', decimals: 3, note: data.offline.pool_50_seconds == null ? '暂无专项耗时记录' : '常驻池专项日志 · 50/50 核验通过' },
  ];
  const maxQps = Math.max(1, ...data.load.levels.map(l => l.qps || 0));
  async function copyCommand() {
    try { await navigator.clipboard.writeText(data.live_command); setCopied(true); }
    catch { setCopied(false); }
  }
  return createPortal(<dialog ref={ref} className="eh-dialog hk-drawer-slide" data-phase={phase} aria-labelledby="eh-title"
    onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="eh-shell">
      <header className="eh-header"><div><div className="eh-eyebrow"><span/> EDU-HARNESS / ENGINEERING EVIDENCE</div><h2 id="eh-title">评测与抗压基准台</h2><p>为教育而生，让 Agent 的每一项能力都有证据。</p></div>
        <div className="eh-head-actions"><span className="eh-source">{source}<small>文件日期 {date}</small></span><button type="button" onClick={() => setRefresh(n => n + 1)} aria-label="刷新评测报告">↻</button><button type="button" onClick={onClose} aria-label="关闭评测与抗压基准台">×</button></div>
      </header>
      <div className="eh-body">
        <section className="eh-section"><div className="eh-section-heading"><h3><span>01</span> 三大真实教育场景</h3><b>{data.sample_count} 条专属 Benchmark</b></div>
          <div className="eh-groups">{data.groups.map(group => <SpotlightCard key={group.id} className="eh-group" tilt={false}>
            <button type="button" data-testid={`eh-group-${group.id}`} aria-expanded={selected === group.id} aria-controls="eh-samples" onClick={() => setSelected(selected === group.id ? null : group.id)}>
              <div className="eh-group-top"><span>{groups[group.id]?.icon}</span><b><AnimatedNumber value={group.count}/> <small>条</small></b></div><h4>{group.label}</h4><strong>{groups[group.id]?.subtitle}</strong><p>{groups[group.id]?.detail}</p><em>{selected === group.id ? '收起真实样本 −' : '展开 2 条真实样本 ↗'}</em>
            </button>
          </SpotlightCard>)}</div>
          {selected && <div id="eh-samples" className="eh-samples" data-testid="eh-samples">{data.samples.filter(s => s.user_group === selected).map(sample => <article key={sample.id}><div className="eh-sample-id">{sample.id} · {sample.title}</div><p>{sample.question}</p><details className="eh-details"><summary>查看真实断言 / 量表与约束结构</summary><pre>{JSON.stringify(sample.constraints, null, 2)}</pre></details></article>)}</div>}
        </section>
        <section className="eh-section"><div className="eh-section-heading"><h3><span>02</span> 确定性可信度成绩单</h3><b className="eh-verified">离线真机实测</b></div>
          <div className="eh-stats">{stats.map(stat => <div className="eh-stat" key={stat.title}><span>{stat.title}</span><strong>{stat.value == null ? '暂无记录' : <AnimatedNumber value={stat.value} suffix={stat.suffix} decimals={stat.decimals}/>}</strong><p>{stat.note}</p></div>)}</div>
          <p className="eh-footnote">{data.offline.decided_samples}/24 条可确定性判分样本 MAE={data.offline.mae_decided}；待复核不计入完成判分。50并发耗时来自阶段十四专项日志，非请求延迟或真实模型推理耗时。</p>
        </section>
        <div className="eh-lower-grid">
          <section className="eh-section eh-pane"><div className="eh-section-heading"><h3><span>03</span> Agent Harness 三组消融</h3><b className={data.live_available ? 'eh-verified' : 'eh-awaiting'}>{data.live_available ? '真实在线实测' : '待在线实跑'}</b></div>
            {data.live_available ? <p className="eh-footnote">{data.live_state} · {data.live?.records} 条记录；以逐题失败与待复核数量一起解读。</p> : <div className="eh-online-pending"><strong>离线确定性实测已通过</strong><p>在线三组对比已就绪 · 待接入 OmniEdu 与通用模型环境变量实跑。</p><div className="eh-actions"><button type="button" aria-pressed={mock} onClick={() => setMock(v => !v)}>{mock ? '收起 Mock 演练预览' : '查看 Mock 管线演练预览'}</button><button type="button" onClick={copyCommand}>{copied ? '命令已复制 ✓' : '复制本地在线复跑命令'}</button></div><code className="eh-command">{data.live_command}</code><small>脚本先检查密钥，再做小样本冒烟；前端只读报告，不会触发付费调用。</small></div>}
            {comparison && <><div className={'eh-comparison-banner ' + (comparison.kind === 'mock' ? 'eh-mock-banner' : 'eh-live-banner')} role="status">{comparison.kind === 'mock' ? 'Mock 管线演练 · 非真实模型分 · 不用于能力排名' : '真实在线实测 · ' + (comparison.partial ? '小样本/部分结果' : '全量三组对比')}</div><ComparisonChart report={comparison}/></>}
            {!comparison && <div className="eh-pipeline" aria-label="完整Harness工具链"><span>生成</span><i>→</i><span>符号核验</span><i>→</i><span>反思修复</span><i>→</i><span>分步采分</span><i>→</i><span>教师复核</span></div>}
          </section>
          <section className="eh-section eh-pane"><div className="eh-section-heading"><h3><span>04</span> 真实 Uvicorn 并发图谱</h3><b>阶段十四 · 100并发 P99 {((data.load.levels.find(l => l.concurrency === 100)?.p99_ms || 0)/1000).toFixed(2)}s</b></div>
            <div className="eh-load-chart" data-testid="eh-load-chart">{data.load.levels.map(level => <div key={level.concurrency} className="eh-load-row"><div><b>{level.concurrency}</b><span>并发</span></div><svg viewBox="0 0 330 34" role="img" aria-label={`${level.concurrency}并发 ${level.qps} req/s`}><defs><linearGradient id={`eh-qps-${level.concurrency}`}><stop stopColor="#0e927a"/><stop offset="1" stopColor="#79bda7"/></linearGradient></defs><rect className="eh-bar-track" width="330" height="34" rx="10"/><rect className="eh-load-value" width={((level.qps || 0)/maxQps)*330} height="34" rx="10" fill={`url(#eh-qps-${level.concurrency})`}/></svg><strong><AnimatedNumber value={level.qps || 0} decimals={level.concurrency === 20 ? 1 : 2}/><small>req/s</small></strong></div>)}</div>
            <div className="eh-pressure-chips"><span>HTTP 200 <b>{pct(data.load.levels.reduce((sum, l) => sum + (l.http_200 || 0), 0) / Math.max(1, data.load.levels.reduce((sum, l) => sum + (l.requests || 0), 0)))}</b></span><span>可见锁库 <b>{data.load.levels.reduce((n,l) => n+(l.locked_errors || 0),0)}</b></span><span>5xx <b>{data.load.levels.reduce((n,l) => n+(l.http_5xx || 0),0)}</b></span><span title="50并发请求，120ms本地Mock上游；不代表真实模型吞吐">LLM Mock 上游峰值 <b>{data.load.llm_peak}</b></span></div>
            <details className="eh-details"><summary>展开三档延迟与常驻池修复证据</summary><div className="eh-table-wrap"><table><thead><tr><th>并发 / 请求</th><th>P50</th><th>P95</th><th>P99</th><th>HTTP200</th></tr></thead><tbody>{data.load.levels.map(l => <tr key={l.concurrency}><td>{l.concurrency} / {l.requests}</td><td>{l.p50_ms}</td><td>{l.p95_ms}</td><td>{l.p99_ms}</td><td>{l.http_200}/{l.requests}</td></tr>)}</tbody></table></div><p className="eh-footnote">单位ms；40并发合法方程：修复前 {data.load.symbolic_before_verified}/40，预热池后 {data.load.symbolic_after_verified}/40；热调用均值 {data.load.hot_mean_ms?.toFixed(3)}ms。LLM完成 {data.load.llm_calls}/50，结束占用 {data.load.llm_active_after}。</p></details>
            <aside className="eh-boundary"><b>容量边界也公开</b><p>100并发混合负载 P99 = {((data.load.levels.find(l => l.concurrency === 100)?.p99_ms || 0)/1000).toFixed(2)}s。Matplotlib 串行绘图仍会排队，需继续采用后台任务与有界队列；不能承诺所有交互低于1秒。</p></aside>
          </section>
        </div>
        <footer className="eh-footer"><details className="eh-details"><summary>数据来源与可信度边界</summary>{data.sources.map(s => <p key={s.file}><code>{s.file}</code> · 文件日期 {s.date}<small>SHA256 {s.sha256}</small></p>)}{data.limitations.map(note => <p key={note}>{note}</p>)}</details><span>项目合成参考标注 · 教学质量仍需教师盲评 · Mock 与在线严格分开</span></footer>
      </div>
    </div>
  </dialog>, document.body);
}
