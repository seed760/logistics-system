# 数据标准、组员接入规范与前后端 JSON 契约

本文件作为 `D:\物流` 项目的唯一接口基准，同时服务三条开发线：

1. **传统规则组（组员独立开发）**：按本文第 1–2 节实现策略函数与单测，交付后可直接挂入统一回测引擎与另外两组同口径对比。
2. **后端算法与仿真组（LightGBM + HiGHS、GNN + HiGHS）**：按本文第 1–3 节完成数据准备、模型训练、HiGHS 求解、Stockpyl 闭环执行，并产出符合第 4 节格式的回放数据包。
3. **前端可视化组（ECharts 6.0.0 离线回放页）**：按本文第 4–5 节开发可离线打开的交互回放页面，先基于符合本契约的示例数据包联调，再无缝接入后端真实回测产物。

---

## 1. 统一时钟、单位与口径

- **网络拓扑**：1 个中心仓（`center_id = "C0"`）+ 4–6 个区域仓（`R1`..`Rn`），单代表性 SKU，首版仅中心向区域单向发货，无区域间横向调拨。
- **时间与防泄漏**：`t`（整数索引，从 `0` 开始）为即将执行的决策期。调用第 `t` 期策略前，所有策略**只能读取截至 `t-1` 期末的观测数据**以及决策时已公布的未来日历/促销信息。
- **提前期与到货**：区域仓 `i` 的订单提前期为 `0`，运输提前期 `L_i >= 1`（整数日）。第 `t` 期实际发出的箱数，于第 `t + L_i` 期到货入库。
- **计量单位**：仿真闭环中的需求、库存、在途、发货量、欠单、运能与收货容量统一为**非负整数箱**；预测模型输出的 7 日需求可保留非负浮点数进入 HiGHS 求解器，最终发货量必须为非负整数箱。
- **履约顺序**：每期区域仓到货先清偿历史欠单，剩余现货满足当期新请求；未满足部分累积为期末欠单。未获分配的区域补货请求当期作废，下期重新计算。

---

## 2. 场景输入标准（供三组策略共用）

所有策略读取同一份场景定义文件（JSON），保证初始库存、上游到货、线路参数、外生需求路径与随机种子完全一致。首版至少内置两个预设场景：

- `staggered_promo`：**错峰促销场景**（部分先行区域仓先出现促销放量，关联区域仓滞后 1–2 日放量，用于展示跨仓信号提前预警的价值）。
- `steady_demand`：**平稳需求场景**（各区域仓围绕常态波动、无显著跨仓错峰冲击，用于验证模型在平稳期不会盲目过度备货）。

### 2.1 `scenario.json` 字段定义

```json
{
  "schema_version": "1.0.0",
  "scenario_id": "staggered_promo",
  "title": "错峰促销场景",
  "description": "A 仓先行放量，B/C 仓滞后 1-2 日跟进放量",
  "sku_id": "SKU_001",
  "unit": "box",
  "seed": 42,
  "horizon_days": 7,
  "dates": ["2024-06-26", "2024-06-27"],
  "center": {
    "node_id": "C0",
    "name": "华东中心仓",
    "coord": [121.47, 31.23],
    "initial_on_hand": 400,
    "daily_outbound_capacity": 180,
    "scheduled_inbound": [0, 120]
  },
  "regions": [
    {
      "node_id": "R1",
      "name": "上海前置仓",
      "coord": [121.40, 31.18],
      "lead_time": 1,
      "lane_daily_capacity": 60,
      "receiving_capacity": 150,
      "initial_on_hand": 35,
      "initial_backorder": 0,
      "initial_in_transit": [
        { "arrival_t": 0, "qty": 10 }
      ],
      "unit_transport_cost": 1.2,
      "unit_holding_cost": 0.25,
      "unit_backorder_cost": 5.0,
      "prior_daily_mean": 20.0,
      "prior_daily_std": 4.0
    }
  ],
  "forecast_graph_edges": [
    { "source": "R1", "target": "R2", "weight": 0.65 }
  ],
  "warmup_demands": {
    "R1": [18, 21, 19, 20]
  },
  "demands": [
    { "t": 0, "date": "2024-06-26", "by_node": { "R1": 22 } }
  ],
  "known_calendar_features": [
    {
      "t": 0,
      "date": "2024-06-26",
      "day_of_week": 2,
      "is_holiday": false,
      "announced_promo_by_node": { "R1": 1 }
    }
  ]
}
```

---

## 3. 组员交付规范：传统规则组（ROP）接入接口

负责传统规则组（详见 [docs/01-rop.md](01-rop.md)）的组员无需自己搭建 Stockpyl 仿真或前端，只需按以下 Python 接口实现策略类并交付源码与单元测试：

### 3.1 策略接口签名

