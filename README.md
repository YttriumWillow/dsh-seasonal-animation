# dsh-seasonal-touches

给 DeepSeek Harness 的输入框加上四季特效：冬天积雪结霜、春天花瓣、夏天萤火虫、秋天落叶。

灵感来自 Antigravity（反重力）的冬季主题 Seasonal touches，这里在 DSH 上复刻并扩展成了四季。
已在 DSH Desktop 0.2.2-rc.5（Windows）上实测通过。

## 效果

**冬** · 雪脊堆在输入框上沿，框内结霜，打字时霜会融化

![冬](docs/seasons/winter.png)

**春** · 花瓣飘落，框内开出小花

![春](docs/seasons/spring.png)

**夏** · 萤火虫，框内金色微光

![夏](docs/seasons/summer.png)

**秋** · 落叶，鼠标划过会把它吹开

![秋](docs/seasons/autumn.png)

以上均为 DSH 桌面端实机截图。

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

## 使用

- 鼠标移到输入框上方的特效区域会出现 `Hide`；点过之后只能到 **设置 → 季节特效** 用开关恢复。
- 右键雪脊快速切季节；**设置 → 季节特效** 里可调季节、主题、强度、圆角、图层优先级。
- 特效默认画在 DSH 自己的任务面板下面（`zIndex: -1`），不会被飘落的粒子挡住。

## 开发

```bash
node scripts/build.mjs         # 重新生成 lib/
node scripts/test-bundle.mjs   # 离线验证 bundle（需要 Chromium/Edge）
node scripts/shot-seasons.mjs  # 在模拟宿主里渲染四季预览（输出到 docs/seasons-sim/，已忽略）
```

`src/` 源码 · `lib/` 构建产物 · `engine/` 引擎副本 · `cordis.patch.yml` bundle patch。

本仓库是 [agent-seasonal-animation](https://github.com/YttriumWillow/agent-seasonal-animation) 的 DSH 插件独立版。