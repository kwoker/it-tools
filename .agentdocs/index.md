# 码得清 it-tools · 项目备忘（部署事实与坑）

## 部署事实（2026-11-28 发版）

- **GitHub**：kwoker/it-tools（main 分支，push 走 SSH id_ed25519；细粒度 PAT 对新仓库不可见，https push 会 403）
- **阿里云**：/var/www/it-tools（dist + nginx.conf bind mount）+ `it-tools-nginx` 容器（nginx:alpine，dokploy-network，双只读挂载，unless-stopped）
- **Traefik 路由**：/etc/dokploy/traefik/dynamic/it-tools.yml（Host(`it.kwoker.com`) → http://it-tools-nginx:80，letsencrypt certResolver，web 入口 301 到 websecure）
- **DNS**：kwoker.com 托管 Cloudflare（zone_id `ad57cb668bc0af6faf0009a59c045490`），A 记录 it → 39.107.221.123（DNS only 灰云）
- **CF API key 现状**：用户提供的 key 只有 Zone:Read（token verify 通过、列 zone 成功、dns_records 读写均 10000 Authentication error）——**创建 A 记录需要一个 dns_records:edit 权限的 token**，或在 CF 控制台手动添加

## CF Workers 备份线（2026-11-27 部署，与算得清/理得清一致）

- **URL**：https://it-cf.kwoker.com（custom domain，主用）+ https://it-tools.xiangbiaoguo.workers.dev（双活备用）；橙云边缘，海外可用、大陆时好时坏
- **拓扑决策（用户拍板 2026-11-28）**：补绑了 `it-cf.kwoker.com`（对齐 money-cf/law-cf.kwoker.com 先例）。it-tools 用 wrangler custom_domain 实现（wrangler.jsonc `routes[].custom_domain: true`，CF 自动建橙云 DNS 记录），随代码版本化
- **关键配置**：`workers_dev: true` 必须显式写——加了 routes 后 wrangler 默认关 workers.dev（有 WARNING，容易漏）
- **wrangler 部署**：`npx wrangler deploy`（wrangler.jsonc：assets 模式 `html_handling: "none"` + `not_found_handling: "404-page"` + `run_worker_first: true` + ASSETS binding；worker.js 做目录式路由兜底，对齐主线 nginx try_files）
- **坑 1**：`compatibility_date` 不能超过 CF 的 UTC 当天（本机 11-28 凌晨时 CF 还是 11-27 → error 10021）
- **坑 2**：workers.dev 在大陆被 DNS 污染，本机 curl 000 属预期；`it-cf.kwoker.com` 大陆能通但抖（超时重试即通），验证部署优先 `npx wrangler deployments list` 走 API
- **坑 3（三站同病，2026-11-28 根因确诊）**：**自定义域路径会被边缘缓存毒化**——浏览器导航请求（`Sec-Fetch-Mode: navigate`）打 `/` 等无后缀路径拿到缓存的 404（CF-Cache-Status: HIT、无 worker 响应头、Cache-Control 是 ASSETS 默认的 `public, max-age=0, must-revalidate`），同一 URL curl 却 200，且毒缓存靠 etag 重新校验**自我续命**（money-cf 毒了 1 天+ 不过期）；worker 里的 `?_purge=1` 只能清 Worker Cache API 层，够不到这层。**修复 = wrangler.jsonc assets 加 `run_worker_first: true`**：强制所有请求先过 worker，毒缓存重新校验打到 worker 拿到 200 no-store 即自愈替换（实测部署后 6/6 连击全 200），三站同修。响应带 `x-mqdq-worker` 特征头可随时鉴别是否命中 worker
- **坑 4**：本机 CF key（Zone:Read）连 dns_records:list / rulesets / pagerules 都无权；wrangler OAuth 也没有 Cache Purge 权限（purge_cache 10000 Authentication error）——zone 级 Purge Everything 只能用户在控制台点
- **授权**：`wrangler login` 浏览器授权已完成（本机 OAuth token 有效，含 workers domains 权限）

## 发版流程（下次直接用）

