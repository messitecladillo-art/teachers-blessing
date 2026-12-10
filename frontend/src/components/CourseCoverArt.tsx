import React from 'react';
import { assetUrl } from '../utils/assets';

export type CourseCoverTheme = 'calculus' | 'algebra' | 'ai_data' | 'astro' | 'complex' | 'humanities';

export function resolveCourseCoverTheme(coverImage?: string, title?: string, subject?: string): CourseCoverTheme {
  const raw = `${coverImage || ''} ${title || ''} ${subject || ''}`.toLowerCase();
  if (raw.includes('algebra') || /代数|陪集|商群|群论|矩阵|线性|数论/.test(raw)) return 'algebra';
  if (raw.includes('ai_data') || /数据|算法|机器|模型|决策树|编程|信息|统计|概率/.test(raw)) return 'ai_data';
  if (raw.includes('astro') || /天体|物理|力学|电磁|轨道|光学|量子|化学|反应/.test(raw)) return 'astro';
  if (raw.includes('complex') || /复变|拓扑|流形|几何|向量|立体|解析/.test(raw)) return 'complex';
  if (raw.includes('humanities') || /人文|语文|历史|哲学|文学|英语|通识|阅读|写作|教育/.test(raw)) return 'humanities';
  return 'calculus';
}

export function resolveCourseCoverSrc(coverImage?: string, title?: string, subject?: string): string {
  const trimmed = (coverImage || '').trim();
  if (trimmed) {
    return assetUrl(trimmed);
  }
  const theme = resolveCourseCoverTheme(coverImage, title, subject);
  return assetUrl(`/assets/hk/course_${theme}.png`);
}

/**
 * Renders the bespoke ZhiXue editorial course cover illustration (`/assets/hk/course_*.png`)
 * with subject-aware fallback when a custom course lacks an explicit cover path.
 */
export const CourseCoverArt: React.FC<{
  coverImage?: string;
  title?: string;
  subject?: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ coverImage, title, subject, className = '', style }) => {
  const src = resolveCourseCoverSrc(coverImage, title, subject);

  return (
    <img
      src={src}
      alt={title || ''}
      aria-hidden={title ? undefined : true}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={`hk-course-vector-cover ${className}`.trim()}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        display: 'block',
        userSelect: 'none',
        ...style,
      }}
    />
  );
};
