# dsh-design-mode

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 加一个
**设计模式**：一个把「做个页面」变成「交付一个能打开的文件」的 agent 预设。

它在输入框的预设选择器里多一项。选中后 agent 换成一套固定的六段流程，带一份
整理好的 token 契约和两个脚本；对其他模式没有任何影响。

```
你     ▸ 做个开在老巷子里的咖啡烘焙店落地页

设计   ▸ 方向：paper —— 温暖、有触感、像印刷品
         token：从 paper/tokens.css 原样贴入 56 个 token 的 :root
         规则：anti-ai-slop、typography、typography-hierarchy、color
         写入   xiangshen-coffee-roastery.html   （44 KB，424 处 var()）
         导出   .out/*.pdf、.out/*.png
         自查   两轮，同一轮内改完
```

注意它**没有**做的事：没有问你要哪个风格，没有给你三个配色挑，也没有给你描述
一个它根本没画的页面。

---

## 它带来什么

**它在标准模式之上，不是替掉标准模式。** 标准模式的每一样能力都在：计划模式、
子 agent 与工作流、目标、定时任务、todo、网页抓取、present、Office 文档、
插件管理、上下文压缩。这里只是**再加一段设计流程**、换掉开场人设。你原来会用
的那些工具，在设计模式里一个都不少。

**六段流程**（`design-mode` 技能）：定方向 → 绑 token → 载入规则 → 组装 →
自查并在同一轮修掉 → 交付。技能卡只在选中设计模式时出现，其他模式看不到。

**内置 152 套设计系统。** Stripe、Linear、Vercel、Notion、Apple、Figma、
Airbnb、BMW、Ferrari、Spotify，以及风格类系统：`brutalism`、`editorial`、
`bento`、`paper`、`minimal`、`glassmorphism`、`neobrutalism`、`dithered`、
`trading-terminal`、`journal`。每套是 `DESIGN.md`（用文字描述的设计语言）加
`tokens.css`（真正起约束作用的 56 个 token 的 `:root` 块）。其中 82 套带
**Agent Prompt Guide**，里面是可以直接抄的组件提示词，精确到 px 和 hex。

**`scripts/token-map.mjs`** —— 你手上已经有 token（Figma JSON、CSS 自定义属性、
Tailwind 配置），它按**角色证据**而不是颜色接近度映射到某套系统；判断不了的写进
`unmatched.json` 并给理由，而不是瞎猜。

```bash
node <skill>/scripts/token-map.mjs --source tokens.json --target stripe --out token-map/
```

**`scripts/handoff.mjs`** —— 通过无头 Chrome 导出 PDF 与多宽度 PNG，并打印一份
结构自检：token 是否绑定、`var()` 引用是否都声明过、有没有外部资源、区块是否
可识别、`<h1>` 是否只有一个。

```bash
node <skill>/scripts/handoff.mjs --artifact page.html --full-page --verify
```

---

## 安装

```bash
dsh plugin --profile web add dsh-design-mode
```

然后开一个**新会话**，点输入框旁边的模式按钮，选 **设计**。（已经有对话内容的
会话不能切预设，这是 Harness 的规则，不是插件的行为。）

卸载：

```bash
dsh plugin --profile web remove dsh-design-mode
```

需要 DeepSeek Harness `>= 0.2.2-rc.1 < 0.3.0`、Node `^22.19.0 || >= 24`。它组合
的 19 个官方 `@deepseek-ai/dsh-*` 包声明为 `peerDependencies`，用的是 Harness
自带的那一份，不会重复下载。

---

## 怎么用好它

设计模式是刻意「有主见」的。它会：

- **自己选**一个方向并用一句话说明，而不是问你；
- 把 token 块**原样**贴进去，之后只写 `var(--accent)`，token 块之外不出现裸 hex；
- 产出**一个自包含 HTML 文件**，`file://` 直接能打开，没有 CDN、没有框架、没有构建；
- 从工艺、批评、品牌、可访问性、文案五个维度**自查**，并在同一轮修掉；
- 结尾给出文件路径、它选的方向、两三条老实说「下一步可以做什么」。

它不会给自己打十分制的分，不会虚构一排有名有姓的评审，也不会拿一份设计系统
文档当成交付物。

### 换成你自己的品牌

把 token 文件或品牌网址丢给它，它会绑你的而不是内置系统。`token-map.mjs` 是这件事
里确定的那一半：说清映射上了什么、没映射上什么、为什么。

---

## 包里有什么

| 路径 | 内容 |
| --- | --- |
| `cordis.patch.yml` | 预设声明：16 个插件行，包含技能 provider |
| `skills/design-mode/SKILL.md` | 六段流程 |
| `skills/design-mode/design-systems/` | 152 套系统 + `INDEX.md` 目录 + `ATTRIBUTION.md` |
| `skills/design-mode/references/` | 11 份规则手册（字体、颜色、UX 定律、表单、无障碍、RTL、状态覆盖、反 AI 味、动效） |
| `skills/design-mode/scripts/` | `token-map.mjs`、`handoff.mjs`，零依赖 |
| `locale/en.json`、`locale/zh.json` | 商店元数据 |
| `docs/DETAIL.md`、`docs/preview.svg` | 插件详情文档与特性图 |
| `icon.svg` | 插件图标 |

## 许可

Harness 集成部分 MIT。规则手册与 152 套设计系统来自
[OpenDesign](https://github.com/nexu-io/open-design)（Apache-2.0），见
[ATTRIBUTION.md](ATTRIBUTION.md)。以品牌命名的系统是风格参考，不是官方素材。
