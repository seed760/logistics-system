"""Reconstruct the LightGBM classroom example from the box-demand training run."""
import json

import numpy as np

from export_model_lesson import DATA, DAY, REGION, ROOT, TARGET, explain_trees, inputs
from logistics.data_prep import HORIZON, LOOKBACK, REGION_IDS, SEED, graph_matrix, load_public_sales
from logistics.features import build_windows, combine_windows
from logistics.models.lgbm_forecaster import LightGBMForecaster
from logistics.scenarios import demand_profile, synthetic_training_episodes


def box_windows(profile, seeds):
    # Same simulated episodes and full forecast windows as run_backtest.fit_box_models.
    return combine_windows([build_windows(series, LOOKBACK, len(series.dates))
                            for series in synthetic_training_episodes(profile, seeds)])


def trace_members(tree, case, features):
    """Take the case's branch at each split and keep the training rows that follow it."""
    members = np.arange(len(features))
    path = []
    while "split_feature" in tree:
        feature = tree["split_feature"]
        values = features[members, feature]
        if (tree["decision_type"] != "<=" or tree["missing_type"] == "Zero"
                or not np.isfinite(values).all() or not np.isfinite(case[feature])):
            raise ValueError("Expected observed numeric splits throughout the case path")
        np.testing.assert_equal(len(members), tree["internal_count"])
        path.append((tree, members))
        goes_left = case[feature] <= tree["threshold"]
        members = members[(values <= tree["threshold"]) == goes_left]
        tree = tree["left_child" if goes_left else "right_child"]
    np.testing.assert_equal(len(members), tree["leaf_count"])
    return path, tree, members


def warehouse_gains(first_path, features, labels, base):
    # The first two one-hot warehouse splits on the case path are R1 and R2.
    warehouse_splits = [(branch, rows) for branch, rows in first_path
                        if branch["split_feature"] < len(REGION_IDS)]
    (branch, members), (next_branch, next_members) = warehouse_splits
    candidate_ids = ("R1", "R2", "R3")
    columns = [REGION_IDS.index(node) for node in candidate_ids]
    np.testing.assert_equal([branch["split_feature"], next_branch["split_feature"]], columns[:2])

    membership = features[members][:, columns] == 1
    np.testing.assert_array_equal(membership.sum(axis=1), np.ones(len(members)))
    np.testing.assert_array_equal(next_members, members[~membership[:, 0]])
    gradient = np.sign(base - labels[members])
    parent_sum = int(gradient.sum())
    parent_count = len(members)
    parent_score = parent_sum ** 2 / parent_count
    groups = []
    for node, selected in zip(candidate_ids, membership.T, strict=True):
        g = gradient[selected]
        count = len(g)
        subtotal = int(g.sum())
        gain = (subtotal ** 2 / count + (parent_sum - subtotal) ** 2 / (parent_count - count)
                - parent_score)
        groups.append(dict(id=node, below=int(np.count_nonzero(g > 0)),
                           equal=int(np.count_nonzero(g == 0)), above=int(np.count_nonzero(g < 0)),
                           gain=gain))
    np.testing.assert_equal(max(groups, key=lambda group: group["gain"])["id"], candidate_ids[0])
    # LightGBM serializes gains with six significant digits when retaining the best trees.
    np.testing.assert_allclose(groups[0]["gain"], branch["split_gain"], rtol=5e-6)
    return groups, members[membership[:, 1]], branch["split_gain"]


def split_examples(train, features, labels, node, step):
    # Four selected Suzhou rows for hand calculation, not a fitted split.
    rows = []
    for row in (44, 114, 1654, 1619):
        batch, region, offset = np.unravel_index(row, train.mask.shape)
        np.testing.assert_equal([region, offset], [node, step])
        yesterday = train.history[batch, region, -1, 0]
        known = train.known[batch, region, offset]
        np.testing.assert_equal(features[row, [1, 898, 901, 902]], [1, known[5], known[-1], step + 1])
        np.testing.assert_equal(labels[row], train.target[batch, region, offset])
        rows.append(dict(row=row, yesterday=int(yesterday), saturday=int(known[5]),
                         promo=int(known[-1]), demand=int(labels[row])))
    return rows


