# Model Soup（模型汤）

[English](README.md) · **简体中文**

一款用 LLM 厂商 Logo 玩的物理合成小游戏：把 Logo 投进烧杯，两个相同 Logo 碰到一起就合成下一级。别让任何 Logo 从烧杯里溢出，目标是合成出 Claude。

**[在线游玩 Model Soup](https://chiyolyn.github.io/model-soup/)**

每个 Logo 都按真实外轮廓碰撞，而不是统一套一个圆。它们会翻倒、卡进缝隙、互相撬动，一次合成还可能引发连锁反应。

> 灵感来自 ガンジー 的 [合成巨颚（Salmon Learn NW）](https://salmon-learn-nw.gungee.jp/zh-hans/drop/)。本项目不使用原游戏的任何图片、音频、文案或代码。

## 特性

- **12 级合成链**：HY → Ant Ling → MiniMax → Qwen → Meta → Grok → DeepSeek → Z.ai → Kimi → OpenAI → Gemini → Claude
- **不规则碰撞体**：每个 Logo 都是离线生成的 Matter.js 复合刚体，凹洞已封口，覆盖度由脚本校验
- **固定步长物理**：60 Hz，每步 2 个子步，避免尖细部分高速穿透
- **溢出判负**：没有高度警戒线，只有 Logo 真正从杯口滚出去才结束游戏
- **晃动彩蛋**：每局 3 次轻摇；单局达到 1000 分解锁一次加盖疯狂旋转
- **自定义合成顺序**：合成链可拖动重排，顺序按版本分别保存
- **两种皮肤**：线稿与水彩
- **4 种语言**：English、繁體中文、简体中文、日本語，首次打开按系统语言自动选择
- **移动端适配**：竖屏与横屏布局、触摸拖动，已在 iPhone SE 及 iPhone 14–18 Pro 视口实测
- **本地存档**：保存进度与最高分，刷新后可继续

## 快速开始

需要 Node.js 20.19+（Vite 7 的要求）。

```bash
git clone https://github.com/chiyolyn/llm-logo-drop.git
cd llm-logo-drop
npm install
npm run assets   # 从资产库生成 Logo 与碰撞体
npm run dev
```

打开 **http://127.0.0.1:5173/clamp.html** 即可游玩。

在同一 Wi‑Fi 下用手机试玩：

```bash
npm run dev -- --host 0.0.0.0 --port 5174
# 手机访问 http://<电脑局域网IP>:5174/clamp.html
```

## 玩法

| 输入 | 行为 |
|---|---|
| 鼠标移动 / 触摸拖动 | 瞄准 |
| 点击 / 松手 | 投下 |
| `←` `→` | 微调落点 |
| `空格` / `↓` | 投下 |
| `R` | 重新开始（需确认） |

**计分**：合成出第 *n* 级得 *(n−1)·n/2* 分，即 1、3、6……合成 Claude 得 66 分。两个 Claude 相碰会一起消失，额外得 **78 分**。随机投放只出现前 5 级。

## 页面

| 页面 | 用途 |
|---|---|
| `clamp.html` | **正式版**（机械夹爪） |
| `index.html` | 备选视觉（滴管），存档独立 |
| `clamp.html?debug=1` | 跳过入场、可指定等级，按 `H` 显示碰撞体 |
| `debug.html` | 审核全部 15 个 Logo 的碰撞体（叠加、旋转、通过/需修改记录） |
| `sandbox.html` | 自由物理测试场，任意 Logo、任意尺寸 |

URL 参数：`?bg=line` / `?bg=watercolor`，`?surface=panel` / `?surface=beaker`。

## 技术栈

TypeScript · [Vite](https://vitejs.dev/) · [Matter.js](https://brm.io/matter-js/) · Canvas 2D · [poly-decomp](https://github.com/schteppe/poly-decomp.js) · [d3-contour](https://github.com/d3/d3-contour) · [sharp](https://sharp.pixelplumbing.com/)（构建期）

## 目录结构

```
├── clamp.html, index.html      # 游戏入口（夹爪版 / 滴管版）
├── debug.html, sandbox.html    # 碰撞体审核与物理测试场
├── src/
│   ├── game.ts                 # 物理、规则、计分、存档（LogoGame）
│   ├── main.ts                 # HUD、合成链编辑、对话框
│   ├── clamp.ts                # 在 main.ts 之上叠加夹爪视觉
│   └── i18n.ts                 # 多语言文案
├── asset-selection.json        # 选用哪些 Logo、对应等级与源文件
├── assets/llm-logos/           # 原始 Logo 资产库（含 sources.json 出处）
├── sources/collision-*.svg     # 手工调整的碰撞专用形状
├── public/                     # 生成的 Logo、colliders.json、字体
├── tools/                      # 资产构建与物理验证脚本
└── docs/DESIGN.md              # 完整游戏设计文档
```

## 开发

```bash
npm run dev       # 开发服务器
npm run assets    # 重新生成 public/logos 与 public/colliders.json
npm run build     # 类型检查 + 生产构建到 dist/
npm run preview   # 本地预览生产构建
```

构建使用相对路径（`base: './'`），`dist/` 可以部署在任意子目录，包括 GitHub Pages。

### 调整 Logo 与碰撞体

- 不要修改 `assets/llm-logos/` 里的原始文件。要调整碰撞体，请在 `sources/` 新增或修改碰撞专用 SVG，并在 `asset-selection.json` 中用 `collision_asset` 引用。
- 修改 `asset-selection.json` 或 `sources/` 后，需要重新运行 `npm run assets`。
- 提交碰撞体或物理改动前，请先跑验证脚本：

```bash
node tools/check-coverage.mjs   # 碰撞体与视觉图的覆盖度，欠覆盖必须保持 0%
node tools/check-pockets.mjs    # 封闭孔洞缺口检测，结果应为 none
node tools/sim-game.mjs         # 无头 200 次随机投下模拟，用于物理回归
```

### 已知限制

拥挤堆叠时，物体偶尔会互相嵌入几秒，然后自行弹出。这是 Matter.js 复合刚体在多向接触冲突下的固有弱点，与碰撞体描边无关。动手修复之前，请先看 [CONTRIBUTING.md](CONTRIBUTING.md) 的「已知物理限制」一节，里面列了已经试过的方案。

## 参与贡献

欢迎提交 Issue 和 PR，贡献者会列入游戏内致谢名单。详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

代码与原创内容采用 [CC BY-NC 4.0](LICENSE) 授权：需署名，禁止商用；欢迎非商用的学习、修改与二次创作。

各厂商 Logo 及商标归各自所有者所有，仅作识别用途，**不在**本许可范围内。

作者 **chiyo** · [X @Chiyo_memo_](https://x.com/Chiyo_memo_)