```python
from dataclasses import dataclass, field
from typing import Any, Mapping, Protocol, Sequence


@dataclass(frozen=True)
class PolicyContext:
    t: int                                       # 即将执行的期索引 (0-based)
    date: str                                    # YYYY-MM-DD
    region_ids: Sequence[str]                    # 固定节点顺序，如 ["R1", "R2", ...]
    center_available: int                        # 中心仓本期确定可发库存（已含当期到货并受中心日发运上限约束）
    center_daily_outbound_capacity: int          # 中心仓日出库能力上限
    on_hand: Mapping[str, int]                   # 各区域仓截至 t-1 期末现货 OH_i
    backorder: Mapping[str, int]                 # 各区域仓截至 t-1 期末欠单 B_i
    in_transit: Mapping[str, Mapping[int, int]]  # 各区域仓既有在途 Q[i][arrival_t] (仅 arrival_t >= t)
    lead_times: Mapping[str, int]                # 各区域仓运输提前期 L_i
    lane_capacity: Mapping[str, int]             # 各线路日运能上限 U_i
    receiving_capacity: Mapping[str, int | None] # 区域收货容量（可为 None 表示不限）
    demand_history: Mapping[str, Sequence[int]]  # 暖启动 + 0..t-1 真实请求序列（严禁包含第 t 期）
    prior_mean: Mapping[str, float]              # 样本不足时的固定均值先验
    prior_std: Mapping[str, float]               # 样本不足时的固定标准差先验


@dataclass(frozen=True)
class PolicyDecision:
    planned_shipments: Mapping[str, int]         # {node_id: 本期计划发货非负整数箱数}
    diagnostics: Mapping[str, Any] = field(default_factory=dict)
    # diagnostics 建议包含每仓的 mu, sigma, ip, rop_s, target_S, raw_request, urgency_u, capped_request


class ReplenishmentPolicy(Protocol):
    name: str

    def decide(self, ctx: PolicyContext) -> PolicyDecision:
        ...
```

### 3.2 组员交付硬性验收条件

1. **键与类型**：`planned_shipments` 必须覆盖全部 `ctx.region_ids`，值为 `int` 且 `>= 0`。
2. **可行性约束**：
   - 对每个仓 `i`：`0 <= planned_shipments[i] <= ctx.lane_capacity[i]`；
   - 若设有 `receiving_capacity[i]`，须满足三组共同的保守预约上限：`planned_shipments[i] <= max(0, receiving_capacity[i] - on_hand[i] - sum(Q[i, u] for u <= t + L_i))`；
   - 总发货量 `sum(planned_shipments.values()) <= min(ctx.center_available, ctx.center_daily_outbound_capacity)`。
3. **回归用例**：
   - 复现 [docs/01-rop.md](01-rop.md) 中的 A/B 手算例子（中心可发 50、A/B 线路上限 30/25 时输出 `A=30, B=20`）；
   - 覆盖 `IP_i == s_i` 边界触发、全零需求、旧欠单优先、近到与远到在途区分、同分按仓号升序、中心库存为 0 时全零输出。
4. **无 C 盘写入**：单测不得写入系统临时目录（使用仓库根目录 `pytest.ini` 默认配置即可）。

---

## 4. 前后端回放数据 JSON 契约

后端回测完成后导出统一回放包，同时输出两份内容一致的文件：

- `frontend/data/replay_bundle.json`：标准 JSON 文件（供后端校验与前端文件选择器导入）。
- `frontend/data/replay_bundle.js`：离线包装脚本 `window.__REPLAY_BUNDLE__ = { ... };`，确保双击打开 `frontend/index.html`（`file://` 协议）时无需本地起服务即可直接加载完整数据。

### 4.1 顶层结构

