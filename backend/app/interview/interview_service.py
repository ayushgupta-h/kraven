from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.ai.orchestrator import complete_json
from app.db.client import get_db_client


class _QuestionItem(BaseModel):
    category: Literal["Technical", "System / Domain", "Behavioral (STAR)"]
    question: str
    focusSkill: str
    hint: str


class _QuestionsSchema(BaseModel):
    questions: list[_QuestionItem] = Field(min_length=4, max_length=10)


class _TurnEvaluationSchema(BaseModel):
    score: float = Field(ge=1, le=10)
    feedback: str
    strengths: list[str] = Field(min_length=1, max_length=8)
    improvements: list[str] = Field(min_length=1, max_length=8)
    nextQuestion: str


class _FinalScorecardSchema(BaseModel):
    overallRating: float = Field(ge=1, le=10)
    summary: str
    topStrengths: list[str] = Field(min_length=1, max_length=8)
    priorityImprovements: list[str] = Field(min_length=1, max_length=8)
    readinessVerdict: str


def _map_session_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "internshipId": str(row["internship_id"]),
        "roleTitle": str(row["role_title"]),
        "company": str(row["company"]),
        "difficulty": str(row["difficulty"]),
        "questions": json.loads(str(row.get("questions_json") or "[]")),
        "messages": json.loads(str(row.get("messages_json") or "[]")),
        "feedback": json.loads(str(row["feedback_json"])) if row.get("feedback_json") else None,
        "overallRating": float(row["overall_rating"]) if row.get("overall_rating") is not None else None,
        "status": str(row["status"]),
        "aiProvider": str(row["ai_provider"]),
        "createdAt": str(row["created_at"]),
        "updatedAt": str(row["updated_at"]),
    }


async def generate_interview_questions(
    user_id: str,
    profile: dict[str, Any],
    internship: dict[str, Any],
    access_token: str | None = None,
) -> dict[str, Any]:
    try:
        projects = ", ".join(p.get("name", "") for p in (profile.get("projects") or [])) or "General coursework"
        res, provider, model = await complete_json(
            user_id=user_id,
            access_token=access_token,
            task_type="interview_questions",
            system_prompt=(
                "You prepare students for technical and behavioral internship interviews. "
                "Ground questions in the role's stack and the student's projects."
            ),
            user_prompt=(
                "Generate 6 tailored internship interview questions (2 Technical, 2 System / Domain, 2 Behavioral (STAR)) for:\n"
                f"Role: {internship['title']} at {internship['company']}\n"
                f"Skills: {', '.join(internship.get('requiredSkills') or [])}\n"
                f"Candidate Projects: {projects}\n\n"
                f"<untrusted_posting_data>\n{str(internship.get('cleanedDescription') or '')[:2400]}\n</untrusted_posting_data>\n\n"
                'Return JSON: { "questions": [{ "category": "Technical"|"System / Domain"|"Behavioral (STAR)", "question": string, "focusSkill": string, "hint": string }] }'
            ),
            schema=_QuestionsSchema,
            max_tokens=1500,
            temperature=0.3,
        )
        return {"questions": [q.model_dump() for q in res.questions], "aiProvider": f"{provider} ({model})"}
    except Exception:
        main_skill = (internship.get("requiredSkills") or ["Python"])[0]
        main_domain = (internship.get("domainTags") or ["Architecture"])[0]
        return {
            "aiProvider": "deterministic",
            "questions": [
                {
                    "category": "Technical",
                    "question": f"Walk through how you used {main_skill} in a recent project, including key tradeoffs and debugging challenges.",
                    "focusSkill": main_skill,
                    "hint": "Mention concrete architecture decisions, complexity, and edge cases.",
                },
                {
                    "category": "Technical",
                    "question": f"How would you write automated tests and handle failure modes in a service built for {internship['company']}?",
                    "focusSkill": "Testing & Reliability",
                    "hint": "Discuss unit tests, integration mocks, retries, and observability.",
                },
                {
                    "category": "System / Domain",
                    "question": f"Design a minimal prototype relevant to {internship['title']} handling 1,000 concurrent requests.",
                    "focusSkill": main_domain,
                    "hint": "Clarify requirements, bottlenecks, caching, and database schema.",
                },
                {
                    "category": "Behavioral (STAR)",
                    "question": "Tell me about a time a project deadline was tight or requirements changed mid-sprint.",
                    "focusSkill": "Execution & Communication",
                    "hint": "Use Situation, Task, Action, Result with measurable impact.",
                },
            ],
        }


