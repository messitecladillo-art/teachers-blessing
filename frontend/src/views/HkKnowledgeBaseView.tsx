import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiJson, uploadSourceFile } from '../services/api';
import { SourceChunkHit, SourceDocMeta } from '../types';
import { HkIcon } from '../components/HkAssets';
import {
  IconCloseX,
  IconEditPen,
  IconLessonDoc,
  IconSearchGlass,
  IconSlideDeck,
  IconSpeakerPlay,
  IconStopSquare,
  IconTrashClean,
  IconUploadCloud,
} from '../components/EduIcons';
import { LiquidSegmentedTabs } from '../components/LiquidSegmentedTabs';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { MathText } from '../components/MathText';
import { cleanUserFacingText, smoothScrollBehavior, useAnimatedPresence, useAutoDismiss } from '../utils/motion';
import { latexToSpokenZh } from '../utils/speechMath';
import { neuralSpeech, useNeuralSpeech } from '../services/neuralSpeechPlayer';

interface HkKnowledgeBaseViewProps {
  externalDocId?: string | null;
  onConsumeExternalDoc?: () => void;
  onBuildCourseFromDoc: (doc: SourceDocMeta) => void;
  onAskFromChunk?: (docTitle: string, chapterTitle: string, snippet: string) => void;
  onTransferDocToTeach?: (target: 'lesson' | 'ppt', doc: SourceDocMeta, snippet: string) => void;
  onSourcesChanged?: () => void;
}

const MATH_TOKEN_RE =
  /((?<!\\)\$\$[\s\S]+?(?<!\\)\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?:\\.|[^\\\n$])+?(?<!\\)\$)/g;

