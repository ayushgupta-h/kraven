import ExcelJS from "exceljs";
import { getDbClient } from "@/lib/db";
import { mapInternshipRow } from "@/lib/discovery/service";
import type { OpportunityType } from "@/lib/discovery/types";
import { listAllMatchesForUser } from "@/lib/matching/evaluator";
import { listApplications } from "./tracker-service";

export interface ExcelExportRow {
  title: string;
  company: string;
  status: string;
  domainTags: string[];
  region: string;
  location: string;
  workMode: string;
  stipendText: string;
  duration: string;
  overallScore: number | null;
  fitBand: string | null;
  eligibilityGate: string | null;
  deadline: string | null;
  appliedAt: string | null;
  nextInterviewAt: string | null;
  applyUrl: string;
  sourceUrl: string;
  sourceName: string;
  contactEmail: string;
  notes: string;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function safeExcelText(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value).replace(/\r\n/g, " ").replace(/\n/g, " ").trim();
  if (!text) return "";
  return FORMULA_PREFIX_RE.test(text) ? `'${text}` : text;
}

export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function buildInternshipsWorkbookBuffer(
  rows: ExcelExportRow[],
  options?: { sheetName?: string }
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "InternOps";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(options?.sheetName || "Internships & Jobs", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "Title", key: "title", width: 36 },
    { header: "Company", key: "company", width: 24 },
    { header: "Status", key: "status", width: 14 },
    { header: "Domains", key: "domains", width: 28 },
    { header: "Region", key: "region", width: 14 },
    { header: "Location", key: "location", width: 24 },
    { header: "Work Mode", key: "workMode", width: 14 },
    { header: "Stipend / Salary", key: "stipendText", width: 20 },
    { header: "Duration", key: "duration", width: 16 },
    { header: "Match Score (%)", key: "overallScore", width: 16 },
    { header: "Fit Band", key: "fitBand", width: 16 },
    { header: "Eligibility", key: "eligibilityGate", width: 14 },
    { header: "Deadline", key: "deadline", width: 14 },
    { header: "Applied Date", key: "appliedAt", width: 14 },
    { header: "Next Interview", key: "nextInterviewAt", width: 14 },
    { header: "Direct Apply Link", key: "applyLink", width: 46 },
    { header: "Source Posting URL", key: "sourceLink", width: 46 },
    { header: "Source", key: "sourceName", width: 18 },
    { header: "Contact Email", key: "contactEmail", width: 28 },
    { header: "Notes", key: "notes", width: 36 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFF0FDF4" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0B2419" },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = {
      bottom: { style: "thin", color: { argb: "FF10B981" } },
    };
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: sheet.columns.length },
  };

  rows.forEach((item, index) => {
    const directApply = safeHttpUrl(item.applyUrl) || safeHttpUrl(item.sourceUrl);
    const sourceLink = safeHttpUrl(item.sourceUrl);

    const row = sheet.addRow({
      title: safeExcelText(item.title),
      company: safeExcelText(item.company),
      status: safeExcelText(item.status),
      domains: safeExcelText(item.domainTags.join(", ")),
      region: safeExcelText(item.region),
      location: safeExcelText(item.location),
      workMode: safeExcelText(item.workMode),
      stipendText: safeExcelText(item.stipendText),
      duration: safeExcelText(item.duration),
      overallScore:
        item.overallScore !== null && Number.isFinite(item.overallScore)
          ? Math.round(item.overallScore)
          : "",
      fitBand: safeExcelText(item.fitBand || ""),
      eligibilityGate: safeExcelText(item.eligibilityGate || ""),
      deadline: safeExcelText(item.deadline ? item.deadline.slice(0, 10) : ""),
      appliedAt: safeExcelText(item.appliedAt ? item.appliedAt.slice(0, 10) : ""),
      nextInterviewAt: safeExcelText(
        item.nextInterviewAt ? item.nextInterviewAt.slice(0, 10) : ""
      ),
      applyLink: directApply ? "" : "",
      sourceLink: sourceLink ? "" : "",
      sourceName: safeExcelText(item.sourceName),
      contactEmail: safeExcelText(item.contactEmail),
      notes: safeExcelText(item.notes),
    });

    row.height = 20;
    row.eachCell((cell) => {
      cell.alignment = { vertical: "middle", horizontal: "left", wrapText: false };
      if (index % 2 === 1) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        };
      }
      cell.border = {
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
    });

    const applyCell = row.getCell("applyLink");
    if (directApply) {
      applyCell.value = {
        text: directApply,
        hyperlink: directApply,
        tooltip: "Open direct application link",
      };
      applyCell.font = { color: { argb: "FF047857" }, underline: true };
    }

    const sourceCell = row.getCell("sourceLink");
    if (sourceLink) {
      sourceCell.value = {
        text: sourceLink,
        hyperlink: sourceLink,
        tooltip: "Open original job posting",
      };
      sourceCell.font = { color: { argb: "FF047857" }, underline: true };
    }
  });

  const raw = await workbook.xlsx.writeBuffer();
  return Buffer.from(raw as ArrayBuffer);
}

