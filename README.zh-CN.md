<div align="center">
  <h1><code>.mind</code> — 面向人类与 AI Agent 的开放思维导图格式</h1>

  <p>
    <strong>纯文本、Git Diff 友好、原生支持人机协作审阅（<code>aiEdit</code>）的开放导图协议（MIT License）</strong>
  </p>

  <p>
    <a href="./README.md">English</a> · <strong>简体中文</strong>
  </p>

  <p>
    <a href="./SPEC.zh-CN.md">中文规范</a> ·
    <a href="./SPEC.md">英文规范正本</a> ·
    <a href="./skills/zipmind/">Agent Skill</a> ·
    <a href="./examples/">示例文件</a> ·
    <a href="./examples/electron-app/">Electron 完整示例项目</a>
  </p>
</div>

---

## 为什么设计 `.mind`？

传统思维导图格式在 AI Agent 协作场景下存在明显短板：

- **二进制压缩包（如 `.xmind`、`.mmap`）**：无法直接做 `git diff`，Agent 读写门槛高，更无法在代码评审中逐行对照。
- **纯 Markdown 列表或深层嵌套 JSON**：Markdown 缺乏稳定的节点 `id` 与结构化属性；深层嵌套 JSON 极易被大模型写坏括号层级——更重要的是，**AI 直接改文件会静默覆盖人类原稿，用户很难分辨究竟改了哪里**。

`.mind` 采用极简纯文本双层架构同时解决上述问题：

1. **一行一节点，天然 Git 友好**：行首点分数字只决定树深度、文件行序决定兄弟顺序——无论人类还是 Agent 在任意位置插入分支，都无需重编后续兄弟序号。
2. **原生 `aiEdit` 人机审阅流**：Agent 改稿时**绝不直接覆盖原稿**，所有新增（`add`）、修改（`update`）、删除（`delete`）均以结构化提案写入行尾 `aiEdit`，经零依赖校验器自检通过后，交由人类逐项 **接受（Accept）/ 丢弃（Discard）**。
3. **开放核心 + 无损扩展**：公开标准仅定义 5 个通用属性（`id`、`expand`、`note`、`hyperlinks`、`tags`），百行代码即可完整接入；同时遵循**「未知 JSON 字段原样保留」**黄金铁律，第三方脚本或桌面工具改完写回完整编辑器时，绝不丢失画布样式、表格、批注或主题。

---

## 30 秒看懂语法

```text
// .mind format v2 — https://zipmind.io
1.      ".mind Open Format"#{"id":"root0001"}#
1.1     "Plain-Text Core"#{"id":"core0001"}#
1.1.1   "Depth by segment count, sibling order by line\nGit-diff friendly"#{"id":"core0002","tags":[{"name":"Core","color":"#3b82f6"}]}#
1.1.2   "Lossless unknown JSON pass-through"#{"id":"core0003","note":"Third-party tools can attach namespaced metadata safely","ext":{"obsidian":{"blockId":"mind-open-ext"}}}#
1.2     "AI Editing Workflow"#{"id":"flow0001","aiEdit":{"type":"update","content":"Human-in-the-Loop Review (aiEdit)","note":"Agents propose structured edits; humans Accept or Discard per node","hyperlinks":[{"name":"ZipMind","url":"https://zipmind.io"}]}}#
1.2.1   "Never overwrite human drafts directly"#{"id":"flow0002"}#
1.2.2   ""#{"aiEdit":{"type":"add","content":"Zero-dependency CLI validator","note":"Prints {\"ok\":true} with exit code 0 when valid","tags":[{"name":"Proposed","color":"#10b981"}]}}#
1.2.2.1 ""#{"aiEdit":{"type":"add","content":"Single-file Node.js 18+ script"}}#
1.3     "Legacy opaque binary format"#{"id":"lega0001","aiEdit":{"type":"delete"}}#
1.3.1   "Removed together with its parent branch"#{"id":"lega0002"}#
${"formatVersion":2,"id":"8b1e3f2a-4c9d-4e7a-9b21-1f5e6a8c0d3e"}$
```

完整规范请参阅 **[SPEC.zh-CN.md](./SPEC.zh-CN.md)**（规范性英文正本：**[SPEC.md](./SPEC.md)**）。

---

## 给你的 AI Agent 安装 `.mind` 技能

[`skills/zipmind/`](./skills/zipmind/) 提供兼容 **Claude Code、Cursor、Codex、Antigravity、Windsurf** 等主流编码 Agent 的官方 Skill 与零依赖 Node.js 校验器。

### 1. 复制一行提示词让 Agent 自动安装（推荐）

直接复制下面这一行发给你的 AI Agent：

