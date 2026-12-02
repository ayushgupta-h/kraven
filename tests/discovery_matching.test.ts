import ExcelJS from "exceljs";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { resetDbForTests, getDbClient } from "@/lib/db";
import {
  classifyDomains,
  classifyRawInternship,
  classifyRegion,
  isInternshipCandidate,
  isJobCandidate,
} from "@/lib/discovery/classifier";
import { ingestRawInternships, mapInternshipRow, runExpirySweep } from "@/lib/discovery/service";
import { computeDeterministicMatch } from "@/lib/matching/evaluator";
import { getOrCreateProfile, saveProfile } from "@/lib/profile/profile-service";
import { exportApplicationsExcel } from "@/lib/tracker/excel-export";
import { listApplications, upsertApplication } from "@/lib/tracker/tracker-service";

describe("Discovery Classifier, Deduplication, Expiry Sweep & Matching Engine", () => {
  const userId = "test-student-1";

  beforeEach(async () => {
    process.env.DATABASE_PATH = ":memory:";
    resetDbForTests();
    await getOrCreateProfile(userId);
  });

  afterEach(() => {
    resetDbForTests();
  });

  it("classifies internship domains, region, stipend, duration, deadline, and contact email", () => {
    expect(isInternshipCandidate("Generative AI Intern", "Build RAG pipelines")).toBe(true);
    expect(isInternshipCandidate("Senior Principal Architect", "10+ years required")).toBe(false);

    const classified = classifyRawInternship({
      title: "Generative AI Engineering Intern",
      company: "NeuralCrop Labs",
      sourceName: "Firecrawl",
      sourceType: "firecrawl",
      sourceUrl: "https://neuralcrop.example/careers/genai-intern",
      location: "Bengaluru, India (Hybrid)",
      rawDescription: `
        Join our team for a 6 months hybrid internship in Bengaluru, India.
        Stipend: ₹45,000/month. Application deadline: 2027-03-15.
        Required skills: Python, PyTorch, LangChain, RAG, FastAPI, Docker.
        Currently enrolled B.Tech / M.Tech students graduating in 2027.
        Questions? Reach out to careers@neuralcrop.example.
      `,
    });

    expect(classified.domainTags).toContain("Generative AI");
    expect(classified.domainTags).toContain("AI/ML Engineering");
    expect(classified.region).toBe("India");
    expect(classified.workMode).toBe("hybrid");
    expect(classified.isPaid).toBe("paid");
    expect(classified.stipendCurrency).toBe("INR");
    expect(classified.stipendMin).toBe(45000);
    expect(classified.duration).toMatch(/6 months/i);
    expect(classified.deadline).toBe("2027-03-15");
    expect(classified.contactEmail).toBe("careers@neuralcrop.example");
    expect(classified.requiredSkills).toEqual(
      expect.arrayContaining(["Python", "PyTorch", "LangChain", "RAG", "FastAPI", "Docker"])
    );
  });

  it("deduplicates repeated postings across discovery runs and expires past deadlines", async () => {
    const batch = [
      {
        title: "Backend Engineering Intern",
        company: "CloudScale",
        sourceName: "Greenhouse",
        sourceType: "greenhouse" as const,
        sourceUrl: "https://boards.greenhouse.io/cloudscale/jobs/999111",
        location: "Remote",
        rawDescription: "12 weeks paid remote backend internship using Go, PostgreSQL, Redis, Docker.",
      },
      {
        title: "Expired Research Intern",
        company: "PastLab",
        sourceName: "Firecrawl",
        sourceType: "firecrawl" as const,
        sourceUrl: "https://pastlab.example/intern",
        location: "USA",
        rawDescription: "Application deadline: 2022-01-10. Summer research internship in NLP.",
      },
    ];

    const first = await ingestRawInternships(userId, batch);
    expect(first.newAdded).toBe(2);
    expect(first.duplicatesSkipped).toBe(0);
    expect(first.expiredFlagged).toBe(1);

    const second = await ingestRawInternships(userId, batch);
    expect(second.newAdded).toBe(0);
    expect(second.duplicatesSkipped).toBe(2);

    const sweep = await runExpirySweep(userId, false);
    expect(sweep.checked).toBeGreaterThanOrEqual(1);
  });

  it("evaluates eligibility gates and transparent 4-pillar score", async () => {
    const profile = await saveProfile(userId, {
      academicYear: "3rd Year B.Tech",
      graduationDate: "2027-05",
      skills: ["Python", "PyTorch", "RAG", "FastAPI"],
      targetDomains: ["Generative AI", "AI/ML Engineering"],
      targetRegions: ["India", "USA"],
      workAuthorization: { India: "Citizen", USA: "Requires sponsorship" },
      projects: [{ name: "RAG Copilot", description: "Built RAG", techStack: ["LangChain"] }],
    });

    await ingestRawInternships(userId, [
      {
        title: "GenAI Intern",
        company: "BharatAI",
        sourceName: "Firecrawl",
        sourceType: "firecrawl",
        sourceUrl: "https://bharatai.example/intern",
        location: "Bengaluru, India",
        rawDescription: "Python, PyTorch, RAG, LangChain, Docker required. Remote or hybrid in India.",
      },
      {
        title: "Defense Systems Intern",
        company: "GovAero",
        sourceName: "Greenhouse",
        sourceType: "greenhouse",
        sourceUrl: "https://govaero.example/intern",
        location: "Washington, DC, USA",
        rawDescription: "Must be a US Citizen with active security clearance. C++ required.",
      },
    ]);

    const db = await getDbClient();
    const { data: rawRows } = await db
      .from("kraven_internships")
      .select("*")
      .eq("user_id", userId);
    const rows = ((rawRows || []) as Parameters<typeof mapInternshipRow>[0][]).map(mapInternshipRow);

    const indiaRole = rows.find((r) => r.company === "BharatAI")!;
    const usDefense = rows.find((r) => r.company === "GovAero")!;

    const m1 = computeDeterministicMatch(profile, indiaRole);
    expect(m1.eligibilityGate).toBe("PASS");
    expect(m1.overallScore).toBeGreaterThanOrEqual(70);
    expect(m1.matchingSkills).toEqual(expect.arrayContaining(["Python", "PyTorch", "RAG", "LangChain"]));
    expect(m1.missingSkills).toContain("Docker");

    const m2 = computeDeterministicMatch(profile, usDefense);
    expect(m2.eligibilityGate).toBe("FAIL");
  });

  it("classifies region from title/location and avoids false AI tags on HR roles", () => {
    expect(classifyRegion("In-Office", "", "Software Engineer Intern (2027) - Austin, TX")).toBe("USA");
    expect(classifyRegion("In-Office", "", "Product Manager Intern (2027) - Lisbon, PT")).toBe("Europe");
    expect(classifyRegion("In-Office", "", "Software Engineer Intern (2027) - London, UK")).toBe("Europe");
    expect(classifyRegion("Belgrade, Serbia", "", "Product Management Intern")).toBe("Europe");

    const hrDomains = classifyDomains(
      "People Team Intern, EMEA Employment Compliance",
      "Join our HR team at an AI-powered cloud company."
    );
    expect(hrDomains).toEqual(["Other Tech"]);
  });

  it("separates full-time jobs from internships across classification, ingestion, tracking, and Excel export", async () => {
    expect(isJobCandidate("Senior AI Engineer", "Full-time LLM systems role")).toBe(true);
    expect(isInternshipCandidate("Senior AI Engineer", "Full-time LLM systems role")).toBe(false);
    expect(isJobCandidate("Software Engineering Intern", "12-week summer internship")).toBe(false);
    expect(isInternshipCandidate("Software Engineering Intern", "12-week summer internship")).toBe(true);

    const internIngest = await ingestRawInternships(
      userId,
      [
        {
          title: "AI Engineering Intern",
          company: "InternCorp",
          sourceName: "Ashby",
          sourceType: "ashby",
          sourceUrl: "https://jobs.ashbyhq.com/interncorp/1",
          location: "Remote",
          rawDescription: "12-week paid internship in PyTorch and Python.",
        },
      ],
      "internship"
    );

    const jobIngest = await ingestRawInternships(
      userId,
      [
        {
          title: "Senior AI Engineer",
          company: "JobCorp",
          sourceName: "Greenhouse",
          sourceType: "greenhouse",
          sourceUrl: "https://boards.greenhouse.io/jobcorp/jobs/101",
          applyUrl: "https://boards.greenhouse.io/jobcorp/jobs/101#app",
          location: "Bengaluru, India",
          rawDescription: "Full-time AI systems engineer role with Python, FastAPI, Docker.",
        },
      ],
      "job"
    );

    const db = await getDbClient();
    const { data: rawRows } = await db
      .from("kraven_internships")
      .select("*")
      .eq("user_id", userId);
    const rows = ((rawRows || []) as Parameters<typeof mapInternshipRow>[0][]).map(mapInternshipRow);

    const internItem = rows.find((r) => r.id === internIngest.newIds[0])!;
    const jobItem = rows.find((r) => r.id === jobIngest.newIds[0])!;
    expect(internItem.opportunityType).toBe("internship");
    expect(jobItem.opportunityType).toBe("job");
    expect(jobItem.duration).toBe("Full-Time");
    expect(jobItem.experienceLevel).toBe("Senior / Staff");

    await upsertApplication({ userId, internshipId: internItem.id, status: "saved" });
    await upsertApplication({ userId, internshipId: jobItem.id, status: "applied" });

    const internApps = await listApplications(userId, "internship");
    const jobApps = await listApplications(userId, "job");
    expect(internApps).toHaveLength(1);
    expect(internApps[0].title).toBe("AI Engineering Intern");
    expect(jobApps).toHaveLength(1);
    expect(jobApps[0].title).toBe("Senior AI Engineer");

    const xlsxBuf = await exportApplicationsExcel(userId, "job");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuf as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet("Tracked Jobs")!;
    expect(sheet).toBeTruthy();
    expect(sheet.rowCount).toBe(2);
    expect(String(sheet.getRow(2).getCell(1).value)).toBe("Senior AI Engineer");
  });
});