def export():
    sales, _, edges = load_public_sales(ROOT / "data/raw/freshretailnet-50k")
    profile = demand_profile(sales)
    train = box_windows(profile, range(100, 132))
    valid = box_windows(profile, range(500, 508))
    labels, valid_labels = train.target[train.mask], valid.target[valid.mask]
    base = float(np.median(labels))

    evaluation = {}
    forecaster = LightGBMForecaster(graph_matrix(edges), SEED).fit(train, valid, evaluation=evaluation)
    model = forecaster.model
    learning_rate = model.params["learning_rate"]
    train_mae = evaluation["training"]["l1"]
    valid_mae = evaluation["validation"]["l1"]
    best = model.best_iteration
    patience = forecaster.early_stopping_rounds
    np.testing.assert_equal(best, int(np.argmin(valid_mae)) + 1)
    np.testing.assert_equal(model.current_iteration(), best)
    np.testing.assert_equal(len(train_mae), len(valid_mae))
    np.testing.assert_equal(len(valid_mae), best + patience)

    scene = json.loads((ROOT / "configs/scenarios/staggered_promo.json").read_text(encoding="utf-8"))
    t = scene["dates"].index(DAY)
    step = scene["dates"].index(TARGET) - t
    node = REGION_IDS.index(REGION)
    history, known = inputs(scene, t)
    case = forecaster._features(history, known)[node * HORIZON + step]
    forecast = forecaster.predict(history, known)[0, node, step]
    trace = explain_trees(forecaster, history, known, node, step)
    np.testing.assert_allclose(trace["totals"][-1], forecast, atol=1e-8, rtol=0)

    features = forecaster._features(train.history, train.known)[train.mask.ravel()]
    valid_features = forecaster._features(valid.history, valid.known)[valid.mask.ravel()]
    for matrix, targets, curve in ((features, labels, train_mae), (valid_features, valid_labels, valid_mae)):
        predictions = model.predict(matrix, num_iteration=best, num_threads=2)
        np.testing.assert_allclose(np.abs(targets - predictions).mean(), curve[best - 1], atol=1e-9)

    trees = model.dump_model(num_iteration=3)["tree_info"]
    current = np.full(len(labels), base)
    leaf_indices = model.predict(features, num_iteration=3, pred_leaf=True, num_threads=2)
    residual_medians = []
    for iteration, tree in enumerate(trees, 1):
        path, leaf, members = trace_members(tree["tree_structure"], case, features)
        np.testing.assert_array_equal(members, np.flatnonzero(leaf_indices[:, iteration - 1] == leaf["leaf_index"]))
        residual = labels[members] - current[members]
        median = float(np.median(residual))
        residual_medians.append(median)
        expected = learning_rate * median
        if iteration == 1:
            # Tree 1 stores the initial score along with its shrunken leaf update.
            expected += base
            groups, expected_members, model_gain = warehouse_gains(path, features, labels, base)
            np.testing.assert_array_equal(members, expected_members)
            values, counts = np.unique(labels[members], return_counts=True)
            np.testing.assert_array_equal(values, values.astype(int))
            histogram = list(zip(values.astype(int).tolist(), counts.tolist(), strict=True))
            middle_rank = (len(members) + 1) // 2
            np.testing.assert_equal(np.sort(labels[members])[middle_rank - 1], base + median)
        np.testing.assert_allclose(leaf["leaf_value"], expected, atol=1e-10, rtol=0)
        current = model.predict(features, num_iteration=iteration, num_threads=2)

    old_payload = (DATA / "model_lesson.js").read_text(encoding="utf-8").strip()
    old_lesson = json.loads(old_payload.removeprefix("window.MODEL_LESSON = ").removesuffix(";"))
    np.testing.assert_equal(trace, old_lesson["light"])
    replay = json.loads((DATA / "replay_bundle.json").read_text(encoding="utf-8"))
    scenario = next(s for s in replay["scenarios"] if s["scenario_id"] == scene["scenario_id"])
    records = next(s["daily_records"] for s in scenario["strategies"] if s["strategy_id"] == "lightgbm_highs")
    np.testing.assert_equal([records[t]["date"], records[t + step]["date"]], [DAY, TARGET])
    np.testing.assert_allclose(forecast, records[t]["nodes"][REGION]["forecast_7d"][step], rtol=0, atol=1e-5)
    actual = records[t + step]["nodes"][REGION]["demand"]
    np.testing.assert_equal(actual, records[t]["nodes"][REGION]["actual_next_7d"][step])

    lesson = dict(trainCount=len(labels), validCount=len(valid_labels), base=base, learningRate=learning_rate,
                  patience=patience, bestIteration=best, trainMAE=train_mae, validMAE=valid_mae, groups=groups,
                  histogram=histogram, residualMedians=residual_medians, featureCount=features.shape[1],
                  examples=split_examples(train, features, labels, node, step))
    payload = json.dumps(lesson, allow_nan=False, separators=(",", ":"))
    (DATA / "lightgbm_lesson.js").write_text(f"window.LGBM_LESSON = {payload};\n", encoding="utf-8")
    print(f"Training/validation targets: {len(labels)}/{len(valid_labels)}, base: {base}, rate: {learning_rate}")
    print(f"Best/recorded rounds: {best}/{len(valid_mae)}, patience: {patience}, "
          f"MAE at best: {train_mae[best - 1]}/{valid_mae[best - 1]}")
    print(f"Warehouse candidates: {groups}, model split gain: {model_gain}")
    print(f"First leaf: {sum(count for _, count in histogram)} rows, middle rank: {middle_rank}")
    print(f"Residual medians: {residual_medians}, first totals: {trace['totals'][:3]}")
    print(f"Exam forecast: {forecast}, replay actual: {actual}")


if __name__ == "__main__":
    export()