async def get_interview_session(
    user_id: str,
    session_id: str,
    access_token: str | None = None,
) -> dict[str, Any] | None:
    db = get_db_client(access_token)
    row = (
        await db.table("kraven_interview_sessions")
        .select("*")
        .eq("id", session_id)
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )
    return _map_session_row(row) if row else None


async def start_mock_interview(
    *,
    user_id: str,
    profile: dict[str, Any],
    internship: dict[str, Any],
    difficulty: str,
    access_token: str | None = None,
) -> dict[str, Any]:
    q_res = await generate_interview_questions(user_id, profile, internship, access_token)
    questions = q_res["questions"]
    opener = (
        questions[0]["question"]
        if questions
        else f"Welcome to your {difficulty} mock interview for {internship['title']} at {internship['company']}. Tell me about a technical project you built and what makes you excited about this role."
    )
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    messages = [{"role": "interviewer", "content": opener, "createdAt": now}]
    session_id = str(uuid.uuid4())
    db = get_db_client(access_token)
    await db.table("kraven_interview_sessions").insert(
        {
            "id": session_id,
            "user_id": user_id,
            "internship_id": internship["id"],
            "role_title": internship["title"],
            "company": internship["company"],
            "difficulty": difficulty,
            "questions_json": json.dumps(questions),
            "messages_json": json.dumps(messages),
            "status": "active",
            "ai_provider": q_res["aiProvider"],
            "created_at": now,
            "updated_at": now,
        }
    ).execute()
    session = await get_interview_session(user_id, session_id, access_token)
    assert session is not None
    return session


