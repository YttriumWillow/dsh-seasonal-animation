# dsh-seasonal-touches

给 DeepSeek Harness 的输入框加上四季特效。已在 DSH Desktop 0.2.2-rc.5（Windows）上实测通过。

## 效果

**冬** · 雪脊堆在输入框上沿，框内结霜，打字时霜会融化

![冬](docs/seasons/winter.png)

**春** · 花瓣飘落，框内开出小花

![春](docs/seasons/spring.png)

**夏** · 萤火虫，框内金色微光

![夏](docs/seasons/summer.png)

**秋** · 落叶，鼠标划过会把它吹开

![秋](docs/seasons/autumn.png)

> 截图由 `scripts/shot-seasons.mjs` 用真实 bundle 在 DSH 形态的模拟宿主里渲染生成。

## 安装

仓库已提交构建产物 `lib/`，从 GitHub 安装不需要额外批准构建脚本。

### 桌面端

1. 桌面端菜单里打开 **管理 dsh 命令…** → **安装**，把 `dsh` 命令注册到 PATH（只需一次）。
2. **完全退出桌面端**（含托盘图标）。
3. 在终端执行：

   ```bash
   dsh plugin --profile desktop add github:YttriumWillow/dsh-seasonal-animation
   ```

   也可以装本地目录：`dsh plugin --profile desktop add ./dsh-seasonal-animation`
4. 重新打开桌面端。

`desktop` profile 归 Electron 所有，npm 版 CLI 会拒绝管理它，必须用桌面端自带的 `dsh` 命令。

### Web 端

```bash
dsh plugin --profile web add github:YttriumWillow/dsh-seasonal-animation
dsh web
```

也可以在侧边栏 **插件** 页 → **添加插件** → **安装第三方插件**，填同一个地址或本地目录；桌面端与 Web 端共用这套插件页。

卸载：`dsh plugin --profile <desktop|web> remove dsh-seasonal-touches`

想锁定版本，在地址后面加 `#<commit>`。

## 使用

- 鼠标移到输入框上方的特效区域会出现 `Hide`；点过之后只能到 **设置 → 季节特效** 用开关恢复。
- 右键雪脊快速切季节；**设置 → 季节特效** 里可调季节、主题、强度、圆角、图层优先级。
- 特效默认画在 DSH 自己的任务面板下面（`zIndex: -1`），不会被飘落的粒子挡住。

## 开发

```bash
node scripts/build.mjs         # 重新生成 lib/
node scripts/test-bundle.mjs   # 离线验证 bundle（需要 Chromium/Edge）
node scripts/shot-seasons.mjs  # 重新生成 docs/seasons/ 截图
```

`src/` 源码 · `lib/` 构建产物 · `engine/` 引擎副本 · `cordis.patch.yml` bundle patch。

本仓库是 [agent-seasonal-animation](https://github.com/YttriumWillow/agent-seasonal-animation) 的 DSH 插件独立版。