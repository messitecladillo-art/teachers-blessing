# 阶段十一验收记录

基于已发布阶段十继续实施。当前阶段十一仅在本地完成，尚未推送或覆盖 GitHub Pages，线上仍为阶段十。

## 动效体系

design-system.css 定义 140 / 240 / 360 毫秒、两条缓动曲线和 45 毫秒错峰令牌，motion-system.css 提供路由、卡片、悬浮、按压、抽屉和模态入场类，并由 main.tsx 引入。
默认上浮 8px，投影模式缩小 40% 至 4.8px，抽屉位移、悬浮和缩放同样收敛。卡片索引限制到 8 项，延迟额外封顶 120ms，使整组动画最长 360ms。
减少动态效果模式覆盖根元素、全部元素与伪元素的动画和过渡为 0ms，强制停止旧版旋转指示器，保留静态加载反馈。

## 数字与页面

新增 AnimatedNumber 及共享 useAnimatedScalar。使用 requestAnimationFrame 和 easeOutExpo，从零或上一个值缓动，卸载及目标更新时取消旧动画。运行中切换减少动态效果会立即结束到目标值。
按任务二明确约定，数字滚动默认 480ms，其余界面过渡为 140–360ms。这与文档总原则的 360ms 上限存在差异，本轮采用更具体的数字组件参数要求。
首页核验率、资产数、课程数、到期复习数和课堂进度已接入。学情五项 KPI 保持 2 / 2 / 2 / 1 / 1 位小数。数字区域以最终文本长度预留宽度并采用等宽数字，屏幕阅读器读取最终目标值。
信度数值和指针共享同一动画值，负信度保留原值，指针仍仅映射 0–1，缺失时保留原提示。
路由保持原按页面挂载方式，角色切换通过动画名称变化触发，不新增整个工作区卸载，保留草稿与编辑状态。

## 核心组件

核验透视抽屉、个体学情抽屉、资产库、指令中心与影院接入弹簧缓动及遮罩淡入，保留原关闭、焦点、滚动锁与层级行为。
首页指标和工作流、学情 KPI 接入错峰和微抬高光，主按钮、分段胶囊及导演台按钮加入按压。
导演台展开与收起使用不同入场动画，保留即时的高度预留，避免尺寸动画期间覆盖主画面。
没有新增动画依赖，生产资源增加约几 KB，不能据此宣称字节体积绝对不增加，也未对实体投影仪或所有设备做 60fps 基准测量。

## 验证

- npx tsc --noEmit、npm run build、npm run build:pages 通过，根目录静态资源与 dist 逐文件相同。
- 后端阶段一 33 项及端到端离线 26 项，共 59 项通过。排除原有 4 项依赖在线模型或密钥的测试，范围与阶段十相同。6 条依赖弃用警告，无 Matplotlib 中文缺字警告。后端本阶段无修改。
- 原 frontend/scripts/roadshow-smoke.cjs 运行通过，四幕、角色、上下文、交卷复盘、复习节点、导演台及影院链路均通过，控制台及未捕获异常为 0，所测主要容器无横向溢出。
- 动效专项实测首次加载的 KPI 有多个中间帧，最终 75.50 / 77.00 / 14.13 / 83.3% / 33.3%，信度 0.961。逐帧检查数字容器宽度恒定，指针与数值的坐标误差在取整容差内。
- 实测普通/投影模式、指令中心、资产库、学生抽屉、纠错抽屉、影院。减少动态效果模式全部 DOM 元素计算后的动画/过渡时长为零，KPI 与信度立即显示最终值，旧版 spin 指示器停止。
- 390px 手机端主页、学情和 PPT 无页面横向溢出。控制台与未捕获异常均为零。

## 交付证据

p11_motion_demo.webm 为约 21 秒、1280×768 的实际浏览器录屏，覆盖教师/学生切换、学情数字、学生抽屉、核验纠错和 PPT 影院。
p11_analytics_after_motion.png 为数字到位截图，p11_reduced_motion.png 为减少动态效果截图，另附 p11_mobile.png、p11_tutor.png 和 p11_cinema.png。
日志包括构建、离线测试、四幕回归、逐帧验证与动效专项。motion-smoke.cjs 可在安装了 Playwright 与 Chromium 的环境中复跑，默认结果目录为 frontend/motion-results。

完整包整合阶段十，增量包覆盖阶段十源码后重新构建。静态包通过 HTTP 服务访问。本阶段暂未更新此前独立的双击 HTML 体验包。

## 新增及修改文件

- frontend/src/App.tsx
- frontend/src/components/AnimatedNumber.tsx
- frontend/src/components/ArtifactVaultDrawer.tsx
- frontend/src/components/CommandPaletteModal.tsx
- frontend/src/components/VerificationInspectorDrawer.tsx
- frontend/src/components/analytics/PsychometricGaugeCard.tsx
- frontend/src/components/analytics/StudentCohortDrawer.tsx
- frontend/src/components/home/HomeAcademicPulseStrip.tsx
- frontend/src/components/home/HomeQuickWorkflowCards.tsx
- frontend/src/components/ppt/PptCinemaPreviewModal.tsx
- frontend/src/main.tsx
- frontend/src/styles/design-system.css
- frontend/src/styles/motion-system.css
- frontend/src/workspaces/AnalyticsWorkspace.tsx
- frontend/scripts/motion-smoke.cjs