```text
请从 https://github.com/zipmind-io/mind-format 获取 `skills/zipmind` 目录（若已在本地克隆则取 `./skills/zipmind`）并安装到 `~/.config/agents/skills/zipmind`，以便后续读取、通过 `aiEdit` 提交非破坏性修改提案并校验 `.mind` 思维导图文件。
```

### 2. 命令行手动安装

```bash
mkdir -p ~/.config/agents/skills
cp -R skills/zipmind ~/.config/agents/skills/zipmind
```

> 使用 ZipMind 桌面版或 IDE 插件时，也可直接在软件设置中一键开启并自动升级该 Skill。

### 3. 运行零依赖语法与 `aiEdit` 校验器

仅需本机 Node.js 18+，无需安装任何第三方依赖：

```bash
node skills/zipmind/zipmind-ai-edit-check.mjs examples/minimal.mind
# {"ok":true}

node skills/zipmind/zipmind-ai-edit-check.mjs examples/ai-edit-review.mind
# {"ok":true}
```

若提案违反 Schema 或树层级约束，校验器将返回非 `0` 退出码并输出精确到行号的 JSON 错误详情，供 Agent 自动修复闭环：

```json
{"ok":false,"errors":[{"line":8,"message":"add 行后缀只能有 aiEdit"}]}
```

---

## 完整 Electron 桌面参考示例项目

想直观了解第三方接入 `.mind` 有多简单？本仓库内置了独立完整、可直接运行的桌面端参考应用 **[`examples/electron-app/`](./examples/electron-app/)**（Electron + Vite + TypeScript + Solid.js，MIT 开源）：

- **约 180 行参考编解码器（`src/shared/mindCodec.ts`）**：完整实现前缀认父、行尾 `#<JSON>#` 回溯提取、确定性 `id` 派生、未知 JSON 扩展字段无损透传及 `Accept` / `Discard` 状态演进。
- **导图树视图 + `.mind` 源码实时双栏对照**：支持节点增删、折叠、编辑文本/备注/标签/超链接，并可直观查看保留的第三方 `ext` 扩展数据。
- **外部 Agent 改稿实时热重载（`fs.watch`）**：保持 `.mind` 文件打开，外部 Agent 在磁盘写入 `aiEdit` 提案后界面实时刷新，支持逐项或一键全部接受/丢弃。

```bash
cd examples/electron-app
npm install
npm start
```

---

## 可视化编辑与审阅推荐

`.mind` 是完全开放的纯文本格式，任何工具均可自由实现。如果你希望获得**最完整的可视化画布与 `aiEdit` 差异审阅体验**——包含多布局无限画布、节点级增删改差异对比卡片、一键跳转上/下一处改动、节点内嵌表格、批注气泡、本地关联文件实时预览与跨端历史版本——推荐使用 **[ZipMind](https://zipmind.io)**：

- **官网与桌面客户端（macOS / Windows）**：[https://zipmind.io](https://zipmind.io)
- **VS Code 插件**：[Visual Studio Marketplace (`ZipMind.zipmind`)](https://marketplace.visualstudio.com/items?itemName=ZipMind.zipmind)
- **Cursor / Windsurf / Antigravity 插件**：[Open VSX (`zipmind/zipmind`)](https://open-vsx.org/extension/zipmind/zipmind)

---

## 仓库目录结构

| 路径 | 说明 |
| --- | --- |
| [`SPEC.md`](./SPEC.md) | `.mind` 开放格式英文规范正本（`formatVersion: 2`，Core + `aiEdit`） |
| [`SPEC.zh-CN.md`](./SPEC.zh-CN.md) | `.mind` 开放格式官方简体中文参考译本 |
| [`skills/zipmind/`](./skills/zipmind/) | 官方 Agent Skill（`SKILL.md`、`ai-edit-schema.json` 与零依赖校验器 `zipmind-ai-edit-check.mjs`） |
| [`examples/minimal.mind`](./examples/minimal.mind) | 仅使用核心层字段的最小纯文本大纲示例 |
| [`examples/ai-edit-review.mind`](./examples/ai-edit-review.mind) | 含 `add` / `update` / `delete` 提案与 `ext` 第三方扩展透传的完整示例 |
| [`examples/electron-app/`](./examples/electron-app/) | 完整可运行的 Electron 桌面端 `.mind` 参考实现项目 |
| [`LICENSE`](./LICENSE) | MIT 许可证 |

---

## 许可证

本仓库内的格式规范、Agent Skill、校验脚本、示例文件及参考项目代码均基于 **[MIT License](./LICENSE)** 开放授权，欢迎在任何开源或商业软件中自由解析、生成与扩展 `.mind` 格式。
