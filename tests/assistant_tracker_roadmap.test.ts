import ExcelJS from "exceljs";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { resetDbForTests, dbRun, dbAll } from "@/lib/db";
import { getOrCreateProfile, saveProfile } from "@/lib/profile/profile-service";
import { ingestRawInternships, mapInternshipRow } from "@/lib/discovery/service";
import { evaluateAndSaveMatch } from "@/lib/matching/evaluator";
import { analyzeAtsCompatibility } from "@/lib/assistant/assistant-service";
import {
  bulkUpsertApplications,
  exportApplicationsCsv,
  listApplications,
  updateApplication,
  upsertApplication,
} from "@/lib/tracker/tracker-service";
import {
  exportApplicationsExcel,
  exportSelectedInternshipsExcel,
} from "@/lib/tracker/excel-export";
import { generateSkillGapRoadmap } from "@/lib/roadmap/roadmap-service";

describe("Assistant ATS, Tracker & Skill Gap Roadmap", () => {
  const userId = "student-ats-1";

  beforeEach(() => {
    process.env.DATABASE_PATH = ":memory:";
    process.env.GROQ_API_KEY = "";
    process.env.OPENROUTER_API_KEY = "";
    process.env.GEMINI_API_KEY = "";
    resetDbForTests();
    dbRun(
      `INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
      userId,
      "student2@test.edu",
      "Aarav Mehta",
      "hash",
      new Date().toISOString()
    );
    getOrCreateProfile(userId);
  });

  afterEach(() => {
    resetDbForTests();
  });

  it("analyzes ATS compatibility, detects echo traps, and tracks applications safely", async () => {
    const profile = saveProfile(userId, {
      degree: "B.Tech",
      institution: "IIT Delhi",
      skills: ["Python", "FastAPI", "React", "TypeScript"],
      githubUrl: "https://github.com/aarav",
      projects: [
        {
          name: "DocChat",
          description: "Reduced latency by 35% for 200 users",
          techStack: ["Python", "FastAPI"],
        },
      ],
      resumeRawText:
        "B.Tech IIT Delhi. Built DocChat reducing latency by 35% with Python and FastAPI. Hardworking team player.",
    });

    const ingest = ingestRawInternships(userId, [
      {
        title: "Full-Stack AI Intern",
        company: "Lumina",
        sourceName: "Ashby",
        sourceType: "ashby",
        sourceUrl: "https://jobs.ashbyhq.com/lumina/1",
        location: "Remote",
        rawDescription:
          "Build LLM apps with Python, FastAPI, React, TypeScript, Docker, and PostgreSQL.",
      },
      {
        title: "Clearance Intern",
        company: "GovSec",
        sourceName: "Greenhouse",
        sourceType: "greenhouse",
        sourceUrl: "https://boards.greenhouse.io/govsec/1",
        location: "USA",
        rawDescription: "Must be a US Citizen with security clearance. Python, FastAPI, React, TypeScript.",
      },
    ]);

    const rows = dbAll<Parameters<typeof mapInternshipRow>[0]>(
      `SELECT * FROM internships WHERE user_id = ?`,
      userId
    ).map(mapInternshipRow);
    const lumina = rows.find((r) => r.id === ingest.newIds[0])!;
    const govsec = rows.find((r) => r.id === ingest.newIds[1])!;

    const ats = await analyzeAtsCompatibility(userId, profile, lumina);
    expect(ats.matchedKeywords).toEqual(
      expect.arrayContaining(["Python", "FastAPI", "React", "TypeScript"])
    );
    expect(ats.missingKeywords).toEqual(expect.arrayContaining(["Docker", "PostgreSQL"]));
    expect(ats.echoTraps).toEqual(expect.arrayContaining(["hardworking", "team player"]));
    expect(ats.atsScore).toBeGreaterThan(40);

    // Track with formula-like notes to verify CSV neutralization
    const app = upsertApplication({
      userId,
      internshipId: lumina.id,
      status: "saved",
      notes: "=SUM(A1:A2)",
    });
    updateApplication({
      userId,
      applicationId: app.id,
      status: "applied",
    });

    const listed = listApplications(userId);
    expect(listed[0].status).toBe("applied");
    expect(listed[0].events.length).toBeGreaterThanOrEqual(2);

    const csv = exportApplicationsCsv(userId);
    expect(csv).toContain(`"'=SUM(A1:A2)"`);

    // Evaluate both and generate roadmap (should exclude FAIL-vetoed govsec)
    await evaluateAndSaveMatch(userId, lumina, false);
    await evaluateAndSaveMatch(userId, govsec, false);
    const roadmap = await generateSkillGapRoadmap(userId);
    expect(roadmap.analyzedCount).toBe(1);
    expect(roadmap.excludedVetoedCount).toBe(1);
    expect(roadmap.missingSkills.map((m) => m.skill)).toEqual(
      expect.arrayContaining(["Docker", "PostgreSQL"])
    );
  });

  it("bulk saves listed internships without downgrading existing ones and exports Excel with clickable apply links", async () => {
    const ingest = ingestRawInternships(userId, [
      {
        title: "GenAI Engineering Intern",
        company: "Lumina",
        sourceName: "Ashby",
        sourceType: "ashby",
        sourceUrl: "https://jobs.ashbyhq.com/lumina/1",
        applyUrl: "https://jobs.ashbyhq.com/lumina/1/application",
        location: "Remote",
        rawDescription: "Build RAG agents using Python and FastAPI.",
      },
      {
        title: "Backend Intern",
        company: "Vertex",
        sourceName: "Greenhouse",
        sourceType: "greenhouse",
        sourceUrl: "https://boards.greenhouse.io/vertex/jobs/42",
        location: "Bengaluru, India",
        rawDescription: "API backend internship with TypeScript and PostgreSQL.",
      },
    ]);

    const firstId = ingest.newIds[0];
    const secondId = ingest.newIds[1];

    // Pre-mark first internship as applied with a formula-like note
    upsertApplication({
      userId,
      internshipId: firstId,
      status: "applied",
      notes: "=SUM(A1:A2)",
    });

    // Bulk save both listed internships
    const bulkResult = bulkUpsertApplications({
      userId,
      internshipIds: [firstId, secondId, "non-existent-id"],
      status: "saved",
    });

    expect(bulkResult.createdCount).toBe(1);
    expect(bulkResult.skippedExistingCount).toBe(1);
    expect(bulkResult.notFoundCount).toBe(1);

    const apps = listApplications(userId);
    expect(apps).toHaveLength(2);
    const firstApp = apps.find((a) => a.internshipId === firstId)!;
    const secondApp = apps.find((a) => a.internshipId === secondId)!;
    expect(firstApp.status).toBe("applied");
    expect(secondApp.status).toBe("saved");
    expect(secondApp.events[0]?.details).toContain("Bulk saved from Discovery Hub");

    // Export tracked applications to Excel and reload with ExcelJS
    const xlsxBuf = await exportApplicationsExcel(userId);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuf as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet("Tracked Applications")!;
    expect(sheet).toBeTruthy();

    const headers = (sheet.getRow(1).values as unknown[]).map((v) =>
      typeof v === "string" ? v : ""
    );
    const applyColIdx = headers.indexOf("Direct Apply Link");
    const notesColIdx = headers.indexOf("Notes");
    expect(applyColIdx).toBeGreaterThan(0);
    expect(notesColIdx).toBeGreaterThan(0);

    const applyLinks: string[] = [];
    const notesCells: string[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const cellVal = row.getCell(applyColIdx).value as
        | { text?: string; hyperlink?: string }
        | string
        | null;
      if (cellVal && typeof cellVal === "object" && cellVal.hyperlink) {
        applyLinks.push(cellVal.hyperlink);
      }
      notesCells.push(String(row.getCell(notesColIdx).value || ""));
    });

    expect(applyLinks).toEqual(
      expect.arrayContaining([
        "https://jobs.ashbyhq.com/lumina/1/application",
        "https://boards.greenhouse.io/vertex/jobs/42",
      ])
    );
    expect(notesCells).toContain("'=SUM(A1:A2)");

    // Also verify selected internships export from Discover
    const selectedBuf = await exportSelectedInternshipsExcel(userId, [secondId]);
    const wbSelected = new ExcelJS.Workbook();
    await wbSelected.xlsx.load(selectedBuf as unknown as ArrayBuffer);
    const selectedSheet = wbSelected.getWorksheet("Discovered Opportunities")!;
    expect(selectedSheet.rowCount).toBe(2);
  });
});
