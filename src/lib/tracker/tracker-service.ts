import crypto from "node:crypto";
import { dbAll, dbGet, dbRun } from "@/lib/db";
import { completeText } from "@/lib/ai/orchestrator";
import type { OpportunityType } from "@/lib/discovery/types";
import { csvSafeCell } from "@/lib/guards/posting-guard";

export const APPLICATION_STATUSES = [
  "saved",
  "applied",
  "shortlisted",
  "interviewed",
  "selected",
  "rejected",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

const OPEN_STATUSES = new Set<string>(["saved", "applied", "shortlisted", "interviewed"]);

export function listApplications(userId: string, opportunityType?: OpportunityType) {
  const hasType = opportunityType === "job" || opportunityType === "internship";
  const rows = hasType
    ? dbAll<Record<string, unknown>>(
        `SELECT a.*, i.opportunity_type, i.title, i.company, i.region, i.location, i.work_mode, i.duration,
                i.source_name, i.source_url, i.apply_url,
                i.stipend_text, i.contact_email, i.domain_tags_json,
                m.overall_score, m.fit_band, m.eligibility_gate
         FROM applications a
         JOIN internships i ON i.id = a.internship_id
         LEFT JOIN match_evaluations m ON m.internship_id = a.internship_id AND m.user_id = a.user_id
         WHERE a.user_id = ? AND i.opportunity_type = ?
         ORDER BY a.updated_at DESC`,
        userId,
        opportunityType
      )
    : dbAll<Record<string, unknown>>(
        `SELECT a.*, i.opportunity_type, i.title, i.company, i.region, i.location, i.work_mode, i.duration,
                i.source_name, i.source_url, i.apply_url,
                i.stipend_text, i.contact_email, i.domain_tags_json,
                m.overall_score, m.fit_band, m.eligibility_gate
         FROM applications a
         JOIN internships i ON i.id = a.internship_id
         LEFT JOIN match_evaluations m ON m.internship_id = a.internship_id AND m.user_id = a.user_id
         WHERE a.user_id = ?
         ORDER BY a.updated_at DESC`,
        userId
      );

  const nowMs = Date.now();
  return rows.map((r) => {
    const lastAct = new Date(String(r.last_activity_at)).getTime();
    const daysQuiet = Math.max(0, Math.floor((nowMs - lastAct) / (1000 * 60 * 60 * 24)));
    const status = String(r.status);
    const isOpen = OPEN_STATUSES.has(status);
    const events = dbAll<Record<string, unknown>>(
      `SELECT id, event_type, title, details, created_at FROM application_events WHERE application_id = ? ORDER BY created_at DESC`,
      r.id
    );

    return {
      id: String(r.id),
      internshipId: String(r.internship_id),
      opportunityType: (r.opportunity_type === "job" ? "job" : "internship") as OpportunityType,
      title: String(r.title),
      company: String(r.company),
      region: String(r.region),
      location: String(r.location || ""),
      workMode: String(r.work_mode),
      duration: String(r.duration || "Not specified"),
      sourceName: String(r.source_name || ""),
      sourceUrl: String(r.source_url),
      applyUrl: String(r.apply_url),
      stipendText: String(r.stipend_text || "Not specified"),
      contactEmail: String(r.contact_email || ""),
      domainTags: JSON.parse(String(r.domain_tags_json || "[]")) as string[],
      overallScore:
        r.overall_score !== null && r.overall_score !== undefined ? Number(r.overall_score) : null,
      fitBand: r.fit_band ? String(r.fit_band) : null,
      eligibilityGate: r.eligibility_gate ? String(r.eligibility_gate) : null,
      status: status as ApplicationStatus,
      appliedAt: r.applied_at ? String(r.applied_at) : null,
      deadline: r.deadline ? String(r.deadline) : null,
      nextInterviewAt: r.next_interview_at ? String(r.next_interview_at) : null,
      notes: String(r.notes || ""),
      followUpCount: Number(r.follow_up_count || 0),
      lastActivityAt: String(r.last_activity_at),
      daysQuiet,
      needsFollowUp: isOpen && status !== "saved" && daysQuiet >= 10,
      isStale: isOpen && daysQuiet >= 60,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      events: events.map((e) => ({
        id: String(e.id),
        eventType: String(e.event_type),
        title: String(e.title),
        details: String(e.details),
        createdAt: String(e.created_at),
      })),
    };
  });
}

export function upsertApplication(params: {
  userId: string;
  internshipId: string;
  status?: ApplicationStatus;
  deadline?: string | null;
  notes?: string;
}) {
  const existing = dbGet<{ id: string; status: string }>(
    `SELECT id, status FROM applications WHERE user_id = ? AND internship_id = ?`,
    params.userId,
    params.internshipId
  );
  const internship = dbGet<{ deadline: string | null; title: string; company: string }>(
    `SELECT deadline, title, company FROM internships WHERE id = ? AND user_id = ?`,
    params.internshipId,
    params.userId
  );
  if (!internship) throw new Error("Internship not found");

  const now = new Date().toISOString();
  const status = params.status ?? "saved";

  if (existing) {
    return updateApplication({
      userId: params.userId,
      applicationId: existing.id,
      status,
      deadline: params.deadline,
      notes: params.notes,
    });
  }

  const id = crypto.randomUUID();
  const appliedAt = status === "applied" ? now : null;
  const deadline = params.deadline !== undefined ? params.deadline : internship.deadline;

  dbRun(
    `INSERT INTO applications (
      id, user_id, internship_id, status, applied_at, deadline, notes, last_activity_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    params.userId,
    params.internshipId,
    status,
    appliedAt,
    deadline,
    params.notes ?? "",
    now,
    now,
    now
  );

  dbRun(
    `INSERT INTO application_events (id, application_id, event_type, title, details, created_at)
     VALUES (?, ?, 'created', ?, ?, ?)`,
    crypto.randomUUID(),
    id,
    `Added as ${status}`,
    `${internship.title} at ${internship.company}`,
    now
  );

  return listApplications(params.userId).find((a) => a.id === id)!;
}

export function bulkUpsertApplications(params: {
  userId: string;
  internshipIds: string[];
  status?: ApplicationStatus;
}) {
  const uniqueIds = Array.from(
    new Set(params.internshipIds.map((id) => id.trim()).filter((id) => id.length > 0))
  );
  const status = params.status ?? "saved";
  const now = new Date().toISOString();
  const appliedAt = status === "applied" ? now : null;

  let createdCount = 0;
  let skippedExistingCount = 0;
  let notFoundCount = 0;

  for (const internshipId of uniqueIds) {
    const existing = dbGet<{ id: string }>(
      `SELECT id FROM applications WHERE user_id = ? AND internship_id = ?`,
      params.userId,
      internshipId
    );
    if (existing) {
      // Preserve existing status and notes so bulk-saving does not downgrade active applications.
      skippedExistingCount += 1;
      continue;
    }

    const internship = dbGet<{ deadline: string | null; title: string; company: string }>(
      `SELECT deadline, title, company FROM internships WHERE id = ? AND user_id = ?`,
      internshipId,
      params.userId
    );
    if (!internship) {
      notFoundCount += 1;
      continue;
    }

    const id = crypto.randomUUID();
    dbRun(
      `INSERT INTO applications (
        id, user_id, internship_id, status, applied_at, deadline, notes, last_activity_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      params.userId,
      internshipId,
      status,
      appliedAt,
      internship.deadline,
      "",
      now,
      now,
      now
    );

    dbRun(
      `INSERT INTO application_events (id, application_id, event_type, title, details, created_at)
       VALUES (?, ?, 'created', ?, ?, ?)`,
      crypto.randomUUID(),
      id,
      `Added as ${status}`,
      `Bulk saved from Discovery Hub (${internship.title} at ${internship.company})`,
      now
    );
    createdCount += 1;
  }

  return {
    requestedCount: uniqueIds.length,
    createdCount,
    skippedExistingCount,
    notFoundCount,
  };
}

export function updateApplication(params: {
  userId: string;
  applicationId: string;
  status?: ApplicationStatus;
  deadline?: string | null;
  nextInterviewAt?: string | null;
  notes?: string;
}) {
  const existing = dbGet<Record<string, unknown>>(
    `SELECT * FROM applications WHERE id = ? AND user_id = ?`,
    params.applicationId,
    params.userId
  );
  if (!existing) throw new Error("Application not found");

  const now = new Date().toISOString();
  const nextStatus = params.status ?? String(existing.status);
  const appliedAt = existing.applied_at || (nextStatus === "applied" ? now : null);

  dbRun(
    `UPDATE applications SET
      status = ?, applied_at = ?, deadline = ?, next_interview_at = ?, notes = ?,
      last_activity_at = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    nextStatus,
    appliedAt,
    params.deadline !== undefined ? params.deadline : existing.deadline,
    params.nextInterviewAt !== undefined ? params.nextInterviewAt : existing.next_interview_at,
    params.notes !== undefined ? params.notes : existing.notes,
    now,
    now,
    params.applicationId,
    params.userId
  );

  if (params.status && params.status !== existing.status) {
    dbRun(
      `INSERT INTO application_events (id, application_id, event_type, title, details, created_at)
       VALUES (?, ?, 'status_change', ?, ?, ?)`,
      crypto.randomUUID(),
      params.applicationId,
      `Status changed: ${existing.status} -> ${params.status}`,
      params.notes ?? "",
      now
    );
  } else if (params.nextInterviewAt) {
    dbRun(
      `INSERT INTO application_events (id, application_id, event_type, title, details, created_at)
       VALUES (?, ?, 'interview_scheduled', ?, ?, ?)`,
      crypto.randomUUID(),
      params.applicationId,
      `Interview scheduled for ${params.nextInterviewAt}`,
      "",
      now
    );
  }

  return listApplications(params.userId).find((a) => a.id === params.applicationId)!;
}

export async function draftFollowUpMessage(
  userId: string,
  userName: string,
  applicationId: string,
  markSent = false
) {
  const app = listApplications(userId).find((a) => a.id === applicationId);
  if (!app) throw new Error("Application not found");

  if (markSent) {
    const now = new Date().toISOString();
    dbRun(
      `UPDATE applications SET follow_up_count = follow_up_count + 1, last_activity_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      now,
      now,
      applicationId,
      userId
    );
    dbRun(
      `INSERT INTO application_events (id, application_id, event_type, title, details, created_at)
       VALUES (?, ?, 'followup_sent', 'Follow-up logged', 'Student recorded follow-up outreach', ?)`,
      crypto.randomUUID(),
      applicationId,
      now
    );
    return {
      application: listApplications(userId).find((a) => a.id === applicationId)!,
      draft: "",
    };
  }

  let draft = "";
  try {
    const res = await completeText({
      userId,
      taskType: "followup_draft",
      systemPrompt:
        "Write a polite, concise (80-120 words) internship application follow-up email from a student. No fluff.",
      userPrompt: `Student: ${userName}\nRole: ${app.title} at ${app.company}\nCurrent status: ${app.status}\nDays since last activity: ${app.daysQuiet}\nContact email: ${app.contactEmail || "Hiring Team"}`,
      maxTokens: 400,
      temperature: 0.3,
    });
    draft = res.content;
  } catch {
    draft = `Subject: Follow-up on ${app.title} Application — ${userName}\n\nHi ${app.company} Hiring Team,\n\nI hope you're having a great week. I wanted to kindly follow up on my application for the ${app.title} internship (${app.daysQuiet} days since my last update) and reiterate my strong interest in contributing to your team.\n\nPlease let me know if any additional information or portfolio links would be helpful.\n\nBest regards,\n${userName}`;
  }

  return { application: app, draft };
}

export function exportApplicationsCsv(userId: string, opportunityType?: OpportunityType): string {
  const apps = listApplications(userId, opportunityType);
  const headers = [
    "Company",
    "Role",
    "Status",
    "Score",
    "Region",
    "WorkMode",
    "Stipend",
    "Deadline",
    "NextInterview",
    "DaysQuiet",
    "FollowUps",
    "SourceURL",
    "Notes",
  ];
  const lines = [headers.map(csvSafeCell).join(",")];
  for (const a of apps) {
    lines.push(
      [
        a.company,
        a.title,
        a.status,
        a.overallScore ?? "",
        a.region,
        a.workMode,
        a.stipendText,
        a.deadline ?? "",
        a.nextInterviewAt ?? "",
        a.daysQuiet,
        a.followUpCount,
        a.sourceUrl,
        a.notes,
      ]
        .map(csvSafeCell)
        .join(",")
    );
  }
  return lines.join("\r\n");
}