```bash
npm run build
tar -czf /tmp/it-tools-deploy.tar.gz -C dist . -C .. nginx.conf
scp -i ~/.ssh/kwoker_aliyun /tmp/it-tools-deploy.tar.gz root@39.107.221.123:/tmp/
ssh -i ~/.ssh/kwoker_aliyun root@39.107.221.123 'rm -rf /var/www/it-tools && mkdir -p /var/www/it-tools && tar -xzf /tmp/it-tools-deploy.tar.gz -C /var/www/it-tools && chmod -R a+rX /var/www/it-tools && rm /tmp/it-tools-deploy.tar.gz && docker restart it-tools-nginx'
```

- **发版必须 `docker restart it-tools-nginx`，不是可选步骤**：`rm -rf /var/www/it-tools && mkdir -p` 会换目录 inode，容器 bind mount 仍指向旧目录 → 线上首页 403、其他页 404（2026-12-02 发接水管游戏时实踩，重启容器后全部恢复 200）。这条优先级高于"静态文件更新不用动容器"的旧说法
- **构建必须单独跑并检查退出码**：`npm run build 2>&1 | tail` 的管道会吞掉构建失败（exit code 变成 tail 的 0），坏 dist 照样打包发上线 → 全站 404（2026-12-03 实踩：另一会话未完成的 survivor 代码被卷进提交致构建失败，线上 404 约十分钟）。恢复手法：`git worktree add --detach /tmp/xx <上一个好提交>` + symlink node_modules 构建后部署，不动工作区里进行中的代码。且 `git add -A` 会把别的会话的半成品卷进提交，多会话并行时只 add 本任务文件
- 只改 nginx.conf 时同样要 restart（单文件 bind mount，inode 坑，同 law-tools）
- traefik 不用动（域名路由不变）
- ACME 首签失败（DNS 未生效时加载过路由）→ `docker restart dokploy-traefik` 触发重签

## 技术备忘

- Astro 5 纯静态（trailingSlash: always + directory format），63+ 页，构建 `npm run build`（国内 npm 用 npmmirror，官方源会卡死）
- rollup 原生模块偶发缺失（npm optional deps bug）：`npm i @rollup/rollup-win32-x64-msvc --no-save`
- 暗色主题：`html[data-theme=dark]` + localStorage `mqdq-theme`；body 用 `overflow-x: clip`（hidden 会废掉后代 sticky——已不用 sticky，但坑要记住）
- 动效：body.fx 类由 JS 添加才启用入场动画；prefers-reduced-motion 全量退化；矩阵雨 canvas 用 destination-out 擦除式淡出（普通深色覆盖会盖住 Hero 光晕）
- 收录数据在 src/data/tools.ts（38 条含 roast 毒舌点评）；API 价格在 model-prices.ts（标了"更新于 2026-11"，改动只动这一个文件）
- 木鱼计数走 CF Worker `/api/muyu`（muyu-counter.js：Durable Object SQL 单行计数 + WebSocket 广播 + KV 限流），Origin 白名单硬编码三域名 + localhost；起始页小木鱼（src/components/Muyu.astro + src/scripts/start/muyu.ts）与玩具箱大屏（src/pages/toys/muyu.astro）共用同一计数与 IndexedDB 个人计数（src/scripts/start/muyu-personal.ts），改接口/白名单两处都要看
- 木鱼敲击事件约定（两处控件一致）：鼠标敲击走 `pointerdown`（按下即响，打击类交互禁止用 click——它要等抬起，天然慢 80~150ms）+ `preventDefault`（防止抢焦点，空格敲击会点亮 `:focus-visible` 金框成大方块）；`click` 仅保留 `detail === 0` 的键盘/程序化激活，否则一次点击计两次数；槌子/木鱼动画 0% 必须是击中帧，后面全是回弹，不得先抬手再落下
- 玩具箱全屏玩具模式：舞台 fixed z-index 9999 盖住整站，ESC 收工后露出下方正常页面（先例 /toys/fireworks/ 与 /toys/muyu/）；老板屏开着时 ESC 先归老板屏，判断 `document.documentElement.dataset.boss`
- 站内搜索 /search/：索引构建期内联成 JSON，纯前端过滤，支持 /search?q=
- 起始页 /start/ 的内联脚本在首帧前设置快捷直达列数、横向滚动条和一屏缩放。测量前清除行内缩放并顶部对齐，缩放变化时派发 `start:layout` 让画布重算尺寸。`ResizeObserver` 只观察 `.start-wrap` 的子元素，避免缩放时反复触发布局。
- 起始页右侧抽屉三件套（书签/历史/扩展共用的 .bp-card 与自定义面板 .cfg-card）宽度统一 420px，内部字号内边距同步缩一档；搜索区（引擎药丸/输入框/开搜按钮/提示行）整体缩小，search-block max-width 820px

