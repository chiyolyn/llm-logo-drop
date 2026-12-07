# 贡献指南 / Contributing

> Issues and PRs are welcome in English or Chinese. Please run the verification scripts below before submitting collider or physics changes.

欢迎贡献（含 Issue 与 PR），贡献者将列入游戏页面致谢名单。代码与原创内容以 CC BY-NC 4.0 授权（禁止商用，署名即可，详见 `LICENSE`）。

## 上手

```bash
npm install
npm run assets   # 从 assets/llm-logos/ 重建 logo 与碰撞体
npm run dev      # 本地开发，夹爪版入口 /clamp.html
npm run build    # TypeScript 检查 + 生产构建
```

## 验证工具（改碰撞体/物理前必跑）

- `node tools/check-coverage.mjs`：碰撞体 vs 视觉图覆盖量化（欠覆盖必须保持 0%）。
- `node tools/check-pockets.mjs`：碰撞体封闭孔洞缺口检测（应为 none）。
- `node tools/sim-game.mjs`：无头模拟，直接加载并运行 `src/game.ts`（DOM 打桩），规则始终与游戏一致。默认 5 个随机种子各投 200 次，输出嵌入弹出的落点质量、脱出踢次数、深接触时长、合成生成位置和物理耗时。
  - `--seeds=40` 或 `--seeds=3,7`、`--drops=100`、`--interval=500`：种子、投下次数、投下间隔（毫秒）。
  - `--embed`：把每个小 logo 放进每个大 logo 里（共 2376 种摆法），各跑 3 秒，检查能否弹出。
  - `--game=src/game.before.ts`：测另一份 game.ts，用于前后对比；加 `--verbose` 列出每个异常事件。
  - 局面对扰动很敏感，单种子差异不说明问题；比较深接触时长、得分这类整局指标至少用 100 个种子。

## 已知物理限制（排查结论，勿重复踩坑）

挤压型瞬态嵌入（拥挤堆叠下碰撞体互相穿透几秒到几十秒后自行弹出）是 matter-js 对 compound body 多向接触约束冲突的固有弱点，**不是描边问题**（所有 logo 碰撞体欠覆盖均为 0%）。已验证的事实：

- 孤立场景（三体挤压、口袋投放）求解完全正常；问题只在拥挤堆叠下出现。
- 已尝试且无效/不采纳：脱出阈值调参（已采用 1.5px）、位置微挪 nudge（随机模拟中指标更差）、摩擦系数对齐参考游戏值（5 种子均值无显著方向）、提高迭代数（更差）、开启 sleeping（冻结嵌入）。
- 持久的深度嵌入由 `ejectEmbeddedPieces` 处理（任意 logo）：向 8 个方向加正上方试探，选与其他块重叠最少且不太远的位置，沿墙和地板滑动而不进入。
- 合成时新块常有约 15% 生成在墙或地板里（最深约 23px），但求解器基本在一步内推回，之后速度与正常生成无异；把生成位置夹回烧杯内没有可测的改善，未采用。
- `releaseTrappedContacts` 的速度踢（仅 zai/xai）关掉后，120 种子的深接触时长无显著变化；暂时保留。
- 遗留方向：浅而持久的接触（2px 到弹出阈值之间，多见于 xai、deepseek、zai）、求解器级方案（自定义 position correction 或换求解器）。

