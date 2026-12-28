# Herdr Project Console

一个面向 [Herdr Desktop](https://herdr.dev) 的 Project Console：**项目是主体，Agent 是资源**。它把本地 `mctl` 的项目注册表变成清晰、安静的项目工作区。

在 Herdr Desktop 0.1.21（macOS）上开发。

<p align="center"><img src="docs/screenshots/en-dark.webp" width="960" alt="Herdr Project Console — English, dark theme"></p>
<p align="center"><sub>English · dark · 使用虚构 demo 数据</sub></p>

## 截图

| English | 中文 |
|---|---|
| ![English dark](docs/screenshots/en-dark.webp) | ![中文深色](docs/screenshots/zh-dark.webp) |
| ![English light](docs/screenshots/en-light.webp) | ![中文浅色](docs/screenshots/zh-light.webp) |

四张图使用同一份虚构 demo 数据，覆盖 English / 中文与 dark / light 四种组合。

## 功能

- **项目组合**：安静/等待状态句、生命周期筛选、项目行（目标、Pipeline、时间线、Team、状态），以及 `New project`。
- **项目工作区**：`Overview · Pipeline · Tasks · Agents · Activity`。阶段可推进/重开，任务可完成/重开，状态可切换；Done 需要全部阶段完成，并由 `mctl` 校验。
- **等待项与收件箱**：决定 / 确认 / 异常等待项；消息发送使用两步确认。Agent pool 列出未归属项目的 live agent。
- **Agents 与角色**：按项目查看角色、打开终端、从 Agent pool 添加/替换/移除角色。
- **Projects 侧栏**：独立 sidebar 模块，读 `mctl proj ls --json`；可展开项目自己的 Agents，可折叠自己的 section header。
- **主题与响应式**：所有颜色来自 Herdr `theme()` token；`readableTheme` 保证次要/状态文字在深浅主题下达到 AA；1120px 内容列与 1040 / 860 / 680 断点。
- **导航性能**：项目列表摘要先立即渲染，`proj show` 详情后台刷新；重新进入项目复用 detail 缓存；tab 切换与返回同步完成。

## 主题

亮/暗主题、不同配色都只使用 Herdr 的语义 token，不写死颜色。次要文字对比度会按当前背景自动校正，状态色使用 `working / blocked / done / idle` 而不是 ANSI 调色板。

## 安装

```sh
cp -R mods/project-console mods/project-console-projects ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/project-console
herdr-app check ~/.config/herdr-app/mods/project-console-projects
herdr-app do tab.new '{"name":"项目","mod":"project-console"}'
```

可选 sidebar：复制自己的 layout，在 `sidebar-lists` 里加入一个 block，`id` 为 `projects`、`content.mod` 为 `project-console-projects`（建议 `min: 36`），然后放到 Spaces / Agents 上方。仓库**不包含**内置 layout JSON，也不包含或修改原生 Spaces / Agents 模块。

依赖：

- `mctl` CLI 在 `PATH` 中（或通过 layout block 的 `props.mctlPath` 指定）。本项目不自带 `mctl`。
- `mctl` 需要支持 `proj ls --json`、`proj show <slug> --json` 以及 `proj new/update/*-stage/*-task/*-member`、`ask`、`decide`、`note`、`send` 等写命令。
- 只通过 `mctl` 读写项目数据，不直接修改项目文件，不联网、不发遥测。

## 已知边界

- 仓库只包含 `project-console` 和 `project-console-projects` 两个模块；Herdr 原生 Spaces / Agents 模块不在此仓库中，也没有为它们打 patch。
- 不包含 `mctl` CLI，也没有一键安装脚本；需要自己准备 `mctl` 与 data root。
- 在 macOS + Herdr Desktop 0.1.21 上验证；其他平台未测。
- 没有 telemetry、云同步或多人协作。

## 开发

```sh
npm test
herdr-app check mods/project-console
herdr-app check mods/project-console-projects
```

模块由纯 Node 测试覆盖：数据格式化/主题对比度在 `console-core.js`，Herdr 视图在 `main.js` 与拆分出的 view/action 模块。模块结构见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

MIT，见 [LICENSE](LICENSE)。