## 前端文档

- `frontend/connect-miniapp-contract.md` — 接水管通电小游戏复刻到微信小程序的适配契约：哪些逻辑文件原样复用、存储/分享适配层、渲染层数据契约、API 速查。**改动 `src/games/connect/` 或做小程序复刻时必读**

## 当前任务文档

- `workflow/260203-banwei-game.md` — 接水管通电闯关游戏（网页试水 + 后续小程序复刻）：设计要点、阶段 TODO、渲染层踩坑记录。**游戏功能迭代时先读此文档**
- `workflow/260202-survivor-game.md` — 割草幸存者闯关游戏（网页试水 + 后续小程序复刻）：爽感设计、9 技能池、二轮「怪多/技能酷/横屏大地图/手动捡经验」、三轮「单弹道/拾取圈/时间进度条怪潮/强制横屏」、四轮「画面最大化+设置暂停弹窗/无连杀播报/怪海霸屏/升级预算守恒+指数经验曲线」的改造方案、踩坑、浏览器实测与阶段 TODO（四轮代码与实测已完成，提交/发版待用户要求；阶段十五小程序契约文档待网页试水后启动）。**一~四轮的历史设计与踩坑记录；迭代此游戏先读 `workflow/261203-survivor-round9-design.md`**
- `workflow/261203-survivor-round9-design.md` — 割草幸存者九轮设计审计与重做方案：现状诊断 P0/P1/P2（带数据）、体验目标、视野基准 / 怪海 / 武器技能 / 选卡 / 经验 / 难度 / Boss / 反馈层规格、7 项设计变更（2026-12-03 用户已全部确认采纳）、分阶段 TODO（A~H）、走位机器人标定口径。**开发或调平此游戏前必读；开发由九轮会话执行中**
- `workflow/261203-jump-game.md` — 跳格子无尽蓄力跳游戏（网页试水 + 后续小程序复刻）：物理/判定/无尽生成设计、手感参数集中在 config.ts、阶段 TODO。**游戏功能迭代时先读此文档**

## 全局重要记忆
- **`[hidden]` 属性会被作者 display 样式盖掉**：元素带 `hidden` 属性但类里写了 `display:flex/grid/block` 时照样显示（作者样式优先级高于 UA 的 `[hidden]{display:none}`）。跳格子结算层进页面直接弹出即此因。凡是「默认隐藏的弹层/浮层」要么类里显式写 `.x[hidden]{display:none}`，要么改用类名切换（如 `.hidden`）控制

