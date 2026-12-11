import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { apiJson, postSseStream } from '../services/api';
import { useAutoDismiss, useResolvedTheme } from '../utils/motion';
import {
  MindMapCategory,
  MindMapGraph,
  MindMapNode,
  MindMapRecord,
} from '../types';
import { CopyActionBtn } from './CopyActionBtn';
import {
  IconCloseX,
  IconDownloadBox,
  IconEditPen,
  IconExamPaper,
  IconLessonDoc,
  IconMindMap,
  IconRedoArc,
  IconSaveDisc,
  IconSlideDeck,
  IconStageExpand,
  IconStopSquare,
  IconUndoArc,
  IconUploadCloud,
  IconVerifyCheck,
} from './EduIcons';

interface MindMapDrawioWorkbenchProps {
  compact?: boolean;
  subject?: string;
  domainId?: string;
  branch?: string;
  externalMap?: MindMapRecord | null;
  onExpandFull?: () => void;
  onArtifactsChanged?: () => void;
  onTransferToTeach?: (
    targetTab: 'lesson' | 'ppt' | 'exam',
    title: string,
    material: string,
    meta?: { subject?: string; domainId?: string; branch?: string }
  ) => void;
}

function formatMindmapOutlineMarkdown(graph: MindMapGraph): string {
  const nodes = graph.nodes || [];
  if (nodes.length === 0) return '';
  const root = nodes.find((n) => n.level === 0 || !n.parent_id) || nodes[0];
  const byParent = new Map<string, MindMapNode[]>();
  for (const n of nodes) {
    if (!n.parent_id || n.id === root.id) continue;
    const arr = byParent.get(n.parent_id) || [];
    arr.push(n);
    byParent.set(n.parent_id, arr);
  }
  const lines: string[] = [`# ${root.label}${root.note ? `（${root.note}）` : ''}`];
  const walk = (pid: string, depth: number) => {
    const children = [...(byParent.get(pid) || [])].sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
    for (const ch of children) {
      const indent = '  '.repeat(Math.max(0, depth));
      lines.push(`${indent}- **${ch.label}**${ch.note ? `：${ch.note}` : ''}`);
      if (depth < 6) walk(ch.id, depth + 1);
    }
  };
  walk(root.id, 0);
  if ((graph.cross_links || []).length > 0) {
    const labelMap = new Map(nodes.map((n) => [n.id, n.label]));
    lines.push('');
    lines.push('## 跨分支关联');
    for (const lk of graph.cross_links || []) {
      lines.push(
        `- ${labelMap.get(lk.source) || lk.source} ⇄ ${labelMap.get(lk.target) || lk.target}${
          lk.label ? `（${lk.label}）` : ''
        }`
      );
    }
  }
  return lines.join('\n');
}

const CAT_PALETTE_LIGHT: Record<MindMapCategory, { fill: string; stroke: string; text: string; label: string }> = {
  root: { fill: '#3B4F7D', stroke: '#2E3F66', text: '#FFFFFF', label: '中心命题' },
  principle: { fill: '#E8EEF9', stroke: '#3B4F7D', text: '#181A1F', label: '核心原理' },
  intuition: { fill: '#FFFFFF', stroke: '#3B4F7D', text: '#181A1F', label: '直观模型' },
  socratic: { fill: '#F1F3F6', stroke: '#4B5563', text: '#181A1F', label: '推演阶梯' },
  pitfall: { fill: '#FAECE9', stroke: '#B43B2A', text: '#7F1D1D', label: '反例警示' },
  interdisciplinary: { fill: '#FEF5E7', stroke: '#9A5B13', text: '#7C2D12', label: '跨学科关联' },
};

const CAT_PALETTE_DARK: Record<MindMapCategory, { fill: string; stroke: string; text: string; label: string }> = {
  root: { fill: '#3E5B99', stroke: '#6E8FD4', text: '#F8FAFC', label: '中心命题' },
  principle: { fill: '#1C2942', stroke: '#5B82CC', text: '#E2ECFF', label: '核心原理' },
  intuition: { fill: '#1E222B', stroke: '#52627A', text: '#ECEEF4', label: '直观模型' },
  socratic: { fill: '#252934', stroke: '#6B7890', text: '#E2E8F0', label: '推演阶梯' },
  pitfall: { fill: '#351D20', stroke: '#E06C5A', text: '#FECACA', label: '反例警示' },
  interdisciplinary: { fill: '#332615', stroke: '#D99438', text: '#FDE68A', label: '跨学科关联' },
};

function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  return msg.includes('Abort') || msg.includes('abort') || msg.includes('已停止');
}

function computeClientLayout(graph: MindMapGraph): MindMapGraph {
  const layout = graph.layout || 'mindmap_lr';
  const rawNodes = (graph.nodes || []).map((n) => ({ ...n }));
  if (rawNodes.length === 0) return graph;
  if (layout === 'free') {
    return {
      ...graph,
      nodes: rawNodes.map((n, i) => ({
        ...n,
        x: typeof n.x === 'number' ? n.x : 420 + (i % 3) * 190,
        y: typeof n.y === 'number' ? n.y : 220 + Math.floor(i / 3) * 85,
      })),
    };
  }

  const byId = new Map(rawNodes.map((n) => [n.id, n]));
  const root = rawNodes.find((n) => !n.parent_id || !byId.has(n.parent_id)) || rawNodes[0];
  root.parent_id = null;
  root.level = 0;
  root.side = 'center';
  root.category = 'root';

  const children = new Map<string, MindMapNode[]>();
  rawNodes.forEach((n) => children.set(n.id, []));
  rawNodes.forEach((n) => {
    if (n.parent_id && n.id !== root.id) {
      children.get(n.parent_id)?.push(n);
    }
  });

  const weight = (nid: string, depth = 0): number => {
    if (depth > 6) return 1;
    const ch = children.get(nid) || [];
    if (!ch.length) return 1;
    return ch.reduce((acc, c) => acc + weight(c.id, depth + 1), 0);
  };

  const topCh = children.get(root.id) || [];
  const leftBr = layout === 'tree_right' ? [] : topCh.filter((_, i) => i % 2 === 1);
  const rightBr = layout === 'tree_right' ? topCh : topCh.filter((_, i) => i % 2 === 0);
  const rootX = layout === 'tree_right' ? 120 : 540;
  const rowGap = 68;
  const xStep = 235;
  const totalUnits = Math.max(
    4,
    leftBr.reduce((a, b) => a + weight(b.id), 0),
    rightBr.reduce((a, b) => a + weight(b.id), 0)
  );
  const centerY = Math.max(240, (totalUnits * rowGap) / 2 + 40);
  root.x = rootX;
  root.y = centerY;

  const placeSide = (branches: MindMapNode[], dir: number) => {
    const sumW = Math.max(1, branches.reduce((a, b) => a + weight(b.id), 0));
    let cursor = centerY - (sumW * rowGap) / 2 + rowGap / 2;

    const walk = (node: MindMapNode, lvl: number, topY: number): number => {
      const span = weight(node.id) * rowGap;
      node.level = lvl;
      node.side = dir < 0 ? 'left' : 'right';
      node.x = rootX + dir * lvl * xStep;
      node.y = topY + span / 2 - rowGap / 2;
      const ch = children.get(node.id) || [];
      let cy = topY;
      for (const c of ch) {
        cy = walk(c, lvl + 1, cy);
      }
      return topY + span;
    };

    for (const b of branches) {
      cursor = walk(b, 1, cursor);
    }
  };

  if (rightBr.length) placeSide(rightBr, 1);
  if (leftBr.length) placeSide(leftBr, -1);

  return { ...graph, layout, nodes: rawNodes };
}

