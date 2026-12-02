import crypto from "node:crypto";
import { z } from "zod";
import { getDbClient } from "@/lib/db";
import { completeJson } from "@/lib/ai/orchestrator";
import type { NormalizedInternship, OpportunityType } from "@/lib/discovery/types";
import type { CandidateProfile } from "@/lib/profile/types";

export interface InterviewQuestion {
  category: "Technical" | "System / Domain" | "Behavioral (STAR)";
  question: string;
  focusSkill: string;
  hint: string;
}

export interface InterviewMessage {
  role: "interviewer" | "candidate";
  content: string;
  score?: number;
  feedback?: string;
  strengths?: string[];
  improvements?: string[];
  createdAt: string;
}

const QuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        category: z.enum(["Technical", "System / Domain", "Behavioral (STAR)"]),
        question: z.string(),
        focusSkill: z.string(),
        hint: z.string(),
      })
    )
    .min(4)
    .max(10),
});

const TurnEvaluationSchema = z.object({
  score: z.number().min(1).max(10),
  feedback: z.string(),
  strengths: z.array(z.string()).min(1).max(8),
  improvements: z.array(z.string()).min(1).max(8),
  nextQuestion: z.string(),
});

const FinalScorecardSchema = z.object({
  overallRating: z.number().min(1).max(10),
  summary: z.string(),
  topStrengths: z.array(z.string()).min(1).max(8),
  priorityImprovements: z.array(z.string()).min(1).max(8),
  readinessVerdict: z.string(),
});

function mapSessionRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    internshipId: String(row.internship_id),
    roleTitle: String(row.role_title),
    company: String(row.company),
    difficulty: String(row.difficulty),
    questions: JSON.parse(String(row.questions_json || "[]")) as InterviewQuestion[],
    messages: JSON.parse(String(row.messages_json || "[]")) as InterviewMessage[],
    feedback: row.feedback_json ? JSON.parse(String(row.feedback_json)) : null,
    overallRating:
      row.overall_rating !== null && row.overall_rating !== undefined
        ? Number(row.overall_rating)
        : null,
    status: String(row.status),
    aiProvider: String(row.ai_provider),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function generateInterviewQuestions(
  userId: string,
  profile: CandidateProfile,
  internship: NormalizedInternship,
  accessToken?: string
): Promise<{ questions: InterviewQuestion[]; aiProvider: string }> {
  try {
    const res = await completeJson(
      {
        userId,
        accessToken,
        taskType: "interview_questions",
        systemPrompt:
          "You prepare students for technical and behavioral internship interviews. Ground questions in the role's stack and the student's projects.",
        userPrompt: `Generate 6 tailored internship interview questions (2 Technical, 2 System / Domain, 2 Behavioral (STAR)) for:
Role: ${internship.title} at ${internship.company}
Skills: ${internship.requiredSkills.join(", ")}
Candidate Projects: ${profile.projects.map((p) => p.name).join(", ") || "General coursework"}

<untrusted_posting_data>
${internship.cleanedDescription.slice(0, 2400)}
</untrusted_posting_data>

Return JSON: { "questions": [{ "category": "Technical"|"System / Domain"|"Behavioral (STAR)", "question": string, "focusSkill": string, "hint": string }] }`,
        maxTokens: 1500,
        temperature: 0.3,
      },
      QuestionsSchema
    );
    return { questions: res.data.questions, aiProvider: `${res.provider} (${res.model})` };
  } catch {
    const mainSkill = internship.requiredSkills[0] || "Python";
    return {
      aiProvider: "deterministic",
      questions: [
        {
          category: "Technical",
          question: `Walk through how you used ${mainSkill} in a recent project, including key tradeoffs and debugging challenges.`,
          focusSkill: mainSkill,
          hint: "Mention concrete architecture decisions, complexity, and edge cases.",
        },
        {
          category: "Technical",
          question: `How would you write automated tests and handle failure modes in a service built for ${internship.company}?`,
          focusSkill: "Testing & Reliability",
          hint: "Discuss unit tests, integration mocks, retries, and observability.",
        },
        {
          category: "System / Domain",
          question: `Design a minimal prototype relevant to ${internship.title} handling 1,000 concurrent requests.`,
          focusSkill: internship.domainTags[0] || "Architecture",
          hint: "Clarify requirements, bottlenecks, caching, and database schema.",
        },
        {
          category: "Behavioral (STAR)",
          question: "Tell me about a time a project deadline was tight or requirements changed mid-sprint.",
          focusSkill: "Execution & Communication",
          hint: "Use Situation, Task, Action, Result with measurable impact.",
        },
      ],
    };
  }
}

