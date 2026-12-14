import json
from pathlib import Path

import numpy as np
import pytest


DATA = Path(__file__).resolve().parents[1] / "frontend" / "data"
STRATEGY = "lightgbm_highs"


def read_assignment(filename, name):
    raw = (DATA / filename).read_text(encoding="utf-8").strip()
    prefix = f"window.{name} = "
    assert raw.startswith(prefix) and raw.endswith(";")
    return json.loads(raw[len(prefix):-1])


@pytest.fixture(scope="module")
def lesson():
    return read_assignment("lightgbm_lesson.js", "LGBM_LESSON")


@pytest.fixture(scope="module")
def old_lesson():
    return read_assignment("model_lesson.js", "MODEL_LESSON")


def test_training_and_validation_curves(lesson, old_lesson):
    assert set(lesson) == {"trainCount", "validCount", "base", "learningRate", "patience", "bestIteration",
                           "trainMAE", "validMAE", "groups", "histogram", "residualMedians",
                           "featureCount", "examples"}
    assert lesson["trainCount"] == 29120
    assert lesson["validCount"] == 7280
    assert lesson["base"] == 19
    assert lesson["learningRate"] == 0.05
    assert lesson["patience"] == 25
    train, valid = np.array([lesson["trainMAE"], lesson["validMAE"]])
    assert np.isfinite(train).all() and np.isfinite(valid).all()
    assert (train >= 0).all() and (valid >= 0).all()
    best = lesson["bestIteration"]
    assert best == valid.argmin() + 1 == len(old_lesson["light"]["totals"]) == 183
    assert len(train) == len(valid) == best + lesson["patience"] == 208
    assert (train[best - 1], valid[best - 1]) == pytest.approx((1.95808923, 2.07232128))


def test_classroom_split_examples(lesson):
    assert lesson["featureCount"] == 903
    rows = lesson["examples"]
    assert [(r["row"], r["yesterday"], r["saturday"], r["promo"], r["demand"]) for r in rows] == [
        (44, 12, 0, 0, 14), (114, 14, 1, 0, 17), (1654, 18, 0, 1, 24), (1619, 20, 0, 1, 24)]
    gradients = np.sign(lesson["base"] - np.array([r["demand"] for r in rows]))
    def score(g):
        return g.sum() ** 2 / len(g)
    gains = [score(gradients[:i]) + score(gradients[i:]) - score(gradients) for i in (1, 2, 3)]
    assert gains == pytest.approx([4 / 3, 4, 4 / 3])


def test_warehouse_split_gains_and_branch_sizes(lesson, old_lesson):
    groups = lesson["groups"]
    assert [group["id"] for group in groups] == ["R1", "R2", "R3"]
    counts = [(group["below"], group["equal"], group["above"]) for group in groups]
    assert counts == [(742, 27, 32), (225, 177, 405), (0, 26, 781)]
    path = old_lesson["light"]["trees"][0]["path"]
    assert path[0]["count"] == lesson["trainCount"]
    split_r1, split_r2 = path[-2:]
    assert (split_r1["feature"], split_r1["left"]) == (0, True)
    assert (split_r2["feature"], split_r2["left"]) == (1, False)
    sizes = [sum(count) for count in counts]
    assert sum(sizes) == split_r1["count"] == 2415
    assert sum(sizes[1:]) == split_r1["kept"] == split_r2["count"] == 1614
    assert sizes[1] == split_r2["kept"] == 807

    gradients = [below - above for below, _, above in counts]
    parent_n, parent_g = sum(sizes), sum(gradients)
    for group, n, g in zip(groups, sizes, gradients, strict=True):
        gain = g ** 2 / n + (parent_g - g) ** 2 / (parent_n - n) - parent_g ** 2 / parent_n
        assert group["gain"] == pytest.approx(gain, abs=1e-10, rel=0)
    assert max(groups, key=lambda group: group["gain"])["id"] == "R1"
    assert groups[0]["gain"] == pytest.approx(1175.43994140625, rel=5e-6)


def test_first_leaf_distribution_and_first_three_corrections(lesson, old_lesson):
    values, counts = map(np.array, zip(*lesson["histogram"], strict=True))
    assert values.dtype.kind == counts.dtype.kind == "i"
    assert (values >= 0).all() and (np.diff(values) > 0).all() and (counts > 0).all()
    base = lesson["base"]
    group = next(group for group in lesson["groups"] if group["id"] == "R2")
    assert counts[values < base].sum() == group["below"]
    assert counts[values == base].sum() == group["equal"]
    assert counts[values > base].sum() == group["above"]
    assert counts.sum() == old_lesson["light"]["trees"][0]["path"][-1]["kept"] == 807
    middle_rank = (counts.sum() + 1) // 2
    assert middle_rank == 404
    middle_demand = values[np.searchsorted(np.cumsum(counts), middle_rank)]
    assert middle_demand == 20

    medians = np.array(lesson["residualMedians"])
    assert medians == pytest.approx([middle_demand - base, 0.95, 0.9025])
    stored_leaves = lesson["learningRate"] * medians
    stored_leaves[0] += base
    light = old_lesson["light"]
    assert stored_leaves == pytest.approx([tree["leaf"] for tree in light["trees"]])
    assert np.cumsum(stored_leaves) == pytest.approx(light["totals"][:3])


def test_suzhou_exam_matches_staggered_replay(old_lesson):
    replay = json.loads((DATA / "replay_bundle.json").read_text(encoding="utf-8"))
    scenario = next(s for s in replay["scenarios"] if s["scenario_id"] == "staggered_promo")
    days = next(s["daily_records"] for s in scenario["strategies"] if s["strategy_id"] == STRATEGY)
    start = scenario["dates"].index("2024-07-04")
    target = scenario["dates"].index("2024-07-06")
    offset = target - start
    decision, outcome = days[start]["nodes"]["R2"], days[target]["nodes"]["R2"]
    total = old_lesson["light"]["totals"][-1]
    assert total == pytest.approx(old_lesson["forecast"][STRATEGY][offset], abs=1e-8, rel=0)
    assert total == pytest.approx(decision["forecast_7d"][offset], abs=1e-5, rel=0)
    assert decision["actual_next_7d"][offset] == outcome["demand"] == 37
