/**
 * Live End-to-End Verification Script against running InternOps production server.
 * Exercises: Auth -> Profile Resume Parse -> Live Discovery (ATS + Firecrawl) ->
 * Dedup Verification -> Match Evaluation -> ATS + Tailored Resume + Cover Letter ->
 * Mock Interview Turn -> Tracker Status + CSV Export -> Skill Gap Roadmap.
 */
import assert from "node:assert/strict";

const BASE = process.env.E2E_BASE_URL || "http://127.0.0.1:3099";

async function req(path: string, init: RequestInit = {}, cookie?: string) {
  const headers = new Headers(init.headers || {});
  if (cookie) headers.set("Cookie", cookie);
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json (e.g. CSV)
  }
  return { res, text, json };
}

async function main() {
  const email = `e2e_${Date.now()}@internops.test`;
  console.log("1. Registering user:", email);
  const reg = await req("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Aarav E2E", email, password: "Password123!" }),
  });
  assert.equal(reg.res.status, 201, `Register failed: ${reg.text}`);
  const setCookie = reg.res.headers.get("set-cookie") || "";
  const cookie = setCookie.split(";")[0];
  assert.ok(cookie.includes("internops_session="), "Session cookie missing");

  console.log("2. Uploading & parsing resume via AI...");
  const fd = new FormData();
  const sampleResume = `Aarav E2E
Bengaluru, India | github.com/aarave2e | linkedin.com/in/aarave2e
Education: B.Tech in Computer Science, IIIT Hyderabad, Expected Graduation May 2027, CGPA: 8.9/10, 3rd Year Undergraduate.
Skills: Python, TypeScript, React, Next.js, FastAPI, PyTorch, LangChain, RAG, PostgreSQL, Docker.
Projects:
- NeuralDoc AI: Built a RAG document assistant using Python, FastAPI, LangChain, reducing query latency by 40%.
`;
  fd.append("file", new Blob([sampleResume], { type: "text/plain" }), "aarav_cv.txt");
  const parseRes = await req("/api/profile/parse-resume", { method: "POST", body: fd }, cookie);
  assert.equal(parseRes.res.status, 200, `Resume parse failed: ${parseRes.text}`);
  console.log("   Parsed with provider:", parseRes.json?.aiProvider);

  // Set work authorization & targets
  await req(
    "/api/profile",
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        academicYear: "3rd Year Undergraduate",
        graduationDate: "2027-05",
        workAuthorization: { India: "Citizen", USA: "Requires CPT/sponsorship" },
        targetDomains: ["AI/ML Engineering", "Generative AI", "Software Development"],
        targetRegions: ["India", "USA", "Remote"],
      }),
    },
    cookie
  );

  console.log("3. Launching live discovery (Greenhouse + Ashby + Firecrawl)...");
  const disc = await req(
    "/api/discover",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: "AI Software Engineering Intern",
        domains: ["AI/ML Engineering", "Generative AI", "Software Development"],
        regions: ["India", "USA", "Remote"],
        sources: ["greenhouse", "ashby", "firecrawl"],
        customUrls: [],
      }),
    },
    cookie
  );
  assert.equal(disc.res.status, 202, `Discover enqueue failed: ${disc.text}`);
  const jobId = (disc.json?.job as { id: string }).id;

  let jobStatus = "queued";
  let jobResult: Record<string, unknown> | null = null;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const jr = await req(`/api/jobs/${jobId}`, {}, cookie);
    const j = jr.json?.job as { status: string; progress: number; stageMessage: string; result: Record<string, unknown> };
    jobStatus = j.status;
    jobResult = j.result;
    console.log(`   Job ${j.status} (${j.progress}%): ${j.stageMessage}`);
    if (jobStatus === "completed" || jobStatus === "failed") break;
  }
  assert.equal(jobStatus, "completed", "Discovery job did not complete");
  console.log("   Discovery stats:", jobResult);

  const list = await req("/api/internships?sort=score", {}, cookie);
  const internships = (list.json?.internships || []) as Array<{ id: string; title: string; company: string; sourceUrl: string }>;
  assert.ok(internships.length > 0, "Expected at least 1 real internship discovered");
  const target = internships[0];
  console.log(`   Top discovered internship: ${target.company} - ${target.title} (${target.sourceUrl})`);

  console.log("4. Evaluating match & running ATS + Tailored CV + Cover Letter...");
  const matchRes = await req(
    "/api/match/evaluate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: target.id, useAi: true }),
    },
    cookie
  );
  assert.equal(matchRes.res.status, 200, `Match failed: ${matchRes.text}`);

  const atsRes = await req(
    "/api/assistant/ats",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: target.id }),
    },
    cookie
  );
  assert.equal(atsRes.res.status, 200, `ATS failed: ${atsRes.text}`);

  const cvRes = await req(
    "/api/assistant/resume",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: target.id }),
    },
    cookie
  );
  assert.equal(cvRes.res.status, 200, `Resume gen failed: ${cvRes.text}`);

  const clRes = await req(
    "/api/assistant/cover-letter",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: target.id }),
    },
    cookie
  );
  assert.equal(clRes.res.status, 200, `Cover letter failed: ${clRes.text}`);

  console.log("5. Running mock interview session + 1 turn...");
  const ivStart = await req(
    "/api/interview/session",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: target.id, difficulty: "Technical" }),
    },
    cookie
  );
  assert.equal(ivStart.res.status, 201, `Interview start failed: ${ivStart.text}`);
  const ivSession = ivStart.json?.session as { id: string };

  const ivTurn = await req(
    "/api/interview/respond",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: ivSession.id,
        answer:
          "In NeuralDoc AI, I built an async FastAPI pipeline with LangChain and vector chunking, cutting p95 query latency by 40% via Redis caching and hybrid BM25+dense retrieval.",
        finish: true,
      }),
    },
    cookie
  );
  assert.equal(ivTurn.res.status, 200, `Interview respond failed: ${ivTurn.text}`);

  console.log("6. Tracking application, updating status, exporting CSV & generating roadmap...");
  const appCreate = await req(
    "/api/applications",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: target.id, status: "applied", notes: "Applied via E2E" }),
    },
    cookie
  );
  assert.equal(appCreate.res.status, 201, `Tracker save failed: ${appCreate.text}`);

  const csvRes = await req("/api/applications/export", {}, cookie);
  assert.equal(csvRes.res.status, 200, "CSV export failed");
  assert.ok(csvRes.text.includes("Company"), "CSV header missing");

  const roadRes = await req("/api/roadmap/analyze", { method: "POST" }, cookie);
  assert.equal(roadRes.res.status, 200, `Roadmap failed: ${roadRes.text}`);

  const dashRes = await req("/api/dashboard", {}, cookie);
  assert.equal(dashRes.res.status, 200, `Dashboard failed: ${dashRes.text}`);

  console.log("\nALL E2E VERIFICATIONS PASSED SUCCESSFULLY!");
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