```json
{
  "schema_version": "1.0.0",
  "generated_at": "2026-12-12T16:00:00+08:00",
  "project_title": "区域需求冲击下基于图神经网络的多仓库存预测与补货仿真",
  "data_source_note": "需求模式基于 FreshRetailNet-50K，仓网参数与箱数尺度为课程仿真设定",
  "scenarios": [
    {
      "scenario_id": "staggered_promo",
      "title": "错峰促销",
      "subtitle": "先行仓放量触发跨仓预警",
      "description": "...",
      "dates": ["2024-06-26", "2024-06-27"],
      "network": {
        "center": { "node_id": "C0", "name": "华东中心仓", "coord": [121.47, 31.23] },
        "regions": [
          { "node_id": "R1", "name": "上海前置仓", "coord": [121.40, 31.18], "lead_time": 1, "lane_daily_capacity": 60 }
        ],
        "transport_edges": [
          { "source": "C0", "target": "R1", "lead_time": 1, "capacity": 60 }
        ],
        "forecast_graph_edges": [
          { "source": "R1", "target": "R2", "weight": 0.65 }
        ]
      },
      "highlight_events": [
        {
          "t": 1,
          "date": "2024-06-27",
          "focus_node": "R2",
          "source_node": "R1",
          "title": "R1 先行放量，GNN 提前上调 R2 预测并触发补货"
        }
      ],
      "strategies": [
        {
          "strategy_id": "lightgbm_highs",
          "display_name": "LightGBM + HiGHS",
          "role": "baseline_ml",
          "available": true,
          "summary_metrics": {
            "instant_fill_rate": 0.912,
            "stockout_boxes": 48,
            "ending_backorders": 12,
            "transport_cost": 310.5,
            "holding_cost": 84.0,
            "total_cost": 634.5,
            "lead_time_mae": 3.82,
            "fallback_days": 0,
            "recovery_days": 2
          },
          "daily_records": [
            {
              "t": 0,
              "date": "2024-06-26",
              "center": {
                "on_hand_start": 400,
                "inbound": 0,
                "total_shipped": 95,
                "on_hand_end": 305
              },
              "solver": {
                "status": "optimal",
                "objective_value": 128.4,
                "mip_gap": 0.0,
                "used_fallback": false,
                "fallback_reason": null
              },
              "nodes": {
                "R1": {
                  "demand": 22,
                  "on_hand_start": 35,
                  "backorder_start": 0,
                  "inbound_arrivals": 10,
                  "planned_shipment": 25,
                  "actual_shipment": 25,
                  "demand_met_from_stock": 22,
                  "unmet_demand": 0,
                  "on_hand_end": 23,
                  "backorder_end": 0,
                  "in_transit_end": 25,
                  "forecast_7d": [21.4, 24.1, 23.0, 20.5, 19.8, 19.2, 18.9],
                  "actual_next_7d": [22, 28, 25, 21, 20, 19, 18],
                  "neighbor_signals": [
                    { "source": "R2", "weight": 0.45, "recent_delta_pct": 0.18 }
                  ]
                }
              }
            }
          ]
        }
      ]
    }
  ]
}
```

### 4.2 兼容传统规则组后续接入的约定

- `strategies` 数组支持 2 个或 3 个策略（`lightgbm_highs`、`gnn_highs`，以及后续接入的 `rop`）。
- 当 `rop` 尚未接入时，可不出现在 `strategies` 中或标记 `"available": false`，前端自动隐藏或置灰提示“待传统规则组接入”，不报错。
- `actual_next_7d` 在靠近场景末尾不足 7 天时，缺失项用 `null` 补齐，前端折线图自动断线处理。

---

## 5. 前端离线回放页核心功能清单

1. **顶部场景与策略栏**：一键切换 **「错峰促销」/「平稳需求」** 预设场景；支持并排对比任意两种可用策略（默认 `LightGBM + HiGHS` vs `GNN + HiGHS`）；保留“导入本地 JSON”按钮。
2. **全局 KPI 对比条**：并排展示即时满足率、缺货箱数、期末欠单、总成本（拆运输/持有/缺货）、提前期预测 MAE、回退天数，并高亮差值。
3. **时间轴控制器**：日期滑块、上一日/下一日、播放/暂停、速度切换，以及 `highlight_events` 关键事件跳转标签（方便答辩时一键跳到跨仓预警发生日）。
4. **双策略并排仓网演化图（ECharts）**：左右或切换视图展示中心仓与区域仓节点状态（正常/预警/缺货着色）、运输连线动态发货量、可开关叠加的“预测图关联边”。
5. **单仓因果链路抽屉/详情面板**：点击任意区域仓后，串联展示：
   - **邻仓先行信号**（哪些关联仓近期出现异常增幅及边权）；
   - **7 日预测 vs 实际需求曲线**（LightGBM vs GNN 同图对比）；
   - **HiGHS 本期发货计划 vs 实际发货量与求解状态**；
   - **库存、在途、到货与缺货/欠单逐日演化曲线**。
6. **纯离线可运行**：只引用本地 `vendor/echarts/echarts.min.js` 与本地回放脚本，不依赖任何公网 CDN。

---

## 6. 本机存储与 Git 协作规范

- **严禁写入 C 盘**：本机开发、装包、训练、回测和 `pytest` 一律先执行 `. .\scripts\use_local_env.ps1`，确保临时目录和所有缓存都落在 `D:\物流\.tmp\` 与 `D:\物流\.cache\`，虚拟环境落在 `D:\物流\.venv\`。
- **早推轻留**：文档、源码、配置、测试与紧凑答辩回放样本尽早 `git commit && git push` 到 `origin/main`；原始数据、模型中间权重和大体积实验产物保持在 `.gitignore` 忽略目录中，用完即可安全清理。
