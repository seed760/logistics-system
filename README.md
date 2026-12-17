# 多仓补货课堂演示：今天发的货，哪天才能救急？

**U 盘汇报**：只复制 `dist/多仓补货课堂汇报.html`，用新版 Edge 或 Chrome 双击打开。方向键翻页，F 切换全屏。第 5 页仓网地图下方可以分别打开回放、两套图解和更多动画。每个链接新开标签页，主汇报、回放日期和动画页码独立保留。切回汇报后，第 6–9 页讲四次迭代，第 10 页总结。演示不需要网络、Python 或本地服务。

[十页汇报源文件](frontend/presentation.html)和原回放入口仍依赖旁边的资源。更新讲稿、图表或回放数据后需重新打包。项目根目录执行：

```powershell
. .\scripts\use_local_env.ps1
# 首次构建若缺少 vendor/echarts，请先联网执行 python scripts/fetch_inputs.py frameworks
python scripts/build_classroom.py
```

打包只用 Python 标准库。便携文件包含 ECharts 及许可、演示页和本地数据，不提交到 Git。

一个中心仓给五个区域仓补同一种商品。每天先预测七天需求，再考虑路上已有的货、运力和库存，决定今天发多少。**同星期均值、LightGBM、GNN 三种预测方法共用同一个 HiGHS 调度器和 Stockpyl 库存仿真器。** 内置回放提供同星期均值和两个学习模型的 v0.1.0（本仓公告）、v0.2.0（增加其他仓日历）、v0.3.0（增加促销时间差）、v0.4.0（沿用 v0.2.0 日历，低估按双倍计罚），共九个选项，任选两项对照。

**[课堂讲稿与实验结果](docs/05-classroom-demo.md) · [离线回放入口](frontend/index.html) · [预测动画](frontend/models.html) · [数据与接口契约](docs/04-data-and-interface-contract.md)**

![错峰促销第 11 天：苏州需求 37 箱，两个方案分别欠 15 和 16 箱](docs/images/suzhou-replay.png)

[补充实验：本仓知道促销后，还需要看其他仓的日历吗？](docs/06-calendar-experiment.md) 在「错峰促销」点「07-04 苏州发货决策」，再切「计划内错峰」，看本仓公告的作用。选择版本区间，点「LightGBM 版本对比」或「GNN 版本对比」。同模型默认比较 v0.2.0 和 v0.4.0。在「错峰促销」点「GNN 版本对比」，看日均库存多 7.66 箱、全期少缺 130 箱的取舍。选择 v0.2.0 → v0.3.0，点「07-17 南京活动收尾」可回看增加时间差的尝试。

## 三组共用一张考卷

第一组不需要训练，预测周六就把本仓前两个周六的需求相加再除以二。第二组用决策树，第三组用图神经网络。三组把各仓的七天预测交给同一套优化程序，按相同的运力、成本和库存规则决定发货。原先的再订货点（ROP，库存过低时触发补货）会连分货方式一起改变，不再单列为对照组。

| 正式仿真输入 | 共同历史 | 评测区间 | 五仓总需求（核对用） |
| --- | --- | --- | ---: |
| [错峰促销](configs/scenarios/staggered_promo.json) | 每仓 14 天 | 2024-06-26 至 07-30 | 3,654 箱 |
| [平稳需求](configs/scenarios/steady_demand.json) | 每仓 14 天 | 2024-06-26 至 07-30 | 3,363 箱 |

每个场景、每个方案均从相同起点独立运行。决策时只看到截至昨天的实际需求及已知日历。版本迭代参考了先前的回测表现，最佳训练轮次由验证集决定。这些重复使用的场景适合展示改进过程，不能视为独立的新测试。后续库存可以不同，因为各自的发货决策会改变明天的状态。详见[七天预测与求解接口](docs/04-data-and-interface-contract.md)和[统一指标](src/logistics/replay.py)。

两份文件固定的是**评测样本**。动画中的 29,120 个 LightGBM 训练目标来自另行生成的 32 段仿真；[训练入口](scripts/run_backtest.py)固定生成种子和验证集，不在仓库里另存整张训练特征表。

## 五分钟演示

本地已有 `vendor/echarts/echarts.min.js` 时，双击 `frontend/index.html` 即可，演示不需要服务器或网络。新克隆的仓库不含第三方包，先按下方说明准备 `frameworks`。网页默认播放 35 天完整回测；`sample_replay_bundle.json` 是 14 天导入示例，不用于下文比较。