export async function exportApplicationsExcel(
  userId: string,
  opportunityType?: OpportunityType,
  accessToken?: string
): Promise<Buffer> {
  const apps = await listApplications(userId, opportunityType, accessToken);
  const rows: ExcelExportRow[] = apps.map((a) => ({
    title: a.title,
    company: a.company,
    status: a.status,
    domainTags: a.domainTags,
    region: a.region,
    location: a.location,
    workMode: a.workMode,
    stipendText: a.stipendText,
    duration: a.duration,
    overallScore: a.overallScore,
    fitBand: a.fitBand,
    eligibilityGate: a.eligibilityGate,
    deadline: a.deadline,
    appliedAt: a.appliedAt,
    nextInterviewAt: a.nextInterviewAt,
    applyUrl: a.applyUrl,
    sourceUrl: a.sourceUrl,
    sourceName: a.sourceName,
    contactEmail: a.contactEmail,
    notes: a.notes,
  }));

  return buildInternshipsWorkbookBuffer(rows, {
    sheetName: opportunityType === "job" ? "Tracked Jobs" : "Tracked Applications",
  });
}

export async function exportSelectedInternshipsExcel(
  userId: string,
  internshipIds: string[],
  accessToken?: string
): Promise<Buffer> {
  const uniqueIds = Array.from(
    new Set(internshipIds.map((id) => id.trim()).filter((id) => id.length > 0))
  );

  const db = await getDbClient(accessToken);
  const { data: rawRows } = await db
    .from("kraven_internships")
    .select("*")
    .eq("user_id", userId)
    .order("discovered_at", { ascending: false });

  const mappedById = new Map(
    ((rawRows || []) as Record<string, unknown>[]).map((row) => {
      const normalized = mapInternshipRow(row as unknown as Parameters<typeof mapInternshipRow>[0]);
      return [normalized.id, normalized] as const;
    })
  );

  const selectedList =
    uniqueIds.length > 0
      ? uniqueIds
          .map((id) => mappedById.get(id))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
      : Array.from(mappedById.values());

  const [matches, apps] = await Promise.all([
    listAllMatchesForUser(userId, accessToken),
    listApplications(userId, undefined, accessToken),
  ]);
  const appsByInternshipId = new Map(apps.map((a) => [a.internshipId, a] as const));

  const rows: ExcelExportRow[] = selectedList.map((item) => {
    const match = matches.get(item.id);
    const app = appsByInternshipId.get(item.id);
    return {
      title: item.title,
      company: item.company,
      status: app ? app.status : "not_saved",
      domainTags: item.domainTags,
      region: item.region,
      location: item.location,
      workMode: item.workMode,
      stipendText: item.stipendText,
      duration: item.duration,
      overallScore: match ? match.overallScore : null,
      fitBand: match ? match.fitBand : null,
      eligibilityGate: match ? match.eligibilityGate : null,
      deadline: app?.deadline ?? item.deadline,
      appliedAt: app?.appliedAt ?? null,
      nextInterviewAt: app?.nextInterviewAt ?? null,
      applyUrl: item.applyUrl,
      sourceUrl: item.sourceUrl,
      sourceName: item.sourceName,
      contactEmail: item.contactEmail,
      notes: app?.notes ?? "",
    };
  });

  return buildInternshipsWorkbookBuffer(rows, { sheetName: "Discovered Opportunities" });
}
