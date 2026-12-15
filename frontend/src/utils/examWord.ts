import { strToU8, zipSync } from 'fflate';
import type { ExamRecord } from '../types';

// The static demo has no document server. Keep its Word export editable and separate from PDF.
export function downloadExamWord(record: ExamRecord, teacher: boolean, filename: string) {
  const xml = (s: string) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lines: string[] = [];
  function paragraph(text: string, heading = false) {
    for (const part of String(text).split(/\r?\n/)) {
      lines.push(`<w:p><w:r><w:rPr>${heading ? '<w:b/><w:sz w:val="30"/>' : '<w:sz w:val="23"/>'}</w:rPr><w:t xml:space="preserve">${xml(part)}</w:t></w:r></w:p>`);
    }
  }
  paragraph(record.exam.title + (teacher ? ' · 教师解析卷' : ' · 学生卷'), true);
  paragraph(`${record.subject}  ·  ${record.grade_level}  ·  满分 ${record.exam.total_score} 分`);
  if (!teacher) paragraph('班级 __________    姓名 __________    学号 __________');
  record.exam.questions.forEach((q, i) => {
    paragraph(`${i + 1}. ${q.stem}（${q.score} 分）`);
    q.options?.forEach(o => paragraph(o));
    q.parts?.forEach((part, n) => {
      paragraph(`（${n + 1}）${part.prompt}`);
      if (teacher) paragraph([part.answer, part.explanation].filter(Boolean).join('  '));
    });
    if (teacher) paragraph([q.answer, q.analysis].filter(Boolean).join('  '));
    paragraph('');
  });
  const bytes = zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`),
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
