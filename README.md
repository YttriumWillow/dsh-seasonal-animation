# dsh-seasonal-touches

把 Seasonal Touches 挂到 DeepSeek Harness 输入框上的**标准 DSH 插件**。
已在 DSH Desktop 0.2.2-rc.5（Windows）上实测通过。

> 本仓库是 [agent-seasonal-animation](https://github.com/YttriumWillow/agent-seasonal-animation)
> 里 DSH 插件的独立版本：插件源码 + 构建产物 + 引擎副本，可以单独 clone / 安装 / 重新构建。
> 其他宿主（Antigravity 风格输入框、终端版）请看主仓库。

![DSH 里的效果](docs/dsh-corner-zoom.png)

## 符合标准的部分

| 要求 | 本包 |
| --- | --- |
| `package.json` 声明 `dsh.client.platform: "web"` | ✅ |
| 导出 `./client` bundle | ✅ `exports["./client"] → ./lib/client.js` |
| bundle 是「惰性 CJS 工厂」：`window.__ModuleLoader__.load({ id, factory: (require) => {...} })` | ✅ `id` 取包名；`react` 走平台种子表（external），引擎内联 |
| 客户端插件导出 `inject`（服务名）+ `apply(ctx, config)` | ✅ `inject = ['slots']` |
| 用 `ctx.effect` 管理生命周期 | ✅ 卸载时自动 `destroy()` |
| 宿主侧有可加载入口（Loader entry） | ✅ `lib/index.js`（空壳，客户端半侧干活） |
| 用 bundle patch 插入条目 | ✅ `cordis.patch.yml` 的 `- insert:` |
| 声明 `dsh.compatibility.dshReleases` | ✅ `0.2.2-rc.5: compatible` |

## 安装 / 卸载（官方 CLI）

```bash
git clone git@github.com:YttriumWillow/dsh-seasonal-animation.git
"D:\Program Files\DSH-Desktop\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "<克隆出来的目录>"

# 卸载
"D:\Program Files\DSH-Desktop\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop remove dsh-seasonal-touches
```

装完**重启 DSH 桌面端**即可。profile 里是软链（`link:`），所以改完代码重新
`node scripts/build.mjs` 再重启就生效。

## 结构

```
package.json                dsh.bundle.patch / dsh.client / dsh.compatibility / exports
cordis.patch.yml            bundle patch：- insert: [{ id: seasonal-touches, name: dsh-seasonal-touches, config }]
src/index.js                宿主半侧（空壳）
src/client.cjs.js           浏览器半侧源码（register 进 conversation.composer.dock）
lib/index.js                构建产物（宿主）
lib/client.js               构建产物（浏览器 bundle，__ModuleLoader__.load 包装）
engine/seasonal-touches.js  零依赖 Canvas 引擎（构建时内联进 lib/client.js）
scripts/build.mjs           零依赖构建（等价于 tsdown 的 clientBundle 预设）
scripts/test-bundle.mjs     离线验证（假 React + 假 slots + DSH 风格 DOM）
tools/cdp.mjs               测试用的极简 CDP 客户端
tsdown.client.config.ts     官方工具链的等价构建配置（参考用）
```

构建：`node scripts/build.mjs`（零依赖，等价于 tsdown 的 `clientBundle` 预设）。
离线验证：`node scripts/test-bundle.mjs`（需要本机有 Chromium/Edge；模拟截图写到
`docs/screenshots/`，该目录已被 `.gitignore` 忽略）。

## 工作方式

1. 客户端 `apply(ctx)` 起一个 `ctx.effect`：用 `MutationObserver` + 1.2s 轮询扫描
   `[data-composer-card]`，给每个输入框卡片挂一份引擎。
   （不用 `conversation.composer.dock` 槽位，因为它只在有会话时渲染——新会话空状态页会漏掉。）
2. 霜层铺在卡片**内部**（`card` / `ridgeBox` 都是该卡片）；
   天空层挂在 **composer seat**（`[data-composer-seat]`，卡片与任务/接管面板的共同祖先）上，
   用 `z-index: -1` + `isolation: isolate`，所以 DSH 自己的面板一律画在特效**上面**，不会被飘落粒子遮挡。
   （挂在卡片父元素上是不够的——任务面板是它的兄弟节点，层级压不住。）
3. 卡片节点被替换/移除时自动重挂或 `destroy()`；effect 卸载时全部清理。
4. 另一个 `ctx.effect` 往 `settings.section` 注册设置页「季节特效」。

## 默认值（针对 DSH 调过）

| 项 | 默认 | 说明 |
| --- | --- | --- |
| `cornerRadius` / `frostRadius` | `20` | 实测最贴合 DSH 输入框的可见圆角（卡片 CSS 变量是 `--dsw-radius-panel: 28px`）。设置里仍可选「自动」 |
| `settingsButton` | `false` | ⚙ 默认隐藏；设置页里有开关，右键雪脊也有「设置…」入口 |
| `zIndex` | `-1` | 天空层在宿主面板之下 |
| 图层优先级（设置页可调） | `-1` | -2…6 滑块；负数 = 画在任务面板下面，正数 = 画在上面 |

## 设置页（设置 → 季节特效）

| 项 | 说明 |
| --- | --- |
| 启用 | 等同右上角 Hide 按钮（状态存 `seasonal-touches.dsh.hidden`） |
| 季节 | 自动 / 冬 / 春 / 夏 / 秋 |
| 主题配色 | 自动 / 深色 / 浅色 |
| 强度 | 粒子数量倍率 0.3–2.5 |
| 雪脊圆角 | 0–48px 滑块 + 「自动」（读卡片圆角）。拖动即时生效，方便目测后定值 |
| 霜层圆角 / 内缩 / 透明度 | 调试用：霜层默认贴卡片圆角；这三项可以单独调，方便定位对齐问题 |
| 显示 ⚙ 设置按钮 | 关掉后 ⚙ 不再出现，只能在本页面调（成品建议保留这个开关） |

配置存在 `localStorage['seasonal-touches.dsh.config']`；bundle patch 里的 `config` 只在首次运行时作默认值。
控制台调试：`__dshSeasonalTouches`（已挂载的 effect 数组）、`__dshSeasonalTouchesConfig.set({...})`。

另外特效自己还带一个 **⚙ 设置气泡**（在 Hide 按钮旁边，鼠标悬停特效区域时出现），
内容与设置页一致，两边通过同一个配置存储保持同步——所以即使某个 DSH 版本不渲染
`settings.section`，也仍然能调季节 / 主题 / 强度 / 圆角。

## Hide / Show 的行为（按需求）

- 鼠标悬停**特效区域**（输入框上方）才出现 `Hide` 与 `⚙`；停在输入框里不出现。
- 点 `Hide` 之后**不显示 Show 按钮**，只能在设置里用「启用」开关恢复。
- 这次恢复（第二次启用）之后，**Hide 按钮不再出现**——之后只由设置里的开关控制。
  想找回：设置气泡里的「恢复悬停 Hide 按钮」，或控制台 `__dshSeasonalTouches.forEach(f => f.resetDismissed())`。

## 注意

- **Hide 按钮只在特效区域（输入框上方）悬停时出现**；鼠标停在输入框里不会显示，避免打字时误触。
- 右键雪脊也能快速切季节（自带小菜单）。
- 换季/隐藏状态存在 `localStorage`（`seasonal-touches.dsh.hidden`）。