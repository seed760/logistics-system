# 多仓补货课堂演示：今天发的货，哪天才能救急？

一个中心仓给五个区域仓补同一种商品。每天先预测七天需求，再考虑路上已有的货、运力和库存，决定今天发多少。两套预测模型共用同一个调度器，面对同一批顾客请求。**目前可比较 LightGBM 与 GNN，传统订货点规则（ROP）尚未接入。**

**[课堂讲稿与实验结果](docs/05-classroom-demo.md) · [离线回放入口](frontend/index.html) · [数据与接口契约](docs/04-data-and-interface-contract.md)**

![错峰促销第 11 天：苏州需求 37 箱，两个方案分别欠 15 和 16 箱](docs/images/suzhou-replay.png)

## 五分钟演示

本地已有 `vendor/echarts/echarts.min.js` 时，双击 `frontend/index.html` 即可，演示不需要服务器或网络。新克隆的仓库不含第三方包，先按下方说明准备 `frameworks`。网页默认播放 35 天完整回测；`sample_replay_bundle.json` 是 14 天导入示例，不用于下文比较。

1. **提问**：选「错峰促销」，点第一个关键事件。苏州要 37 箱，B 今天比 A 多发一箱，为什么反而多欠一箱？
2. **倒回去算**：7 月 4 日两组都发 21 箱，两天后抵达。7 月 6 日期初 A 比 B 多 1 箱现货，因此分别欠 `37−1−21=15` 和 `37−0−21=16` 箱。当天新发的 13 和 14 箱到 7 月 8 日才入库。
3. **对照**：切换「平稳需求」并重新选 7 月 6 日苏州，需求降至 18 箱，双方都不欠货。切回「错峰促销」，打开「预测关联」；橙色虚线传的是历史信息，绿线粗细表示顾客需求，实发量另列。
4. **总结**：切到「策略双图」看两组库存演变，再看顶部全周期结果。两个场景里 LightGBM 方案的即时满足率更高、总成本更低。公开销量测试中 GNN 误差较低，但去掉邻仓消息反而更低。两项实验回答不同问题。

## 设计文档

- [多仓补货课程设计方案](多仓补货课程设计方案.md)
- [传统 ROP 补货与缺口优先分配](docs/01-rop.md)
- [LightGBM 预测与 HiGHS 滚动优化](docs/02-lightgbm-highs.md)
- [GNN 预测与共享 HiGHS 优化](docs/03-gnn-highs.md)
- [Stockpyl 接入约定与小例实测](docs/stockpyl-integration.md)
- [公共数据来源和版本](data/README.md)

## 获取已锁定的文件

请在 Python 3.11 或以上环境执行。脚本用标准库下载并校验文件，无需提前安装包。完整下载及解包后约占 128 MB（122 MiB）。

```powershell
. .\scripts\use_local_env.ps1
# 只演示页面可将 all 换成 frameworks，并用同一分组校验
python scripts/fetch_inputs.py all
python scripts/fetch_inputs.py --verify-only
```

只需要数据或平台文件时，可以分别使用 `data` 或 `frameworks`。数据落到 `data/raw/freshretailnet-50k/`，Stockpyl 安装包放在 `vendor/stockpyl/`，ECharts 的浏览器脚本与许可证放在 `vendor/echarts/`。原始数据、依赖和缓存保留在本项目的忽略目录。

## 从头训练、仿真与核对

在项目根目录准备好 `all` 后执行。已有环境可跳过创建、安装两步。回测约定与指标解释见[课堂讲稿](docs/05-classroom-demo.md)。

```powershell
. .\scripts\use_local_env.ps1
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe scripts/run_backtest.py
.\.venv\Scripts\python.exe -m pytest -q
```

脚本先在终端打印公开销量评估，再独立训练箱数模型，重写 `configs/scenarios/*.json` 和 `frontend/data/replay_bundle.json`、`replay_bundle.js`。只做演示无需重跑；重跑会更新生成时间。这里的城市、仓址、成本与箱数是教学设定，不是企业实际订单。
