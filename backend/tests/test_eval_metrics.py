from __future__ import annotations

from evals.metrics import (
    mean_reciprocal_rank,
    ndcg_at_k,
    precision_recall_f1,
    recall_at_k,
    spearman_rank_correlation,
)


def test_ir_and_classification_metrics() -> None:
    # Ideal ordering gives NDCG = 1.0; inverted gives < 1.0
    assert ndcg_at_k([3, 2, 1, 0], k=4) == 1.0
    assert ndcg_at_k([0, 1, 2, 3], k=4) < 0.7

    assert mean_reciprocal_rank([0, 0, 2, 1]) == round(1 / 3, 4)
    assert mean_reciprocal_rank([0, 0, 0]) == 0.0

    assert recall_at_k(["a", "b", "c", "d"], ["b", "e"], k=3) == 0.5
    assert spearman_rank_correlation([1, 2, 3, 4], [10, 20, 30, 40]) == 1.0
    assert spearman_rank_correlation([1, 2, 3, 4], [40, 30, 20, 10]) == -1.0

    prf = precision_recall_f1(["Python", "FastAPI", "Rust"], ["python", "fastapi"])
    assert prf["recall"] == 1.0
    assert prf["precision"] == round(2 / 3, 4)
    assert prf["f1"] == round(2 * (2 / 3) * 1.0 / (2 / 3 + 1.0), 4)
