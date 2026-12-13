"""Evaluation: local retrieval metrics always; Ragas metrics when the optional
`requirements-eval.txt` deps and an LLM key are available. No accuracy is
claimed beyond what this actually measures on the synthetic dataset."""
import logging
import time

logger = logging.getLogger(__name__)

# (query, expected document filename fragment, answer keywords)
CASES = [
    ("How do I fix VPN connection failures?", "vpn", ["vpn"]),
    ("What is the password policy?", "password", ["password"]),
    ("How do I reach the IT helpdesk?", "helpdesk", ["helpdesk"]),
    ("How do I connect to office Wi-Fi?", "wifi", ["wi-fi", "wifi"]),
]


def run_local_evaluation(kb, cases=CASES) -> dict:
    scopes = kb.all_document_ids()
    hits, precisions, latencies = 0, [], []
    details = []
    for query, expected, keywords in cases:
        start = time.time()
        docs = kb.retrieve(query, scopes, role="ADMIN")
        latencies.append((time.time() - start) * 1000)
        relevant = [d for d in docs if expected in d["filename"].lower()]
        hit = bool(relevant)
        hits += hit
        precisions.append(len(relevant) / len(docs) if docs else 0.0)
        details.append({"query": query, "hit_at_k": hit, "retrieved": len(docs),
                        "top_sources": [d["filename"] for d in docs[:3]]})
    n = len(cases) or 1
    return {"mode": "local-retrieval-metrics", "cases": n, "hit_rate": hits / n,
            "context_precision_proxy": sum(precisions) / n,
            "avg_retrieval_latency_ms": round(sum(latencies) / n, 2), "details": details,
            "note": "Ragas faithfulness/answer-relevancy require requirements-eval.txt + an LLM key; see evaluate_with_ragas()."}


def evaluate_with_ragas(kb, llm, cases=CASES) -> dict:
    """Optional Ragas run. Returns local metrics if ragas/LLM unavailable."""
    local = run_local_evaluation(kb, cases)
    try:
        from datasets import Dataset
        from ragas import evaluate
        from ragas.llms import LangchainLLMWrapper
        from ragas.metrics import AnswerRelevancy, Faithfulness
        from langchain_openai import ChatOpenAI
    except Exception:
        return local
    try:
        scopes = kb.all_document_ids()
        rows = {"question": [], "answer": [], "contexts": [], "ground_truth": []}
        for query, _expected, keywords in cases:
            docs = kb.retrieve(query, scopes, role="ADMIN")
            rows["question"].append(query)
            rows["answer"].append(docs[0]["text"][:500] if docs else "")
            rows["contexts"].append([d["text"] for d in docs])
            rows["ground_truth"].append(" ".join(keywords))
        llm_wrapper = LangchainLLMWrapper(ChatOpenAI(model=llm.settings.llm_model, api_key="x",
                                                     base_url=llm.settings.llm_base_url))
        result = evaluate(Dataset.from_dict(rows), metrics=[Faithfulness(), AnswerRelevancy()], llm=llm_wrapper)
        return {**local, "mode": "ragas+local", "ragas": result.to_pandas().mean(numeric_only=True).to_dict()}
    except Exception:
        logger.exception("ragas evaluation failed; returning local metrics")
        return local


if __name__ == "__main__":
    from app.config import Settings
    from app.llm import LLMClient
    from app.rag import KnowledgeBase

    settings = Settings()
    kb = KnowledgeBase(settings)
    print(run_local_evaluation(kb))
