import crypto from "node:crypto";
import { getDbClient } from "@/lib/db";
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

export async function listApplications(
  userId: string,
  opportunityType?: OpportunityType,
  accessToken?: string
) {
  const db = await getDbClient(accessToken);
  const [{ data: appRows }, { data: internshipRows }, { data: matchRows }, { data: eventRows }] =
    await Promise.all([
      db
        .from("kraven_applications")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false }),
      db
        .from("kraven_internships")
        .select(
          "id, opportunity_type, title, company, region, location, work_mode, duration, source_name, source_url, apply_url, stipend_text, contact_email, domain_tags_json"
        )
        .eq("user_id", userId),
      db
        .from("kraven_match_evaluations")
        .select("internship_id, overall_score, fit_band, eligibility_gate")
        .eq("user_id", userId),
      db
        .from("kraven_application_events")
        .select("id, application_id, event_type, title, details, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ]);

  const internshipById = new Map(
    ((internshipRows || []) as Record<string, unknown>[]).map((i) => [String(i.id), i])
  );
  const matchByInternship = new Map(
    ((matchRows || []) as Record<string, unknown>[]).map((m) => [String(m.internship_id), m])
  );
  const eventsByApp = new Map<string, Record<string, unknown>[]>();
  for (const e of (eventRows || []) as Record<string, unknown>[]) {
    const appId = String(e.application_id);
    const list = eventsByApp.get(appId) ?? [];
    list.push(e);
    eventsByApp.set(appId, list);
  }

  const hasTypeFilter = opportunityType === "job" || opportunityType === "internship";
  const nowMs = Date.now();
  const result = [];

  for (const r of (appRows || []) as Record<string, unknown>[]) {
    const internship = internshipById.get(String(r.internship_id));
    if (!internship) continue;

    const itemType: OpportunityType =
      internship.opportunity_type === "job" ? "job" : "internship";
    if (hasTypeFilter && itemType !== opportunityType) continue;

    const match = matchByInternship.get(String(r.internship_id));
    const lastAct = new Date(String(r.last_activity_at)).getTime();
    const daysQuiet = Math.max(0, Math.floor((nowMs - lastAct) / (1000 * 60 * 60 * 24)));
    const status = String(r.status);
    const isOpen = OPEN_STATUSES.has(status);
    const events = eventsByApp.get(String(r.id)) ?? [];

    result.push({
      id: String(r.id),
      internshipId: String(r.internship_id),
      opportunityType: itemType,
      title: String(internship.title),
      company: String(internship.company),
      region: String(internship.region),
      location: String(internship.location || ""),
      workMode: String(internship.work_mode),
      duration: String(internship.duration || "Not specified"),
      sourceName: String(internship.source_name || ""),
      sourceUrl: String(internship.source_url),
      applyUrl: String(internship.apply_url),
      stipendText: String(internship.stipend_text || "Not specified"),
      contactEmail: String(internship.contact_email || ""),
      domainTags: JSON.parse(String(internship.domain_tags_json || "[]")) as string[],
      overallScore:
        match?.overall_score !== null && match?.overall_score !== undefined
          ? Number(match.overall_score)
          : null,
      fitBand: match?.fit_band ? String(match.fit_band) : null,
      eligibilityGate: match?.eligibility_gate ? String(match.eligibility_gate) : null,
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
    });
  }

  return result;
}

export async function upsertApplication(params: {
  userId: string;
  internshipId: string;
  status?: ApplicationStatus;
  deadline?: string | null;
  notes?: string;
  accessToken?: string;
}) {
  const db = await getDbClient(params.accessToken);
  const [{ data: existing }, { data: internship }] = await Promise.all([
    db
      .from("kraven_applications")
      .select("id, status")
      .eq("user_id", params.userId)
      .eq("internship_id", params.internshipId)
      .maybeSingle(),
    db
      .from("kraven_internships")
      .select("deadline, title, company")
      .eq("id", params.internshipId)
      .eq("user_id", params.userId)
      .maybeSingle(),
  ]);

  if (!internship) throw new Error("Internship not found");

  const now = new Date().toISOString();
  const status = params.status ?? "saved";

  if (existing) {
    return await updateApplication({
      userId: params.userId,
      applicationId: String((existing as { id: string }).id),
      status,
      deadline: params.deadline,
      notes: params.notes,
      accessToken: params.accessToken,
    });
  }

  const internshipRow = internship as {
    deadline: string | null;
    title: string;
    company: string;
  };
  const id = crypto.randomUUID();
  const appliedAt = status === "applied" ? now : null;
  const deadline = params.deadline !== undefined ? params.deadline : internshipRow.deadline;

  await db.from("kraven_applications").insert({
    id,
    user_id: params.userId,
    internship_id: params.internshipId,
    status,
    applied_at: appliedAt,
    deadline,
    notes: params.notes ?? "",
    last_activity_at: now,
    created_at: now,
    updated_at: now,
  });

  await db.from("kraven_application_events").insert({
    id: crypto.randomUUID(),
    user_id: params.userId,
    application_id: id,
    event_type: "created",
    title: `Added as ${status}`,
    details: `${internshipRow.title} at ${internshipRow.company}`,
    created_at: now,
  });

  const apps = await listApplications(params.userId, undefined, params.accessToken);
  return apps.find((a) => a.id === id)!;
}

export async function bulkUpsertApplications(params: {
  userId: string;
  internshipIds: string[];
  status?: ApplicationStatus;
  accessToken?: string;
}) {
  const uniqueIds = Array.from(
    new Set(params.internshipIds.map((id) => id.trim()).filter((id) => id.length > 0))
  );
  if (uniqueIds.length === 0) {
    return {
      requestedCount: 0,
      createdCount: 0,
      skippedExistingCount: 0,
      notFoundCount: 0,
    };
  }

  const status = params.status ?? "saved";
  const now = new Date().toISOString();
  const appliedAt = status === "applied" ? now : null;
  const db = await getDbClient(params.accessToken);

  const [{ data: existingRows }, { data: internshipRows }] = await Promise.all([
    db
      .from("kraven_applications")
      .select("internship_id")
      .eq("user_id", params.userId)
      .in("internship_id", uniqueIds),
    db
      .from("kraven_internships")
      .select("id, deadline, title, company")
      .eq("user_id", params.userId)
      .in("id", uniqueIds),
  ]);

  const existingSet = new Set(
    ((existingRows || []) as { internship_id: string }[]).map((r) => r.internship_id)
  );
  const internshipById = new Map(
    ((internshipRows || []) as { id: string; deadline: string | null; title: string; company: string }[]).map(
      (i) => [i.id, i]
    )
  );

  let createdCount = 0;
  let skippedExistingCount = 0;
  let notFoundCount = 0;

  const newApps: Record<string, unknown>[] = [];
  const newEvents: Record<string, unknown>[] = [];

  for (const internshipId of uniqueIds) {
    if (existingSet.has(internshipId)) {
      skippedExistingCount += 1;
      continue;
    }
    const internship = internshipById.get(internshipId);
    if (!internship) {
      notFoundCount += 1;
      continue;
    }

    const id = crypto.randomUUID();
    newApps.push({
      id,
      user_id: params.userId,
      internship_id: internshipId,
      status,
      applied_at: appliedAt,
      deadline: internship.deadline,
      notes: "",
      last_activity_at: now,
      created_at: now,
      updated_at: now,
    });
    newEvents.push({
      id: crypto.randomUUID(),
      user_id: params.userId,
      application_id: id,
      event_type: "created",
      title: `Added as ${status}`,
      details: `Bulk saved from Discovery Hub (${internship.title} at ${internship.company})`,
      created_at: now,
    });
    createdCount += 1;
  }

  if (newApps.length > 0) {
    await db.from("kraven_applications").insert(newApps);
    await db.from("kraven_application_events").insert(newEvents);
  }

  return {
    requestedCount: uniqueIds.length,
    createdCount,
    skippedExistingCount,
    notFoundCount,
  };
}

export async function updateApplication(params: {
  userId: string;
  applicationId: string;
  status?: ApplicationStatus;
  deadline?: string | null;
  nextInterviewAt?: string | null;
  notes?: string;
  accessToken?: string;
}) {
  const db = await getDbClient(params.accessToken);
  const { data: existing } = await db
    .from("kraven_applications")
    .select("*")
    .eq("id", params.applicationId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (!existing) throw new Error("Application not found");

  const existingRow = existing as Record<string, unknown>;
  const now = new Date().toISOString();
  const nextStatus = params.status ?? String(existingRow.status);
  const appliedAt = existingRow.applied_at || (nextStatus === "applied" ? now : null);

  await db
    .from("kraven_applications")
    .update({
      status: nextStatus,
      applied_at: appliedAt,
      deadline: params.deadline !== undefined ? params.deadline : existingRow.deadline,
      next_interview_at:
        params.nextInterviewAt !== undefined
          ? params.nextInterviewAt
          : existingRow.next_interview_at,
      notes: params.notes !== undefined ? params.notes : existingRow.notes,
      last_activity_at: now,
      updated_at: now,
    })
    .eq("id", params.applicationId)
    .eq("user_id", params.userId);

  if (params.status && params.status !== existingRow.status) {
    await db.from("kraven_application_events").insert({
      id: crypto.randomUUID(),
      user_id: params.userId,
      application_id: params.applicationId,
      event_type: "status_change",
      title: `Status changed: ${existingRow.status} -> ${params.status}`,
      details: params.notes ?? "",
      created_at: now,
    });
  } else if (params.nextInterviewAt) {
    await db.from("kraven_application_events").insert({
      id: crypto.randomUUID(),
      user_id: params.userId,
      application_id: params.applicationId,
      event_type: "interview_scheduled",
      title: `Interview scheduled for ${params.nextInterviewAt}`,
      details: "",
      created_at: now,
    });
  }

  const apps = await listApplications(params.userId, undefined, params.accessToken);
  return apps.find((a) => a.id === params.applicationId)!;
}

export async function draftFollowUpMessage(
  userId: string,
  userName: string,
  applicationId: string,
  markSent = false,
  accessToken?: string
) {
  const apps = await listApplications(userId, undefined, accessToken);
  const app = apps.find((a) => a.id === applicationId);
  if (!app) throw new Error("Application not found");

  if (markSent) {
    const now = new Date().toISOString();
    const db = await getDbClient(accessToken);
    await db
      .from("kraven_applications")
      .update({
        follow_up_count: app.followUpCount + 1,
        last_activity_at: now,
        updated_at: now,
      })
      .eq("id", applicationId)
      .eq("user_id", userId);

    await db.from("kraven_application_events").insert({
      id: crypto.randomUUID(),
      user_id: userId,
      application_id: applicationId,
      event_type: "followup_sent",
      title: "Follow-up logged",
      details: "Student recorded follow-up outreach",
      created_at: now,
    });
    const updatedApps = await listApplications(userId, undefined, accessToken);
    return {
      application: updatedApps.find((a) => a.id === applicationId)!,
      draft: "",
    };
  }

  let draft = "";
  try {
    const res = await completeText({
      userId,
      accessToken,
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

export async function exportApplicationsCsv(
  userId: string,
  opportunityType?: OpportunityType,
  accessToken?: string
): Promise<string> {
  const apps = await listApplications(userId, opportunityType, accessToken);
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