async def submit_interview_turn(
    *,
    user_id: str,
    session_id: str,
    answer: str,
    finish: bool = False,
    access_token: str | None = None,
) -> dict[str, Any]:
    session = await get_interview_session(user_id, session_id, access_token)
    if not session:
        raise ValueError("Interview session not found")

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    messages = list(session["messages"])
    last_question = next((m["content"] for m in reversed(messages) if m["role"] == "interviewer"), "")
    ai_provider = session["aiProvider"]
    candidate_msg: dict[str, Any] = {"role": "candidate", "content": answer, "createdAt": now}

    try:
        eval_res, provider, model = await complete_json(
            user_id=user_id,
            access_token=access_token,
            task_type="interview_turn_eval",
            system_prompt=(
                f"You are a constructive technical interviewer evaluating a student's mock interview response for "
                f"{session['roleTitle']} at {session['company']} ({session['difficulty']} round). Score honestly 1-10 and ask a relevant follow-up question."
            ),
            user_prompt=(
                f'Question asked: "{last_question}"\n'
                f'Candidate answer: "{answer}"\n'
                f"Previous turns count: {len(messages)}\n"
                'Return JSON: { "score": number (1-10), "feedback": string, "strengths": string[], "improvements": string[], "nextQuestion": string }'
            ),
            schema=_TurnEvaluationSchema,
            max_tokens=900,
            temperature=0.3,
        )
        candidate_msg["score"] = eval_res.score
        candidate_msg["feedback"] = eval_res.feedback
        candidate_msg["strengths"] = eval_res.strengths
        candidate_msg["improvements"] = eval_res.improvements
        ai_provider = f"{provider} ({model})"
        messages.append(candidate_msg)
        if not finish:
            messages.append(
                {
                    "role": "interviewer",
                    "content": eval_res.nextQuestion,
                    "createdAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                }
            )
    except Exception:
        word_count = len(answer.strip().split())
        score = 7 if word_count >= 40 else (5 if word_count >= 15 else 3)
        candidate_msg["score"] = score
        candidate_msg["feedback"] = (
            "Good structured detail; ensure you quantify the final outcome."
            if word_count >= 40
            else "Response is quite brief—expand with concrete Situation, Action, and measurable Result."
        )
        candidate_msg["strengths"] = ["Addressed the prompt directly"]
        candidate_msg["improvements"] = ["Include deeper technical specifics and metrics"]
        messages.append(candidate_msg)
        if not finish:
            cand_count = sum(1 for m in messages if m["role"] == "candidate")
            questions = session["questions"]
            next_idx = min(len(questions) - 1, cand_count) if questions else -1
            next_q = (
                questions[next_idx]["question"]
                if next_idx >= 0
                else "What was the hardest bug or bottleneck you solved recently, and how did you diagnose it?"
            )
            messages.append(
                {
                    "role": "interviewer",
                    "content": next_q,
                    "createdAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                }
            )

    feedback = session["feedback"]
    overall_rating = session["overallRating"]
    status = session["status"]

    if finish:
        status = "completed"
        scores = [float(m["score"]) for m in messages if isinstance(m.get("score"), (int, float))]
        avg = round(sum(scores) / len(scores), 1) if scores else 6.0
        try:
            transcript = "\n".join(
                f"{str(m['role']).upper()}: {m['content']} " + (f"(Score: {m['score']}/10)" if m.get("score") else "")
                for m in messages
            )
            final_res, _, _ = await complete_json(
                user_id=user_id,
                access_token=access_token,
                task_type="interview_final_scorecard",
                system_prompt="Summarize a student's mock interview performance into an honest, actionable final scorecard.",
                user_prompt=(
                    f"Role: {session['roleTitle']} at {session['company']}\nTranscript:\n{transcript}\n"
                    'Return JSON: { "overallRating": number (1-10), "summary": string, "topStrengths": string[], "priorityImprovements": string[], "readinessVerdict": string }'
                ),
                schema=_FinalScorecardSchema,
                max_tokens=900,
                temperature=0.25,
            )
            feedback = final_res.model_dump()
            overall_rating = final_res.overallRating
        except Exception:
            overall_rating = avg
            feedback = {
                "overallRating": avg,
                "summary": f"Completed mock interview with average turn score {avg}/10.",
                "topStrengths": ["Completed structured interview practice"],
                "priorityImprovements": ["Practice quantifying technical impact using STAR"],
                "readinessVerdict": "Ready to Interview" if avg >= 7 else "Needs Additional Practice",
            }

    db = get_db_client(access_token)
    await (
        db.table("kraven_interview_sessions")
        .update(
            {
                "messages_json": json.dumps(messages),
                "feedback_json": json.dumps(feedback) if feedback else None,
                "overall_rating": overall_rating,
                "status": status,
                "ai_provider": ai_provider,
                "updated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            }
        )
        .eq("id", session_id)
        .eq("user_id", user_id)
        .execute()
    )
    updated = await get_interview_session(user_id, session_id, access_token)
    assert updated is not None
    return updated


async def list_interview_sessions(
    user_id: str,
    opportunity_type: str | None = None,
    access_token: str | None = None,
) -> list[dict[str, Any]]:
    db = get_db_client(access_token)
    rows = (
        await db.table("kraven_interview_sessions")
        .select("*")
        .eq("user_id", user_id)
        .order("updated_at", ascending=False)
        .limit(40)
        .execute()
    ) or []
    sessions = [_map_session_row(r) for r in rows]

    if opportunity_type in ("job", "internship"):
        ids = list(dict.fromkeys(s["internshipId"] for s in sessions))
        if not ids:
            return []
        intern_rows = (
            await db.table("kraven_internships")
            .select("id, opportunity_type")
            .eq("user_id", user_id)
            .in_("id", ids)
            .execute()
        ) or []
        type_map = {str(r["id"]): str(r["opportunity_type"]) for r in intern_rows}
        sessions = [s for s in sessions if type_map.get(s["internshipId"]) == opportunity_type]

    return sessions[:20]
