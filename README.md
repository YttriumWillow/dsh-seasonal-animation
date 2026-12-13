# dsh-seasonal-touches

给 DeepSeek Harness 的输入框加上四季特效：冬天积雪结霜、春天花瓣、夏天萤火虫、秋天落叶。

灵感来自 Antigravity（反重力）的冬季主题 Seasonal touches，这里在 DSH 上复刻并扩展成了四季。
已在 DSH Desktop 0.2.2-rc.5 与 0.3.0-rc.1（Windows）上实测通过。

## 效果

**冬** · 雪脊堆在输入框上沿，框内结霜，打字时霜会融化；清空或发送时一阵风把积雪吹飞

![冬](docs/seasons/winter.png)

**春** · 花瓣飘落，框内开出小花

![春](docs/seasons/spring.png)

**夏** · 萤火虫，框内金色微光

![夏](docs/seasons/summer.png)

**秋** · 落叶，鼠标划过会把它吹开

![秋](docs/seasons/autumn.png)

以上均为 DSH 桌面端实机截图。

「吹飞」那一阵风由引擎参数控制（直接挂载引擎时传）：`gustDuration`（风锋扫过雪脊的秒数，默认 0.5）、`gustDensity`（雪尘数量倍率，默认 1）、`gustSpeed`（水平速度倍率，默认 1）、`gustLift`（扬起高度倍率，默认 1）。

## 安装

### 桌面端

1. 左侧面板打开 **插件**。
2. 点右上角 **+ 添加插件**。
3. 在输入框里填仓库地址（也可以填本地目录的绝对路径）：
   ```
   https://github.com/YttriumWillow/dsh-seasonal-animation
   ```
4. 点 **安装**。没开 HMR 时需要重启 DSH 桌面端才生效。

### Web 端

同样在侧边栏 **插件 → + 添加插件** 里填上面的地址安装，然后重启 `dsh web`。

### 命令行（进阶，普通用户不推荐）

```bash
# 桌面端：必须用桌面端自带的 dsh 命令（菜单「管理 dsh 命令…」安装到 PATH）
dsh plugin --profile desktop add github:YttriumWillow/dsh-seasonal-animation

# Web 端
dsh plugin --profile web add github:YttriumWillow/dsh-seasonal-animation
```

卸载：`dsh plugin --profile <desktop|web> remove dsh-seasonal-touches`

仓库已提交构建产物 `lib/`，从 GitHub 安装不需要额外批准构建脚本。

## 实现方式

会话页的输入框走 **官方槽位**：插件在 `conversation.input.overlay` 注册一个 React 组件，组件自己渲染两块 canvas、Hide / ⚙ 按钮和右键触发条，再把这些节点交给引擎去画。宿主的输入框卡片只被读取几何（位置、宽高、圆角），不再被改样式或插入节点。

- **天空带**（雪脊 / 飘雪）画在卡片上沿往上 101px 的画布上，`z-index: -1`。
- **霜层**铺满卡片内部。
- **右键**雪脊走官方 `useContextMenu` + `contextMenus` 服务，弹出的是宿主自己的菜单（隐藏 / 季节 / 主题配色 / 强度 / 图层）。
- **打字融霜**读官方 `useInput` 的草稿长度，不再扫描输入框 DOM。
- **颜色**跟随 `--dsw-*` 主题变量；深浅色用一个隐藏探针读主题变量的计算值判断。

空白新会话页（`sessionId === undefined`）宿主不渲染 overlay 锚点，官方槽位在这一页没有位置，所以这一页仍然用旧的 DOM 挂载兜底（扫描没有 `[data-composer-overlay]` 的卡片）。有会话的卡片不会走兜底。

### 层级结论（DSH Desktop 0.2.2-rc.5 实测）

- **霜层在文字和工具栏下面、在卡片背景上面。** 霜层排在卡片的第一个子元素位置，紧跟卡片背景绘制；宿主的草稿文字放在 `position: relative` 的容器里，天然画在霜层之上。工具栏行是普通流内元素，默认会被霜盖住，所以插件样式表里补了一条 `[data-composer-card] > :last-child { z-index: 0 }`，把工具栏行提到霜层之上（`z-index` 对 flex 子项生效，不需要改 `position`）。
- **天空带在任务 / 接管面板下面。** 卡片本身不是层叠上下文，天空层的负 `z-index` 会落到 composer seat 的最底层：画在 seat 自己的背景之上、宿主面板和卡片之下，所以飘落的粒子不会挡住任务面板（图层优先级调成 0 以上才会盖到面板上）。

## 使用

- 鼠标移到输入框上方的特效区域会出现 `Hide`（以及 `⚙`，如果设置里打开了）；点过 Hide 之后只能到 **设置 → 季节特效** 用开关恢复。
- 右键雪脊弹出宿主菜单，可以快速切季节 / 主题 / 强度 / 图层，或隐藏特效。
- 点击输入框上方的特效区域会爆一团雪，并把那里的雪脊打出缺口；连点只会把雪打掉，不会让雪越下越多。
- `⚙` 打开设置浮层（圆角、霜层等细项）；**设置 → 季节特效** 里有全部选项。
- 特效默认画在 DSH 自己的任务面板下面（`zIndex: -1`），不会被飘落的粒子挡住。

## 开发

```bash
node scripts/build.mjs         # 重新生成 lib/
node scripts/test-bundle.mjs   # 离线验证 bundle：仿真宿主 DOM/CSS + 假 React + 假 slots（需要 Chromium/Edge）
node scripts/shot-seasons.mjs  # 在模拟宿主里渲染四季预览（输出到 docs/seasons-sim/，已忽略）
```

`src/` 源码 · `lib/` 构建产物 · `engine/` 引擎副本 · `cordis.patch.yml` bundle patch。

本仓库是 [agent-seasonal-animation](https://github.com/YttriumWillow/agent-seasonal-animation) 的 DSH 插件独立版。