function cleanPlainTexSegment(seg: string): string {
  return seg
    .replace(/\\(?:textbf|text|mathrm)\{([^}]*)\}/g, '$1')
    .replace(/\\mathcal\s*\{([^}]*)\}/g, '$1')
    .replace(/\{\\mathcal\s+([A-Za-z]+)\}/g, '$1')
    .replace(/\\mathcal\s+([A-Za-z]+)/g, '$1')
    .replace(/\\mathbb\s*\{([A-Za-z]+)\}/g, '$1')
    .replace(/\{\\mathbb\s+([A-Za-z]+)\}/g, '$1')
    .replace(/\\mathbb\s+([A-Za-z]+)/g, '$1')
    .replace(/\\(?:emptyset|varnothing)(?![a-zA-Z])/g, '∅')
    .replace(/\\subseteq(?![a-zA-Z])/g, '⊆')
    .replace(/\\subsetneq(?![a-zA-Z])/g, '⊊')
    .replace(/\\subset(?![a-zA-Z])/g, '⊂')
    .replace(/\\supseteq(?![a-zA-Z])/g, '⊇')
    .replace(/\\supset(?![a-zA-Z])/g, '⊃')
    .replace(/\\infty(?![a-zA-Z])/g, '∞')
    .replace(/\\not\s*\\in(?![a-zA-Z])/g, '∉')
    .replace(/\\notin(?![a-zA-Z])/g, '∉')
    .replace(/\\in(?![a-zA-Z])/g, '∈')
    .replace(/\\(?:bigcup|cup)(?![a-zA-Z])/g, '∪')
    .replace(/\\(?:bigcap|cap)(?![a-zA-Z])/g, '∩')
    .replace(/\\setminus(?![a-zA-Z])/g, '∖')
    .replace(/\\Rightarrow(?![a-zA-Z])/g, '⇒')
    .replace(/\\Leftrightarrow(?![a-zA-Z])/g, '⇔')
    .replace(/\\(?:ne|neq)(?![a-zA-Z])/g, '≠')
    .replace(/\\(?:le|leq)(?![a-zA-Z])/g, '≤')
    .replace(/\\(?:ge|geq)(?![a-zA-Z])/g, '≥')
    .replace(/\\times(?![a-zA-Z])/g, '×')
    .replace(/\\pm(?![a-zA-Z])/g, '±')
    .replace(/\\(?:cdots|ldots|dots)(?![a-zA-Z])/g, '…')
    .replace(/\\\{/g, '\uFFF0')
    .replace(/\\\}/g, '\uFFF1')
    .replace(/(?:^|\n)#{1,6}\s+/g, ' ')
    .replace(/(?:^|\n)---+(?=\n|$)/g, ' ')
    .replace(/\\\\+/g, ' ')
    .replace(/[{}`]/g, '')
    .replace(/\uFFF0/g, '{')
    .replace(/\uFFF1/g, '}');
}

export function cleanSnippet(text: string): string {
  const pre = (text || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\\pause(?![a-zA-Z])\s*/g, '')
    .replace(/\\onslide<[^>]*>\s*/g, '')
    .replace(/\\CJKfamily(?:\{[^}]*\}?)?/g, '')
    .replace(
      /\\(?:title|author|institute|date|usetheme|useinnertheme|setbeamercovered|hypersetup|usepackage|documentclass|renewcommand|frametitle|tableofcontents)(?:\[[^\]]*\])?(?:\{[^}]*\})*/g,
      ' '
    )
    .replace(/\\frame\{(?:\\titlepage)?\}/g, ' ')
    .replace(
      /\\(?:begin|end)\{(?:document|frame|description|itemize|enumerate|CJK)\}(?:<[^>]*>)?(?:\[[^\]]*\])?(?:\{[^}]*\})*/g,
      ' '
    )
    .replace(/\\begin\{block\}\{([^}]*)\}/g, '**【$1】** ')
    .replace(/\\end\{block\}/g, ' ')
    .replace(/\\alert\{([^}]*)\}/g, '**$1**')
    .replace(/\\item\s*\[([^\]]+)\]\s*/g, ' • **$1**：')
    .replace(/\\item(?![a-zA-Z])\s*/g, ' • ')
    .replace(/\\(?:Large|large|huge|Huge|small|normalsize|footnotesize|scriptsize|tiny)(?![a-zA-Z])\s*/g, '')
    .replace(/\\text\{([^{}]*)\}/g, (full, inner: string) => {
      if (!inner.includes('$')) return full;
      return inner
        .split(/(\$[^$]+\$)/g)
        .map((part) =>
          part.startsWith('$') && part.endsWith('$')
            ? ` ${part.slice(1, -1)} `
            : part
            ? `\\text{${part}}`
            : ''
        )
        .join('');
    });

  const out: string[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  MATH_TOKEN_RE.lastIndex = 0;
  while ((m = MATH_TOKEN_RE.exec(pre)) !== null) {
    if (m.index > lastIdx) {
      out.push(cleanPlainTexSegment(pre.slice(lastIdx, m.index)));
    }
    out.push(m[0]);
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < pre.length) {
    out.push(cleanPlainTexSegment(pre.slice(lastIdx)));
  }

  return out
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateMathSafe(text: string, maxChars = 260): string {
  if (text.length <= maxChars) return text;
  const out: string[] = [];
  let count = 0;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  MATH_TOKEN_RE.lastIndex = 0;

  while ((m = MATH_TOKEN_RE.exec(text)) !== null) {
    if (m.index > lastIdx) {
      const plain = text.slice(lastIdx, m.index);
      if (count + plain.length >= maxChars) {
        out.push(plain.slice(0, Math.max(0, maxChars - count)));
        return `${out.join('').trimEnd()}…`;
      }
      out.push(plain);
      count += plain.length;
    }
    const tok = m[0];
    if (count + tok.length > maxChars && count > 0) {
      return `${out.join('').trimEnd()}…`;
    }
    out.push(tok);
    count += tok.length;
    lastIdx = m.index + tok.length;
  }

  if (lastIdx < text.length) {
    const rem = text.slice(lastIdx);
    if (count + rem.length > maxChars) {
      out.push(rem.slice(0, Math.max(0, maxChars - count)));
      return `${out.join('').trimEnd()}…`;
    }
    out.push(rem);
  }
  return out.join('');
}

export const HkKnowledgeBaseView: React.FC<HkKnowledgeBaseViewProps> = ({
  externalDocId = null,
  onConsumeExternalDoc,
  onBuildCourseFromDoc,
  onAskFromChunk,
  onTransferDocToTeach,
  onSourcesChanged,
}) => {
  const [docs, setDocs] = useState<SourceDocMeta[]>([]);
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SourceChunkHit[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [activeDoc, setActiveDoc] = useState<SourceDocMeta | null>(null);
  const [cachedDoc, setCachedDoc] = useState<SourceDocMeta | null>(null);
  const [focusChunkId, setFocusChunkId] = useState<string | null>(null);
  const { mounted: docMounted, phase: docPhase } = useAnimatedPresence(Boolean(activeDoc));
  const [chunks, setChunks] = useState<SourceChunkHit[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [chunksError, setChunksError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [lastUploadedDoc, setLastUploadedDoc] = useState<SourceDocMeta | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [kbNotice, setKbNotice] = useState('');
  const [kbNoticeSeq, setKbNoticeSeq] = useState(0);
  const [chunkFilter, setChunkFilter] = useState('');
  const [docSort, setDocSort] = useState<'newest' | 'chunks' | 'chars'>('newest');
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [speakingChunkId, setSpeakingChunkId] = useState<string | null>(null);
  const [transferringKey, setTransferringKey] = useState<string | null>(null);
  useAutoDismiss(kbNotice, () => setKbNotice(''), 3800, kbNoticeSeq);
  useAutoDismiss(
    confirmDeleteId,
    () => {
      if (!deletingId) setConfirmDeleteId(null);
    },
    4000
  );
  const fileRef = useRef<HTMLInputElement | null>(null);
  const chunkRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const searchReqRef = useRef(0);
  const inspectReqRef = useRef(0);
  const modalCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const modalPrevFocusRef = useRef<HTMLElement | null>(null);
  const modalFocusedOnOpenRef = useRef(false);
  const modalWasOpenRef = useRef(false);
  const suppressModalRestoreRef = useRef(false);

  useEffect(() => {
    const isOpen = Boolean(activeDoc);
    if (isOpen && !modalWasOpenRef.current) {
      modalPrevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      modalFocusedOnOpenRef.current = false;
      suppressModalRestoreRef.current = false;
    } else if (!isOpen && modalWasOpenRef.current) {
      modalFocusedOnOpenRef.current = false;
      const shouldRestore = !suppressModalRestoreRef.current;
      suppressModalRestoreRef.current = false;
      const returnEl = modalPrevFocusRef.current;
      modalPrevFocusRef.current = null;
      if (shouldRestore && returnEl) {
        window.requestAnimationFrame(() => {
          if (returnEl.isConnected) returnEl.focus();
        });
      }
    }
    modalWasOpenRef.current = isOpen;
  }, [activeDoc]);

  useEffect(() => {
    if (!activeDoc || !docMounted || modalFocusedOnOpenRef.current) return;
    modalFocusedOnOpenRef.current = true;
    window.requestAnimationFrame(() => {
      modalCloseBtnRef.current?.focus();
    });
  }, [activeDoc, docMounted]);

  const speechState = useNeuralSpeech();
  const activeKbSpeechChunkId =
    speechState.status !== 'idle' && speechState.activeKey?.startsWith('kb:chunk:')
      ? speechState.activeKey.slice('kb:chunk:'.length)
      : null;

  const stopChunkSpeech = () => {
    neuralSpeech.stopIfKeyPrefix('kb:chunk:');
    setSpeakingChunkId(null);
  };

  useEffect(() => {
    return () => {
      neuralSpeech.stopIfKeyPrefix('kb:chunk:');
    };
  }, []);

  const closeActiveDoc = () => {
    inspectReqRef.current += 1;
    stopChunkSpeech();
    setActiveDoc(null);
  };

  const pushKbNotice = (msg: string) => {
    setErrorMsg('');
    setKbNotice(msg);
    setKbNoticeSeq((n) => n + 1);
  };

  useEffect(() => {
    const clearDrag = () => setIsDragOver(false);
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
    };
  }, []);

  const sortedDocs = useMemo(() => {
    const arr = [...docs];
    if (docSort === 'chunks') {
      arr.sort((a, b) => (b.chunk_count || 0) - (a.chunk_count || 0) || (b.created_at || 0) - (a.created_at || 0));
    } else if (docSort === 'chars') {
      arr.sort((a, b) => (b.char_count || 0) - (a.char_count || 0) || (b.created_at || 0) - (a.created_at || 0));
    } else {
      arr.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    }
    return arr;
  }, [docs, docSort]);

  useEffect(() => {
    if (!activeDoc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (chunkFilter.trim()) {
          setChunkFilter('');
        } else {
          closeActiveDoc();
        }
        return;
      }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && sortedDocs.length > 1 && !loadingChunks) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase() || '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
        const curIdx = sortedDocs.findIndex((d) => d.id === activeDoc.id);
        if (curIdx === -1) return;
        const nextDoc = e.key === 'ArrowLeft' ? sortedDocs[curIdx - 1] : sortedDocs[curIdx + 1];
        if (nextDoc) {
          e.preventDefault();
          void handleInspectDoc(nextDoc);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDoc, chunkFilter, sortedDocs, loadingChunks]);

  const loadDocs = async (): Promise<SourceDocMeta[]> => {
    try {
      const res = await apiJson<{ documents: SourceDocMeta[] }>('/api/sources/list');
      const list = res.documents || [];
      setDocs(list);
      return list;
    } catch {
      return [];
    } finally {
      setDocsLoaded(true);
    }
  };

  useEffect(() => {
    void loadDocs();
  }, []);

  useEffect(() => {
    if (!externalDocId || !docsLoaded) return;
    const matched = docs.find((d) => d.id === externalDocId);
    if (matched) {
      void handleInspectDoc(matched);
    }
    onConsumeExternalDoc?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, docsLoaded, docs]);

  const handleSaveDocRename = async (doc: SourceDocMeta) => {
    const nextTitle = renameDraft.trim();
    if (!nextTitle || savingRename) return;
    if (nextTitle === doc.title) {
      setRenamingDocId(null);
      return;
    }
    setSavingRename(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ document?: SourceDocMeta }>(`/api/sources/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: nextTitle }),
      });
      const updatedTitle = res.document?.title || nextTitle;
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, title: updatedTitle } : d)));
      setHits((prev) => prev.map((h) => (h.doc_id === doc.id ? { ...h, doc_title: updatedTitle } : h)));
      setActiveDoc((prev) => (prev && prev.id === doc.id ? { ...prev, title: updatedTitle } : prev));
      setCachedDoc((prev) => (prev && prev.id === doc.id ? { ...prev, title: updatedTitle } : prev));
      setLastUploadedDoc((prev) => (prev && prev.id === doc.id ? { ...prev, title: updatedTitle } : prev));
      setRenamingDocId(null);
      pushKbNotice(`✓ 已将资料重命名为《${updatedTitle}》`);
      onSourcesChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '重命名资料失败，请稍后重试');
    } finally {
      setSavingRename(false);
    }
  };

  const handleTransferDoc = async (
    target: 'lesson' | 'ppt',
    doc: SourceDocMeta,
    preloadedChunks?: SourceChunkHit[],
    fromModal = false
  ) => {
    if (!onTransferDocToTeach || transferringKey) return;
    const key = `${target}:${doc.id}`;
    setTransferringKey(key);
    setErrorMsg('');
    try {
      let sourceChunks = preloadedChunks && preloadedChunks.length > 0 ? preloadedChunks : [];
      if (!sourceChunks.length) {
        const res = await apiJson<{ chunks: SourceChunkHit[] }>(`/api/sources/${doc.id}/chunks`);
        sourceChunks = res.chunks || [];
      }
      const snippet = sourceChunks
        .slice(0, 4)
        .map((c) => `【${cleanSnippet(c.chapter_title)}】\n${cleanSnippet(c.content)}`)
        .join('\n\n')
        .slice(0, 2400);
      if (fromModal) {
        suppressModalRestoreRef.current = true;
        closeActiveDoc();
      }
      onTransferDocToTeach(target, doc, snippet || `参考资料：《${doc.title}》`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '提取讲义章节内容失败，请稍后重试');
    } finally {
      setTransferringKey(null);
    }
  };

  const handleToggleSpeakChunk = (chunkId: string, titleText: string, bodyText: string) => {
    setSpeakingChunkId(activeKbSpeechChunkId === chunkId ? null : chunkId);
    neuralSpeech.toggle({
      key: `kb:chunk:${chunkId}`,
      title: `讲义切片 · ${titleText}`,
      text: latexToSpokenZh(`${titleText}。${bodyText}`),
    });
  };

  const handleDeleteDoc = async (docId: string) => {
    const targetTitle = docs.find((d) => d.id === docId)?.title || '讲义文档';
    setDeletingId(docId);
    setErrorMsg('');
    try {
      await apiJson(`/api/sources/${docId}`, { method: 'DELETE' });
      if (activeDoc?.id === docId) closeActiveDoc();
      if (lastUploadedDoc?.id === docId) setLastUploadedDoc(null);
      setHits((prev) => prev.filter((h) => h.doc_id !== docId));
      setConfirmDeleteId(null);
      await loadDocs();
      pushKbNotice(`✓ 已从个人知识库移除《${targetTitle}》`);
      onSourcesChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除文档失败，请稍后重试');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSearch = async (overrideQuery?: string) => {
    const qVal = (overrideQuery ?? query).trim();
    const reqId = ++searchReqRef.current;
    if (!qVal) {
      setHits([]);
      setHasSearched(false);
      setSearching(false);
      return;
    }
    setSearching(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ results: SourceChunkHit[] }>(
        `/api/sources/search?q=${encodeURIComponent(qVal)}&limit=8`
      );
      if (reqId !== searchReqRef.current) return;
      setHits(res.results || []);
      setHasSearched(true);
    } catch (err) {
      if (reqId !== searchReqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '检索资料失败，请稍后重试');
    } finally {
      if (reqId === searchReqRef.current) {
        setSearching(false);
      }
    }
  };

  useEffect(() => {
    const qVal = query.trim();
    if (!qVal) {
      searchReqRef.current += 1;
      setHits([]);
      setHasSearched(false);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void handleSearch(qVal);
    }, 260);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const handleInspectDoc = async (doc: SourceDocMeta, targetChunkId: string | null = null) => {
    const reqId = ++inspectReqRef.current;
    stopChunkSpeech();
    setActiveDoc(doc);
    setCachedDoc(doc);
    setChunkFilter('');
    setFocusChunkId(targetChunkId);
    setChunks([]);
    setChunksError('');
    setLoadingChunks(true);
    try {
      const res = await apiJson<{ chunks: SourceChunkHit[] }>(`/api/sources/${doc.id}/chunks`);
      if (reqId !== inspectReqRef.current) return;
      setChunks(res.chunks || []);
    } catch (err) {
      if (reqId !== inspectReqRef.current) return;
      setChunks([]);
      setChunksError(err instanceof Error ? err.message : '读取章节内容失败，请稍后重试');
    } finally {
      if (reqId === inspectReqRef.current) {
        setLoadingChunks(false);
      }
    }
  };

  useEffect(() => {
    if (!activeDoc || loadingChunks || !focusChunkId || chunks.length === 0) return;
    const raf = window.requestAnimationFrame(() => {
      chunkRefs.current[focusChunkId]?.scrollIntoView({
        behavior: smoothScrollBehavior(),
        block: 'center',
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeDoc, loadingChunks, focusChunkId, chunks]);

  const handleInspectHit = (hit: SourceChunkHit) => {
    const parentDoc =
      docs.find((d) => d.id === hit.doc_id) ||
      ({
        id: hit.doc_id,
        filename: hit.doc_title,
        title: hit.doc_title,
        char_count: 0,
        chunk_count: 0,
        quality_note: '',
        created_at: 0,
      } satisfies SourceDocMeta);
    void handleInspectDoc(parentDoc, hit.id);
  };

  const uploadFilesBatch = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (!arr.length || uploading) return;
    setUploading(true);
    setErrorMsg('');
    let latestSourceId = '';
    let latestName = '';
    let totalChunks = 0;
    let successCount = 0;
    try {
      for (let i = 0; i < arr.length; i++) {
        setUploadProgressText(arr.length > 1 ? `正在解析第 ${i + 1} / ${arr.length} 份…` : '正在解析…');
        const up = await uploadSourceFile(arr[i]);
        latestSourceId = up.source_id;
        latestName = up.filename;
        totalChunks += Number(up.chunk_count || 0);
        successCount += 1;
      }
      const freshDocs = await loadDocs();
      const matched = freshDocs.find((d) => d.id === latestSourceId) || freshDocs[0] || null;
      setLastUploadedDoc(matched);
      onSourcesChanged?.();
      if (successCount > 1) {
        pushKbNotice(`✓ 已连续收录 ${successCount} 份讲义资料，共切分为 ${totalChunks} 个章节段落`);
      } else if (latestName) {
        pushKbNotice(`✓ 已收录《${latestName}》，自动切分为 ${totalChunks} 个章节段落`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '文件上传解析失败，请检查文档格式后重试');
    } finally {
      setUploading(false);
      setUploadProgressText('');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (!picked.length) return;
    await uploadFilesBatch(picked);
  };

  return (
    <div
      className="hk-page-wrap"
      onDragOver={(e) => {
        const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files');
        if (!hasFiles) return;
        e.preventDefault();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDragOver(false);
        }
      }}
      onDrop={(e) => {
        const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files');
        setIsDragOver(false);
        if (!hasFiles) return;
        e.preventDefault();
        if (e.dataTransfer.files?.length && !uploading) void uploadFilesBatch(e.dataTransfer.files);
      }}
      style={
        isDragOver
          ? {
              outline: '2px dashed var(--accent)',
              outlineOffset: -8,
              borderRadius: 18,
              background: 'var(--accent-soft)',
              transition: 'background-color 140ms var(--ease-out-expo)',
            }
          : undefined
      }
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".pdf,.docx,.pptx,.xlsx,.md,.txt,.csv,.tex,.html,.zip"
        style={{ display: 'none' }}
        onChange={handleUpload}
      />

      {/* Editorial Hero Command Card */}
      <div
        className="paper-folio"
        style={{
          padding: '22px 24px',
          marginBottom: 20,
          borderRadius: 20,
          background:
            'linear-gradient(180deg, rgba(232, 238, 249, 0.38) 0%, var(--bg-paper) 64%)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: 14,
                background: 'var(--accent-soft)',
                border: '1px solid rgba(59, 79, 125, 0.16)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent)',
                flexShrink: 0,
              }}
            >
              <HkIcon name="kb" size={24} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h1 style={{ margin: 0, fontSize: 23, fontWeight: 700, letterSpacing: '-0.02em' }}>个人知识库</h1>
                <span className="badge badge-info tabular-nums">已收录 {docs.length} 份文档</span>
                {docs.length > 0 && (
                  <span className="badge badge-neutral tabular-nums">
                    {docs.reduce((acc, d) => acc + (d.chunk_count || 0), 0)} 章节 ·{' '}
                    {docs.reduce((acc, d) => acc + (d.char_count || 0), 0).toLocaleString('zh-CN')} 字
                  </span>
                )}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 4 }}>
                集中管理教材、讲义与参考文档，自动切分章节结构并一键流转至课程、教案与课件工坊
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ height: 38, padding: '0 18px' }}
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            <IconUploadCloud size={15} />
            <span>{uploading ? uploadProgressText || '正在解析…' : '上传新资料'}</span>
          </button>
        </div>

        {docs.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              paddingTop: 14,
              borderTop: '1px solid var(--border-hairline)',
            }}
            data-testid="kb-sort-bar"
          >
            <div
              style={{
                flex: '1 1 360px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                height: 40,
                padding: '0 6px 0 14px',
                borderRadius: 999,
                border: '1px solid var(--border-strong)',
                background: 'var(--bg-elevated)',
                boxShadow: 'inset 0 1px 2px rgba(15, 23, 42, 0.03)',
              }}
            >
              <IconSearchGlass size={15} color="var(--ink-muted)" />
              <input
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--ink-primary)',
                  fontSize: 13.5,
                  fontFamily: 'inherit',
                }}
                placeholder="输入关键词实时检索讲义章节（如：陪集、定义域、德摩根律）…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
                    e.stopPropagation();
                    setQuery('');
                  } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    void handleSearch();
                  }
                }}
              />
              {query && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ width: 26, height: 26, padding: 0, borderRadius: 999 }}
                  aria-label="清空搜索词"
                  onClick={() => setQuery('')}
                >
                  <IconCloseX size={13} />
                </button>
              )}
              <button
                type="button"
                className="btn btn-surface btn-sm"
                style={{ height: 30, padding: '0 14px', borderRadius: 999 }}
                disabled={searching}
                onClick={() => void handleSearch()}
              >
                {searching ? '查找中…' : '查找章节'}
              </button>
            </div>

            {docs.length >= 2 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {(
                  [
                    { id: 'newest', label: '最新上传' },
                    { id: 'chunks', label: '章节最多' },
                    { id: 'chars', label: '字数最多' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={docSort === opt.id}
                    className={`hk-chip-btn ${docSort === opt.id ? 'active' : ''}`}
                    style={{ height: 32, padding: '0 12px', fontSize: 12 }}
                    onClick={() => setDocSort(opt.id)}
                    data-testid={`kb-sort-${opt.id}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {isDragOver && (
        <div className="callout-pedagogy hk-stage-swap" style={{ marginBottom: 16, fontSize: 13, fontWeight: 600, color: 'var(--accent)' }}>
          松开鼠标即可导入该讲义文档并自动切分章节
        </div>
      )}

      {errorMsg && (
        <div className="callout-danger hk-stage-swap" style={{ marginBottom: 18, fontSize: 13 }}>
          {errorMsg}
        </div>
      )}

      {kbNotice && (
        <div className="callout-verified hk-stage-swap" style={{ marginBottom: 18, fontSize: 13 }} data-testid="kb-notice-banner">
          {kbNotice}
        </div>
      )}

      {lastUploadedDoc && (
        <div
          className="callout-pedagogy hk-stage-swap"
          data-testid="kb-post-upload-banner"
          style={{
            marginBottom: 18,
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <span>
            最新导入讲义：<strong>《{lastUploadedDoc.title}》</strong>（共 {lastUploadedDoc.chunk_count} 个章节段落）
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onBuildCourseFromDoc(lastUploadedDoc)}
              data-testid="kb-post-upload-build-course"
            >
              立即用它打造课程 →
            </button>
            {onTransferDocToTeach && (
              <>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  disabled={transferringKey !== null}
                  onClick={() => void handleTransferDoc('lesson', lastUploadedDoc)}
                  data-testid="kb-post-upload-to-lesson"
                >
                  <IconLessonDoc size={13} />
                  <span>{transferringKey === `lesson:${lastUploadedDoc.id}` ? '准备中…' : '转教案'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  disabled={transferringKey !== null}
                  onClick={() => void handleTransferDoc('ppt', lastUploadedDoc)}
                  data-testid="kb-post-upload-to-ppt"
                >
                  <IconSlideDeck size={13} />
                  <span>{transferringKey === `ppt:${lastUploadedDoc.id}` ? '准备中…' : '转课件'}</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-surface btn-sm"
              onClick={() => void handleInspectDoc(lastUploadedDoc)}
            >
              查看章节
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="关闭导入提示"
              onClick={() => setLastUploadedDoc(null)}
            >
              <IconCloseX size={14} />
            </button>
          </div>
        </div>
      )}

      {docs.length === 0 && (
        <div
          className="paper-folio hk-view-enter"
          style={{ padding: '48px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}
        >
          <HkIcon name="kb" size={32} />
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink-primary)' }}>还没有上传个人讲义或参考资料</div>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)', maxWidth: 420 }}>
            点击下方按钮或直接把教材、讲义、课件、习题拖入此页面，即可随时检索章节并一键打造专属课程。
          </div>
          <button type="button" className="btn btn-primary" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <IconUploadCloud size={15} />
            <span>{uploading ? '正在解析…' : '上传第一份讲义资料'}</span>
          </button>
        </div>
      )}

      {hasSearched && !searching && hits.length === 0 && (
        <div className="paper-folio hk-stage-swap" style={{ padding: '26px 20px', textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 6 }}>
            未检索到与「{query.trim()}」匹配的章节内容
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginBottom: 12 }}>
            可尝试更换关键词，或上传补充讲义后重新检索。
          </div>
          <button
            type="button"
            className="btn btn-surface btn-sm"
            onClick={() => setQuery('')}
          >
            清除检索条件
          </button>
        </div>
      )}

      {hits.length > 0 && (
        <div className="hk-stage-swap" style={{ marginBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <strong className="tabular-nums" style={{ fontSize: 15 }}>匹配章节片段 ({hits.length})</strong>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setQuery('')}
            >
              清除检索
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {hits.map((h) => (
              <button
                key={h.id}
                type="button"
                className="paper-folio"
                style={{ width: '100%', padding: '14px 18px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}
                onClick={() => handleInspectHit(h)}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>
                    {h.doc_title} · <MathText text={cleanSnippet(h.chapter_title)} inline highlightQuery={query} />
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 600, flexShrink: 0 }}>
                    查看所属文档 →
                  </span>
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)', marginTop: 6, lineHeight: 1.6 }}>
                  <MathText text={truncateMathSafe(cleanSnippet(h.content), 260)} highlightQuery={query} />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 330px), 1fr))', gap: 16 }}>
        {sortedDocs.map((d, docIdx) => {
          const docHitCount = hits.length > 0 ? hits.filter((h) => h.doc_id === d.id).length : 0;
          const spineColors = ['var(--accent)', 'var(--teal)', '#6366f1'];
          const spineTone = spineColors[docIdx % spineColors.length];
          const extTag = ((d.filename || '').split('.').pop() || 'DOC').toUpperCase().slice(0, 4);
          return (
          <div
            key={d.id}
            className="paper-folio hk-market-card"
            role="button"
            tabIndex={0}
            aria-label={`查看《${d.title}》章节`}
            onClick={(e) => {
              if (renamingDocId === d.id) return;
              if ((e.target as HTMLElement | null)?.closest('button, a, input, .hk-inline-confirm, [data-kb-rename-root="true"]')) return;
              void handleInspectDoc(d);
            }}
            onKeyDown={(e) => {
              if (renamingDocId === d.id) return;
              if ((e.target as HTMLElement | null)?.closest('button, a, input, .hk-inline-confirm, [data-kb-rename-root="true"]')) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                void handleInspectDoc(d);
              }
            }}
            style={{
              padding: 0,
              overflow: 'hidden',
              borderRadius: 18,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              cursor: 'pointer',
              borderColor: docHitCount > 0 ? 'var(--accent)' : undefined,
              boxShadow: docHitCount > 0 ? '0 0 0 2px var(--accent-soft)' : undefined,
            }}
            data-hit-count={docHitCount > 0 ? docHitCount : undefined}
          >
            <div style={{ height: 3.5, width: '100%', background: spineTone, opacity: 0.85 }} />
            <div style={{ padding: '16px 20px 14px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span
                    className="mono-num"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: 6,
                      background: 'var(--bg-muted)',
                      color: 'var(--ink-secondary)',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {extTag}
                  </span>
                  <span className="badge badge-info tabular-nums">{d.chunk_count} 个章节</span>
                  <span className="mono-num" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {(d.char_count || 0).toLocaleString('zh-CN')} 字
                  </span>
                  {docHitCount > 0 && (
                    <span className="badge badge-verified tabular-nums" data-testid={`kb-doc-hit-badge-${d.id}`}>
                      命中 {docHitCount} 节
                    </span>
                  )}
                </div>

                {/* Subtle top-right document management icons */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                  {confirmDeleteId === d.id ? (
                    <span className="hk-inline-confirm">
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        style={{ padding: '2px 8px', fontSize: 11.5 }}
                        disabled={deletingId === d.id}
                        onClick={() => handleDeleteDoc(d.id)}
                      >
                        {deletingId === d.id ? '删除中…' : '确认删除'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 6px', fontSize: 11.5 }}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        取消
                      </button>
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ width: 28, height: 28, padding: 0, borderRadius: 8, color: 'var(--ink-muted)' }}
                        title="重命名资料"
                        aria-label={`重命名《${d.title}》`}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setRenameDraft(d.title);
                          setRenamingDocId(d.id);
                        }}
                        data-testid={`kb-rename-doc-${d.id}`}
                      >
                        <IconEditPen size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ width: 28, height: 28, padding: 0, borderRadius: 8, color: 'var(--ink-muted)' }}
                        title="移除资料"
                        aria-label={`删除《${d.title}》`}
                        onClick={() => {
                          setRenamingDocId(null);
                          setConfirmDeleteId(d.id);
                        }}
                      >
                        <IconTrashClean size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {renamingDocId === d.id ? (
                <div
                  data-kb-rename-root="true"
                  className="hk-stage-swap"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    className="input"
                    autoFocus
                    value={renameDraft}
                    style={{ height: 32, fontSize: 13.5, fontWeight: 700, flex: '1 1 150px' }}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        void handleSaveDocRename(d);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setRenamingDocId(null);
                      }
                    }}
                    data-testid={`kb-rename-input-${d.id}`}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!renameDraft.trim() || savingRename}
                    onClick={() => void handleSaveDocRename(d)}
                    data-testid={`kb-rename-save-${d.id}`}
                  >
                    {savingRename ? '保存中…' : '保存'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={savingRename}
                    onClick={() => setRenamingDocId(null)}
                  >
                    取消
                  </button>
                </div>
              ) : (
                <div>
                  <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, lineHeight: 1.4, color: 'var(--ink-primary)' }}>
                    <MathText inline text={d.title} highlightQuery={query} />
                  </h3>
                  <div
                    style={{
                      fontSize: 12,
                      color: d.quality_note ? 'var(--success)' : 'var(--ink-muted)',
                      marginTop: 5,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {d.quality_note ? cleanUserFacingText(d.quality_note) : `来源文档：${d.filename || d.title}`}
                  </div>
                </div>
              )}
            </div>

            <div
              style={{
                padding: '10px 16px',
                background: 'var(--bg-subtle)',
                borderTop: '1px solid var(--border-hairline)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ height: 30, padding: '0 13px' }}
                  onClick={() => onBuildCourseFromDoc(d)}
                >
                  打造课程
                </button>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ height: 30, padding: '0 11px' }}
                  onClick={() => handleInspectDoc(d)}
                >
                  查看章节
                </button>
              </div>

              {onTransferDocToTeach && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                    disabled={transferringKey !== null}
                    onClick={() => void handleTransferDoc('lesson', d)}
                    data-testid={`kb-to-lesson-${d.id}`}
                  >
                    <IconLessonDoc size={13} color="var(--accent)" />
                    <span>{transferringKey === `lesson:${d.id}` ? '准备中…' : '转教案'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                    disabled={transferringKey !== null}
                    onClick={() => void handleTransferDoc('ppt', d)}
                    data-testid={`kb-to-ppt-${d.id}`}
                  >
                    <IconSlideDeck size={13} color="var(--accent)" />
                    <span>{transferringKey === `ppt:${d.id}` ? '准备中…' : '转课件'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
          );
        })}
      </div>

      {/* Document Chunks Modal */}
      {docMounted && cachedDoc && typeof document !== 'undefined' && createPortal(
        <div className={`modal-backdrop ${docPhase}`} onClick={closeActiveDoc}>
          <div
            className={`modal-panel ${docPhase}`}
            role="dialog"
            aria-modal="true"
            aria-label={`${cachedDoc.title} · 分章内容`}
            style={{ maxWidth: 680 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                {sortedDocs.length > 1 && (() => {
                  const curIdx = sortedDocs.findIndex((d) => d.id === cachedDoc.id);
                  const prevDoc = curIdx > 0 ? sortedDocs[curIdx - 1] : null;
                  const nextDoc = curIdx >= 0 && curIdx < sortedDocs.length - 1 ? sortedDocs[curIdx + 1] : null;
                  return (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="hk-circle-btn"
                        style={{ width: 28, height: 28 }}
                        disabled={!prevDoc || loadingChunks}
                        title={prevDoc ? `上一篇：${prevDoc.title}` : '已是第一篇'}
                        aria-label="上一篇文档"
                        onClick={() => prevDoc && void handleInspectDoc(prevDoc)}
                        data-testid="kb-modal-prev-doc"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="hk-circle-btn"
                        style={{ width: 28, height: 28 }}
                        disabled={!nextDoc || loadingChunks}
                        title={nextDoc ? `下一篇：${nextDoc.title}` : '已是最后一篇'}
                        aria-label="下一篇文档"
                        onClick={() => nextDoc && void handleInspectDoc(nextDoc)}
                        data-testid="kb-modal-next-doc"
                      >
                        ›
                      </button>
                    </span>
                  );
                })()}
                <h2 style={{ margin: 0, fontSize: 19, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {cachedDoc.title} · 分章内容
                </h2>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
                {onTransferDocToTeach && (
                  <>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={transferringKey !== null || loadingChunks}
                      onClick={() => void handleTransferDoc('lesson', cachedDoc, chunks, true)}
                      data-testid="kb-modal-to-lesson"
                    >
                      <IconLessonDoc size={13} />
                      <span>转教案</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={transferringKey !== null || loadingChunks}
                      onClick={() => void handleTransferDoc('ppt', cachedDoc, chunks, true)}
                      data-testid="kb-modal-to-ppt"
                    >
                      <IconSlideDeck size={13} />
                      <span>转课件</span>
                    </button>
                  </>
                )}
                {onAskFromChunk && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const summarySnippet = chunks
                        .slice(0, 2)
                        .map((c) => cleanSnippet(c.content))
                        .join('\n');
                      suppressModalRestoreRef.current = true;
                      closeActiveDoc();
                      onAskFromChunk(cachedDoc.title, '整篇核心脉络', summarySnippet || cachedDoc.title);
                    }}
                    data-testid="kb-modal-ask-doc-btn"
                  >
                    围绕此资料提问
                  </button>
                )}
                <button
                  ref={modalCloseBtnRef}
                  type="button"
                  className="hk-collapse-btn"
                  aria-label="关闭"
                  onClick={closeActiveDoc}
                >
                  ✕
                </button>
              </div>
            </div>
            {loadingChunks ? (
              <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
                正在加载章节内容…
              </div>
            ) : chunksError ? (
              <div className="callout-danger hk-stage-swap" style={{ fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span>{chunksError}</span>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  onClick={() => void handleInspectDoc(cachedDoc, focusChunkId)}
                >
                  重试读取
                </button>
              </div>
            ) : chunks.length === 0 ? (
              <div style={{ padding: '22px 14px', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
                暂无分章摘录内容。
              </div>
            ) : (
              <>
                {chunks.length > 2 && (
                  <div className="hk-input-clear-wrap" style={{ marginBottom: 12 }}>
                    <input
                      className="input"
                      style={{ height: 36, borderRadius: 999, paddingLeft: 14, paddingRight: 32, fontSize: 12.5 }}
                      placeholder={`在本篇 ${chunks.length} 个章节中筛选关键词…`}
                      value={chunkFilter}
                      onChange={(e) => setChunkFilter(e.target.value)}
                      data-testid="kb-chunk-filter-input"
                    />
                    {chunkFilter && (
                      <button
                        type="button"
                        className="hk-input-clear-btn"
                        aria-label="清空章节筛选"
                        onClick={() => setChunkFilter('')}
                      >
                        ×
                      </button>
                    )}
                  </div>
                )}
                {(() => {
                  const kw = chunkFilter.trim().toLowerCase();
                  const visibleChunks = kw
                    ? chunks.filter(
                        (ch) =>
                          cleanSnippet(ch.chapter_title).toLowerCase().includes(kw) ||
                          cleanSnippet(ch.content).toLowerCase().includes(kw)
                      )
                    : chunks;
                  if (visibleChunks.length === 0) {
                    return (
                      <div className="card-compact hk-stage-swap" style={{ textAlign: 'center', padding: '22px 14px' }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
                          本篇中未找到包含「{chunkFilter.trim()}」的章节
                        </div>
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          style={{ marginTop: 10 }}
                          onClick={() => setChunkFilter('')}
                        >
                          显示全部章节
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={`${cachedDoc.id}-${Boolean(kw)}`}
                      className="hk-stage-swap"
                      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                    >
                      {kw && (
                        <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--ink-muted)' }} data-testid="kb-chunk-match-count">
                          匹配 {visibleChunks.length} / {chunks.length} 节
                        </div>
                      )}
                      {visibleChunks.map((ch) => {
                        const isFocused = focusChunkId === ch.id;
                        const cleanedTitle = cleanSnippet(ch.chapter_title);
                        const cleanedBody = cleanSnippet(ch.content);
                        return (
                          <div
                            key={ch.id}
                            ref={(el) => {
                              chunkRefs.current[ch.id] = el;
                            }}
                            data-chunk-id={ch.id}
                            className="card-compact"
                            style={
                              isFocused
                                ? {
                                    borderColor: 'var(--accent)',
                                    background: 'var(--accent-soft)',
                                    borderLeft: '3px solid var(--accent)',
                                    transition: 'background-color 220ms var(--ease-out-expo), border-color 220ms var(--ease-out-expo)',
                                  }
                                : undefined
                            }
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                              <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--accent)' }}>
                                <MathText text={cleanedTitle} inline highlightQuery={chunkFilter} />
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className={`btn btn-sm ${(activeKbSpeechChunkId || speakingChunkId) === ch.id ? 'btn-danger-soft' : 'btn-surface'}`}
                                  style={{ padding: '2px 8px', fontSize: 11.5 }}
                                  onClick={() => handleToggleSpeakChunk(ch.id, cleanedTitle, cleanedBody)}
                                  data-testid={`kb-speak-chunk-${ch.id}`}
                                >
                                  {activeKbSpeechChunkId === ch.id ? <IconStopSquare size={12} /> : <IconSpeakerPlay size={13} />}
                                  <span>{activeKbSpeechChunkId === ch.id ? '停止' : '朗读'}</span>
                                </button>
                                <CopyActionBtn text={`${cleanedTitle}\n${cleanedBody}`} compact />
                                {onAskFromChunk && (
                                  <button
                                    type="button"
                                    className="btn btn-surface btn-sm"
                                    style={{ padding: '2px 9px', fontSize: 11.5 }}
                                    onClick={() => {
                                      suppressModalRestoreRef.current = true;
                                      closeActiveDoc();
                                      onAskFromChunk(cachedDoc.title, cleanedTitle, cleanedBody);
                                    }}
                                  >
                                    围绕此节提问
                                  </button>
                                )}
                              </div>
                            </div>
                            <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                              <MathText text={cleanedBody} highlightQuery={chunkFilter} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
