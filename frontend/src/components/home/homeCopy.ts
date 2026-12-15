import type { AgentLinkedItem } from '../../types';

export const homeCopy = {
  teacher: {
    intro: '从学情出发', focus: '备好一堂课',
    subtitle: '输入教学目标或上传讲义，设计课堂板书、分层练习与随堂检测。',
    craft: ['生成高二数学《含参函数单调性》互动讲评课', '为《导数综合》设计 45 分钟分层教案与变式题', '用动态切线演示导数的几何意义，配两道随堂题'],
    headlines: ['今天要讲透哪个难点？', '准备一堂微格试讲？', '需要一组分层练习？'],
    instant: ['根据这次测验的易错点，设计一节讲评课', '为《函数的极值》设计 15 分钟试讲', '围绕参数临界点设计三道分层练习'],
  },
  student: {
    intro: '从一个问题', focus: '学懂一门课',
    subtitle: '说说卡在哪一步，跟着互动白板拆解难点，再用变式题检验理解。',
    craft: ['用动态切线带我理解导数和单调性的关系', '针对《极值与最值》易错点生成 3 道梯度变式训练', '帮我梳理高中数学导数核心公式速查表'],
    headlines: ['哪一步没想明白？', '想练几道变式题？', '一起梳理公式？'],
    instant: ['这道含参导数题我第一步没思路，请用苏格拉底方式引导我', '针对《极值与最值》易错点生成 3 道梯度变式训练', '帮我梳理高中数学导数核心公式速查表'],
  },
};

export function buildInstantFollowupChips(items?: AgentLinkedItem[]): { label: string; prompt: string }[] {
  const kinds = new Set((items || []).map((it) => it.kind));
  if (kinds.has('lesson') && !kinds.has('ppt')) {
    return [
      { label: '转为演示课件', prompt: '请把这份教案同步转为配套的 16:9 演示课件' },
      { label: '配 3 道随堂题', prompt: '围绕本节重难点再补充 3 道随堂巩固测验题' },
      { label: '精修板书布局', prompt: '请进一步细化本节课的主副板书布局与各环节时间分配' },
    ];
  }
  if (kinds.has('ppt') && !kinds.has('exam')) {
    return [
      { label: '配随堂测验卷', prompt: '请根据这套演示课件出一份 4 题随堂测验卷' },
      { label: '精简页面文字', prompt: '请精简课件每页要点文字并突出核心结论' },
      { label: '补齐配套教案', prompt: '请为这套演示课件生成配套的标准教学教案' },
    ];
  }
  if (kinds.has('exam')) {
    return [
      { label: '提炼考点速查表', prompt: '请把这份试卷覆盖的核心公式与易错点提炼成一页速查表' },
      { label: '生成讲评课件', prompt: '请围绕这份试卷生成一套重难点讲评演示课件' },
      { label: '排 7 日复习计划', prompt: '请围绕本卷考查专题制定一份 7 日分层复习打卡计划' },
    ];
  }
  return [
    { label: '出变式练习题', prompt: '请围绕刚才梳理的核心要点出 3 道梯度变式练习题' },
    { label: '提炼重点速查表', prompt: '请将以上核心结论、适用前提与易错反例整理成一页速查表' },
    { label: '绘制知识导图', prompt: '请把刚才讨论的知识脉络与跨分支联系绘制成思维导图' },
  ];
}
