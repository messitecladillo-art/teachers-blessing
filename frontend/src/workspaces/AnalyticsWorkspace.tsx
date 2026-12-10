import React, { useEffect, useRef, useState } from 'react';
import { apiJson, handleSafeDownload, isStaticDemoMode, postEventStream, postSseStream, resolveApiUrl, triggerArtifactDownload } from '../services/api';
import { buildAnalyticsPdfBlob, triggerPdfBlobDownload } from '../utils/pdfExporter';
import { AgentLinkedItem, AgentToolTrace, AnalyticsReport, ArtifactItem } from '../types';
import { AgentStreamTrace } from '../components/AgentStreamTrace';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { MathText } from '../components/MathText';
import { cleanUserFacingText, isAbortError, scrollStageToTop, useAnimatedNumber, useAutoDismiss } from '../utils/motion';
import {
  IconAlertWarn,
  IconAnalyticsRadar,
  IconDownloadBox,
  IconExamPaper,
  IconEyePreview,
  IconLessonDoc,
  IconShieldLock,
  IconSlideDeck,
  IconSparkPulse,
  IconStopSquare,
  IconTeacherSign,
  IconUploadCloud,
  IconVerifyCheck,
} from '../components/EduIcons';

interface AnalyticsWorkspaceProps {
  externalReportId?: string | null;
  onConsumeExternalReport?: () => void;
  onArtifactsChanged: () => void;
  onExportAnalyticsToPpt: (
    title: string,
    subject: string,
    grade: string,
    material: string,
    domain?: string,
    branch?: string
  ) => void;
  onExportAnalyticsToLesson?: (
    title: string,
    subject: string,
    grade: string,
    material: string,
    domain?: string,
    branch?: string
  ) => void;
  onCreateRemediationQuiz?: (weakTopics: string[]) => void | Promise<void>;
  onOpenLinkedItem?: (item: AgentLinkedItem, mode?: 'take' | 'view') => void;
}

function inferReportSubjectAndGrade(reportTitle: string, datasetName = ''): {
  subject: string;
  gradeLevel: string;
  domain: string;
  branch: string;
} {
  const hay = `${reportTitle || ''} ${datasetName || ''}`;
  let gradeLevel = '通用年级';
  const gradeMatch = hay.match(/(高[一二三]|初[一二三]|[一二三四五六七八九]年级|大[一二三四]|大学|研究生)/);
  if (gradeMatch) {
    const g = gradeMatch[1];
    gradeLevel = g.endsWith('年级') || g === '大学' || g === '研究生' ? g : `${g}年级`;
  }
  const prefix = gradeLevel.startsWith('高') ? '高中' : gradeLevel.startsWith('初') ? '初中' : '';
  if (/数学|导数|函数|几何|数列|微积分|概率|代数/.test(hay)) {
    return { subject: `${prefix || '学科'}数学`, gradeLevel, domain: 'math', branch: '初等与高中数学' };
  }
  if (/物理|力学|电磁|动量|光学|天体/.test(hay)) {
    return { subject: `${prefix || '学科'}物理`, gradeLevel, domain: 'physics', branch: '经典力学与运动学' };
  }
  if (/化学|反应|有机|电化学|溶液/.test(hay)) {
    return { subject: `${prefix || '学科'}化学`, gradeLevel, domain: 'chemistry', branch: '化学反应原理与平衡' };
  }
  if (/生物|遗传|细胞|生态/.test(hay)) {
    return { subject: `${prefix || '学科'}生物`, gradeLevel, domain: 'biology', branch: '细胞与分子生物学' };
  }
  if (/算法|编程|Python|信息|计算机|数据/.test(hay)) {
    return { subject: '信息科技与算法', gradeLevel, domain: 'cs_ai', branch: '算法设计与数据结构' };
  }
  if (/语文|古诗|文言|阅读|写作|英语|词汇|语法|历史|地理|政治/.test(hay)) {
    const subMatch = hay.match(/(语文|英语|历史|地理|政治)/);
    return {
      subject: subMatch ? `${prefix}${subMatch[1]}` : '人文社科',
      gradeLevel,
      domain: 'humanities',
      branch: '汉语言文学与古诗文',
    };
  }
  return { subject: '学科教学分析', gradeLevel: gradeLevel === '通用年级' ? '班级讲评' : gradeLevel, domain: 'pedagogy', branch: '教育测量与学情增值评价' };
}

function getDiagActionLabel(kind: AgentLinkedItem['kind']): string {
  switch (kind) {
    case 'exam':
      return '在线作答';
    case 'ppt':
      return '打开课件';
    case 'plan':
      return '查看学习日历';
    case 'lesson':
      return '打开教案';
    case 'cheatsheet':
      return '打开速查表';
    case 'course':
      return '进入课程';
    case 'mindmap':
      return '打开导图';
    default:
      return '打开查看';
  }
}

function formatAnalyticsForPpt(report: AnalyticsReport): string {
  const s = report.stats;
  const n = report.ai_narrative;
  const lines: string[] = [
    `# ${report.title}`,
    `- 样本人数：共 ${s.student_count} 人｜满分：${s.full_score} 分`,
    `- 平均分：${s.summary.mean}｜中位数：${s.summary.median}｜标准差：${s.summary.std}`,
    `- 及格率：${s.summary.pass_rate}%｜优秀率：${s.summary.excellent_rate}%`,
    '',
    '## 一、分数段分布',
    ...(s.distribution || []).map((d) => `- ${d.bucket} 分段：${d.count} 人`),
    '',
    '## 二、各题知识点掌握度与区分度',
    ...(s.item_metrics || []).map(
      (m) => `- ${m.item}：均分 ${m.mean_score}/${m.full_score}，掌握率 ${m.mastery_pct}%，区分度 ${m.discrimination}`
    ),
    '',
    '## 三、学情整体判断与薄弱归因',
    `- 整体诊断：${n.overall_diagnosis || ''}`,
    `- 薄弱归因：${n.weakness_attribution || ''}`,
    '',
    '## 四、分层靶向干预建议',
    ...(n.teaching_interventions || []).map((t, idx) => `${idx + 1}. ${t}`),
  ];
  return lines.join('\n');
}

interface DesensPreview {
  student_count: number;
  dropped_columns: string[];
  masked_columns: string[];
  redacted_fields_count: number;
  sample_before: Record<string, string>[];
  sample_after: Record<string, string>[];
}

