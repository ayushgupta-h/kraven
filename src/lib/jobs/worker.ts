import crypto from "node:crypto";
import { dbAll, dbGet, dbRun } from "@/lib/db";
import {
  executeDiscoveryPipeline,
  mapInternshipRow,
  runExpirySweep,
} from "@/lib/discovery/service";
import type { DiscoveryRequest, OpportunityType } from "@/lib/discovery/types";
import { evaluateAndSaveMatch } from "@/lib/matching/evaluator";
import { logEvent } from "@/lib/security/logger";

export type JobType = "discovery_run" | "batch_match" | "expiry_sweep";

export interface BackgroundJob {
  id: string;
  userId: string;
  type: JobType;
  status: "queued" | "running" | "completed" | "failed";
  progress: number;
  stageMessage: string;
  result: unknown;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

const activeQueue = new Set<string>();

function updateJob(
  jobId: string,
  fields: Partial<{
    status: BackgroundJob["status"];
    progress: number;
    stageMessage: string;
    result: unknown;
    error: string | null;
    completedAt: string | null;
  }>
) {
  const now = new Date().toISOString();
  const sets: string[] = ["updated_at = ?"];
  const params: unknown[] = [now];

  if (fields.status !== undefined) {
    sets.push("status = ?");
    params.push(fields.status);
  }
  if (fields.progress !== undefined) {
    sets.push("progress = ?");
    params.push(fields.progress);
  }
  if (fields.stageMessage !== undefined) {
    sets.push("stage_message = ?");
    params.push(fields.stageMessage);
  }
  if (fields.result !== undefined) {
    sets.push("result_json = ?");
    params.push(JSON.stringify(fields.result));
  }
  if (fields.error !== undefined) {
    sets.push("error = ?");
    params.push(fields.error);
  }
  if (fields.completedAt !== undefined) {
    sets.push("completed_at = ?");
    params.push(fields.completedAt);
  }

  params.push(jobId);
  dbRun(`UPDATE background_jobs SET ${sets.join(", ")} WHERE id = ?`, ...params);
}

async function runJob(jobId: string, userId: string, type: JobType, payload: unknown) {
  if (activeQueue.has(jobId)) return;
  activeQueue.add(jobId);
  updateJob(jobId, { status: "running", progress: 5, stageMessage: "Starting job..." });

  try {
    if (type === "discovery_run") {
      const req = payload as DiscoveryRequest;
      const noun = req.opportunityType === "job" ? "jobs" : "internships";
      const result = await executeDiscoveryPipeline(userId, req, (progress, msg) => {
        updateJob(jobId, { progress: Math.min(80, progress), stageMessage: msg });
      });

      // Automatically score newly added listings (up to 8 with AI, rest deterministic)
      if (result.newIds.length > 0) {
        updateJob(jobId, {
          progress: 85,
          stageMessage: `Scoring ${result.newIds.length} newly discovered ${noun} against your profile...`,
        });
        for (let i = 0; i < result.newIds.length; i++) {
          const row = dbGet<Parameters<typeof mapInternshipRow>[0]>(
            `SELECT * FROM internships WHERE id = ? AND user_id = ?`,
            result.newIds[i],
            userId
          );
          if (row) {
            await evaluateAndSaveMatch(userId, mapInternshipRow(row), i < 8);
          }
        }
      }

      updateJob(jobId, {
        status: "completed",
        progress: 100,
        stageMessage: `Completed: ${result.newAdded} new ${noun} discovered, ${result.duplicatesSkipped} duplicates removed.`,
        result,
        completedAt: new Date().toISOString(),
      });
    } else if (type === "batch_match") {
      const { limit = 15, opportunityType } = (payload as {
        limit?: number;
        opportunityType?: OpportunityType;
      }) || {};
      const nounSingular = opportunityType === "job" ? "job" : "internship";
      const nounPlural = opportunityType === "job" ? "jobs" : "internships";
      const hasTypeFilter = opportunityType === "job" || opportunityType === "internship";
      const rows = hasTypeFilter
        ? dbAll<Parameters<typeof mapInternshipRow>[0]>(
            `SELECT i.* FROM internships i
             LEFT JOIN match_evaluations m ON m.internship_id = i.id AND m.user_id = i.user_id
             WHERE i.user_id = ? AND i.status = 'active' AND i.opportunity_type = ? AND m.id IS NULL
             LIMIT ?`,
            userId,
            opportunityType,
            limit
          )
        : dbAll<Parameters<typeof mapInternshipRow>[0]>(
            `SELECT i.* FROM internships i
             LEFT JOIN match_evaluations m ON m.internship_id = i.id AND m.user_id = i.user_id
             WHERE i.user_id = ? AND i.status = 'active' AND m.id IS NULL
             LIMIT ?`,
            userId,
            limit
          );
      let scored = 0;
      for (const row of rows) {
        await evaluateAndSaveMatch(userId, mapInternshipRow(row), scored < 10);
        scored += 1;
        const pct = Math.round((scored / Math.max(1, rows.length)) * 100);
        updateJob(jobId, {
          progress: pct,
          stageMessage: `Evaluated ${scored} of ${rows.length} ${nounPlural}...`,
        });
      }
      updateJob(jobId, {
        status: "completed",
        progress: 100,
        stageMessage: `Scored ${scored} ${nounSingular}(s) against your profile.`,
        result: { scored },
        completedAt: new Date().toISOString(),
      });
    } else if (type === "expiry_sweep") {
      const checkLive = Boolean((payload as { checkLive?: boolean })?.checkLive);
      updateJob(jobId, {
        progress: 35,
        stageMessage: checkLive
          ? "Checking deadlines and verifying live posting URLs..."
          : "Running deadline expiration sweep...",
      });
      const result = await runExpirySweep(userId, checkLive);
      updateJob(jobId, {
        status: "completed",
        progress: 100,
        stageMessage: `Sweep complete: ${result.expiredByDeadline + result.expiredByUrl} expired, ${result.unreachable} unreachable.`,
        result,
        completedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    updateJob(jobId, {
      status: "failed",
      error: msg,
      stageMessage: `Failed: ${msg}`,
      completedAt: new Date().toISOString(),
    });
    logEvent("error", "background_job_failed", { jobId, type, error: msg });
  } finally {
    activeQueue.delete(jobId);
  }
}

export function enqueueBackgroundJob(
  userId: string,
  type: JobType,
  payload: unknown
): BackgroundJob {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  dbRun(
    `INSERT INTO background_jobs (id, user_id, type, status, progress, stage_message, payload_json, created_at, updated_at)
     VALUES (?, ?, ?, 'queued', 0, 'Queued', ?, ?, ?)`,
    id,
    userId,
    type,
    JSON.stringify(payload ?? {}),
    now,
    now
  );

  queueMicrotask(() => {
    void runJob(id, userId, type, payload);
  });

  return getBackgroundJob(userId, id)!;
}

export function getBackgroundJob(userId: string, jobId: string): BackgroundJob | null {
  const row = dbGet<Record<string, unknown>>(
    `SELECT * FROM background_jobs WHERE id = ? AND user_id = ?`,
    jobId,
    userId
  );
  if (!row) return null;
  let parsedResult: unknown = null;
  if (typeof row.result_json === "string" && row.result_json) {
    try {
      parsedResult = JSON.parse(row.result_json);
    } catch {
      parsedResult = null;
    }
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    type: String(row.type) as JobType,
    status: String(row.status) as BackgroundJob["status"],
    progress: Number(row.progress),
    stageMessage: String(row.stage_message),
    result: parsedResult,
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

export function listBackgroundJobs(userId: string, limit = 10): BackgroundJob[] {
  const rows = dbAll<{ id: string }>(
    `SELECT id FROM background_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    userId,
    limit
  );
  return rows
    .map((r) => getBackgroundJob(userId, r.id))
    .filter((j): j is BackgroundJob => Boolean(j));
}