- **跳格子游戏在 `src/games/jump/`**：纯逻辑零 DOM/BOM（types/rng/config/engine/progress/storage/**skins**），网页 `src/pages/toys/jump.astro` 只做 Canvas 渲染。**无尽模式无关卡**（用户拍板）：跳到死为止。核心约定：手感参数全部集中在 `config.ts`（调平衡只动它）；判定与建模脚印统一——圆柱圆判定、方块方判定（对角也是块面），坠落碰撞用 fallBodyR=0.95（渲染胶囊世界半径 0.93）、摔地定格一瞬按 fallDeathR=1.13 再推一轮（死亡摊开最大约 1.13，不嵌块体）；起跳 `vy0 = Δh/T + gT/2` 配平抛物线保证到达目标格顶；`chargeForDistance()` 反算蓄力是自测里「完美玩法不死」不变量的基础；起跳 `vy` 公式改动会破坏可达性，需重跑 `scripts/test-jump.mjs` 断言。**彩蛋柱**（三轮）：config.bonusOdds 抽签 gift 礼盒 5%/cake 蛋糕 3%/vinyl 唱片机 2%，中心落地在连击分外追加 bonusScore（5/6/8），樱桃与唱片标兼做中心点视觉提示。**皮肤系统（四轮）**：目录纯数据在 `src/games/jump/skins.ts`（8 款按最高分严格递增解锁 0/10/20/30/40/55/70/90，id 脏数据回落默认 coal），建模在 `src/scripts/toys/jump-skins.ts`（约定：脚底 y=0、宽 ≤1.3×1.5 缩放、身高 1.7~2.4，空翻/压缩在外层统一处理不用建模关心；材质逐次新建随换皮 dispose），**皮肤配色必须高饱和（S 0.45~0.7）形成彩色气球感**——素灰地面 + ACES 会吃掉饱和度，白色皮肤也要着色（糯米团粉/幽灵青，白团在地面会隐身）；存档字段 progress.skin、换皮走 saveSkin 立即持久化，**record 结算必须先展开 prev 再覆盖**（spread 顺序陷阱曾冲掉 skin 字段，有回归断言）；皮肤工坊面板点卡即换 + 独立小 renderer 3D 旋转预览（面板关闭时零开销），蓄力/飞行中不开面板。**死亡特效 = 两段式彻底炸开**（`src/scripts/toys/jump-fx.ts`：摔地后气球憋气鼓起 0.11s → 整只炸碎消失——大块橡胶皮+碎屑强重力抛洒+白闪+白噪声爆响+地面皮肤色残渍 7s 淡出；渲染层用 popped 标记隐藏小人并随 restart 复位），粒子特效一律在 jump-fx 模块。**视觉资产模块 `src/scripts/toys/jump-visuals.ts`**：固定马卡龙调色板、路旁装饰（树/灌木/石/野花/草坡土丘，块坐标哈希 mulberry32，独立于引擎随机流）；**禁止悬浮氛围元素**（云/远山在正交相机窄可视带下必然横穿遮挡柱体，用户实测后删除）——氛围只允许贴地物，装饰偏移 ≥ 块半径+3 保证只有自然前景视差；**几何与材质全部模块级共享永不 dispose（十一轮起含块体与彩蛋，运行时零新建材质），拆块/restart 只摘不 dispose——dispose 共享材质会释放 GL 程序引用导致重编译**；新增柱体造型必须走 `reg()` 注册并在页面初始化吃 `renderer.compile` 预编译（three 材质首次渲染才编译 GL 程序、visible=false 不豁免，不预编译则首次落地/首次 PERFECT/首块彩蛋柱各卡 20~100ms，正是「落地卡屏」真根因，见任务文档十一轮）；画面走 ACESFilmic tone mapping + 高环境光低直射光，**柱体顶面与侧面必须同一材质（柱子本色，明暗交给光照自然形成）**，不得给顶面单独"提亮层"（会像打了层光、和地面混色，用户实测踩过）；地面素色且刻意压暗（0xd8d2c7）衬托本色柱体，任何调柔操作都要留饱和度余量给主体物。**触感**：`navigator.vibrate`（iOS 网页无此 API 自动静默，靠按压压缩补足），按压/起跳/落地/连击/死亡/满格各有震感，参数在 jump.astro。「按住蓄力」引导固定在屏幕下方（蓄力条上方）。**五轮（手感优化）**：间距/半径抖动加大（gapJitter 0.3 / rJitter 0.18），**间距硬约束**——`gapMin: 2.5` 下限（否则摔落摊开的身体会楔在两块之间被来回推）+ `jumpLength(1)−3.5−prev.r−r` 上限（否则抖到接近最大跳距时 `chargeForDistance` 满格仍够不着、瞄准中心反而脱靶，余量 ≥3.5 因玩家从落点反算）；下压改「收集能量」（`config.energy` 压缩曲线 pow(p,1.6) + 能量光点螺旋吸入身体 + 满格脉冲，纯视觉）；头顶飘分 `src/scripts/toys/jump-floaters.ts`（Canvas 文字→Sprite，center 连击分 + bonus 彩蛋分分别飘字）；背景柔渐变 `#jp-bg` 双色块 blur(80px) 极慢椭圆漂移；**landOn 恢复双事件结构**（中心落地发 center 带连击分、彩蛋柱再追加 bonus 带彩蛋分，渲染层分别消费——合并成单条会破坏「中心落地必须发 center」的契约）；jump.astro 脚本主循环迁出到 `src/scripts/toys/jump-page.ts` 控页面行数。**六轮（视觉打磨）**：彩蛋柱四款 gift/cake/**honey 蜂蜜罐**(+7)/vinyl，抽签链按 gift→cake→honey→vinyl 累计；下压能量收集的粒子发射源 = 当前柱子顶面边缘（`chargeEnergy(blockX,blockY,blockZ,px,py,pz,p)` 六参签名），目标实时跟小人；**头顶飘分无底框、颜色 = 皮肤主色提亮（HSL L/S ≥0.55）**，spawn 带色参；分数显示单独立在左上角 `#jp-big-score`（果冻粉渐变 + bump Q 弹动画，HUD 不再有分数 stat）；皮肤配色约定升级为「必须一眼鲜艳」（建模 S 0.62~0.8、SKIN_COLORS 特效主色同步提鲜）；背景柔渐变三色块 opacity 0.72 才肉眼可见（0.55 太淡看不出，用户实测反馈）。**八轮（卡闪根治 + 修向）**：**落地帧严禁三项操作**——Canvas 绘制/纹理上传（floaters 纹理按分值表 GAINS 初始化预生成，运行时 spawn 只换指针）、强制 reflow（toast/scoreBump 用 WAAPI `animate()` 不走 class+void offsetWidth）、每帧 new Vector3（复用向量）；**spinner 空翻轴必须转本地系**（spinner 挂在已转 playerYaw 的 player 里，世界轴要 applyAxisAngle(Y,-yaw) 否则转向后前翻歪成侧翻）；小人朝向 playerYaw 指数插值跟随 dir（落地转向不瞬转）；装饰防穿模 = syncBlocks 建装饰前 decorHitsAnyTile 全块距离检查（90° 转向后旧装饰会恰落新路径块位）；**地图渐变落在地面色**（正交相机下用户看到的地图是地面平面，CSS 背景层只在天上）；ACES 会把小光点压灰，能量类发光粒子必须 `toneMapped: false`；彩蛋柱六款 gift/cake/honey/mushroom/vinyl/coffee 总率 20%，toast 与飘分一律不带 emoji（用户拍板「加分只加分」）。**九轮（转向/卡闪终修）**：**小人朝向永远读「当前块→下一块」目标方向而非引擎 dir**（dir 在落地瞬间已改但下一块是旧方向预生成的，跟 dir 转必然提前一格）；**预生成纹理 ≠ 预上传**，必须 `renderer.initTexture()` 开局预热（否则首次使用才 texImage2D 上传 GPU，落地帧卡一次）；**Android 上 vibrate 多段 pattern 掉帧**，落地震动一律单次短震；生成器 r/gap 全程 [1.6,2.5]/[2.5,8] 均匀随机不随分数变（用户拍板「远近大小彻底随机」，难度曲线已删）；地面色随分数每 30 分一档渐变（smoothScore 指数逼近）；切后台 visibilitychange 强制 onUp 防蓄力挂死
- **接水管通电游戏的核心逻辑在 `src/games/connect/`，纯逻辑零 DOM/BOM 依赖**：关卡生成用逆向生成树保证每关有解，关卡号 → 固定种子 → 布局（无限关卡零内容成本）。改游戏逻辑只动这个目录，网页 `src/pages/toys/connect.astro` 只做渲染；小程序复刻逻辑层原样拷贝，只写渲染/存储/分享适配层，契约见 `frontend/connect-miniapp-contract.md`
- **Astro scoped CSS 对 JS 动态插入的 DOM 无效**：`innerHTML` 拼出来的元素没有 `data-astro-cid-*` 属性，`.class .child` 形式的 scoped 选择器不匹配，样式必须包 `:global()`。接水管页面因此踩过管道全不可见的坑
- **grid 布局里 `1fr` 会被子组件 min-content 撑开**：需要 `minmax(0,1fr)` + 子组件 `min-width/height:0` + `overflow:hidden` 三件套；flex 居中容器里 `aspect-ratio` 无尺寸基准，正方形尺寸要用 JS 按容器算
- **对象 spread 顺序陷阱**：`{...p, 增量, ...tool(p)}` 中 `tool(p)` 若返回完整对象会冲掉增量；放最前面展开。接水管通关存档恒为 0 的 bug 即此因，已加回归测试 `scripts/test-connect.mjs`（用 esbuild 打包 TS 逻辑层直接 node 跑，不引入测试框架）
- **玄学工具与叙事模拟游戏的固定架构（小六壬/周易/人生/宫斗四个玩具已验证）**：逻辑层 `src/games/<name>/` 自包含（types/rng/config/engine/progress，零 DOM/BOM，整目录可拷贝复刻小程序），页面 `src/pages/toys/<name>.astro` 只做渲染；随机一律用各自 rng.ts 的 mulberry32 按 (seed, rngPos) 流式取数，状态 JSON 可序列化直接存 localStorage 续玩；结局/成就用 id 表配置在 config.ts；esbuild 自测脚本 `scripts/test-<name>.mjs` 必须包含「全流程随机模拟 + 不变量断言（数值越界/现金非负/回合上限）」两件套；页面动态 DOM 样式一律 `:global()`。农历换算统一走 `src/games/xiaoliuren/lunar.ts` 桥接（lunar-typescript，闰月按当月论）
- **割草幸存者游戏在 `src/games/survivor/`**：纯逻辑零 DOM/BOM（types/rng/config/engine/progress/render/audio），网页 `src/pages/toys/survivor.astro` 只做 Canvas 渲染。核心约定：状态原地推进（几百实体每帧复制会 GC 抖动）、动态 DOM 样式必须 `:global()`。自测 `scripts/test-survivor.mjs`（同 esbuild 方案）。**二轮用户否定了全屏自动吸经验**：必须手动走过去捡，经验球永久保留有上限；**三轮补充**：拾取圈默认可见且随等级/磁力变大（`pickupRadius()` 逻辑与渲染共用）、圈内球带飞入动画、飞刀开局只有一条弹道、Boss 由时间进度条走满触发且刻度点刷怪潮、关卡难度/时长随关卡递增、进图 CSS 旋转 90° 强制横屏（`orientation.lock` 仅尽力而为，拖拽需旋转坐标换算）。**四轮补充**：顶栏只留关卡进度条+⚙️设置，HUD 改 `position:absolute` 悬浮层不占布局高度、canvas 尽量铺满；⚙️/ESC 打开设置弹窗时 `paused` 冻结 `loop`（不 step/不消费事件/不推进特效），弹窗含本局信息/继续/音乐/退出，结算后不叠开；**连杀播报已删除**（`combo` 帧事件与横幅移除，`combo/maxCombo` 仅留结算/存档）；怪海霸屏 `MAX_ENEMIES=700`/`MAX_ORBS=800`、怪物血伤速上调、AOE/穿透增强、渲染 `inView()` 视口裁剪；**升级预算守恒** `1+19=20=4×5`，`SKILL_MAX_LEVEL=5`/`maxMasteredSkills()=4`，满级技能不进卡池、已选 4 个后不再给新技能、20 级 `evolve` 只放特效；**指数经验曲线** `xpForLevel(lv)=round(5×1.23^(lv-1))` 严格递增（总 1089）；经验球附近合并 value、撞上限淘汰时 `carry` 并入新球保经验守恒；**彻底移除 hitstop**（顿帧整帧 return 会吞 `s.time`、拖住进度条、Boss 永不出），命中反馈改用受击闪白+震屏。**五轮（260203）：飞刀转基础武器**（`skills.blade` 恒 0 不进卡池/徽章，`bladeCount/Dmg/Pierce/Cd` 按人物等级取数）；**100 级长线成长** `MAX_LEVEL=100`/`UPGRADE_EVERY=5`（每 5 级弹卡共 20 次=4×5 预算守恒），经验曲线 `round(2.2×1.022^(lv-1))+max(0,lv-80)`（总约 950，100 级严格递增数学上不可行，低中级允许同值）；**数值配比** lv1 技能对 grunt(30 血)「重伤不秒、2 次命中杀」；**前期刷怪放缓**（1 只/波、间隔 0.75s 起）；**6 主题地图 + 关卡词条**（`THEMES`/`themeOf` 循环换皮、`mutationsOf` 固定抽 1 条纯数据乘区、渲染层氛围粒子）；**六轮（260303）：弹卡节流** `CARD_GAP=5s` 战斗时间（`gainXp` 只排队 `pendingLevels`，`step` 在 `cardCd<=0` 时统一弹卡，连升不连环打断、20 点预算守恒不变）；**经验曲线二调** `xpForLevel=round(2.2×1.024^(lv-1))+max(0,lv-80)`（LV5 首卡 ~10 经验/~10s、LV10 第二张 ~24 经验，总 ~1010；前期降档缺口靠增长率补回，尾部线性项别动）；**首卡战斗保底**（无战斗技能时卡池排除磁力）；**首页关卡列表**（`renderLevelList` chips：已过/当前可点、未解锁 disabled，删除手输框）；**伤害全局乘区** `levelDmgMul(levelId)=1+(n-1)×0.35` 在 `damageEnemy` 唯一入口统一乘算（玩家输出随关卡与怪血同步放大、游戏内配比恒定，飘字显示放大后数字）；**Boss 血 `32000×(1+0.35n)`** 与伤害乘区同系数（Boss 战时长恒定，基数按满级输出标定，实测 9.5~15.5s）；**渲染层弹卡由 loop 按状态驱动**（`upgrades` 非空即 `showCards()`，不依赖 levelup 事件——节流弹出的卡没有对应事件，靠事件会死锁冻结，线上实踩）；**七轮（260303）：卡池扩到 12 技能**（新增 laser 激光束/nova 圣光新星/poison 剧毒沼泽/mine 地雷阵，一局仍练满 4 个；毒沼复用 Tornado 实体 `kind:'poison'` 定点不吸附、地雷是静态 Bullet `blastRadius` 踩中引爆走 `explodeMine`）；**弹卡张数** 技能位没定满前 4 张/定满后 3 张（`rollUpgrades` 整池洗牌取前 N，八轮由 5 张改 4 张）；技能徽章悬浮层移右下角。**八轮（261203）：拾取圈只随磁力核心变大**（`pickupRadius(magnetLv, mul)` 去掉等级参数，基础恒定 46；「随等级变大」是用户否定的旧设计）；**弹卡 4 张**（技能位没定满前 `rollUpgrades` 取前 4 张，5 张手机挤出屏幕）；**强化节奏不展示**（HUD「强化 LV.5」与设置弹窗「下次强化」已删，每 5 级弹卡机制内部保留）；**关卡技能分化**（Boss 技能包 `bossKitOf` 递进解锁：ring→aim→charge→summon，弹幕伤害乘 damageMul 原写死已修；小兵特性 `enemyTraitOf` 第 2 关起按池轮换 haste/dash/regen/split——正弦散列在整数点分布不均，必须轮换制；charge 一段式 chargeT 0.9s 前 0.35s 蓄力停顿后 0.55s ×6 冲撞）；**激光改瞬发光束**（`fireLaser` 点线距命中 + `laserBeam` 帧事件 + 渲染 `fx.beams`，不再发飞行弹）。详见 `workflow/260202-survivor-game.md` 与 `workflow/done/` 下的 `260203-survivor-round5.md`、`260303-survivor-round6.md`、`261203-survivor-round8.md`。**九轮（261203）设计审计**（只设计不改代码）：Canvas 把设备像素当世界单位、未按 dpr 缩放，高分屏元素缩半、视野翻倍、58~62% 的怪屏幕内刷出（此前浏览器实测全是 dpr=1 桌面预览，没发现）；环绕光球命中冷却复用 `Enemy.flash` 字段，与其它技能共存时几乎不触发；贴边刷怪被 clamp 到玩家身边；词条仍是正弦散列（前 60 关「冷凝」17 次）；`levelDmgMul` 不含词条，「坚壳」关小怪由两刀变三刀，是第 4、6 关通关率骤降的直接原因。体验层：屏幕内怪数越打越少（后段中位 3~7 只）、每局 19 张卡且 80% 被 5 秒节流卡着点弹、满级技能对击杀增量 ≤6%、逐关通关率锯齿（第 10、14 关近 0%）。**自测的「无敌 + 经验球瞬移」口径不能用于难度与节奏结论**（其 Boss 战 8.7~15.5 秒不代表真实对局的 11~46 秒），标定一律用走位机器人 + 线上固定种子。完整诊断、重做规格、待用户确认的 4 项变更与分阶段计划见 `workflow/261203-survivor-round9-design.md`，开发此游戏前必读；「需确认」项未获确认前对应阶段不得开工
