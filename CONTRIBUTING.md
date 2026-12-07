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
- `node tools/sim-game.mjs`：无头随机投下模拟（matter-js 直跑 200 次投下），输出脱出踢次数、深穿透事件统计，用于物理回归。

## 已知物理限制（排查结论，勿重复踩坑）

挤压型瞬态嵌入（拥挤堆叠下碰撞体互相穿透几秒到几十秒后自行弹出）是 matter-js 对 compound body 多向接触约束冲突的固有弱点，**不是描边问题**（所有 logo 碰撞体欠覆盖均为 0%）。已验证的事实：

- 孤立场景（三体挤压、口袋投放）求解完全正常；问题只在拥挤堆叠下出现。
- 已尝试且无效/不采纳：脱出阈值调参（已采用 1.5px）、位置微挪 nudge（随机模拟中指标更差）、摩擦系数对齐参考游戏值（5 种子均值无显著方向）、提高迭代数（更差）、开启 sleeping（冻结嵌入）。
- 遗留方向：通用化脱出机制（白名单→任意持久深度接触对）、位置微挪替代速度踢的更温和实现（需防二次穿透守卫）、求解器级方案（自定义 position correction 或换求解器）。

