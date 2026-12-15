import { strToU8, zipSync } from 'fflate';
import type { LessonContent } from '../../types';
export function downloadLessonWord(lesson:LessonContent){
 const escape=(s:string)=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const paragraphs:string[]=[];
 const add=(text:string,bold=false)=>String(text).split(/\r?\n/).forEach(line=>paragraphs.push('<w:p><w:r><w:rPr>'+(bold?'<w:b/>':'')+'<w:sz w:val="'+(bold?'28':'22')+'"/></w:rPr><w:t xml:space="preserve">'+escape(line)+'</w:t></w:r></w:p>'));
 add(lesson.title,true);add([lesson.subject,lesson.grade_level,lesson.lesson_type,lesson.duration].join(' · '));
 add('教学目标',true);lesson.objectives.forEach(o=>add(o));add('学情分析',true);add(lesson.learner_analysis);
 add('重点与难点',true);add(lesson.key_points);add(lesson.difficult_points);
 lesson.teaching_steps.forEach((s,i)=>{add((i+1)+'. '+s.phase+' · '+s.duration,true);add('教师活动　'+s.teacher_activity);add('学生活动　'+s.student_activity);add('设计意图　'+s.design_intent)});
 add('板书设计',true);add(lesson.blackboard_design);
 add('分层练习',true);lesson.exercises.forEach(e=>{add(e.tier+'　'+e.question);add(e.solution)});
 add('核对清单',true);lesson.verification_checklist.forEach(v=>add(v));
 const bytes=zipSync({
 '[Content_Types].xml':strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
 '_rels/.rels':strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
 'word/document.xml':strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs.join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>'),
 });
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
 a.href=url;a.download=lesson.title+'.docx';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
