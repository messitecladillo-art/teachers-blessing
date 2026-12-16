# 阶段十二验收记录

基于阶段十一代码完成，复用原动效令牌，没有新增第三方动画库。本阶段与阶段十一均尚未上传 GitHub，公开 Pages 仍为阶段十。交付包已整合阶段十一。

## 功能改动

原带语音图标的全屏放映更名为语音播讲放映，改为次要胶囊，影院全屏预演保留主按钮。原播讲、激光教鞭与保存流程保留。

五段柱体使用填充包围盒和柱底原点缩放，单柱 320ms，按 45ms 错峰。五柱结束后，趋势线以归一化路径长度描边。四象限气泡及标签整体错峰缩放淡入，原坐标和防碰撞标签不变。
柱图和矩阵使用稳定数据签名，报告 ID 同时控制报告切换时的挂载。悬停、键盘聚焦或滚动不改变动画 key。
复习曲线描边与节点错峰以课程 ID 为稳定标识，读取任务后的状态更新不会重播。

流水线仅在运行时渲染，当前节点有角色色呼吸光环，进入当前步骤的连接段有细微光束。结束或停止后流水线卸载，动画随即停止。
白板仅比较模板与当前分类索引，情形变化时触发一次 320ms 边框高光，结束后清理。没有改变 GraphCanvas 的采样或绘制逻辑，也没有在每一曲线帧做额外布局测量。
核验抽屉左侧初稿先出现，右侧定稿延迟 90ms，明细按统一错峰规则展开。各内容保持真实记录及原有阅读顺序。

## 无障碍与投影

所有新增 CSS 动画复用阶段十一令牌，新增 320ms 图表令牌，90ms 间隔来自两倍 stagger-step。
减少动态效果模式下，图表、曲线、节点、光束、脉冲及伪元素立即静态显示，动画和过渡计算时长为零。补齐了 HTML 根元素伪元素的旧版极短动画时长覆盖。
减少动态效果时停用白板自动演示，并在运行中切换该偏好时暂停；保留手动滑块与参数按钮。投影模式气泡缩放幅度收敛 40%，流水线光环透明度降低。

## 自动化与帧率

- npx tsc --noEmit、npm run build、npm run build:pages 均通过，根目录与 dist 逐文件校验。
- 阶段一 33 项与后端端到端离线 26 项共 59 项通过。原有 4 项依赖在线模型或密钥的测试未纳入，与阶段十/十一范围相同。6 条第三方弃用警告，没有 Matplotlib 中文缺字警告。
- 原 frontend/scripts/roadshow-smoke.cjs 与阶段十一 motion-smoke.cjs 均通过。四幕路由、角色、上下文、影院、教案、白板、学生交卷与复盘、知识库、复习节点保持可用，所测容器无横向溢出，控制台及未捕获异常为零。
- 新增报告与历史报告切换实测，每次恰好触发 5 根柱子入场。对柱体、气泡悬停并滚动后，柱图、矩阵与趋势线的 animationstart 计数均不变。
- 新增 living-agent-smoke.cjs 覆盖图表、运行光束、红绿卡 90ms 间隔、白板过零脉冲、复习曲线、PPT 按钮层级、减少动态效果、暗色投影及 390px 窄屏。流水线完成后移除，减少动态效果下自动演示按钮禁用。
- 白板在录屏中的约 2.4 秒采样结果为 60 fps，帧间隔中位数 16.7ms，P95 17.6ms，超过 50ms 的帧为 0，检测到曲线路径更新 144 次，分类脉冲触发 1 次。数据来自本机 Chromium，不能据此保证所有设备或实体投影仪均为 60fps，也未做独立硬件性能基准。

## 证据与复跑

p12_living_agent_demo.webm 为约 22.24 秒、1280×768、25fps 的实际浏览器录屏，包含学情图表、导学流水线、纠错红绿卡、白板自动演示过临界点及课程复习曲线。视频编码帧率与浏览器采样帧率分别记录。
p12_reduced_motion.png、p12_ppt_toolbar_clean.png 为指定截图，另附入场/完成图表、流水线、纠错、白板、复习、暗色投影和手机截图。
日志包含构建、后端离线结果、四幕及动效结果、报告切换脚本、FPS 原始 JSON 与录屏。原阶段十一回归日志位于 motion11/motion.log。

复跑需要 Playwright 和 Chromium。在 frontend 中运行 node scripts/living-agent-smoke.cjs，默认结果目录为 living-results。静态包需通过 HTTP 服务访问。独立双击 HTML 体验包本轮未更新。

## 文件清单

- frontend/src/components/AgentStreamTrace.tsx
- frontend/src/components/VerificationInspectorDrawer.tsx
- frontend/src/components/analytics/ItemQuadrantChart.tsx
- frontend/src/components/analytics/ScoreDistributionChart.tsx
- frontend/src/components/course/EbbinghausReviewStrip.tsx
- frontend/src/components/whiteboard/ParametricMathLab.tsx
- frontend/src/styles/design-system.css
- frontend/src/styles/motion-system.css
- frontend/src/workspaces/AnalyticsWorkspace.tsx
- frontend/src/workspaces/PptStudioWorkspace.tsx
- frontend/scripts/living-agent-smoke.cjs
