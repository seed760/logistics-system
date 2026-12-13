# 多仓补货课堂演示：今天发的货，哪天才能救急？

一个中心仓给五个区域仓补同一种商品。每天先预测七天需求，再考虑路上已有的货、运力和库存，决定今天发多少。两套预测模型共用同一个调度器，面对同一批顾客请求。**目前可比较 LightGBM 与 GNN，传统订货点规则（ROP）尚未接入。**

**[课堂讲稿与实验结果](docs/05-classroom-demo.md) · [离线回放入口](frontend/index.html) · [预测动画](frontend/models.html) · [数据与接口契约](docs/04-data-and-interface-contract.md)**

![错峰促销第 11 天：苏州需求 37 箱，两个方案分别欠 15 和 16 箱](docs/images/suzhou-replay.png)

## 第一组接入：移动平均与再订货点（ROP）

组员只需实现[传统补货规则](docs/01-rop.md)，按[接口约定第 3 节](docs/04-data-and-interface-contract.md#3-组员交付规范传统规则组rop接入接口)提交策略与单测。**不用下载公开销量数据，不用重训模型，也不要运行 `run_backtest.py` 覆盖场景。**

| 正式仿真输入 | 共同历史 | 评测区间 | 五仓总需求（核对用） |
| --- | --- | --- | ---: |
| [错峰促销](configs/scenarios/staggered_promo.json) | 每仓 14 天 | 2024-06-26 至 07-30 | 3,654 箱 |
| [平稳需求](configs/scenarios/steady_demand.json) | 每仓 14 天 | 2024-06-26 至 07-30 | 3,363 箱 |

1. 每个场景从头运行一次 [`run_simulation(scenario, policy)`](src/logistics/sim_engine.py)。场景提供期初库存、在途、上游到货、运力、运输天数和成本。`frontend/data/sample_replay_bundle.json` 是页面演示样例，不是评测输入。
2. 策略名为 `rop`。每天的 `decide(ctx)` 只用[接口](src/logistics/contracts.py)提供的信息，`ctx.demand_history` 含起始历史和截至昨天的请求。禁止提前读今天和未来的需求，也不要用正式场景的结果调参。
3. 返回 `PolicyDecision(planned_shipments=...)`，列出中心仓当天向 R1 至 R5 各发多少整箱，零也要写。若要评估自己的七天预测，另在 `diagnostics['forecast_7d']` 返回各仓从当天起的七个预测值；不传时引擎会用近 14 天均值填充。
4. 用 [`summarize(records, scenario)`](src/logistics/replay.py) 统一计算满足率、欠单和成本。对比的是整套补货方案，发货量和后续库存允许不同。单比预测时要对齐仓库、预测发起日和预测跨度。

两份文件固定的是**评测样本**。动画中的 29,120 个 LightGBM 训练目标来自另行生成的 32 段仿真；[训练入口](scripts/run_backtest.py)固定生成种子和验证集，不在仓库里另存整张训练特征表。

## 五分钟演示

本地已有 `vendor/echarts/echarts.min.js` 时，双击 `frontend/index.html` 即可，演示不需要服务器或网络。新克隆的仓库不含第三方包，先按下方说明准备 `frameworks`。网页默认播放 35 天完整回测；`sample_replay_bundle.json` 是 14 天导入示例，不用于下文比较。

1. **提问**：选「错峰促销」，点第一个关键事件。苏州要 37 箱，B 今天比 A 多发一箱，为什么反而多欠一箱？
2. **倒回去算**：7 月 4 日两组都发 21 箱，两天后抵达。7 月 6 日期初 A 比 B 多 1 箱现货，因此分别欠 `37−1−21=15` 和 `37−0−21=16` 箱。当天新发的 13 和 14 箱到 7 月 8 日才入库。
3. **对照**：切换「平稳需求」并重新选 7 月 6 日苏州，需求降至 18 箱，双方都不欠货。切回「错峰促销」，打开「预测关联」；橙色虚线传的是历史信息，绿线粗细表示顾客需求，实发量另列。
4. **总结**：切到「策略双图」看两组库存演变，再看顶部全周期结果。两个场景里 LightGBM 方案的即时满足率更高、总成本更低。公开销量测试中 GNN 误差较低，但去掉邻仓消息反而更低。两项实验回答不同问题。

## 预测动画：7 月 4 日能猜到苏州的高峰吗？

从回放页顶部进入「预测动画」，也可以直接双击 `frontend/models.html`。可自动播放、暂停、调速、拖动进度或按左右方向键逐步讲解。动画固定使用内置的 35 天仿真案例，不跟随回放页导入的其他 JSON。

- **LightGBM**：第一棵树的实际分裂路径、样本数和叶子贡献，随后展示逐棵累加的预测。淡出的是这次没有走的分支。后续树形为简图。
- **GNN**：先看真实第一批训练数据更新前后的平均绝对误差和逐轮验证曲线，再看苏州预测时的记忆值、邻仓加权和七天预测。网络层的圆点数为示意，数据来自模型运算。
- **高峰复盘**：两个场景共用训练好的箱数模型。苏州两轮响应分别滞后上海 1 天、南京 4 天；训练时的错峰间隔仅为 1 至 2 天。按两天运输时间对齐预测与需求，最后再解释欠单。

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
# 如需重建讲解数据：复用箱数模型的训练流程，核对苏州七天预测后仅更新 model_lesson.js
.\.venv\Scripts\python.exe scripts/export_model_lesson.py
.\.venv\Scripts\python.exe -m pytest -q
```

脚本先在终端打印公开销量评估，再独立训练箱数模型，重写 `configs/scenarios/*.json` 和 `frontend/data/replay_bundle.json`、`replay_bundle.js`。只做演示无需重跑；重跑会更新生成时间。这里的城市、仓址、成本与箱数是教学设定，不是企业实际订单。
