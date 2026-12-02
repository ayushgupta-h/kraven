import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { getOrCreateProfile, saveProfile } from "@/lib/profile/profile-service";

const ProfileUpdateSchema = z.object({
  headline: z.string().max(200).optional(),
  phone: z.string().max(40).optional(),
  location: z.string().max(120).optional(),
  academicYear: z.string().max(80).optional(),
  graduationDate: z.string().max(60).optional(),
  gpa: z.string().max(30).optional(),
  degree: z.string().max(120).optional(),
  institution: z.string().max(160).optional(),
  major: z.string().max(120).optional(),
  githubUrl: z.string().max(300).optional(),
  linkedinUrl: z.string().max(300).optional(),
  portfolioUrl: z.string().max(300).optional(),
  workAuthorization: z.record(z.string()).optional(),
  languages: z.array(z.object({ language: z.string(), level: z.string() })).optional(),
  education: z
    .array(
      z.object({
        degree: z.string(),
        institution: z.string(),
        major: z.string().default(""),
        startYear: z.string().default(""),
        endYear: z.string().default(""),
        gpa: z.string().optional(),
      })
    )
    .optional(),
  projects: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        techStack: z.array(z.string()).default([]),
        url: z.string().optional(),
      })
    )
    .optional(),
  experience: z
    .array(
      z.object({
        title: z.string(),
        company: z.string(),
        duration: z.string().default(""),
        highlights: z.array(z.string()).default([]),
      })
    )
    .optional(),
  skills: z.array(z.string()).optional(),
  targetDomains: z.array(z.string()).optional(),
  targetRegions: z.array(z.string()).optional(),
  preferredWorkModes: z.array(z.string()).optional(),
  dealbreakers: z.array(z.string()).optional(),
  recommendedRoles: z.array(z.string()).optional(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const profile = await getOrCreateProfile(user.id);
    return NextResponse.json({ profile });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load profile" },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json();
    const parsed = ProfileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid profile payload" },
        { status: 400 }
      );
    }
    const profile = await saveProfile(user.id, parsed.data);
    return NextResponse.json({ profile });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save profile" },
      { status: 500 }
    );
  }
}