export async function startMockInterview(params: {
  userId: string;
  profile: CandidateProfile;
  internship: NormalizedInternship;
  difficulty: string;
  accessToken?: string;
}) {
  const { questions, aiProvider } = await generateInterviewQuestions(
    params.userId,
    params.profile,
    params.internship,
    params.accessToken
  );

  const opener =
    questions[0]?.question ||
    `Welcome to your ${params.difficulty} mock interview for ${params.internship.title} at ${params.internship.company}. Tell me about a technical project you built and what makes you excited about this role.`;

  const now = new Date().toISOString();
  const messages: InterviewMessage[] = [
    {
      role: "interviewer",
      content: opener,
      createdAt: now,
    },
  ];

  const id = crypto.randomUUID();
  const db = await getDbClient(params.accessToken);
  await db.from("kraven_interview_sessions").insert({
    id,
    user_id: params.userId,
    internship_id: params.internship.id,
    role_title: params.internship.title,
    company: params.internship.company,
    difficulty: params.difficulty,
    questions_json: JSON.stringify(questions),
    messages_json: JSON.stringify(messages),
    status: "active",
    ai_provider: aiProvider,
    created_at: now,
    updated_at: now,
  });

  return (await getInterviewSession(params.userId, id, params.accessToken))!;
}

export async function submitInterviewTurn(params: {
  userId: string;
  sessionId: string;
  answer: string;
  finish?: boolean;
  accessToken?: string;
}) {
  const session = await getInterviewSession(params.userId, params.sessionId, params.accessToken);
  if (!session) throw new Error("Interview session not found");

  const now = new Date().toISOString();
  const messages = [...session.messages];
  const lastQuestion =
    [...messages].reverse().find((m) => m.role === "interviewer")?.content || "";

  let aiProvider = session.aiProvider;
  const candidateMsg: InterviewMessage = {
    role: "candidate",
    content: params.answer,
    createdAt: now,
  };

  try {
    const evalRes = await completeJson(
      {
        userId: params.userId,
        accessToken: params.accessToken,
        taskType: "interview_turn_eval",
        systemPrompt: `You are a constructive technical interviewer evaluating a student's mock interview response for ${session.roleTitle} at ${session.company} (${session.difficulty} round). Score honestly 1-10 and ask a relevant follow-up question.`,
        userPrompt: `Question asked: "${lastQuestion}"
Candidate answer: "${params.answer}"
Previous turns count: ${messages.length}
Return JSON: { "score": number (1-10), "feedback": string, "strengths": string[], "improvements": string[], "nextQuestion": string }`,
        maxTokens: 900,
        temperature: 0.3,
      },
      TurnEvaluationSchema
    );
    candidateMsg.score = evalRes.data.score;
    candidateMsg.feedback = evalRes.data.feedback;
    candidateMsg.strengths = evalRes.data.strengths;
    candidateMsg.improvements = evalRes.data.improvements;
    aiProvider = `${evalRes.provider} (${evalRes.model})`;
    messages.push(candidateMsg);

    if (!params.finish) {
      messages.push({
        role: "interviewer",
        content: evalRes.data.nextQuestion,
        createdAt: new Date().toISOString(),
      });
    }
  } catch {
    const wordCount = params.answer.trim().split(/\s+/).length;
    const score = wordCount >= 40 ? 7 : wordCount >= 15 ? 5 : 3;
    candidateMsg.score = score;
    candidateMsg.feedback =
      wordCount >= 40
        ? "Good structured detail; ensure you quantify the final outcome."
        : "Response is quite brief—expand with concrete Situation, Action, and measurable Result.";
    candidateMsg.strengths = ["Addressed the prompt directly"];
    candidateMsg.improvements = ["Include deeper technical specifics and metrics"];
    messages.push(candidateMsg);

    if (!params.finish) {
      const nextIdx = Math.min(
        session.questions.length - 1,
        Math.floor(messages.filter((m) => m.role === "candidate").length)
      );
      messages.push({
        role: "interviewer",
        content:
          session.questions[nextIdx]?.question ||
          "What was the hardest bug or bottleneck you solved recently, and how did you diagnose it?",
        createdAt: new Date().toISOString(),
      });
    }
  }

  let feedback: unknown = session.feedback;
  let overallRating: number | null = session.overallRating;
  let status = session.status;

  if (params.finish) {
    status = "completed";
    const scores = messages
      .map((m) => m.score)
      .filter((s): s is number => typeof s === "number");
    const avg =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : 6;

    try {
      const finalRes = await completeJson(
        {
          userId: params.userId,
          accessToken: params.accessToken,
          taskType: "interview_final_scorecard",
          systemPrompt:
            "Summarize a student's mock interview performance into an honest, actionable final scorecard.",
          userPrompt: `Role: ${session.roleTitle} at ${session.company}\nTranscript:\n${messages
            .map(
              (m) =>
                `${m.role.toUpperCase()}: ${m.content} ${
                  m.score ? `(Score: ${m.score}/10)` : ""
                }`
            )
            .join("\n")}\nReturn JSON: { "overallRating": number (1-10), "summary": string, "topStrengths": string[], "priorityImprovements": string[], "readinessVerdict": string }`,
          maxTokens: 900,
          temperature: 0.25,
        },
        FinalScorecardSchema
      );
      feedback = finalRes.data;
      overallRating = finalRes.data.overallRating;
    } catch {
      overallRating = avg;
      feedback = {
        overallRating: avg,
        summary: `Completed mock interview with average turn score ${avg}/10.`,
        topStrengths: ["Completed structured interview practice"],
        priorityImprovements: ["Practice quantifying technical impact using STAR"],
        readinessVerdict: avg >= 7 ? "Ready to Interview" : "Needs Additional Practice",
      };
    }
  }

  const db = await getDbClient(params.accessToken);
  await db
    .from("kraven_interview_sessions")
    .update({
      messages_json: JSON.stringify(messages),
      feedback_json: feedback ? JSON.stringify(feedback) : null,
      overall_rating: overallRating,
      status,
      ai_provider: aiProvider,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.sessionId)
    .eq("user_id", params.userId);

  return (await getInterviewSession(params.userId, params.sessionId, params.accessToken))!;
}

export async function getInterviewSession(
  userId: string,
  sessionId: string,
  accessToken?: string
) {
  const db = await getDbClient(accessToken);
  const { data: row } = await db
    .from("kraven_interview_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!row) return null;
  return mapSessionRow(row as Record<string, unknown>);
}

export async function listInterviewSessions(
  userId: string,
  opportunityType?: OpportunityType,
  accessToken?: string
) {
  const db = await getDbClient(accessToken);
  const { data: rows } = await db
    .from("kraven_interview_sessions")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(40);

  let sessions = ((rows || []) as Record<string, unknown>[]).map(mapSessionRow);

  if (opportunityType === "job" || opportunityType === "internship") {
    const ids = Array.from(new Set(sessions.map((s) => s.internshipId)));
    if (ids.length === 0) return [];
    const { data: internshipRows } = await db
      .from("kraven_internships")
      .select("id, opportunity_type")
      .eq("user_id", userId)
      .in("id", ids);
    const typeMap = new Map(
      ((internshipRows || []) as Record<string, unknown>[]).map((r) => [
        String(r.id),
        String(r.opportunity_type),
      ])
    );
    sessions = sessions.filter((s) => typeMap.get(s.internshipId) === opportunityType);
  }

  return sessions.slice(0, 20);
}