export const AnalyticsWorkspace: React.FC<AnalyticsWorkspaceProps> = ({
  externalReportId,
  onConsumeExternalReport,
  onArtifactsChanged,
  onExportAnalyticsToPpt,
  onExportAnalyticsToLesson,
  onCreateRemediationQuiz,
  onOpenLinkedItem,
}) => {
  const [reports, setReports] = useState<AnalyticsReport[]>([]);
  const [activeReport, setActiveReport] = useState<AnalyticsReport | null>(null);
  const [loadingReports, setLoadingReports] = useState(true);
  const hasSelectedReportRef = useRef(false);

  const [title, setTitle] = useState('高二数学《导数与极值》单元测验学情诊断');
  const [datasetName, setDatasetName] = useState('高二导数单元测验_48人明细');
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState<DesensPreview | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [stageMsg, setStageMsg] = useState('');
  const [thinkingText, setThinkingText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [stopNote, setStopNote] = useState('');
  const streamAbortRef = useRef<AbortController | null>(null);

  const [reviewChecked, setReviewChecked] = useState(false);
  const [teacherNote, setTeacherNote] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [creatingRemediation, setCreatingRemediation] = useState(false);
  const [remediatingItemKey, setRemediatingItemKey] = useState<string | null>(null);
  const [archiveQuery, setArchiveQuery] = useState('');
  const [pendingSwitchReport, setPendingSwitchReport] = useState<AnalyticsReport | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const stageRef = useRef<HTMLDivElement | null>(null);
  useAutoDismiss(toastMsg, () => setToastMsg(''), 4200);
  useAutoDismiss(stopNote, () => setStopNote(''), 3600);

  useEffect(() => {
    stageRef.current?.scrollTo({ top: 0 });
  }, [activeReport?.id]);

  const [runningDiagLoop, setRunningDiagLoop] = useState(false);
  const [diagLoopStage, setDiagLoopStage] = useState('');
  const [diagLoopTraces, setDiagLoopTraces] = useState<AgentToolTrace[]>([]);
  const [diagLoopItems, setDiagLoopItems] = useState<AgentLinkedItem[]>([]);
  const diagAbortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      const dc = diagAbortRef.current;
      diagAbortRef.current = null;
      dc?.abort();
      const c = streamAbortRef.current;
      streamAbortRef.current = null;
      c?.abort();
    },
    []
  );

  const loadInitial = async () => {
    try {
      const [repRes, sampleRes] = await Promise.all([
        apiJson<{ reports: AnalyticsReport[] }>('/api/analytics/reports'),
        apiJson<{ dataset_name: string; csv_text: string }>('/api/analytics/sample-csv'),
      ]);
      setReports(repRes.reports);
      if (!activeReport && !externalReportId && !hasSelectedReportRef.current && repRes.reports.length > 0) {
        const first = repRes.reports[0];
        setActiveReport(first);
        setReviewChecked(first.teacher_reviewed);
        setTeacherNote(first.teacher_note || '');
      }
      setDatasetName(sampleRes.dataset_name);
      setCsvText(sampleRes.csv_text);
      const pv = await apiJson<DesensPreview>('/api/analytics/desensitize-preview', {
        method: 'POST',
        body: JSON.stringify({ csv_text: sampleRes.csv_text }),
      });
      setPreview(pv);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载学情分析数据失败');
    } finally {
      setLoadingReports(false);
    }
  };

  useEffect(() => {
    void loadInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!externalReportId) return;
    hasSelectedReportRef.current = true;
    apiJson<{ reports: AnalyticsReport[] }>('/api/analytics/reports')
      .then((res) => {
        const list = res.reports || [];
        setReports(list);
        const found = list.find((r) => r.id === externalReportId) || list[0];
        if (found) {
          const prevCtrl = streamAbortRef.current;
          streamAbortRef.current = null;
          prevCtrl?.abort();
          setIsStreaming(false);
          setStopNote('');
          const prevDiag = diagAbortRef.current;
          diagAbortRef.current = null;
          prevDiag?.abort();
          setRunningDiagLoop(false);
          setPendingSwitchReport(null);
          setActiveReport(found);
          setReviewChecked(found.teacher_reviewed);
          setTeacherNote(found.teacher_note || '');
          setDiagLoopStage('');
          setDiagLoopTraces([]);
          setDiagLoopItems([]);
          setSelectedBucket(null);
          setErrorMsg('');
          setToastMsg('');
          setMobilePane('stage');
          scrollStageToTop(stageRef.current);
        }
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : '加载指定学情档案失败');
      })
      .finally(() => {
        onConsumeExternalReport?.();
      });
  }, [externalReportId, onConsumeExternalReport]);

  const handleLoadSample = async () => {
    setErrorMsg('');
    try {
      const sampleRes = await apiJson<{ dataset_name: string; csv_text: string }>('/api/analytics/sample-csv');
      setDatasetName(sampleRes.dataset_name);
      setCsvText(sampleRes.csv_text);
      const pv = await apiJson<DesensPreview>('/api/analytics/desensitize-preview', {
        method: 'POST',
        body: JSON.stringify({ csv_text: sampleRes.csv_text }),
      });
      setPreview(pv);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '载入示范成绩单失败');
    }
  };

  const [parsingSheet, setParsingSheet] = useState(false);

  const fileToBase64 = async (f: File): Promise<string> => {
    const buf = await f.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const chunkSize = 8192;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const sub = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
      binary += String.fromCharCode(...sub);
    }
    return window.btoa(binary);
  };

  const ingestCsvFile = async (f: File) => {
    setErrorMsg('');
    if (/\.xls$/i.test(f.name)) {
      setErrorMsg('暂不支持旧版 .xls 格式，请在表格软件中另存为 .xlsx 电子表格后重新导入');
      return;
    }
    if (f.size > 8 * 1024 * 1024) {
      setErrorMsg('单个成绩表格请控制在 8MB 以内');
      return;
    }
    setParsingSheet(true);
    try {
      const content_b64 = await fileToBase64(f);
      const parsed = await apiJson<{ dataset_name: string; csv_text: string; row_count: number }>(
        '/api/analytics/parse-sheet',
        {
          method: 'POST',
          body: JSON.stringify({ filename: f.name, content_b64 }),
        }
      );
      const resolvedName = parsed.dataset_name || f.name;
      const resolvedCsv = parsed.csv_text;
      const importedRows = parsed.row_count;
      setDatasetName(resolvedName);
      setCsvText(resolvedCsv);
      const pv = await apiJson<DesensPreview>('/api/analytics/desensitize-preview', {
        method: 'POST',
        body: JSON.stringify({ csv_text: resolvedCsv }),
      });
      setPreview(pv);
      if (importedRows > 0) {
        setToastMsg(`已导入表格《${resolvedName}》（共 ${importedRows} 名学生记录），并自动完成匿名处理。`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '读取成绩表格并执行脱敏预览失败');
    } finally {
      setParsingSheet(false);
    }
  };

  const [draggingCsv, setDraggingCsv] = useState(false);
  const [mobilePane, setMobilePane] = useState<'stage' | 'input'>('stage');
  const [selectedBucket, setSelectedBucket] = useState<string | null>(null);
  const [itemSortMode, setItemSortMode] = useState<'order' | 'weak_first'>('order');

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    await ingestCsvFile(f);
  };

  useEffect(() => {
    const trimmed = csvText.trim();
    if (!trimmed) {
      setPreview(null);
      return;
    }
    const timer = window.setTimeout(() => {
      const normalized = trimmed.includes('\t') && !trimmed.split(/\r?\n/)[0]?.includes(',')
        ? trimmed.replace(/\t/g, ',')
        : csvText;
      apiJson<DesensPreview>('/api/analytics/desensitize-preview', {
        method: 'POST',
        body: JSON.stringify({ csv_text: normalized }),
      })
        .then((pv) => setPreview(pv))
        .catch(() => {});
    }, 320);
    return () => window.clearTimeout(timer);
  }, [csvText]);

  const handleAnalyze = async () => {
    if (!csvText.trim() || isStreaming) return;
    const prevCtrl = streamAbortRef.current;
    streamAbortRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    const normalizedCsv =
      csvText.includes('\t') && !csvText.split(/\r?\n/)[0]?.includes(',')
        ? csvText.replace(/\t/g, ',')
        : csvText;
    if (normalizedCsv !== csvText) setCsvText(normalizedCsv);
    setMobilePane('stage');
    scrollStageToTop(stageRef.current);
    setIsStreaming(true);
    setStageMsg('正在对姓名学号执行自动脱敏…');
    setThinkingText('');
    setErrorMsg('');
    setStopNote('');
    setToastMsg('');

    try {
      await postSseStream<{ report: AnalyticsReport; artifact: ArtifactItem }>(
        '/api/analytics/analyze',
        { title, dataset_name: datasetName, csv_text: normalizedCsv, teacher_note: teacherNote },
        {
          onStage: (_, msg) => {
            if (streamAbortRef.current === controller) setStageMsg(msg);
          },
          onThinking: (d) => {
            if (streamAbortRef.current === controller) setThinkingText((p) => p + d);
          },
          onResult: (data) => {
            if (streamAbortRef.current !== controller) return;
            hasSelectedReportRef.current = true;
            setPendingSwitchReport(null);
            setActiveReport(data.report);
            setReviewChecked(data.report.teacher_reviewed);
            setTeacherNote(data.report.teacher_note || '');
            setDiagLoopStage('');
            setDiagLoopTraces([]);
            setDiagLoopItems([]);
            setReports((prev) => [data.report, ...prev]);
            setToastMsg('成绩统计与诊断已完成，请核对后确认。');
            onArtifactsChanged();
          },
          onError: (msg) => {
            if (streamAbortRef.current === controller) setErrorMsg(msg);
          },
        },
        controller.signal
      );
    } catch (err) {
      if (streamAbortRef.current === controller) {
        if (isAbortError(err)) {
          setErrorMsg('');
          setStopNote('已停止本次成绩统计分析，原有诊断报告与表格数据保持不变。');
        } else {
          setErrorMsg(err instanceof Error ? err.message : '诊断失败');
        }
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const activeReportIdRef = useRef<string | null>(null);
  activeReportIdRef.current = activeReport?.id ?? null;

  const handleSaveReview = async (overrideChecked?: boolean): Promise<boolean> => {
    if (!activeReport || savingReview) return false;
    const reportSnapshot = activeReport;
    const prevChecked = Boolean(activeReport.teacher_reviewed);
    const nextChecked = typeof overrideChecked === 'boolean' ? overrideChecked : reviewChecked;
    const noteSnapshot = teacherNote;
    setSavingReview(true);
    setErrorMsg('');
    setToastMsg('');
    try {
      await apiJson(`/api/analytics/${reportSnapshot.id}/review`, {
        method: 'PUT',
        body: JSON.stringify({ teacher_reviewed: nextChecked, teacher_note: noteSnapshot }),
      });
      const updated = { ...reportSnapshot, teacher_reviewed: nextChecked, teacher_note: noteSnapshot };
      setActiveReport((prev) => (prev?.id === reportSnapshot.id ? updated : prev));
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (activeReportIdRef.current === reportSnapshot.id) {
        setToastMsg('教师复核签章已更新至分析报告。');
      }
      onArtifactsChanged();
      return true;
    } catch (err) {
      if (typeof overrideChecked === 'boolean' && activeReportIdRef.current === reportSnapshot.id) {
        setReviewChecked(prevChecked);
      }
      if (activeReportIdRef.current === reportSnapshot.id) {
        setErrorMsg(err instanceof Error ? err.message : '保存复核签章失败');
      }
      return false;
    } finally {
      setSavingReview(false);
    }
  };

  const handleRemediationQuiz = async () => {
    if (!activeReport || creatingRemediation) return;
    const weakTopics = activeReport.stats.item_metrics
      .filter((m) => m.mastery_pct < 75)
      .map((m) => m.item);
    const targetTopics =
      weakTopics.length > 0
        ? weakTopics
        : activeReport.stats.item_metrics.slice(0, 2).map((m) => m.item);

    setCreatingRemediation(true);
    setErrorMsg('');
    setToastMsg('');
    try {
      if (onCreateRemediationQuiz) {
        await onCreateRemediationQuiz(targetTopics);
        return;
      }
      await apiJson('/api/agent/memory/remediation-quiz', {
        method: 'POST',
        body: JSON.stringify({ topics: targetTopics, count: 4 }),
      });
      setToastMsg('已根据薄弱知识点生成靶向巩固卷，可在组卷工作台查看与作答。');
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成靶向巩固卷失败');
    } finally {
      setCreatingRemediation(false);
    }
  };

  const handleRunDiagnosticLoop = async () => {
    if (!activeReport || runningDiagLoop) return;
    const weakTopics = activeReport.stats.item_metrics
      .filter((m) => m.mastery_pct < 75)
      .map((m) => m.item);
    const targetTopics =
      weakTopics.length > 0
        ? weakTopics
        : activeReport.stats.item_metrics.slice(0, 2).map((m) => m.item);

    const prevDiag = diagAbortRef.current;
    diagAbortRef.current = null;
    prevDiag?.abort();
    const controller = new AbortController();
    diagAbortRef.current = controller;
    setRunningDiagLoop(true);
    setDiagLoopStage('正在整理针对性讲评与巩固资料…');
    setDiagLoopTraces([]);
    setDiagLoopItems([]);
    setErrorMsg('');
    setToastMsg('');

    try {
      const inferred = inferReportSubjectAndGrade(activeReport.title, activeReport.dataset_name || datasetName);
      await postEventStream(
        '/api/agent/diagnostic-loop',
        {
          source_type: 'analytics',
          title: activeReport.title,
          subject: inferred.subject,
          grade_level: inferred.gradeLevel,
          weak_topics: targetTopics,
          summary_context: activeReport.ai_narrative.overall_diagnosis,
          daily_minutes: 35,
        },
        (evt, data) => {
          if (diagAbortRef.current !== controller) return;
          if (evt === 'stage') {
            setDiagLoopStage(String(data.message || ''));
          } else if (evt === 'plan') {
            if (data.summary) setDiagLoopStage(String(data.summary));
          } else if (evt === 'step_start') {
            setDiagLoopStage(`正在生成：${String(data.label || data.step_label || '')}`);
          } else if (evt === 'step_done') {
            setDiagLoopTraces((prev) => [...prev, data as unknown as AgentToolTrace]);
          } else if (evt === 'result') {
            if (Array.isArray(data.tool_traces) && data.tool_traces.length > 0) {
              setDiagLoopTraces(data.tool_traces as AgentToolTrace[]);
            }
            if (Array.isArray(data.linked_items)) {
              setDiagLoopItems(data.linked_items as AgentLinkedItem[]);
            }
            setDiagLoopStage(String(data.summary || '✓ 已完成巩固卷、讲评课件与7日计划全闭环生成'));
            onArtifactsChanged();
          } else if (evt === 'error') {
            setErrorMsg(String(data.message || '考后巩固包生成遇到异常'));
          }
        },
        controller.signal
      );
    } catch (err) {
      if (diagAbortRef.current === controller) {
        if ((err as { name?: string })?.name === 'AbortError') {
          setDiagLoopStage('已停止生成');
        } else {
          setErrorMsg(err instanceof Error ? err.message : '考后巩固包生成失败');
        }
      }
    } finally {
      if (diagAbortRef.current === controller) {
        diagAbortRef.current = null;
        setRunningDiagLoop(false);
      }
    }
  };

  const maxBucketCount = activeReport
    ? Math.max(1, ...activeReport.stats.distribution.map((d) => d.count))
    : 1;
  const totalStudents = activeReport?.stats.student_count || 1;
  const isReviewDirty = Boolean(
    activeReport &&
      (reviewChecked !== activeReport.teacher_reviewed || teacherNote !== (activeReport.teacher_note || ''))
  );

  const { value: animMean } = useAnimatedNumber(activeReport?.stats.summary.mean ?? 0, 380);
  const { value: animMedian } = useAnimatedNumber(activeReport?.stats.summary.median ?? 0, 380);
  const { value: animStd } = useAnimatedNumber(activeReport?.stats.summary.std ?? 0, 380);
  const { value: animPassRate } = useAnimatedNumber(activeReport?.stats.summary.pass_rate ?? 0, 380);
  const { value: animExcRate } = useAnimatedNumber(activeReport?.stats.summary.excellent_rate ?? 0, 380);

  const applySwitchReport = (rep: AnalyticsReport) => {
    const prevCtrl = streamAbortRef.current;
    streamAbortRef.current = null;
    prevCtrl?.abort();
    setIsStreaming(false);
    setStopNote('');
    hasSelectedReportRef.current = true;
    const prevDiag = diagAbortRef.current;
    diagAbortRef.current = null;
    prevDiag?.abort();
    setRunningDiagLoop(false);
    setPendingSwitchReport(null);
    setSelectedBucket(null);
    setActiveReport(rep);
    setReviewChecked(rep.teacher_reviewed);
    setTeacherNote(rep.teacher_note || '');
    setDiagLoopStage('');
    setDiagLoopTraces([]);
    setDiagLoopItems([]);
    setErrorMsg('');
    setToastMsg('');
    setMobilePane('stage');
    scrollStageToTop(stageRef.current);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeReport && isReviewDirty && !savingReview) {
          e.preventDefault();
          void handleSaveReview();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReport, isReviewDirty, savingReview, reviewChecked, teacherNote]);

  return (
    <>
      <div className="mobile-tutor-toggle no-print" data-testid="analytics-mobile-pane-toggle">
        <div
          className="hk-segmented"
          role="tablist"
          aria-label="成绩报告与数据导入切换"
          style={{ width: '100%', '--seg-count': 2, '--seg-index': mobilePane === 'stage' ? 0 : 1 } as React.CSSProperties}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = mobilePane === 'stage' ? 'input' : 'stage';
            setMobilePane(next);
            const container = e.currentTarget;
            window.requestAnimationFrame(() => {
              container.querySelector<HTMLButtonElement>(`[data-analytics-pane="${next}"]`)?.focus();
            });
          }}
        >
          <button
            type="button"
            role="tab"
            data-analytics-pane="stage"
            aria-selected={mobilePane === 'stage'}
            tabIndex={mobilePane === 'stage' ? 0 : -1}
            className={`hk-segmented-btn ${mobilePane === 'stage' ? 'active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => setMobilePane('stage')}
          >
            成绩诊断报告{isReviewDirty ? ' ●' : ''}
          </button>
          <button
            type="button"
            role="tab"
            data-analytics-pane="input"
            aria-selected={mobilePane === 'input'}
            tabIndex={mobilePane === 'input' ? 0 : -1}
            className={`hk-segmented-btn tabular-nums ${mobilePane === 'input' ? 'active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => setMobilePane('input')}
          >
            {`数据导入与档案 (${reports.length})`}
          </button>
        </div>
      </div>

      <div className="desk-split">
      {/* Left Intent Column */}
      <div className={`pane-intent ${mobilePane === 'input' ? '' : 'mobile-hidden-pane'}`}>
        <div className="pane-intent-scroll">
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 className="serif-heading" style={{ margin: 0, fontSize: 16.5 }}>成绩数据导入</h2>
              <span className="stamp-badge stamp-verified">
                <IconShieldLock size={12} /> 自动脱敏
              </span>
            </div>
            <div className="preset-strip">
              <button type="button" className="preset-chip" onClick={handleLoadSample}>
                载入 48 人示范成绩单
              </button>
              <label
                className="preset-chip"
                style={{ cursor: parsingSheet ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                data-testid="analytics-sheet-dropzone"
              >
                <IconUploadCloud size={12} /> {parsingSheet ? '正在解析表格…' : '上传成绩表格 (.xlsx)'}
                <input
                  type="file"
                  hidden
                  disabled={parsingSheet}
                  accept=".xlsx,.csv,.tsv,.txt"
                  onClick={(e) => {
                    (e.currentTarget as HTMLInputElement).value = '';
                  }}
                  onChange={handleCsvUpload}
                  data-testid="analytics-sheet-file-input"
                />
              </label>
            </div>
          </div>

          <div className="pane-section-div">
            <label className="field-label">报告标题</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div
            onDragOver={(e) => {
              if (!e.dataTransfer?.types?.includes('Files')) return;
              e.preventDefault();
              if (!draggingCsv) setDraggingCsv(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDraggingCsv(false);
              }
            }}
            onDrop={(e) => {
              if (!e.dataTransfer?.files?.length) return;
              e.preventDefault();
              setDraggingCsv(false);
              const f = e.dataTransfer.files[0];
              if (f) void ingestCsvFile(f);
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5, gap: 8 }}>
              <label className="field-label" style={{ margin: 0 }}>成绩明细（可粘贴或拖入表格，自动隐去姓名学号）</label>
              {csvText.trim() && !isStreaming && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ height: 22, padding: '0 8px', fontSize: 11.5 }}
                  onClick={() => {
                    setCsvText('');
                    setDatasetName('');
                    setPreview(null);
                  }}
                  data-testid="btn-clear-csv"
                >
                  清空
                </button>
              )}
            </div>
            <textarea
              className="textarea mono-num"
              wrap="off"
              rows={5}
              style={{
                fontSize: 11.5,
                whiteSpace: 'pre',
                overflowX: 'auto',
                ...(draggingCsv
                  ? { borderColor: 'var(--accent)', borderStyle: 'dashed', boxShadow: '0 0 0 3px var(--accent-soft)' }
                  : null),
              }}
              placeholder={
                draggingCsv
                  ? '松开鼠标即可导入电子表格并自动执行匿名处理…'
                  : '可直接从表格软件复制粘贴，或拖入 .xlsx 电子表格文件（系统会自动隐去姓名、学号与手机号）…'
              }
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleAnalyze();
                }
              }}
            />
          </div>

          {preview && (
            <div className="callout-verified hk-stage-swap" style={{ fontSize: 12 }}>
              <div className="tabular-nums" style={{ fontWeight: 700, color: 'var(--success)', marginBottom: 6 }}>
                已自动隐去 {preview.redacted_fields_count} 项个人身份信息（共 {preview.student_count} 人）
              </div>
              {preview.sample_before.length > 0 && preview.sample_after.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11 }} data-testid="analytics-desens-compare">
                  <div style={{ background: 'var(--bg-paper)', padding: '7px 9px', borderRadius: 6, border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div style={{ fontWeight: 700, color: 'var(--seal)', marginBottom: 2 }}>原始表格（仅本机识别）</div>
                    {Object.entries(preview.sample_before[0]).slice(0, 3).map(([k, v]) => (
                      <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ color: 'var(--ink-muted)', flexShrink: 0 }}>{k}</span>
                        <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div style={{ background: 'var(--bg-paper)', padding: '7px 9px', borderRadius: 6, border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div style={{ fontWeight: 700, color: 'var(--success)', marginBottom: 2 }}>匿名处理后（用于统计）</div>
                    {Object.entries(preview.sample_after[0]).slice(0, 3).map(([k, v]) => (
                      <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ color: 'var(--ink-muted)', flexShrink: 0 }}>{k}</span>
                        <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="pane-section-div">
            <div className="tabular-nums" style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8, color: 'var(--ink-muted)' }}>
              历史学情档案 ({reports.length})
            </div>
            {pendingSwitchReport && (
              <div className="callout-warn hk-stage-swap" style={{ marginBottom: 8, fontSize: 12, padding: '8px 10px' }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>当前报告有未保存复核批注，如何处理？</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={savingReview}
                    onClick={async () => {
                      const target = pendingSwitchReport;
                      const ok = await handleSaveReview();
                      if (ok && target) applySwitchReport(target);
                    }}
                  >
                    保存并切换
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => applySwitchReport(pendingSwitchReport)}
                  >
                    放弃批注
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setPendingSwitchReport(null)}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
            {reports.length >= 5 && (
              <div className="hk-input-clear-wrap" style={{ marginBottom: 6 }}>
                <input
                  className="input"
                  style={{ height: 30, fontSize: 12, paddingLeft: 10, paddingRight: 26, borderRadius: 8 }}
                  placeholder="筛选历史学情报告…"
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && archiveQuery && !e.nativeEvent.isComposing) {
                      e.stopPropagation();
                      setArchiveQuery('');
                    }
                  }}
                  data-testid="analytics-archive-filter"
                />
                {archiveQuery && (
                  <button
                    type="button"
                    className="hk-input-clear-btn"
                    aria-label="清空报告筛选"
                    onClick={() => setArchiveQuery('')}
                  >
                    ×
                  </button>
                )}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {(() => {
                const filteredReports = reports.filter(
                  (rep) => !archiveQuery.trim() || `${rep.title} ${rep.dataset_name || ''}`.toLowerCase().includes(archiveQuery.trim().toLowerCase())
                );
                if (archiveQuery.trim() && filteredReports.length === 0) {
                  return (
                    <div style={{ padding: '8px 4px', fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>
                      未匹配到相关归档记录
                    </div>
                  );
                }
                return filteredReports.map((rep) => (
                <button
                  key={rep.id}
                  type="button"
                  className={`spine-item ${activeReport?.id === rep.id ? 'active' : ''}`}
                  style={{ padding: '7px 10px' }}
                  onClick={() => {
                    if (activeReport?.id === rep.id) return;
                    if (isReviewDirty) {
                      setPendingSwitchReport(rep);
                      return;
                    }
                    applySwitchReport(rep);
                  }}
                >
                  <span className="spine-item-text" style={{ fontSize: 12.5 }}>{rep.title}</span>
                  <span className="spine-count">{rep.stats.student_count} 人</span>
                </button>
              ));
              })()}
            </div>
          </div>
        </div>

        <div className="pane-sticky-cta">
          {isStreaming ? (
            <button
              type="button"
              className="btn btn-danger-soft"
              style={{ width: '100%', padding: '9px 14px' }}
              onClick={() => streamAbortRef.current?.abort()}
              data-testid="btn-stop-analytics"
            >
              <IconStopSquare size={12} /> 停止统计
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '9px 14px' }}
              onClick={handleAnalyze}
              disabled={!csvText.trim()}
              data-testid="btn-analyze-scores"
            >
              <IconAnalyticsRadar size={15} /> 开始统计分析
            </button>
          )}
        </div>
      </div>

      {/* Right Stage: Diagnostic Dossier */}
      <div ref={stageRef} className={`pane-stage ${mobilePane === 'stage' ? '' : 'mobile-hidden-pane'}`}>
        <div className="stage-inner" style={{ maxWidth: 960 }}>
          <AgentStreamTrace
            isStreaming={isStreaming}
            stageMessage={stageMsg}
            thinkingText={thinkingText}
            errorMessage={errorMsg}
            onStop={() => streamAbortRef.current?.abort()}
            stopNote={stopNote}
          />

          {!activeReport && loadingReports && (
            <div className="paper-folio" style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 360 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>正在调取脱敏学情诊断档案…</div>
              <div style={{ height: 24, width: '58%', background: 'var(--bg-subtle)', borderRadius: 4 }} />
              <div style={{ height: 140, width: '100%', background: 'var(--bg-subtle)', borderRadius: 4 }} />
            </div>
          )}

          {!activeReport && !loadingReports && !isStreaming && (
            <div className="paper-folio hk-stage-swap" style={{ textAlign: 'center', padding: '56px 24px' }} data-testid="analytics-empty-state">
              <div className="serif-heading" style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 8 }}>
                当前暂无学情诊断档案
              </div>
              <div style={{ fontSize: 13.5, color: 'var(--ink-muted)', maxWidth: 440, margin: '0 auto 18px', lineHeight: 1.65 }}>
                在左侧导入班级成绩表或载入示范数据集，即可自动完成脱敏统计、得分分布画像与分层讲评建议。
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setMobilePane('input');
                  window.requestAnimationFrame(() => {
                    document.querySelector<HTMLElement>('.pane-intent input, .pane-intent textarea')?.focus();
                  });
                }}
              >
                导入成绩开始诊断
              </button>
            </div>
          )}

          {activeReport && (
            <div
              key={activeReport.id}
              className="paper-folio hk-stage-swap"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
                opacity: isStreaming ? 0.62 : 1,
                transition: 'opacity 180ms var(--ease-out-expo)',
              }}
            >
              {/* Executive Report Header + Structured Teaching-Loop Dock */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 16, borderBottom: '1px solid var(--border-hairline)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className="stamp-badge stamp-accent mono-num">样本 {activeReport.stats.student_count} 人</span>
                      <span className="stamp-badge stamp-neutral">
                        <IconShieldLock size={12} /> 隐私脱敏
                      </span>
                      {activeReport.teacher_reviewed ? (
                        <span className="stamp-badge stamp-verified"><IconTeacherSign size={12} /> 教师已确认</span>
                      ) : (
                        <span className="stamp-badge stamp-warn"><IconAlertWarn size={12} /> 待教师核对</span>
                      )}
                    </div>
                    <h2 className="serif-heading" style={{ margin: '10px 0 0', fontSize: 22, fontWeight: 700, letterSpacing: '-0.01em' }}>
                      <MathText inline text={activeReport.title} />
                    </h2>
                  </div>

                  <div className="no-print" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <CopyActionBtn
                      label="复制摘要"
                      className="btn btn-surface btn-sm"
                      getText={() => formatAnalyticsForPpt(activeReport)}
                    />
                    {activeReport.artifact_id && (
                      <a
                        href={resolveApiUrl(`/api/artifacts/${activeReport.artifact_id}/download?format=pdf`)}
                        download
                        onClick={async (e) => {
                          const url = `/api/artifacts/${activeReport.artifact_id}/download?format=pdf`;
                          const fname = `${activeReport.title || '成绩分析报告'}.pdf`;
                          if (savingReview) {
                            e.preventDefault();
                            return;
                          }
                          if (isStaticDemoMode() || !activeReport.artifact_id) {
                            e.preventDefault();
                            triggerPdfBlobDownload(buildAnalyticsPdfBlob(activeReport), fname);
                            setToastMsg('已导出学情脱敏诊断报告 PDF。');
                            return;
                          }
                          if (isReviewDirty) {
                            e.preventDefault();
                            const ok = await handleSaveReview();
                            if (!ok) return;
                            await triggerArtifactDownload(url, fname);
                            return;
                          }
                          handleSafeDownload(e, url, fname);
                        }}
                        className="btn btn-surface btn-sm"
                        style={{ textDecoration: 'none' }}
                        data-testid="btn-download-analytics-pdf"
                      >
                        <IconDownloadBox size={13} color="var(--accent)" />
                        <span>导出报告 PDF</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Clean 1-Row Teaching Follow-up Dock (Single Primary CTA on trailing edge) */}
                <div
                  className="no-print"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 14,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>诊后讲评流转：</span>
                    {onExportAnalyticsToLesson && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={savingReview}
                        onClick={async () => {
                          if (isReviewDirty) {
                            if (savingReview) return;
                            const ok = await handleSaveReview();
                            if (!ok) return;
                          }
                          const inferred = inferReportSubjectAndGrade(
                            activeReport.title,
                            activeReport.dataset_name || datasetName
                          );
                          onExportAnalyticsToLesson(
                            `${activeReport.title}·讲评教案`,
                            inferred.subject,
                            inferred.gradeLevel,
                            formatAnalyticsForPpt(activeReport),
                            inferred.domain,
                            inferred.branch
                          );
                        }}
                        data-testid="btn-analytics-to-lesson"
                      >
                        <IconLessonDoc size={13} color="var(--accent)" />
                        <span>生成讲评教案</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={savingReview}
                      onClick={async () => {
                        if (isReviewDirty) {
                          if (savingReview) return;
                          const ok = await handleSaveReview();
                          if (!ok) return;
                        }
                        const inferred = inferReportSubjectAndGrade(
                          activeReport.title,
                          activeReport.dataset_name || datasetName
                        );
                        onExportAnalyticsToPpt(
                          `${activeReport.title}·讲评课件`,
                          inferred.subject,
                          inferred.gradeLevel,
                          formatAnalyticsForPpt(activeReport),
                          inferred.domain,
                          inferred.branch
                        );
                      }}
                    >
                      <IconSlideDeck size={13} color="var(--accent)" />
                      <span>生成讲评课件</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={creatingRemediation}
                      onClick={handleRemediationQuiz}
                      data-testid="btn-analytics-remediation-quiz"
                    >
                      <IconExamPaper size={13} color="var(--accent)" />
                      <span>{creatingRemediation ? '组卷中…' : '生成靶向巩固卷'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ height: 32, padding: '0 15px' }}
                    disabled={runningDiagLoop}
                    onClick={handleRunDiagnosticLoop}
                    data-testid="btn-analytics-agent-loop"
                  >
                    <IconSparkPulse size={14} />
                    <span>
                      {runningDiagLoop
                        ? '正在生成讲评与巩固包…'
                        : '一键生成讲评与巩固套包'}
                    </span>
                  </button>
                </div>
              </div>

              {toastMsg && (
                <div className="callout-verified hk-stage-swap" style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IconVerifyCheck size={15} color="var(--success)" /> {toastMsg}
                </div>
              )}

              {(runningDiagLoop || diagLoopTraces.length > 0 || diagLoopItems.length > 0 || Boolean(diagLoopStage)) && (
                <div className="hk-diag-loop-panel hk-stage-swap" data-testid="analytics-diag-loop-panel">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary)' }}>
                      {cleanUserFacingText(diagLoopStage || '正在生成讲评与巩固资料…')}
                    </div>
                    {runningDiagLoop && (
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        onClick={() => diagAbortRef.current?.abort()}
                      >
                        <IconStopSquare size={12} />
                        <span>停止</span>
                      </button>
                    )}
                  </div>

                  {diagLoopTraces.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {diagLoopTraces.map((tr, tIdx) => (
                        <span
                          key={`${tr.index ?? tIdx}-${tr.tool}`}
                          className={`badge ${tr.ok ? 'badge-verified' : 'badge-warn'}`}
                          title={cleanUserFacingText(tr.summary || tr.label)}
                        >
                          <span>{tr.ok ? '✓' : '!'}</span>
                          <span>{cleanUserFacingText(tr.label)}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {diagLoopItems.length > 0 && (
                    <div className="hk-diag-loop-grid">
                      {diagLoopItems.map((item) => (
                        <div key={`${item.kind}-${item.id}`} className="hk-diag-loop-card">
                          <div>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)' }}>{item.subtitle}</div>
                            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)', marginTop: 2 }}>
                              {item.title}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => onOpenLinkedItem?.(item, item.kind === 'exam' ? 'take' : 'view')}
                            >
                              {getDiagActionLabel(item.kind)}
                            </button>
                            {item.download_url && (() => {
                              const usePdf = item.kind !== 'mindmap' && !/\.(ics|mp3|drawio)$/i.test(item.download_url);
                              const dlUrl = usePdf
                                ? `${item.download_url}${item.download_url.includes('?') ? '&' : '?'}format=pdf`
                                : item.download_url;
                              const dlName = usePdf ? `${item.title}.pdf` : item.title;
                              return (
                                <a
                                  href={resolveApiUrl(dlUrl)}
                                  download={dlName}
                                  onClick={(e) => handleSafeDownload(e, dlUrl, dlName)}
                                  className="btn btn-surface btn-sm"
                                  style={{ textDecoration: 'none' }}
                                >
                                  {usePdf ? '下载 PDF' : '下载'}
                                </a>
                              );
                            })()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 5 Psychometric KPI Tiles */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))', gap: 10 }}>
                {[
                  { label: '班级平均分', val: animMean, sub: '整体得分中枢', color: 'var(--accent)', bar: 'var(--accent)' },
                  { label: '得分中位数', val: animMedian, sub: '中位样本水平', color: 'var(--ink-primary)', bar: '#64748b' },
                  { label: '离散标准差', val: animStd, sub: '班内分化程度', color: 'var(--ink-secondary)', bar: '#94a3b8' },
                  { label: '总体及格率', val: `${animPassRate}%`, sub: '达标样本占比', color: 'var(--success)', bar: 'var(--success)' },
                  { label: '高分优秀率', val: `${animExcRate}%`, sub: '拔尖样本占比', color: 'var(--accent)', bar: '#6366f1' },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    style={{
                      position: 'relative',
                      overflow: 'hidden',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 14,
                      padding: '14px 16px 12px',
                      boxShadow: 'var(--shadow-paper)',
                    }}
                  >
                    <div style={{ position: 'absolute', inset: '0 0 auto 0', height: 3, background: kpi.bar, opacity: 0.78 }} />
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>{kpi.label}</div>
                    <div className="mono-num tabular-nums" style={{ fontSize: 25, fontWeight: 800, color: kpi.color, marginTop: 4, letterSpacing: '-0.02em' }}>
                      {kpi.val}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--ink-faint)', marginTop: 2 }}>{kpi.sub}</div>
                  </div>
                ))}
              </div>

              {/* Distribution + Item Mastery Charts */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                <div
                  style={{
                    padding: '16px 18px',
                    border: '1px solid var(--border-hairline)',
                    borderRadius: 16,
                    background: 'var(--bg-elevated)',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 14 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink-primary)' }}>分数段人数分布</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>点击任意分段柱形可生成对应分层巩固卷</div>
                    </div>
                    <span className="mono-num" style={{ fontSize: 11.5, color: 'var(--ink-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                      单位：人 / 占比
                    </span>
                  </div>

                  <div
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'flex-end',
                      gap: 10,
                      height: 184,
                      padding: '12px 4px 0',
                      borderBottom: '1px solid var(--border-strong)',
                    }}
                  >
                    {/* Subtle horizontal guide lines */}
                    {[0.28, 0.56, 0.84].map((gl) => (
                      <div
                        key={gl}
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          bottom: `${Math.round(gl * 140) + 26}px`,
                          borderTop: '1px dashed var(--border-hairline)',
                          pointerEvents: 'none',
                        }}
                      />
                    ))}

                    {activeReport.stats.distribution.map((d) => {
                      const ratio = Math.max(0.1, Math.min(1, d.count / Math.max(1, maxBucketCount)));
                      const pctShare = Math.round((d.count / totalStudents) * 100);
                      const isSelected = selectedBucket === d.bucket;
                      const barHeightPx = Math.round(ratio * 108);
                      const barFill =
                        d.bucket === '<60'
                          ? 'linear-gradient(180deg, #dc2626 0%, #b43b2a 100%)'
                          : d.bucket === '60-69'
                            ? 'linear-gradient(180deg, #d97706 0%, #9a5b13 100%)'
                            : 'linear-gradient(180deg, #4b649e 0%, #344773 100%)';
                      return (
                        <button
                          key={d.bucket}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedBucket((cur) => (cur === d.bucket ? null : d.bucket))}
                          data-testid={`analytics-bar-${d.bucket}`}
                          style={{
                            position: 'relative',
                            zIndex: 1,
                            flex: 1,
                            height: '100%',
                            border: 'none',
                            background: isSelected ? 'var(--accent-soft)' : 'transparent',
                            borderRadius: '10px 10px 0 0',
                            padding: '6px 4px 6px',
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'flex-end',
                            alignItems: 'center',
                            gap: 5,
                            transition: 'background-color 160ms var(--ease-out-expo)',
                          }}
                        >
                          {/* Stacked non-colliding label anchored directly above each bar cap */}
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.18 }}>
                            <span className="mono-num tabular-nums" style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink-primary)' }}>
                              {d.count}人
                            </span>
                            <span className="mono-num tabular-nums" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                              {pctShare}%
                            </span>
                          </div>
                          <div
                            style={{
                              width: '68%',
                              maxWidth: 44,
                              height: barHeightPx,
                              background: barFill,
                              borderRadius: '7px 7px 2px 2px',
                              boxShadow: isSelected
                                ? '0 0 0 2px var(--accent), 0 4px 12px rgba(59, 79, 125, 0.24)'
                                : 'inset 0 1px 0 rgba(255,255,255,0.28)',
                              transition: 'height 340ms var(--ease-out-expo), box-shadow 180ms ease',
                            }}
                          />
                          <span
                            className="mono-num"
                            style={{
                              fontSize: 11.5,
                              fontWeight: isSelected ? 800 : 600,
                              color: isSelected ? 'var(--accent)' : 'var(--ink-secondary)',
                              marginTop: 2,
                            }}
                          >
                            {d.bucket}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className={`hk-accordion-wrap ${selectedBucket ? 'open' : ''}`}>
                    <div className="hk-accordion-inner">
                      {selectedBucket && (() => {
                        const bucketObj = activeReport.stats.distribution.find((b) => b.bucket === selectedBucket);
                        const isFoundation = selectedBucket === '<60' || selectedBucket === '60-69';
                        const sortedWeak = [...activeReport.stats.item_metrics].sort((a, b) => a.mastery_pct - b.mastery_pct);
                        const sortedStretch = [...activeReport.stats.item_metrics].sort((a, b) => b.discrimination - a.discrimination);
                        const targetTopics = (isFoundation ? sortedWeak : sortedStretch).slice(0, 2).map((x) => x.item);
                        return (
                          <div
                            style={{
                              marginTop: 10,
                              padding: '9px 11px',
                              borderRadius: 8,
                              background: 'var(--bg-subtle)',
                              border: '1px solid var(--border-hairline)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: 8,
                              fontSize: 12,
                            }}
                            data-testid="analytics-bucket-action-bar"
                          >
                            <span>
                              <strong>{selectedBucket} 分段（{bucketObj?.count ?? 0} 人）：</strong>
                              {isFoundation ? '建议优先补齐高频失分基础考点' : '建议针对高区分度压轴题开展变式拔高'}
                            </span>
                            {onCreateRemediationQuiz && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={creatingRemediation || remediatingItemKey !== null}
                                onClick={async () => {
                                  setRemediatingItemKey(`bucket:${selectedBucket}`);
                                  setErrorMsg('');
                                  try {
                                    await onCreateRemediationQuiz(targetTopics);
                                  } catch (err) {
                                    setErrorMsg(err instanceof Error ? err.message : '生成分层训练卷失败');
                                  } finally {
                                    setRemediatingItemKey(null);
                                  }
                                }}
                                data-testid="btn-bucket-tiered-quiz"
                              >
                                {remediatingItemKey === `bucket:${selectedBucket}`
                                  ? '组卷中…'
                                  : isFoundation
                                  ? '生成基础保底卷 →'
                                  : '生成拔高拓展卷 →'}
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    padding: '16px 18px',
                    border: '1px solid var(--border-hairline)',
                    borderRadius: 16,
                    background: 'var(--bg-elevated)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink-primary)' }}>各题知识点掌握率</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>掌握率低于 75% 的薄弱题支持一键生成专项练习</div>
                    </div>
                    <button
                      type="button"
                      className="hk-chip-btn"
                      style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                      onClick={() => setItemSortMode((m) => (m === 'order' ? 'weak_first' : 'order'))}
                      data-testid="btn-analytics-sort-items"
                    >
                      {itemSortMode === 'weak_first' ? '薄弱优先 ↑' : '按题号排序'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                    {(itemSortMode === 'weak_first'
                      ? [...activeReport.stats.item_metrics].sort((a, b) => a.mastery_pct - b.mastery_pct)
                      : activeReport.stats.item_metrics
                    ).map((m, mIdx) => {
                      const rawLabel = String(m.item || '');
                      const matchQ = rawLabel.match(/^(Q\d+)[_·\s]+(.+?)(?:[（(](\d+分)[)）])?$/i);
                      const qBadge = matchQ ? matchQ[1].toUpperCase() : null;
                      const cleanTopic = matchQ
                        ? matchQ[2].replace(/_/g, ' ')
                        : rawLabel.replace(/_/g, ' ');
                      const scoreBadge = matchQ?.[3] || null;
                      return (
                        <div key={m.item} style={{ fontSize: 12.5 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 5, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              {qBadge && (
                                <span
                                  className="mono-num"
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 700,
                                    padding: '1px 6px',
                                    borderRadius: 5,
                                    background: 'var(--bg-muted)',
                                    color: 'var(--ink-secondary)',
                                    flexShrink: 0,
                                  }}
                                >
                                  {qBadge}
                                </span>
                              )}
                              <span style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>
                                <MathText inline text={cleanTopic} />
                              </span>
                              {scoreBadge && (
                                <span className="mono-num" style={{ fontSize: 11, color: 'var(--ink-faint)', flexShrink: 0 }}>
                                  {scoreBadge}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                              <span
                                className="mono-num tabular-nums"
                                style={{
                                  fontWeight: 700,
                                  whiteSpace: 'nowrap',
                                  color: m.mastery_pct < 70 ? 'var(--seal)' : m.mastery_pct < 80 ? 'var(--warn)' : 'var(--success)',
                                }}
                              >
                                {m.mastery_pct}%
                              </span>
                              <span
                                className="mono-num tabular-nums"
                                style={{
                                  fontSize: 11,
                                  color: 'var(--ink-muted)',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                D={Number(m.discrimination).toFixed(2)}
                              </span>
                              {m.mastery_pct < 75 && onCreateRemediationQuiz && (
                                <button
                                  type="button"
                                  className="btn btn-surface btn-sm"
                                  style={{ height: 24, padding: '0 8px', fontSize: 11, color: 'var(--accent)' }}
                                  disabled={remediatingItemKey !== null || creatingRemediation}
                                  onClick={async () => {
                                    if (remediatingItemKey !== null || creatingRemediation) return;
                                    setRemediatingItemKey(m.item);
                                    setErrorMsg('');
                                    try {
                                      await onCreateRemediationQuiz([m.item]);
                                    } catch (err) {
                                      setErrorMsg(err instanceof Error ? err.message : '生成单点专项练习失败');
                                    } finally {
                                      setRemediatingItemKey(null);
                                    }
                                  }}
                                  data-testid={`btn-item-remediation-${mIdx}`}
                                >
                                  {remediatingItemKey === m.item ? '组卷中…' : '专项练习 →'}
                                </button>
                              )}
                            </div>
                          </div>
                          <div style={{ height: 7, background: 'var(--bg-muted)', borderRadius: 999, overflow: 'hidden' }}>
                            <div
                              style={{
                                width: '100%',
                                height: '100%',
                                background: m.mastery_pct < 70 ? 'var(--danger)' : m.mastery_pct < 82 ? 'var(--warn)' : 'var(--success)',
                                borderRadius: 999,
                                transform: `scaleX(${Math.max(0, Math.min(1, m.mastery_pct / 100))})`,
                                transformOrigin: 'left',
                                transition: 'transform 320ms var(--ease-out-expo)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* AI Attribution & Cohorts */}
              <div style={{ padding: '14px 16px', background: 'var(--bg-subtle)', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5, lineHeight: 1.68 }}>
                <div>
                  <strong>整体学情判断：</strong>
                  <MathText inline text={activeReport.ai_narrative.overall_diagnosis} />
                </div>
                <div>
                  <strong>薄弱环节归因：</strong>
                  <MathText inline text={activeReport.ai_narrative.weakness_attribution} />
                </div>
                <div>
                  <strong>分层靶向干预建议：</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                    {(activeReport.ai_narrative.teaching_interventions || []).map((t, i) => (
                      <li key={i}><MathText inline text={t} /></li>
                    ))}
                  </ul>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 4 }}>
                  <strong style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    重点跟进脱敏代号（{activeReport.stats.cohorts.attention_count} 人）：
                  </strong>
                  {(activeReport.stats.cohorts.attention_aliases || []).map((al) => (
                    <span key={al} className="stamp-badge stamp-seal mono-num">{al}</span>
                  ))}
                  {(activeReport.stats.cohorts.attention_aliases || []).length > 0 && (
                    <CopyActionBtn
                      text={(activeReport.stats.cohorts.attention_aliases || []).join('、')}
                      label="复制名单"
                      compact
                    />
                  )}
                </div>
              </div>

              {/* Teacher Sign-off Bar */}
              <div style={{ padding: '12px 14px', border: '1px solid var(--border-strong)', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={reviewChecked}
                      disabled={savingReview}
                      onChange={(e) => {
                        const nextChecked = e.target.checked;
                        setReviewChecked(nextChecked);
                        void handleSaveReview(nextChecked);
                      }}
                      data-testid="checkbox-teacher-review"
                    />
                    我已核对统计指标与脱敏代号，确认归因结论符合教学实际
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isReviewDirty && <span className="hk-dirty-pill">● 未保存批注</span>}
                    {isReviewDirty && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm hk-stage-swap"
                        disabled={savingReview}
                        onClick={() => {
                          setReviewChecked(Boolean(activeReport.teacher_reviewed));
                          setTeacherNote(activeReport.teacher_note || '');
                        }}
                        data-testid="btn-revert-analytics-review"
                      >
                        还原
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn btn-sm ${isReviewDirty ? 'btn-primary' : 'btn-surface'}`}
                      onClick={() => void handleSaveReview()}
                      disabled={savingReview}
                      title="快捷键 Ctrl+S"
                      data-testid="btn-save-analytics-review"
                    >
                      {savingReview ? '保存中…' : isReviewDirty ? '保存复核签章' : '✓ 签章已同步'}
                    </button>
                  </div>
                </div>
                <input
                  className="input"
                  placeholder="输入教师附加复核批注（同步写入分析报告，回车保存）…"
                  value={teacherNote}
                  onChange={(e) => setTeacherNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && !savingReview) {
                      e.preventDefault();
                      void handleSaveReview();
                    }
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
      </div>
    </>
  );
};