export const MindMapDrawioWorkbench: React.FC<MindMapDrawioWorkbenchProps> = ({
  compact = false,
  subject = '跨学科探索',
  domainId = '',
  branch = '',
  externalMap = null,
  onExpandFull,
  onArtifactsChanged,
  onTransferToTeach,
}) => {
  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === 'dark';
  const activePalette = isDark ? CAT_PALETTE_DARK : CAT_PALETTE_LIGHT;
  const crossStroke = isDark ? '#E06C5A' : '#B43B2A';
  const crossFill = isDark ? '#351D20' : '#FAECE9';
  const crossText = isDark ? '#FECACA' : '#B43B2A';

  const [maps, setMaps] = useState<MindMapRecord[]>([]);
  const [loadingMaps, setLoadingMaps] = useState(true);
  const [activeMap, setActiveMap] = useState<MindMapRecord | null>(null);
  const [draftGraph, setDraftGraph] = useState<MindMapGraph | null>(null);
  const [savedGraphBaseline, setSavedGraphBaseline] = useState<MindMapGraph | null>(null);
  const [pendingSwitchMap, setPendingSwitchMap] = useState<MindMapRecord | null>(null);
  const [selectedId, setSelectedId] = useState<string>('n_root');
  const [linkTargetId, setLinkTargetId] = useState<string>('');
  const [genTopic, setGenTopic] = useState('导数的跨学科应用与极值边界');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const labelInputRef = useRef<HTMLInputElement | null>(null);
  const editUndoKeyRef = useRef<string>('');
  const genAbortRef = useRef<AbortController | null>(null);
  useAutoDismiss(toast, () => setToast(''), 3800);

  const rawSvgUid = useId();
  const cleanSvgUid = rawSvgUid.replace(/:/g, '');
  const gridPatternId = `edu-grid-dots-${cleanSvgUid}`;
  const arrowMarkerId = `arrow-vermilion-${cleanSvgUid}`;

  // Interactive viewport & drag state
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(compact ? 0.82 : 0.96);
  const [pan, setPan] = useState({ x: compact ? -20 : 10, y: 0 });
  const [dragState, setDragState] = useState<
    | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { kind: 'node'; nodeId: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
    | null
  >(null);
  const [undoStack, setUndoStack] = useState<MindMapGraph[]>([]);
  const [redoStack, setRedoStack] = useState<MindMapGraph[]>([]);
  const draftGraphRef = useRef<MindMapGraph | null>(null);
  const undoStackRef = useRef<MindMapGraph[]>([]);
  const redoStackRef = useRef<MindMapGraph[]>([]);
  const hasSelectedMapRef = useRef<boolean>(Boolean(externalMap));
  draftGraphRef.current = draftGraph;
  undoStackRef.current = undoStack;
  redoStackRef.current = redoStack;
  const [confirmDeleteNodeId, setConfirmDeleteNodeId] = useState<string | null>(null);
  const [confirmDeleteMap, setConfirmDeleteMap] = useState(false);
  const [deletingMap, setDeletingMap] = useState(false);
  const [nodeSearchQuery, setNodeSearchQuery] = useState('');
  const [nodeSearchCursor, setNodeSearchCursor] = useState(0);
  useAutoDismiss(confirmDeleteNodeId, () => setConfirmDeleteNodeId(null), 4000);
  useAutoDismiss(confirmDeleteMap, () => setConfirmDeleteMap(false), 4000);

  const commitDraftGraph = (next: MindMapGraph | null) => {
    draftGraphRef.current = next;
    setDraftGraph(next);
  };

  useEffect(() => {
    return () => {
      genAbortRef.current?.abort();
      genAbortRef.current = null;
    };
  }, []);

  const resetViewport = () => {
    setZoom(compact ? 0.82 : 0.96);
    setPan({ x: compact ? -20 : 10, y: 0 });
  };

  const isDirty = useMemo(() => {
    if (!activeMap || !draftGraph || !savedGraphBaseline) return false;
    return JSON.stringify(draftGraph) !== JSON.stringify(savedGraphBaseline);
  }, [activeMap, draftGraph, savedGraphBaseline]);

  const handleRevertBaseline = () => {
    if (!savedGraphBaseline) return;
    const restored = computeClientLayout(JSON.parse(JSON.stringify(savedGraphBaseline)) as MindMapGraph);
    commitDraftGraph(restored);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
    setConfirmDeleteNodeId(null);
    setConfirmDeleteMap(false);
    setNodeSearchQuery('');
    setNodeSearchCursor(0);
    editUndoKeyRef.current = '';
    setErrMsg('');
    setToast('已还原到上次保存状态');
  };

  const handleBridgeToTeach = async (targetTab: 'lesson' | 'ppt' | 'exam') => {
    if (!draftGraph || !onTransferToTeach || saving || generating) return;
    if (activeMap && isDirty) {
      const saved = await handleSaveMap();
      if (!saved) return;
    }
    const graphToRead = draftGraphRef.current || draftGraph;
    const rootNode = graphToRead.nodes.find((n) => n.level === 0) || graphToRead.nodes[0];
    const mapTitle = (rootNode?.label || activeMap?.title || genTopic || '结构导图专题').trim();
    const byParent = new Map<string, MindMapNode[]>();
    for (const n of graphToRead.nodes) {
      if (!n.parent_id) continue;
      const list = byParent.get(n.parent_id) || [];
      list.push(n);
      byParent.set(n.parent_id, list);
    }
    const lines: string[] = [`【中心主题】${mapTitle}`];
    if (rootNode?.note) lines.push(`【核心主旨】${rootNode.note}`);
    const topBranches = rootNode ? byParent.get(rootNode.id) || [] : [];
    topBranches.forEach((br, idx) => {
      const catLabel = activePalette[br.category]?.label || '核心分支';
      const subNodes = byParent.get(br.id) || [];
      const subSummary = subNodes
        .map((sn) => (sn.note ? `${sn.label}（${sn.note}）` : sn.label))
        .join('；');
      lines.push(
        `${idx + 1}. 【${catLabel}】${br.label}${br.note ? ` —— ${br.note}` : ''}${
          subSummary ? `\n   细化要点：${subSummary}` : ''
        }`
      );
    });
    if ((graphToRead.cross_links || []).length > 0) {
      const nodeMap = new Map(graphToRead.nodes.map((n) => [n.id, n.label]));
      const linkSummary = (graphToRead.cross_links || [])
        .map((cl) => `${nodeMap.get(cl.source) || cl.source} ↔ ${nodeMap.get(cl.target) || cl.target}（${cl.label}）`)
        .join('；');
      lines.push(`【跨分支关联】${linkSummary}`);
    }
    onTransferToTeach(targetTab, mapTitle, lines.join('\n'), {
      subject: activeMap?.subject || subject,
      domainId: activeMap?.domain_id || domainId,
      branch: activeMap?.branch || branch,
    });
  };

  const applyActiveMap = (target: MindMapRecord, toastText = '') => {
    hasSelectedMapRef.current = true;
    const activeGen = genAbortRef.current;
    if (activeGen) {
      genAbortRef.current = null;
      activeGen.abort();
      setGenerating(false);
    }
    const laidOut = computeClientLayout(target.graph);
    setActiveMap(target);
    commitDraftGraph(laidOut);
    setSavedGraphBaseline(laidOut);
    setSelectedId(target.graph.nodes?.[0]?.id || 'n_root');
    setPendingSwitchMap(null);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
    setConfirmDeleteNodeId(null);
    setConfirmDeleteMap(false);
    setNodeSearchQuery('');
    setNodeSearchCursor(0);
    editUndoKeyRef.current = '';
    setErrMsg('');
    setToast(toastText);
  };

  const loadMaps = async () => {
    setLoadingMaps(true);
    try {
      const res = await apiJson<{ mindmaps: MindMapRecord[] }>('/api/mindmap/list');
      const incoming = res.mindmaps || [];
      setMaps((prev) => {
        const extra = prev.filter((p) => !incoming.some((x) => x.id === p.id));
        return [...extra, ...incoming];
      });
      if (!hasSelectedMapRef.current && incoming.length > 0) {
        applyActiveMap(incoming[0]);
      }
    } catch {
      /* ignore */
    } finally {
      setLoadingMaps(false);
    }
  };

  useEffect(() => {
    void loadMaps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!externalMap) return;
    applyActiveMap(externalMap, `已载入导图《${externalMap.title}》`);
    setMaps((prev) => [externalMap, ...prev.filter((m) => m.id !== externalMap.id)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalMap]);

  const hiddenIds = useMemo(() => {
    const hidden = new Set<string>();
    if (!draftGraph) return hidden;
    const byId = new Map(draftGraph.nodes.map((n) => [n.id, n]));
    for (const node of draftGraph.nodes) {
      let curPid = node.parent_id;
      let depth = 0;
      while (curPid && depth < 10) {
        const parent = byId.get(curPid);
        if (!parent) break;
        if (parent.collapsed) {
          hidden.add(node.id);
          break;
        }
        curPid = parent.parent_id;
        depth += 1;
      }
    }
    return hidden;
  }, [draftGraph]);

  const visibleNodes = useMemo(
    () => (draftGraph?.nodes || []).filter((n) => !hiddenIds.has(n.id)),
    [draftGraph, hiddenIds]
  );

  const selectedNode = useMemo(
    () => draftGraph?.nodes.find((n) => n.id === selectedId) || null,
    [draftGraph, selectedId]
  );

  const matchedNodeIds = useMemo(() => {
    const q = nodeSearchQuery.trim().toLowerCase();
    if (!q || !draftGraph) return [];
    return draftGraph.nodes
      .filter((n) => n.label.toLowerCase().includes(q) || (n.note || '').toLowerCase().includes(q))
      .map((n) => n.id);
  }, [draftGraph, nodeSearchQuery]);

  const matchedNodeSet = useMemo(() => new Set(matchedNodeIds), [matchedNodeIds]);

  const revealAndSelectNode = (targetId: string, baseGraph: MindMapGraph) => {
    const byId = new Map(baseGraph.nodes.map((n) => [n.id, n]));
    const ancestorsToExpand = new Set<string>();
    let cur = byId.get(targetId)?.parent_id || null;
    let guard = 0;
    while (cur && guard < 10) {
      const p = byId.get(cur);
      if (!p) break;
      if (p.collapsed) ancestorsToExpand.add(p.id);
      cur = p.parent_id;
      guard += 1;
    }
    if (ancestorsToExpand.size > 0) {
      pushUndo(baseGraph);
      commitDraftGraph({
        ...baseGraph,
        nodes: baseGraph.nodes.map((n) => (ancestorsToExpand.has(n.id) ? { ...n, collapsed: false } : n)),
      });
    }
    setConfirmDeleteNodeId(null);
    setSelectedId(targetId);
  };

  const focusSearchHitAt = (hitIndex: number) => {
    if (!draftGraph || matchedNodeIds.length === 0) return;
    const bounded = ((hitIndex % matchedNodeIds.length) + matchedNodeIds.length) % matchedNodeIds.length;
    const targetId = matchedNodeIds[bounded];
    setNodeSearchCursor(bounded);
    revealAndSelectNode(targetId, draftGraph);
  };

  const childCounts = useMemo(() => {
    const counts = new Map<string, number>();
    (draftGraph?.nodes || []).forEach((n) => {
      if (n.parent_id) counts.set(n.parent_id, (counts.get(n.parent_id) || 0) + 1);
    });
    return counts;
  }, [draftGraph]);

  const handleStopGenerateMap = () => {
    const controller = genAbortRef.current;
    if (!controller) return;
    genAbortRef.current = null;
    controller.abort();
    setGenerating(false);
    setErrMsg('');
    setToast(draftGraph ? '已停止生成，当前导图完好保留' : '已停止生成');
  };

  const handleGenerateAiMap = async () => {
    if (!genTopic.trim() || generating) return;
    hasSelectedMapRef.current = true;
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    setGenerating(true);
    setErrMsg('');
    setToast('正在生成思维导图…');
    try {
      await postSseStream<{ mindmap: MindMapRecord }>(
        '/api/mindmap/generate',
        { topic: genTopic, subject, domain: domainId, branch },
        {
          onStage: (_, m) => {
            if (genAbortRef.current !== controller) return;
            setToast(m);
          },
          onResult: (data) => {
            if (genAbortRef.current !== controller) return;
            genAbortRef.current = null;
            applyActiveMap(data.mindmap, `已生成导图《${data.mindmap.title}》`);
            setMaps((prev) => [data.mindmap, ...prev.filter((m) => m.id !== data.mindmap.id)]);
            onArtifactsChanged?.();
          },
          onError: (m) => {
            if (genAbortRef.current !== controller) return;
            setErrMsg(m);
          },
        },
        controller.signal
      );
    } catch (e) {
      if (isAbortError(e) || genAbortRef.current !== controller) return;
      setErrMsg(e instanceof Error ? e.message : '生成失败');
    } finally {
      if (genAbortRef.current === controller) {
        genAbortRef.current = null;
        setGenerating(false);
      }
    }
  };

  const handleSaveMap = async (): Promise<MindMapRecord | null> => {
    if (!activeMap || !draftGraph) return null;
    setSaving(true);
    setErrMsg('');
    try {
      const res = await apiJson<{ mindmap: MindMapRecord }>(`/api/mindmap/${activeMap.id}`, {
        method: 'PUT',
        body: JSON.stringify({ graph: draftGraph }),
      });
      setActiveMap(res.mindmap);
      setSavedGraphBaseline(draftGraph);
      editUndoKeyRef.current = '';
      setMaps((prev) => prev.map((m) => (m.id === res.mindmap.id ? res.mindmap : m)));
      setToast('导图修改已保存');
      onArtifactsChanged?.();
      return res.mindmap;
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : '保存失败');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleImportDrawio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    try {
      const xml = await file.text();
      const res = await apiJson<{ mindmap: MindMapRecord }>('/api/mindmap/import-xml', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, xml_content: xml, subject }),
      });
      applyActiveMap(res.mindmap, `已导入文件《${file.name}》`);
      setMaps((prev) => [res.mindmap, ...prev]);
      onArtifactsChanged?.();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '导入失败');
    } finally {
      inputEl.value = '';
    }
  };

  const handleDownloadDrawio = async () => {
    if (!activeMap) return;
    let targetMap = activeMap;
    if (isDirty && !saving) {
      const saved = await handleSaveMap();
      if (saved) targetMap = saved;
    }
    const blob = new Blob([targetMap.drawio_xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${targetMap.title}.drawio`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current || !activeMap) return;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('style', `background:${isDark ? '#161920' : '#FDFCF9'};`);
    const rawXml = new XMLSerializer().serializeToString(clone);
    const xml = rawXml
      .replace(/var\(--border-strong\)/g, isDark ? '#3B4252' : '#D5CEC0')
      .replace(/var\(--bg-elevated\)/g, isDark ? '#161920' : '#FDFCF9');
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeMap.title}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = async () => {
    const graphToExport = draftGraphRef.current || draftGraph || activeMap?.graph;
    if (!graphToExport) return;
    const mapTitle = (activeMap?.title || graphToExport.title || genTopic || '知识结构导图').trim();
    const mapSubject = activeMap?.subject || subject || '综合学科';
    let liveXml: string | undefined;
    if (svgRef.current) {
      const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('style', 'background:#FDFCF9;');
      liveXml = new XMLSerializer().serializeToString(clone);
    }
    try {
      const { buildMindMapPdfBlob, triggerPdfBlobDownload } = await import('../utils/pdfExporter');
      const blob = await buildMindMapPdfBlob(mapTitle, mapSubject, graphToExport, liveXml);
      triggerPdfBlobDownload(blob, `${mapTitle}_知识结构导图.pdf`);
      setToast(`已导出 PDF《${mapTitle}_知识结构导图.pdf》`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : '导出 PDF 失败');
    }
  };

  const pushUndo = (prevGraph: MindMapGraph) => {
    const nextUndo = [...undoStackRef.current.slice(-14), prevGraph];
    undoStackRef.current = nextUndo;
    redoStackRef.current = [];
    setUndoStack(nextUndo);
    setRedoStack([]);
  };

  const handleUndo = () => {
    const curUndo = undoStackRef.current;
    if (curUndo.length === 0) return;
    const prevGraph = curUndo[curUndo.length - 1];
    const nextUndo = curUndo.slice(0, -1);
    undoStackRef.current = nextUndo;
    setUndoStack(nextUndo);
    if (draftGraphRef.current) {
      const nextRedo = [...redoStackRef.current.slice(-14), draftGraphRef.current];
      redoStackRef.current = nextRedo;
      setRedoStack(nextRedo);
    }
    commitDraftGraph(prevGraph);
    setConfirmDeleteNodeId(null);
    setSelectedId((curId) =>
      prevGraph.nodes.some((n) => n.id === curId) ? curId : prevGraph.nodes[0]?.id || 'n_root'
    );
    editUndoKeyRef.current = '';
  };

  const handleRedo = () => {
    const curRedo = redoStackRef.current;
    if (curRedo.length === 0) return;
    const nextGraph = curRedo[curRedo.length - 1];
    const nextRedo = curRedo.slice(0, -1);
    redoStackRef.current = nextRedo;
    setRedoStack(nextRedo);
    if (draftGraphRef.current) {
      const nextUndo = [...undoStackRef.current.slice(-14), draftGraphRef.current];
      undoStackRef.current = nextUndo;
      setUndoStack(nextUndo);
    }
    commitDraftGraph(nextGraph);
    setConfirmDeleteNodeId(null);
    setSelectedId((curId) =>
      nextGraph.nodes.some((n) => n.id === curId) ? curId : nextGraph.nodes[0]?.id || 'n_root'
    );
    editUndoKeyRef.current = '';
  };

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setZoom((z) => Math.max(0.5, Math.min(1.6, Number((z + delta).toFixed(2)))));
    };
    svgEl.addEventListener('wheel', onWheel, { passive: false });
    return () => svgEl.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (typeof document !== 'undefined' && document.querySelector('.modal-backdrop')) return;
      if (e.key === 'Escape' && (confirmDeleteNodeId || confirmDeleteMap)) {
        e.preventDefault();
        e.stopPropagation();
        setConfirmDeleteNodeId(null);
        setConfirmDeleteMap(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeMap && draftGraph && isDirty && !saving) {
          e.preventDefault();
          void handleSaveMap();
        }
        return;
      }
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = (activeEl?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) return;
      const keyLower = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && keyLower === 'z') {
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (
        ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === 'z') ||
        (e.ctrlKey && !e.metaKey && keyLower === 'y')
      ) {
        if (redoStackRef.current.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMap, draftGraph, isDirty, saving, undoStack.length, redoStack.length, confirmDeleteNodeId, confirmDeleteMap]);

  const mutateNode = (id: string, patch: Partial<MindMapNode>, snapshotKey?: string) => {
    if (!draftGraph) return;
    if (snapshotKey && editUndoKeyRef.current !== `${id}:${snapshotKey}`) {
      pushUndo(draftGraph);
      editUndoKeyRef.current = `${id}:${snapshotKey}`;
    } else if (!snapshotKey) {
      pushUndo(draftGraph);
    }
    const updated: MindMapGraph = {
      ...draftGraph,
      nodes: draftGraph.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    };
    if (patch.label !== undefined && id === draftGraph.nodes[0]?.id && updated.nodes[0].level === 0) {
      updated.title = patch.label;
    }
    commitDraftGraph(updated);
  };

  const handleAddChild = (asSibling = false, autoFocusLabel = false) => {
    if (!draftGraph || !selectedNode) return;
    pushUndo(draftGraph);
    editUndoKeyRef.current = '';
    const parentId = asSibling ? (selectedNode.parent_id || selectedNode.id) : selectedNode.id;
    const parent = draftGraph.nodes.find((n) => n.id === parentId) || draftGraph.nodes[0];
    const nid = `n_${Date.now().toString(36).slice(-5)}`;
    const newNode: MindMapNode = {
      id: nid,
      label: '新思维分支节点',
      parent_id: parent.id,
      level: (parent.level || 0) + 1,
      side: parent.side === 'left' ? 'left' : 'right',
      category: parent.level === 0 ? 'principle' : 'intuition',
      note: '点击此处补充公式或跨学科注解',
      x: (parent.x || 400) + (parent.side === 'left' ? -210 : 210),
      y: (parent.y || 240) + 60,
    };
    const nextGraph = computeClientLayout({
      ...draftGraph,
      nodes: [...draftGraph.nodes, newNode],
    });
    commitDraftGraph(nextGraph);
    setSelectedId(nid);
    setConfirmDeleteNodeId(null);
    if (autoFocusLabel) {
      window.requestAnimationFrame(() => {
        labelInputRef.current?.focus();
        labelInputRef.current?.select();
      });
    }
  };

  const handleDeleteNode = (id: string) => {
    if (!draftGraph) return;
    const target = draftGraph.nodes.find((n) => n.id === id);
    if (!target || target.level === 0 || !target.parent_id) return;
    pushUndo(draftGraph);
    editUndoKeyRef.current = '';
    const toRemove = new Set<string>([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of draftGraph.nodes) {
        if (n.parent_id && toRemove.has(n.parent_id) && !toRemove.has(n.id)) {
          toRemove.add(n.id);
          changed = true;
        }
      }
    }
    const nextGraph = computeClientLayout({
      ...draftGraph,
      nodes: draftGraph.nodes.filter((n) => !toRemove.has(n.id)),
      cross_links: (draftGraph.cross_links || []).filter((c) => !toRemove.has(c.source) && !toRemove.has(c.target)),
    });
    commitDraftGraph(nextGraph);
    setSelectedId(target.parent_id);
  };

  const handleAddCrossLink = () => {
    if (!draftGraph || !selectedNode || !linkTargetId || linkTargetId === selectedNode.id) return;
    const exists = (draftGraph.cross_links || []).some(
      (c) =>
        (c.source === selectedNode.id && c.target === linkTargetId) ||
        (c.source === linkTargetId && c.target === selectedNode.id)
    );
    if (exists) {
      setLinkTargetId('');
      return;
    }
    pushUndo(draftGraph);
    editUndoKeyRef.current = '';
    const cid = `cl_${Date.now().toString(36).slice(-4)}`;
    commitDraftGraph({
      ...draftGraph,
      cross_links: [
        ...(draftGraph.cross_links || []),
        { id: cid, source: selectedNode.id, target: linkTargetId, label: '跨分支互证' },
      ],
    });
    setLinkTargetId('');
  };

  const handleRemoveCrossLink = (linkId: string) => {
    if (!draftGraph) return;
    pushUndo(draftGraph);
    editUndoKeyRef.current = '';
    commitDraftGraph({
      ...draftGraph,
      cross_links: (draftGraph.cross_links || []).filter((c) => c.id !== linkId),
    });
  };

  const handleRenameCrossLink = (linkId: string, nextLabel: string) => {
    if (!draftGraph) return;
    const snapKey = `cl:${linkId}`;
    if (editUndoKeyRef.current !== snapKey) {
      pushUndo(draftGraph);
      editUndoKeyRef.current = snapKey;
    }
    commitDraftGraph({
      ...draftGraph,
      cross_links: (draftGraph.cross_links || []).map((c) =>
        c.id === linkId ? { ...c, label: nextLabel } : c
      ),
    });
  };

  const hasCollapsedBranches = Boolean(draftGraph?.nodes.some((n) => n.collapsed));

  const handleExpandAllNodes = () => {
    if (!draftGraph || !hasCollapsedBranches) return;
    pushUndo(draftGraph);
    editUndoKeyRef.current = '';
    commitDraftGraph({
      ...draftGraph,
      nodes: draftGraph.nodes.map((n) => (n.collapsed ? { ...n, collapsed: false } : n)),
    });
  };

  const handleDeleteCurrentMap = async () => {
    if (!activeMap || maps.length <= 1 || deletingMap) return;
    const targetId = activeMap.id;
    setDeletingMap(true);
    setErrMsg('');
    try {
      await apiJson(`/api/mindmap/${targetId}`, { method: 'DELETE' });
      const remaining = maps.filter((m) => m.id !== targetId);
      setMaps(remaining);
      setConfirmDeleteMap(false);
      setPendingSwitchMap(null);
      if (remaining[0]) {
        applyActiveMap(remaining[0]);
      }
      setToast('导图已清理');
      onArtifactsChanged?.();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '删除导图失败');
    } finally {
      setDeletingMap(false);
    }
  };

  const svgHeight = compact ? 370 : 500;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="mindmap-drawio-workbench">
      {/* Top Toolbar: Map Selector, AI Generator, Engine Toggle & Import/Export */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <select
            className="select"
            style={{ width: compact ? 210 : 250, padding: '5px 9px', fontSize: 12 }}
            value={activeMap?.id || ''}
            onChange={(e) => {
              const found = maps.find((m) => m.id === e.target.value);
              if (found && found.id !== activeMap?.id) {
                if (isDirty) {
                  setPendingSwitchMap(found);
                  return;
                }
                applyActiveMap(found);
              }
            }}
            data-testid="mindmap-selector"
          >
            {maps.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.graph?.nodes?.length || 0} 节点)
              </option>
            ))}
          </select>
          {isDirty && (
            <>
              <span className="hk-dirty-pill">● 未保存修改</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleRevertBaseline}
                title="放弃未保存改动并恢复到上次保存状态"
                data-testid="btn-mindmap-revert"
              >
                ↺ 还原
              </button>
            </>
          )}
          {hasCollapsedBranches && (
            <button
              type="button"
              className="btn btn-surface btn-sm hk-stage-swap"
              onClick={handleExpandAllNodes}
              data-testid="btn-mindmap-expand-all"
            >
              展开全部
            </button>
          )}
          {activeMap && maps.length > 1 && (
            confirmDeleteMap ? (
              <span className="hk-inline-confirm">
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  disabled={deletingMap}
                  onClick={() => void handleDeleteCurrentMap()}
                  data-testid="btn-delete-mindmap-confirm"
                >
                  {deletingMap ? '删除中…' : '确认删除'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={deletingMap}
                  onClick={() => setConfirmDeleteMap(false)}
                >
                  取消
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: 'var(--seal)' }}
                onClick={() => setConfirmDeleteMap(true)}
                data-testid="btn-delete-mindmap"
              >
                删除导图
              </button>
            )
          )}

        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {undoStack.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="快捷键 Ctrl+Z"
              onClick={handleUndo}
              data-testid="btn-mindmap-undo"
            >
              <IconUndoArc size={13} /> 撤销
            </button>
          )}
          {redoStack.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="快捷键 Ctrl+Shift+Z"
              onClick={handleRedo}
              data-testid="btn-mindmap-redo"
            >
              <IconRedoArc size={13} /> 重做
            </button>
          )}
          {draftGraph && (
            <CopyActionBtn
              compact
              label="复制大纲"
              testId="mindmap-copy-outline-btn"
              className="btn btn-surface btn-sm"
              getText={() => formatMindmapOutlineMarkdown(draftGraph)}
            />
          )}
          {draftGraph && onTransferToTeach && (
            <>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={saving || generating}
                onClick={() => void handleBridgeToTeach('lesson')}
                data-testid="btn-mindmap-to-lesson"
              >
                <IconLessonDoc size={13} color="var(--accent)" /> 转为教案
              </button>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={saving || generating}
                onClick={() => void handleBridgeToTeach('ppt')}
                data-testid="btn-mindmap-to-ppt"
              >
                <IconSlideDeck size={13} color="var(--accent)" /> 转为课件
              </button>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={saving || generating}
                onClick={() => void handleBridgeToTeach('exam')}
                data-testid="btn-mindmap-to-exam"
              >
                <IconExamPaper size={13} color="var(--accent)" />
                <span>转为测验</span>
              </button>
            </>
          )}
          {activeMap && (
            <>
              <button
                type="button"
                className={`btn btn-sm ${isDirty ? 'btn-primary' : 'btn-surface'}`}
                disabled={saving}
                title="快捷键 Ctrl+S"
                onClick={() => void handleSaveMap()}
                data-testid="btn-save-mindmap"
              >
                <IconSaveDisc size={13} /> {saving ? '保存中…' : '保存'}
              </button>
              {draftGraph && (
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  onClick={() => void handleDownloadPdf()}
                  data-testid="btn-export-mindmap-pdf"
                >
                  <IconDownloadBox size={13} color="var(--accent)" /> 导出 PDF
                </button>
              )}
              {draftGraph && (
                <button type="button" className="btn btn-surface btn-sm" onClick={handleDownloadSvg}>
                  <IconDownloadBox size={13} /> 导出图片
                </button>
              )}
              <button type="button" className="btn btn-surface btn-sm" disabled={saving} onClick={() => void handleDownloadDrawio()} data-testid="btn-export-drawio">
                <IconDownloadBox size={13} /> 导出导图文件
              </button>
            </>
          )}
          <label className="btn btn-surface btn-sm" style={{ cursor: 'pointer' }} title="导入已导出的导图文件">
            <IconUploadCloud size={13} /> 导入
            <input type="file" hidden accept=".drawio,.xml" onChange={handleImportDrawio} />
          </label>
          {compact && onExpandFull && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onExpandFull} data-testid="btn-expand-mindmap">
              <IconStageExpand size={13} /> 全屏展开
            </button>
          )}
        </div>
      </div>

      {pendingSwitchMap && (
        <div className="callout-warn hk-stage-swap" style={{ padding: '8px 12px', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontWeight: 700 }}>当前导图有未保存修改，切换前如何处理？</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={saving}
              onClick={async () => {
                const target = pendingSwitchMap;
                const ok = await handleSaveMap();
                if (ok && target) applyActiveMap(target);
              }}
            >
              保存并切换
            </button>
            <button
              type="button"
              className="btn btn-danger-soft btn-sm"
              onClick={() => applyActiveMap(pendingSwitchMap)}
            >
              放弃修改
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setPendingSwitchMap(null)}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Mindmap Generator Row */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220, padding: '6px 10px', fontSize: 12.5 }}
          value={genTopic}
          onChange={(e) => setGenTopic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && genTopic.trim() && !generating) {
              e.preventDefault();
              void handleGenerateAiMap();
            }
          }}
          placeholder="输入主题或知识点，按回车一键生成思维导图…"
          data-testid="mindmap-ai-topic-input"
        />
        {generating ? (
          <button
            type="button"
            className="btn btn-danger-soft btn-sm"
            onClick={handleStopGenerateMap}
            data-testid="btn-stop-mindmap"
          >
            <IconStopSquare size={12} />
            <span>停止</span>
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-surface btn-sm"
            disabled={!genTopic.trim()}
            onClick={handleGenerateAiMap}
            data-testid="btn-generate-mindmap"
          >
            <IconMindMap size={14} color="var(--accent)" />
            生成导图
          </button>
        )}

        {draftGraph && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="hk-input-clear-wrap" style={{ width: 156 }}>
              <input
                className="input"
                style={{ padding: '5px 26px 5px 9px', fontSize: 12, height: 30 }}
                value={nodeSearchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setNodeSearchQuery(val);
                  setNodeSearchCursor(0);
                  const q = val.trim().toLowerCase();
                  if (q && draftGraph) {
                    const firstHit = draftGraph.nodes.find(
                      (n) => n.label.toLowerCase().includes(q) || (n.note || '').toLowerCase().includes(q)
                    );
                    if (firstHit) revealAndSelectNode(firstHit.id, draftGraph);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === 'Escape' && nodeSearchQuery) {
                    e.preventDefault();
                    e.stopPropagation();
                    setNodeSearchQuery('');
                  } else if (e.key === 'Enter' && matchedNodeIds.length > 0) {
                    e.preventDefault();
                    focusSearchHitAt(nodeSearchCursor + (e.shiftKey ? -1 : 1));
                  }
                }}
                placeholder="查找节点…"
                data-testid="mindmap-node-search"
              />
              {nodeSearchQuery && (
                <button
                  type="button"
                  className="hk-input-clear-btn"
                  aria-label="清空节点查找"
                  onClick={() => setNodeSearchQuery('')}
                >
                  ×
                </button>
              )}
            </div>
            {nodeSearchQuery.trim() && (
              <button
                type="button"
                className="badge badge-info mono-num"
                style={{ cursor: matchedNodeIds.length > 0 ? 'pointer' : 'default', border: 'none' }}
                onClick={() => {
                  if (matchedNodeIds.length > 0) focusSearchHitAt(nodeSearchCursor + 1);
                }}
                title="点击或按回车切换下一个匹配节点"
                data-testid="mindmap-node-search-count"
              >
                {matchedNodeIds.length > 0
                  ? `${(nodeSearchCursor % matchedNodeIds.length) + 1}/${matchedNodeIds.length}`
                  : '0 命中'}
              </button>
            )}
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              {(['mindmap_lr', 'tree_right', 'free'] as const).map((ly) => (
                <button
                  key={ly}
                  type="button"
                  className={`btn btn-sm ${draftGraph.layout === ly ? 'btn-primary' : 'btn-surface'}`}
                  onClick={() => {
                    if (draftGraph.layout === ly) return;
                    pushUndo(draftGraph);
                    editUndoKeyRef.current = '';
                    commitDraftGraph(computeClientLayout({ ...draftGraph, layout: ly }));
                  }}
                >
                  {ly === 'mindmap_lr' ? '双向发散' : ly === 'tree_right' ? '向右逻辑树' : '自由拖拽'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="callout-verified hk-stage-swap" style={{ padding: '6px 10px', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <IconVerifyCheck size={13} color="var(--success)" /> {toast}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 2 }} onClick={() => setToast('')}>
            <IconCloseX size={12} />
          </button>
        </div>
      )}
      {errMsg && <div className="callout-danger hk-stage-swap" style={{ padding: '6px 10px', fontSize: 12 }}>{errMsg}</div>}

      {/* Mindmap Canvas */}
      {(
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            opacity: generating ? 0.72 : 1,
            transition: 'opacity 180ms var(--ease-out-expo)',
          }}
        >
          {/* Interactive SVG Canvas */}
          <div style={{ position: 'relative', border: '1px solid var(--border-hairline)', borderRadius: 10, background: 'var(--bg-elevated)', overflow: 'hidden' }}>
            {/* Canvas zoom/fit HUD */}
            <div style={{ position: 'absolute', top: 8, right: 8, zIndex: 5, display: 'flex', gap: 4, background: 'var(--bg-paper)', padding: '3px 5px', borderRadius: 8, border: '1px solid var(--border-hairline)' }}>
              <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '2px 7px' }} onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.12).toFixed(2))))}>
                −
              </button>
              <span className="mono-num" style={{ fontSize: 11.5, alignSelf: 'center', minWidth: 38, textAlign: 'center' }}>
                {Math.round(zoom * 100)}%
              </span>
              <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '2px 7px' }} onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.12).toFixed(2))))}>
                +
              </button>
              <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '2px 7px', fontSize: 11 }} onClick={resetViewport} data-testid="btn-mindmap-reset-view">
                复位
              </button>
            </div>

            {!draftGraph && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 4,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                  padding: 16,
                }}
              >
                <div
                  style={{
                    padding: '10px 18px',
                    borderRadius: 999,
                    background: 'var(--bg-paper)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--ink-secondary)',
                    fontSize: 12.5,
                    boxShadow: 'var(--shadow-paper)',
                  }}
                >
                  {loadingMaps ? '正在加载结构导图…' : '在上方输入任意主题，按回车即可生成结构导图'}
                </div>
              </div>
            )}

            <div style={{ position: 'absolute', bottom: 8, left: 10, zIndex: 5, fontSize: 11, color: 'var(--ink-muted)', pointerEvents: 'none' }}>
              提示：方向键游走节点 · Space 折叠分支 · 拖动调位置 · 双击改字 · Tab 增子项 / Enter 增同级 / Del 删除
            </div>

            <svg
              ref={svgRef}
              tabIndex={0}
              aria-label="思维导图交互画布"
              data-testid="mindmap-svg-canvas"
              viewBox="0 0 1120 620"
              style={{
                width: '100%',
                height: svgHeight,
                display: 'block',
                cursor: dragState ? 'grabbing' : 'grab',
                userSelect: 'none',
                touchAction: 'none',
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || !draftGraph || !selectedNode || generating) return;
                if (
                  (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.altKey
                ) {
                  e.preventDefault();
                  const rootNode = draftGraph.nodes.find((n) => n.level === 0) || draftGraph.nodes[0];
                  const sortByY = (list: MindMapNode[]) => [...list].sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
                  const children = sortByY(visibleNodes.filter((n) => n.parent_id === selectedNode.id));
                  const parent = selectedNode.parent_id
                    ? visibleNodes.find((n) => n.id === selectedNode.parent_id) || null
                    : null;
                  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    const siblings = selectedNode.parent_id
                      ? sortByY(visibleNodes.filter((n) => n.parent_id === selectedNode.parent_id))
                      : [];
                    if (siblings.length > 1) {
                      const idx = siblings.findIndex((s) => s.id === selectedNode.id);
                      const nextIdx = (idx + (e.key === 'ArrowDown' ? 1 : siblings.length - 1)) % siblings.length;
                      setConfirmDeleteNodeId(null);
                      setSelectedId(siblings[nextIdx].id);
                    }
                    return;
                  }
                  const isLeftBranch =
                    selectedNode.level > 0 && rootNode && (selectedNode.x ?? 0) < (rootNode.x ?? 0) - 10;
                  if (e.key === 'ArrowRight') {
                    if (selectedNode.level === 0) {
                      const rightChild = children.find((c) => (c.x ?? 0) >= (selectedNode.x ?? 0)) || children[0];
                      if (rightChild) {
                        setConfirmDeleteNodeId(null);
                        setSelectedId(rightChild.id);
                      }
                    } else if (isLeftBranch) {
                      if (parent) {
                        setConfirmDeleteNodeId(null);
                        setSelectedId(parent.id);
                      }
                    } else if (children[0]) {
                      setConfirmDeleteNodeId(null);
                      setSelectedId(children[0].id);
                    }
                  } else if (e.key === 'ArrowLeft') {
                    if (selectedNode.level === 0) {
                      const leftChild = children.find((c) => (c.x ?? 0) < (selectedNode.x ?? 0)) || children[0];
                      if (leftChild) {
                        setConfirmDeleteNodeId(null);
                        setSelectedId(leftChild.id);
                      }
                    } else if (isLeftBranch) {
                      if (children[0]) {
                        setConfirmDeleteNodeId(null);
                        setSelectedId(children[0].id);
                      }
                    } else if (parent) {
                      setConfirmDeleteNodeId(null);
                      setSelectedId(parent.id);
                    }
                  }
                  return;
                }
                if (e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                  if (selectedNode.level > 0 && (childCounts.get(selectedNode.id) || 0) > 0) {
                    e.preventDefault();
                    mutateNode(selectedNode.id, { collapsed: !selectedNode.collapsed });
                  }
                  return;
                }
                if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
                  e.preventDefault();
                  handleAddChild(false, true);
                } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                  e.preventDefault();
                  if (selectedNode.level > 0) {
                    handleAddChild(true, true);
                  } else {
                    handleAddChild(false, true);
                  }
                } else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
                  if (selectedNode.level > 0) {
                    e.preventDefault();
                    if ((childCounts.get(selectedNode.id) || 0) > 0 && confirmDeleteNodeId !== selectedNode.id) {
                      setConfirmDeleteNodeId(selectedNode.id);
                    } else {
                      setConfirmDeleteNodeId(null);
                      handleDeleteNode(selectedNode.id);
                    }
                  }
                }
              }}
              onDoubleClick={(e) => {
                const tag = (e.target as SVGElement).tagName.toLowerCase();
                if (tag === 'svg' || (e.target as SVGElement).dataset.bg === '1') {
                  resetViewport();
                }
              }}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                if ((e.target as SVGElement).tagName.toLowerCase() === 'svg' || (e.target as SVGElement).dataset.bg === '1') {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setDragState({ kind: 'pan', startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y });
                }
              }}
              onPointerMove={(e) => {
                if (!dragState || !draftGraph) return;
                const viewScale = 1120 / Math.max(1, svgRef.current?.clientWidth || 1120);
                const rawDx = e.clientX - dragState.startX;
                const rawDy = e.clientY - dragState.startY;
                if (dragState.kind === 'pan') {
                  setPan({ x: dragState.origPanX + rawDx * viewScale, y: dragState.origPanY + rawDy * viewScale });
                } else if (dragState.kind === 'node') {
                  if (!dragState.moved && Math.hypot(rawDx, rawDy) < 4) return;
                  if (!dragState.moved) {
                    pushUndo(draftGraph);
                    setDragState({ ...dragState, moved: true });
                  }
                  const dx = (rawDx * viewScale) / zoom;
                  const dy = (rawDy * viewScale) / zoom;
                  commitDraftGraph({
                    ...draftGraph,
                    layout: 'free',
                    nodes: draftGraph.nodes.map((n) =>
                      n.id === dragState.nodeId ? { ...n, x: Math.round(dragState.origX + dx), y: Math.round(dragState.origY + dy) } : n
                    ),
                  });
                }
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                setDragState(null);
              }}
              onPointerCancel={(e) => {
                if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                setDragState(null);
              }}
            >
              <defs>
                <pattern id={gridPatternId} width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="12" cy="12" r="0.9" fill="var(--border-strong)" />
                </pattern>
                <marker id={arrowMarkerId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={crossStroke} />
                </marker>
              </defs>
              <rect data-bg="1" x="0" y="0" width="1120" height="620" fill={`url(#${gridPatternId})`} />

              <g transform={`translate(${560 + pan.x}, ${310 + pan.y}) scale(${zoom}) translate(-540, -290)`}>
                {/* Hierarchical Bezier Connectors */}
                {visibleNodes.map((n) => {
                  if (!n.parent_id) return null;
                  const parent = visibleNodes.find((p) => p.id === n.parent_id);
                  if (!parent) return null;
                  const sx = parent.x ?? 540;
                  const sy = parent.y ?? 260;
                  const tx = n.x ?? 540;
                  const ty = n.y ?? 260;
                  const c1x = sx + (tx - sx) * 0.48;
                  const c2x = sx + (tx - sx) * 0.52;
                  const st = activePalette[n.category || 'intuition'] || activePalette.intuition;
                  return (
                    <path
                      key={`edge-${parent.id}-${n.id}`}
                      d={`M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ty}, ${tx} ${ty}`}
                      fill="none"
                      stroke={st.stroke}
                      strokeOpacity={n.level === 1 ? 0.85 : 0.55}
                      strokeWidth={n.level === 1 ? 2.2 : 1.5}
                    />
                  );
                })}

                {/* Cross-disciplinary Dashed Links */}
                {(draftGraph?.cross_links || []).map((lk) => {
                  const s = visibleNodes.find((n) => n.id === lk.source);
                  const t = visibleNodes.find((n) => n.id === lk.target);
                  if (!s || !t) return null;
                  const sx = s.x ?? 500;
                  const sy = s.y ?? 260;
                  const tx = t.x ?? 500;
                  const ty = t.y ?? 260;
                  const mx = (sx + tx) / 2;
                  const my = Math.min(sy, ty) - 42;
                  return (
                    <g key={lk.id}>
                      <path
                        d={`M ${sx} ${sy} Q ${mx} ${my}, ${tx} ${ty}`}
                        fill="none"
                        stroke={crossStroke}
                        strokeWidth="1.6"
                        strokeDasharray="5,4"
                        markerEnd={`url(#${arrowMarkerId})`}
                      />
                      {lk.label && (
                        <g transform={`translate(${mx}, ${(sy + ty) / 4 + my / 2})`}>
                          <rect x="-42" y="-10" width="84" height="17" rx="3" fill={crossFill} stroke={crossStroke} strokeWidth="0.8" />
                          <text x="0" y="2" fontSize="10" fontWeight="600" fill={crossText} textAnchor="middle">
                            {lk.label.slice(0, 10)}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Nodes */}
                {visibleNodes.map((n) => {
                  const st = activePalette[n.category || 'intuition'] || activePalette.intuition;
                  const isSel = n.id === selectedId;
                  const isSearchHit = matchedNodeSet.has(n.id);
                  const w = n.level === 0 ? 204 : n.level === 1 ? 172 : 164;
                  const h = n.level === 0 ? 48 : 38;
                  const nx = n.x ?? 540;
                  const ny = n.y ?? 260;
                  const labelShow = n.label.length > 15 ? n.label.slice(0, 14) + '…' : n.label;
                  const cCount = childCounts.get(n.id) || 0;
                  return (
                    <g
                      key={n.id}
                      data-testid={`mindmap-node-${n.id}`}
                      aria-label={`${n.label}${n.note ? ` — ${n.note}` : ''}`}
                      transform={`translate(${nx}, ${ny})`}
                      style={{
                        cursor: dragState?.kind === 'node' && dragState.nodeId === n.id ? 'grabbing' : 'pointer',
                        transition: dragState ? 'none' : 'transform 200ms var(--ease-out-expo)',
                      }}
                      onPointerDown={(e) => {
                        if (e.pointerType === 'mouse' && e.button !== 0) return;
                        e.stopPropagation();
                        svgRef.current?.focus({ preventScroll: true });
                        svgRef.current?.setPointerCapture?.(e.pointerId);
                        setSelectedId(n.id);
                        setConfirmDeleteNodeId(null);
                        setDragState({ kind: 'node', nodeId: n.id, startX: e.clientX, startY: e.clientY, origX: nx, origY: ny, moved: false });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(n.id);
                        window.requestAnimationFrame(() => {
                          labelInputRef.current?.focus();
                          labelInputRef.current?.select();
                        });
                      }}
                    >
                      <title>{`${n.label}${n.note ? ` — ${n.note}` : ''}`}</title>
                      {isSearchHit && !isSel && (
                        <rect
                          x={-w / 2 - 4}
                          y={-h / 2 - 4}
                          width={w + 8}
                          height={h + 8}
                          rx={9}
                          fill="none"
                          stroke="#D99438"
                          strokeWidth="2.2"
                        />
                      )}
                      {isSel && (
                        <rect
                          x={-w / 2 - 4}
                          y={-h / 2 - 4}
                          width={w + 8}
                          height={h + 8}
                          rx={9}
                          fill="none"
                          stroke={crossStroke}
                          strokeWidth="1.8"
                          strokeDasharray="4,2"
                        />
                      )}
                      <rect
                        x={-w / 2}
                        y={-h / 2}
                        width={w}
                        height={h}
                        rx={7}
                        fill={st.fill}
                        stroke={st.stroke}
                        strokeWidth={n.level <= 1 ? 1.8 : 1.15}
                      />
                      <text
                        x={0}
                        y={4}
                        fontSize={n.level === 0 ? 13.5 : 11.8}
                        fontWeight={n.level <= 1 ? 700 : 500}
                        fill={st.text}
                        textAnchor="middle"
                        style={{ pointerEvents: 'none' }}
                      >
                        {labelShow}
                      </text>
                      {cCount > 0 && (
                        <g
                          transform={`translate(${n.side === 'left' ? -w / 2 - 2 : w / 2 + 2}, 0)`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            mutateNode(n.id, { collapsed: !n.collapsed });
                          }}
                        >
                          <circle r="8.5" fill="var(--bg-elevated)" stroke={st.stroke} strokeWidth="1.2" />
                          <text x="0" y="3.5" fontSize="10" fontWeight="700" fill={st.stroke} textAnchor="middle">
                            {n.collapsed ? `+${cCount}` : '−'}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Selected Node Inspector */}
          {selectedNode && (
            <div key={selectedNode.id} className="hk-stage-swap" style={{ padding: '10px 14px', borderRadius: 6, border: '1px solid var(--border-hairline)', background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>
                  <IconEditPen size={13} color="var(--accent)" />
                  <span>节点编辑：{selectedNode.label}</span>
                  <span className="stamp-badge stamp-neutral">{activePalette[selectedNode.category || 'intuition']?.label}</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-surface btn-sm" onClick={() => handleAddChild(false)} data-testid="btn-mindmap-add-child">
                    + 子节点
                  </button>
                  {selectedNode.level > 0 && (
                    <button type="button" className="btn btn-surface btn-sm" onClick={() => handleAddChild(true)}>
                      + 同级节点
                    </button>
                  )}
                  {selectedNode.level > 0 && (
                    confirmDeleteNodeId === selectedNode.id ? (
                      <span className="hk-inline-confirm">
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          onClick={() => {
                            setConfirmDeleteNodeId(null);
                            handleDeleteNode(selectedNode.id);
                          }}
                        >
                          {(childCounts.get(selectedNode.id) || 0) > 0
                            ? `连同子节点一并删除`
                            : '确认删除'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setConfirmDeleteNodeId(null)}
                        >
                          取消
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--seal)' }}
                        onClick={() => {
                          if ((childCounts.get(selectedNode.id) || 0) > 0) {
                            setConfirmDeleteNodeId(selectedNode.id);
                          } else {
                            handleDeleteNode(selectedNode.id);
                          }
                        }}
                      >
                        删除
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="hk-mindmap-inspector-grid">
                <input
                  ref={labelInputRef}
                  className="input"
                  style={{ padding: '5px 9px', fontSize: 12.5 }}
                  value={selectedNode.label}
                  onChange={(e) => mutateNode(selectedNode.id, { label: e.target.value }, 'label')}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      svgRef.current?.focus({ preventScroll: true });
                    }
                  }}
                  placeholder="节点标题"
                  data-testid="mindmap-node-label-input"
                />
                <select
                  className="select"
                  style={{ padding: '5px 8px', fontSize: 12 }}
                  disabled={selectedNode.level === 0}
                  value={selectedNode.category}
                  onChange={(e) => mutateNode(selectedNode.id, { category: e.target.value as MindMapCategory })}
                >
                  {Object.entries(activePalette).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <div style={{ display: 'flex', gap: 5 }}>
                  <select
                    className="select"
                    style={{ padding: '5px 8px', fontSize: 12 }}
                    value={linkTargetId}
                    onChange={(e) => setLinkTargetId(e.target.value)}
                  >
                    <option value="">建立跨分支虚线关联…</option>
                    {(draftGraph?.nodes || [])
                      .filter((x) => x.id !== selectedNode.id)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          连向：{x.label.slice(0, 16)}
                        </option>
                      ))}
                  </select>
                  <button type="button" className="btn btn-surface btn-sm" disabled={!linkTargetId} onClick={handleAddCrossLink}>
                    连线
                  </button>
                </div>
              </div>

              {(() => {
                const nodeLinks = (draftGraph?.cross_links || []).filter(
                  (lk) => lk.source === selectedNode.id || lk.target === selectedNode.id
                );
                if (nodeLinks.length === 0) return null;
                return (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>已建立虚线关联：</span>
                    {nodeLinks.map((lk) => {
                      const otherId = lk.source === selectedNode.id ? lk.target : lk.source;
                      const otherNode = draftGraph?.nodes.find((n) => n.id === otherId);
                      return (
                        <span
                          key={lk.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 6px',
                            borderRadius: 6,
                            border: '1px solid var(--border-hairline)',
                            background: 'var(--bg-elevated)',
                            fontSize: 11.5,
                          }}
                        >
                          <span>⇄ {(otherNode?.label || '关联节点').slice(0, 12)}</span>
                          <input
                            className="input"
                            aria-label="关联连线说明"
                            value={lk.label || ''}
                            onChange={(e) => handleRenameCrossLink(lk.id, e.target.value)}
                            placeholder="关联说明"
                            style={{ width: 84, height: 22, padding: '0 6px', fontSize: 11 }}
                            data-testid={`mindmap-crosslink-label-${lk.id}`}
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0 4px', height: 20, color: 'var(--seal)', fontWeight: 700 }}
                            title="点击断开此跨分支虚线关联"
                            onClick={() => handleRemoveCrossLink(lk.id)}
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                );
              })()}

              <input
                className="input"
                style={{ padding: '5px 9px', fontSize: 12 }}
                value={selectedNode.note || ''}
                onChange={(e) => mutateNode(selectedNode.id, { note: e.target.value }, 'note')}
                placeholder="补充节点公式或文字说明…"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
