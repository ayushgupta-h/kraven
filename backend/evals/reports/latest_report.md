# Kraven AI Evaluation Benchmark (OFFLINE Mode)

Generated: `2026-12-09T07:35:11.708015Z`

## 1. Hybrid Search & Cross-Encoder Reranking (`retrieval_benchmark.json`, 18 queries / 30 postings)

- Embedding Provider: `local-semantic-hash-768`
- Reranker Provider: `cross-feature-reranker`
- Relative `NDCG@10` improvement over Keyword Baseline: **+4.2%**

| Retrieval Pipeline | NDCG@5 | NDCG@10 | MRR | Recall@10 | Avg Latency (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| A) Keyword Baseline | 0.9069 | 0.9140 | 0.9722 | 0.8991 | 0.10 |
| B) Hybrid Search (FTS + Vector RRF) | 0.9208 | 0.9475 | 1.0000 | 0.9676 | 6.77 |
| C) Hybrid + Cross-Encoder Rerank | **0.9333** | **0.9521** | **1.0000** | **0.9676** | 14.86 |

## 2. Skill Extraction & Eligibility Gate (12 labeled postings)

| Metric | Score |
| --- | ---: |
| Skill Precision | 0.9375 |
| Skill Recall | 1.0000 |
| Skill Macro-F1 | **0.9638** |
| Domain Classification Macro-F1 | 0.8611 |
| Eligibility Gate Accuracy | **100.0%** |

## 3. Grounded RAG + Self-Critique Tailoring Agent (4 trap benchmarks)

| Approach | Avg Faithfulness | Hallucination Rate | Citation Coverage | Claims Stripped | Avg ATS Score |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ungrounded Naive Draft (Baseline) | 3.5% | 100.0% | — | 0 | — |
| Grounded RAG + Self-Critique Agent | **100.0%** | **0.0%** | 75.0% | **19** | 53.0/100 |