1. **提问**：选「错峰促销」，点「07-06 苏州到货验收」。苏州要 37 箱，B 今天比 A 多发一箱，为什么反而多欠一箱？
2. **倒回去算**：7 月 4 日两组都发 21 箱，两天后抵达。7 月 6 日期初 A 比 B 多 1 箱现货，因此分别欠 `37−1−21=15` 和 `37−0−21=16` 箱。当天新发的 13 和 14 箱到 7 月 8 日才入库。
3. **对照**：切换「平稳需求」并重新选 7 月 6 日苏州，需求降至 18 箱，双方都不欠货。切回「错峰促销」，打开「预测关联」；橙色虚线传的是历史信息，绿线粗细表示顾客需求，实发量另列。
4. **换传统组**：把 A 切到「同星期均值 + HiGHS」。错峰场景苏州在 7 月 4 日预测 6 日要 `(19+17)/2 = 18` 箱，实际要 37 箱。切到 11 日，看它又把 13 日估成 `(17+37)/2 = 27` 箱，实际只要 19 箱。
5. **看全周期**：在同星期均值和两个 v0.1.0 模型中，两条仿真路径上 LightGBM 的即时满足率最高、总成本最低，GNN 其次。点击[课堂讲稿](docs/05-classroom-demo.md)查看六组结果及适用边界。公开销量预测实验是另一张成绩单。

## 预测动画：7 月 4 日能猜到苏州的高峰吗？

回放页顶部的「LightGBM 动画」和「GNN 动画」都能打开 15 页图解版。两套都用苏州仓同一道题，左侧演示、右侧讲稿，原速各约 5 分钟，支持暂停、调速、全屏和左右键翻页。「更多动画」打开[详细课堂与复盘](frontend/models.html)。动画使用内置仿真案例，导入其他 JSON 不会改变讲解内容。

- **[LightGBM，图解版](frontend/lightgbm-talk.html)**：用 15 页讲苏州仓的一道预测题。先把四张旧单分两次，再沿同一张树图走一遍训练和预测。配有[提问和停顿建议](docs/05-classroom-demo.md#lightgbm-15-页图解版)。
- **[GNN，图解版](frontend/gnn-talk.html)** 左边看动画，右边读讲稿。开头两张图沿用详细课堂的正向计算和反向传播，随后讲记忆、边权与融合、预测、链式求导和参数更新。第 6 页可拖动查看 14 天的记忆变化。见[讲解提示](docs/05-classroom-demo.md#gnn-15-页图解版)。
- **[LightGBM，一分钟版](frontend/lightgbm-short.html)**：六幕示意动画，先看如何提取经验，再看如何把经验用在新题上。单个 HTML 可独立离线播放，不读取训练或回放数据。
- **LightGBM，22 步互动课堂**：前 5 步用仓库和箱子讲一条经验是怎么学来、怎么用的。第 6 步起拆开训练过程，第 10 步可用四条练习试切分界线，第 11 步猜先分出哪个仓，第 13、14 步看为什么用残差中位数。第 17 步看验证曲线，第 20 步切换前三棵树，第 22 步揭晓苏州当天的需求。
- **GNN，详细课堂** 先看仿真训练首批数据更新前后的平均绝对误差和逐轮验证曲线，再看苏州预测时的记忆值、邻仓加权和七天预测。网络层的圆点数为示意，数据来自模型运算。
- **高峰复盘**：两个场景共用训练好的箱数模型。苏州两轮响应分别滞后上海 1 天、南京 4 天；训练时的错峰间隔仅为 1 至 2 天。按两天运输时间对齐预测与需求，最后再解释欠单。

## 设计文档

- [多仓补货课程设计方案](多仓补货课程设计方案.md)
- [同星期均值预测与共享 HiGHS](docs/01-weekday-highs.md) · [原 ROP 设计与备用规则](docs/01-rop.md)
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
# 可选：先导出两种模型的预测轨迹，再复算 LightGBM 分裂、残差和验证曲线
.\.venv\Scripts\python.exe scripts/export_model_lesson.py
.\.venv\Scripts\python.exe scripts/export_lightgbm_lesson.py
.\.venv\Scripts\python.exe -m pytest -q
```

回测脚本先打印公开销量评估，再独立训练两种箱数模型，加入不需训练的同星期均值。它直接读取已保存的 `configs/scenarios/*.json`，只重写 `frontend/data/replay_bundle.json` 和 `replay_bundle.js`，不会重新生成考卷。只做演示无需重跑；重跑会更新生成时间。这里的城市、仓址、成本与箱数是教学设定，不是企业实际订单。
