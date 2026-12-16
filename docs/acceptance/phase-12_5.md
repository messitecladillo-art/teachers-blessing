# 阶段 12.5 旗舰动效验收记录

基于阶段十二源码完成，完整包同时包含阶段十一、十二的成果。本阶段尚未推送 GitHub，公开 Pages 仍为阶段十。此前单文件双击体验包未更新。

首页态势卡、工作流、学情 KPI、首页课程预览及课程集市卡接入 SpotlightCard。鼠标位置仅在 requestAnimationFrame 中写 CSS 变量，不触发卡片 React 状态更新。工作流卡微倾范围为 ±3.5°，投影模式为 ±2.1°；触摸与减少动态效果模式保留静态卡片。卸载或偏好变化时取消帧任务并清理监听。首页光学背景球按 14 / 18 / 20 秒缓慢漂移。

RoleSweep 从当前选中的顶栏角色按钮中心扩散，教师使用靛蓝、学生使用青翠。采用视口内 SVG 圆环和 480ms CSS 变换，在角色内容首次绘制后启动；叠层不接收点击，也不参与屏幕阅读。独立光波层跳过玻璃镜片取景。侧栏主导航与首页卡片保留错峰过渡，切换期间不重新挂载整个工作区。

GhostTrails 保留最近三个历史参数模型，按约 110ms 采样，以 0.28 / 0.16 / 0.08 的透明度绘制虚线。历史模型始终映射到当前坐标系，最多三个，不叠用旧视窗的屏幕路径。开关默认开启，支持对数、三次函数和三角函数模板；关停、切换模板或减少动态效果时清理相应显示。
临界分类变化时，画布纵轴附近出现 480ms 装饰波纹，分类卡有扫光和上浮反馈。原函数、导函数、坐标范围和数值计算逻辑保持不变。减少动态效果时暂停自动演示，保留手动参数操作；清理正在播放的波纹，恢复普通模式后不会重放旧波纹。

自修复叙事采用约 650ms 的三拍顺序，左侧初稿先显示并扫光，中间反思节点在 180ms 后亮起，右侧定稿及验算印章在 410ms 后进入，240ms 后到位。静态示范沿用已有核验记录，没有把演示动效当成新一次模型核验。
采分条保持原生 progress 的真实 value / max，按 110ms 错峰从零伸展到实际比例。IntersectionObserver 在卡片首次进入可见区域时启动，避免动画在屏幕外结束。满分标记与失分胶囊加入弹性反馈。实测部分作答仍为 5 / 10 分，对应 2 / 2、3 / 3、0 / 5，得分口径没有改变。

CinemaTransition 根据前后方向使用 28px 位移、0.97 缩放与 300ms 景深淡入淡出，旧页仅保留一层，退出快照的 SVG ID 加上独立前缀。连续快速翻页不累积退出层，提词器同步交叉淡入，Esc 和原翻页键继续可用。关闭时清理计时器。投影模式位移收敛为 16.8px。
本轮增加对应的时长令牌和 flagship-motion.css，没有新增动画库或第三方运行依赖。原生进度条伪元素、SVG、光斑、角色波纹和新转场均在减少动态效果模式下静态归零。

构建与回归结果如下。

| 检查 | 结果 |
|---|---|
| npx tsc --noEmit | 通过 |
| npm run build / npm run build:pages | 通过，根目录与 dist 逐文件一致 |
| 阶段一与端到端离线测试 | 59 项通过，原有 4 项在线模型或密钥依赖项未纳入 |
| roadshow-smoke.cjs | 通过，四幕、角色、上下文和教学闭环保持可用 |
| motion-smoke.cjs | 通过，减少动态效果、指标精度和窄屏保持可用 |
| living-agent-smoke.cjs | 通过，图表播放次数、流水线、临界点与复习路径保持可用 |
| showstopper-smoke.cjs | 通过，新功能、快速翻页、真实分数和无障碍降级通过 |
| 控制台及未捕获异常 | 所测脚本均为 0 |
| 390px 页面横向溢出 | 所测页面为 0 |

living-agent-smoke 中旧的 90ms 定稿入场预期更新为本轮三段叙事的 410ms，其余既有断言保留。最终浏览器回归按顺序运行，避免构建和多个 Chromium 实例争用资源。曾在并发测试时记录约 52.9fps 和两个超过 50ms 的帧，并出现角色点击超时；串行复测均通过。性能主结果来自独立运行的新版综合录屏，不据此保证多实例并发或所有硬件均能达到 60fps。

最新 fps.json 记录约 2.6 秒内 156 个帧间隔，平均 60.02fps，中位数 16.7ms，P95 16.8ms，超过 50ms 的长帧 0 个。检测到主函数曲线更新 156 次，残影 3 条，临界波纹触发 1 次。测试为本机 Chromium 1600×960，未做实体投影仪或 4K 设备基准。

p12_5_showstopper_demo.webm 是 28.92 秒的实际交互录屏，包含 Spotlight 微倾、角色光波、影院连续翻页、红绿叙事与盖章、白板残影和临界波纹、分步采分条。视频以 1280×768、25fps 编码，浏览器帧率单独采样。
附普通模式采分条前后截图及减少动态效果下的对照图，普通模式有实际像素变化，减少动态效果下前后像素相同。另附暗色投影、手机、原有脚本日志和专项边界测试。

完整包包含源码、依赖配置和同步后的静态资源；增量包覆盖阶段十二源码后重新构建；静态包需通过 HTTP 服务访问。复跑 showstopper-smoke.cjs 需要已有 Playwright 与 Chromium，默认输出目录为 frontend/showstopper-results。

本轮文件清单如下。

- 修改 frontend/src/App.tsx
- 新增 frontend/src/components/RoleSweep.tsx
- 新增 frontend/src/components/SpotlightCard.tsx
- 修改 frontend/src/components/exam/RubricGradingReportCard.tsx
- 修改 frontend/src/components/home/HomeAcademicPulseStrip.tsx
- 修改 frontend/src/components/home/HomeQuickWorkflowCards.tsx
- 新增 frontend/src/components/ppt/CinemaTransition.tsx
- 修改 frontend/src/components/ppt/PptCinemaPreviewModal.tsx
- 新增 frontend/src/components/whiteboard/GhostTrails.tsx
- 修改 frontend/src/components/whiteboard/GraphCanvas.tsx
- 修改 frontend/src/components/whiteboard/ParametricMathLab.tsx
- 修改 frontend/src/main.tsx
- 修改 frontend/src/styles/design-system.css
- 新增 frontend/src/styles/flagship-motion.css
- 修改 frontend/src/views/HkHomeView.tsx
- 修改 frontend/src/views/HkMarketplaceView.tsx
- 修改 frontend/src/workspaces/AnalyticsWorkspace.tsx
- 修改 frontend/scripts/living-agent-smoke.cjs
- 新增 frontend/scripts/showstopper-smoke.cjs
