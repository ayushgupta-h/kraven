import { NextResponse } from "next/server";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import { mapInternshipRow } from "@/lib/discovery/service";
import { listAllMatchesForUser } from "@/lib/matching/evaluator";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { user, db, accessToken } = await requireUserContext();
    const { searchParams } = new URL(req.url);

    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const domain = searchParams.get("domain") || "";
    const region = searchParams.get("region") || "";
    const workMode = searchParams.get("workMode") || "";
    const paid = searchParams.get("paid") || "";
    const minStipend = parseFloat(searchParams.get("minStipend") || "0") || 0;
    const duration = (searchParams.get("duration") || "").trim().toLowerCase();
    const skill = (searchParams.get("skill") || "").trim().toLowerCase();
    const experienceLevel = searchParams.get("experienceLevel") || "";
    const deadlineBefore = searchParams.get("deadlineBefore") || "";
    const eligibility = searchParams.get("eligibility") || "";
    const acceptingOnly = searchParams.get("acceptingOnly") === "true";
    const statusFilter = searchParams.get("status") || "";
    const sort = searchParams.get("sort") || "score";
    const typeParam = searchParams.get("type");
    const hasTypeFilter = typeParam === "internship" || typeParam === "job";

    let query = db
      .from("kraven_internships")
      .select("*")
      .eq("user_id", user.id);
    if (hasTypeFilter) {
      query = query.eq("opportunity_type", typeParam);
    }
    const [{ data: rawRows }, matches, { data: trackedData }] = await Promise.all([
      query.order("discovered_at", { ascending: false }),
      listAllMatchesForUser(user.id, accessToken),
      db
        .from("kraven_applications")
        .select("internship_id, status")
        .eq("user_id", user.id),
    ]);

    const rows = (rawRows || []) as Parameters<typeof mapInternshipRow>[0][];
    const trackedRows = (trackedData || []) as { internship_id: string; status: string }[];
    const trackedMap = new Map(trackedRows.map((t) => [t.internship_id, t.status]));

    let items = rows.map((r) => {
      const item = mapInternshipRow(r);
      return {
        ...item,
        match: matches.get(item.id) ?? null,
        applicationStatus: trackedMap.get(item.id) ?? null,
      };
    });

    const totalAll = items.length;

    // Apply all internship-focused filters
    items = items.filter((item) => {
      if (q) {
        const hay = `${item.title} ${item.company} ${item.location} ${item.requiredSkills.join(" ")} ${item.cleanedDescription.slice(0, 1000)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (domain && !item.domainTags.some((d) => d.toLowerCase() === domain.toLowerCase())) {
        return false;
      }
      if (region && item.region.toLowerCase() !== region.toLowerCase()) {
        if (!(region.toLowerCase() === "remote" && item.workMode === "remote")) return false;
      }
      if (workMode && item.workMode !== workMode) return false;
      if (paid && item.isPaid !== paid) return false;
      if (minStipend > 0) {
        const val = item.stipendMax ?? item.stipendMin ?? 0;
        if (val < minStipend) return false;
      }
      if (duration && !item.duration.toLowerCase().includes(duration)) return false;
      if (skill) {
        const hasSkill =
          item.requiredSkills.some((s) => s.toLowerCase().includes(skill)) ||
          item.cleanedDescription.toLowerCase().includes(skill);
        if (!hasSkill) return false;
      }
      if (
        experienceLevel &&
        !item.experienceLevel.toLowerCase().includes(experienceLevel.toLowerCase())
      ) {
        return false;
      }
      if (deadlineBefore) {
        if (!item.deadline || item.deadline > deadlineBefore) return false;
      }
      if (eligibility) {
        const gate = item.match?.eligibilityGate || "UNSCORED";
        if (gate !== eligibility) return false;
      }
      if (acceptingOnly && (!item.isAcceptingApplications || item.status !== "active")) {
        return false;
      }
      if (statusFilter && item.status !== statusFilter) return false;
      return true;
    });

    items.sort((a, b) => {
      if (sort === "score") {
        return (b.match?.overallScore ?? -1) - (a.match?.overallScore ?? -1);
      }
      if (sort === "deadline") {
        const da = a.deadline || "9999-12-31";
        const db = b.deadline || "9999-12-31";
        return da.localeCompare(db);
      }
      if (sort === "stipend") {
        return (b.stipendMax ?? b.stipendMin ?? 0) - (a.stipendMax ?? a.stipendMin ?? 0);
      }
      return b.discoveredAt.localeCompare(a.discoveredAt);
    });

    return NextResponse.json({
      internships: items,
      total: items.length,
      unfilteredTotal: totalAll,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load internships" }, { status: 500 });
  }
}
