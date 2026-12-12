# 三种策略的 Stockpyl 接入约定

Stockpyl 1.0.2 负责库存与发货状态。三组策略输出同一个整数补货向量，由项目侧策略适配类交给仿真。用 `t` 表示仿真执行期。第 `t` 期计划只用第 `t-1` 期结束前的观测，在调用第 `t` 次 `step` 前写入。该期发货，线路提前期为 `L` 时在 `t+L` 期入库。首版按订单提前期 0、运输提前期至少 1、单品一比一转换设计。

## 已验证的接入方法

Stockpyl 的 `order_quantity_override` 覆盖从上游订购的原料量。成品订货量 `order_quantity_fg` 仍由节点原本的策略计算，而到货转为区域可售库存时会用这两个数进行分摊。小例中仅覆盖 30 和 20 箱时，两条线的实物到货时间正确，但区域仓未按预期在到货日履行新订单。直接切到内置 `FQ` 策略也在 1.0.2 的原料展开路径触发了 `UnboundLocalError`。

推荐三组策略共用一个继承自 `Policy` 的项目侧适配类。保留 `BS` 策略类型和它的成品、上游订单展开逻辑，仅把计算订货量的钩子绑定到本期已经算好的箱数。这个钩子依赖 Stockpyl 1.0.2，升级时要重跑下面的验收。对只做中央向下发货的验证例，中心仓本期向外部供应商的订单设为 0。正式多日回测的中心补充需要统一的外部日程或独立策略，三组共用。

```python
from stockpyl.policy import Policy


class PlannedQuantityPolicy(Policy):
    def _get_order_quantity_base_stock(self, inventory_position):
        return self.planned_quantity


# 对每个仿真节点构造一次。初始化前设置首期默认值。
node.inventory_policy = PlannedQuantityPolicy(
    type="BS", base_stock_level=0, node=node
)
node.inventory_policy.planned_quantity = 0

# 每期在调用 step 前为所有节点写入已校验的整数箱数。
node.inventory_policy.planned_quantity = confirmed_boxes_for_this_node
```

调度器先逐线约束日运量，再校验分货总量不超过中心本期可发量。计划和发货分别记账。如果中心存在旧的下游欠单或到货异常，应检查实际发货是否仍等于计划，区分实际已发在途和未发请求。出现分配不一致时停止该场景排查，因为后续比较需要解释哪些动作实际生效。

## 测试记录

Stockpyl 1.0.2 已用临时依赖在本机完成下列三期验证。中心期初 50 箱，区域 A/B 期初均为 0，线路运输提前期分别为 1/2 期。每期外部需求 A 为 12、9、0 箱，B 为 10、7、22 箱。第 0 期分配 30/20 箱，之后两期补货均为 0。新货先清旧欠单，再满足本期需求。

| 执行期 | 向 A/B 实发 | A/B 到货 | A/B 期末在途 | A/B 当期需求即时满足 | A/B 期末欠单 |
| ---: | --- | --- | --- | --- | --- |
| 0 | 30 / 20 | 0 / 0 | 30 / 20 | 0 / 0 | 12 / 10 |
| 1 | 0 / 0 | 30 / 0 | 0 / 20 | 9 / 0 | 0 / 17 |
| 2 | 0 / 0 | 0 / 20 | 0 / 0 | 0 / 3 | 0 / 19 |

中心第 0 期末及随后库存均为 0，中心对 A/B 的内部欠单均为 0。验收对照读 `outbound_shipment`、`inbound_shipment`、`on_order_by_predecessor`、`demand_met_from_stock` 和 `backorders_by_successor`。这个例子验证了单品适配和时序。容量边界、中心补充、三组接入与 ECharts 导出留在完整实现时验证。
