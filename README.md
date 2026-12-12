# logistics-system

区域需求冲击下的多仓补货课程设计。第一版用 Stockpyl 推进库存和运输，用 ECharts 回放仓网逐期状态。比较传统 ROP、LightGBM 加滚动优化、GNN 加同一滚动优化三套策略。

## 设计文档

- [多仓补货课程设计方案](多仓补货课程设计方案.md)
- [传统 ROP 补货与缺口优先分配](docs/01-rop.md)
- [LightGBM 预测与 HiGHS 滚动优化](docs/02-lightgbm-highs.md)
- [GNN 预测与共享 HiGHS 优化](docs/03-gnn-highs.md)
- [Stockpyl 接入约定与小例实测](docs/stockpyl-integration.md)
- [公共数据来源和版本](data/README.md)

## 获取已锁定的文件

请在 Python 3.11 或以上环境执行。脚本用标准库下载并校验文件，无需提前安装包。完整下载及解包后约占 128 MB（122 MiB）。

```sh
python scripts/fetch_inputs.py all
python scripts/fetch_inputs.py --verify-only
```

只需要数据或平台文件时，可以分别使用 `data` 或 `frameworks`。数据落到 `data/raw/freshretailnet-50k/`，Stockpyl wheel 放在 `vendor/stockpyl/`，ECharts 的浏览器脚本与许可证放在 `vendor/echarts/`。原始数据和第三方包由脚本重建。源码和配置留在 Git，训练环境与完整输出优先放远端。

当前阶段交付指定版本的输入与调度设计。仿真、训练和展示页面的实现状态见 [agent.md](agent.md)。
