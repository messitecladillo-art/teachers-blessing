import { strToU8, zipSync } from 'fflate';
import type { CourseRecord } from '../../types';
export async function downloadCourseArchive(course:CourseRecord,pdf:Blob){
 const bytes=zipSync({
   '01_课程大纲与逐讲板书.pdf':new Uint8Array(await pdf.arrayBuffer()),
   '课程结构与学习记录.json':strToU8(JSON.stringify(course,null,2)),
 });
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));
 a.href=url;a.download=course.title+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
