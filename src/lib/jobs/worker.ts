import crypto from "node:crypto";
import { after } from "next/server";
import { getDbClient } from "@/lib/db";
import {
  executeDiscoveryPipeline,
  mapInternshipRow,
  runExpirySweep,
} from "@/lib/discovery/service";
import type { DiscoveryRequest, OpportunityType } from "@/lib/discovery/types";
import { evaluateAndSaveMatch, listAllMatchesForUser } from "@/lib/matching/evaluator";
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

function mapJobRow(row: Record<string, unknown>): BackgroundJob {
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

async function updateJob(
  userId: string,
  jobId: string,
  fields: Partial<{
    status: BackgroundJob["status"];
    progress: number;
    stageMessage: string;
    result: unknown;
    error: string | null;
    completedAt: string | null;
  }>,
  accessToken?: string
) {
  const db = await getDbClient(accessToken);
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (fields.status !== undefined) patch.status = fields.status;
  if (fields.progress !== undefined) patch.progress = fields.progress;
  if (fields.stageMessage !== undefined) patch.stage_message = fields.stageMessage;
  if (fields.result !== undefined) patch.result_json = JSON.stringify(fields.result);
  if (fields.error !== undefined) patch.error = fields.error;
  if (fields.completedAt !== undefined) patch.completed_at = fields.completedAt;

  await db.from("kraven_jobs").update(patch).eq("id", jobId).eq("user_id", userId);
}

async function runJob(
  jobId: string,
  userId: string,
  type: JobType,
  payload: unknown,
  accessToken?: string
) {
  if (activeQueue.has(jobId)) return;
  activeQueue.add(jobId);
  await updateJob(
    userId,
    jobId,
    { status: "running", progress: 5, stageMessage: "Starting job..." },
    accessToken
  );

  try {
    const db = await getDbClient(accessToken);

    if (type === "discovery_run") {
      const req = payload as DiscoveryRequest;
      const noun = req.opportunityType === "job" ? "jobs" : "internships";
      const result = await executeDiscoveryPipeline(
        userId,
        req,
        async (progress, msg) => {
          await updateJob(
            userId,
            jobId,
            { progress: Math.min(80, progress), stageMessage: msg },
            accessToken
          );
        },
        accessToken
      );

      if (result.newIds.length > 0) {
        await updateJob(
          userId,
          jobId,
          {
            progress: 85,
            stageMessage: `Scoring ${result.newIds.length} newly discovered ${noun} against your profile...`,
          },
          accessToken
        );
        const { data: rows } = await db
          .from("kraven_internships")
          .select("*")
          .eq("user_id", userId)
          .in("id", result.newIds);

        const rowById = new Map(
          ((rows || []) as Record<string, unknown>[]).map((r) => [String(r.id), r])
        );
        for (let i = 0; i < result.newIds.length; i++) {
          const row = rowById.get(result.newIds[i]);
          if (row) {
            await evaluateAndSaveMatch(
              userId,
              mapInternshipRow(row as unknown as Parameters<typeof mapInternshipRow>[0]),
              i < 8,
              accessToken
            );
          }
        }
      }

      await updateJob(
        userId,
        jobId,
        {
          status: "completed",
          progress: 100,
          stageMessage: `Completed: ${result.newAdded} new ${noun} discovered, ${result.duplicatesSkipped} duplicates removed.`,
          result,
          completedAt: new Date().toISOString(),
        },
        accessToken
      );
    } else if (type === "batch_match") {
      const { limit = 15, opportunityType } =
        (payload as {
          limit?: number;
          opportunityType?: OpportunityType;
        }) || {};
      const nounSingular = opportunityType === "job" ? "job" : "internship";
      const nounPlural = opportunityType === "job" ? "jobs" : "internships";
      const hasTypeFilter = opportunityType === "job" || opportunityType === "internship";

      let query = db
        .from("kraven_internships")
        .select("*")
        .eq("user_id", userId)
        .eq("status", "active");
      if (hasTypeFilter) {
        query = query.eq("opportunity_type", opportunityType);
      }
      const [{ data: activeRows }, matchesMap] = await Promise.all([
        query,
        listAllMatchesForUser(userId, accessToken),
      ]);

      const rows = ((activeRows || []) as Record<string, unknown>[])
        .filter((r) => !matchesMap.has(String(r.id)))
        .slice(0, limit);

      let scored = 0;
      for (const row of rows) {
        await evaluateAndSaveMatch(
          userId,
          mapInternshipRow(row as unknown as Parameters<typeof mapInternshipRow>[0]),
          scored < 10,
          accessToken
        );
        scored += 1;
        const pct = Math.round((scored / Math.max(1, rows.length)) * 100);
        await updateJob(
          userId,
          jobId,
          {
            progress: pct,
            stageMessage: `Evaluated ${scored} of ${rows.length} ${nounPlural}...`,
          },
          accessToken
        );
      }
      await updateJob(
        userId,
        jobId,
        {
          status: "completed",
          progress: 100,
          stageMessage: `Scored ${scored} ${nounSingular}(s) against your profile.`,
          result: { scored },
          completedAt: new Date().toISOString(),
        },
        accessToken
      );
    } else if (type === "expiry_sweep") {
      const checkLive = Boolean((payload as { checkLive?: boolean })?.checkLive);
      await updateJob(
        userId,
        jobId,
        {
          progress: 35,
          stageMessage: checkLive
            ? "Checking deadlines and verifying live posting URLs..."
            : "Running deadline expiration sweep...",
        },
        accessToken
      );
      const result = await runExpirySweep(userId, checkLive, accessToken);
      await updateJob(
        userId,
        jobId,
        {
          status: "completed",
          progress: 100,
          stageMessage: `Sweep complete: ${result.expiredByDeadline + result.expiredByUrl} expired, ${result.unreachable} unreachable.`,
          result,
          completedAt: new Date().toISOString(),
        },
        accessToken
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await updateJob(
      userId,
      jobId,
      {
        status: "failed",
        error: msg,
        stageMessage: `Failed: ${msg}`,
        completedAt: new Date().toISOString(),
      },
      accessToken
    );
    logEvent("error", "background_job_failed", { jobId, type, error: msg });
  } finally {
    activeQueue.delete(jobId);
  }
}

export async function enqueueBackgroundJob(
  userId: string,
  type: JobType,
  payload: unknown,
  accessToken?: string
): Promise<BackgroundJob> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = await getDbClient(accessToken);

  await db.from("kraven_jobs").insert({
    id,
    user_id: userId,
    type,
    status: "queued",
    progress: 0,
    stage_message: "Queued",
    payload_json: JSON.stringify(payload ?? {}),
    created_at: now,
    updated_at: now,
  });

  const task = () => runJob(id, userId, type, payload, accessToken);
  try {
    after(task);
  } catch {
    queueMicrotask(() => {
      void task();
    });
  }

  return (await getBackgroundJob(userId, id, accessToken))!;
}

export async function getBackgroundJob(
  userId: string,
  jobId: string,
  accessToken?: string
): Promise<BackgroundJob | null> {
  const db = await getDbClient(accessToken);
  const { data: row } = await db
    .from("kraven_jobs")
    .select("*")
    .eq("id", jobId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!row) return null;
  return mapJobRow(row as Record<string, unknown>);
}

export async function listBackgroundJobs(
  userId: string,
  limit = 10,
  accessToken?: string
): Promise<BackgroundJob[]> {
  const db = await getDbClient(accessToken);
  const { data: rows } = await db
    .from("kraven_jobs")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((rows || []) as Record<string, unknown>[]).map(mapJobRow);
}
