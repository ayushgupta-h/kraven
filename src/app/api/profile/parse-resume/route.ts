import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import {
  extractTextFromUploadedFile,
  getOrCreateProfile,
  parseResumeWithAi,
  saveProfile,
} from "@/lib/profile/profile-service";
import { checkRateLimit } from "@/lib/security/rate-limiter";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const rl = checkRateLimit(`profile:parse:${user.id}`, 10, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded for resume parsing." },
        { status: 429 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const pastedText = formData.get("text");

    let rawText = "";
    let filename = "pasted-resume.txt";

    if (file && file instanceof File) {
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: "File exceeds 5MB maximum limit." },
          { status: 400 }
        );
      }
      filename = file.name || "uploaded-resume";
      const arrayBuf = await file.arrayBuffer();
      rawText = await extractTextFromUploadedFile(Buffer.from(arrayBuf), filename);
    } else if (typeof pastedText === "string" && pastedText.trim().length > 20) {
      rawText = pastedText.trim();
    } else {
      return NextResponse.json(
        { error: "Please upload a PDF/DOCX/TXT/MD file or paste resume text." },
        { status: 400 }
      );
    }

    if (rawText.length < 30) {
      return NextResponse.json(
        { error: "Could not extract readable text from the uploaded resume." },
        { status: 400 }
      );
    }

    const existing = await getOrCreateProfile(user.id);
    const { extracted, aiProvider } = await parseResumeWithAi(user.id, rawText);

    const updated = await saveProfile(user.id, {
      headline: extracted.headline || existing.headline,
      phone: extracted.phone || existing.phone,
      location: extracted.location || existing.location,
      academicYear: extracted.academicYear || existing.academicYear,
      graduationDate: extracted.graduationDate || existing.graduationDate,
      gpa: extracted.gpa || existing.gpa,
      degree: extracted.degree || existing.degree,
      institution: extracted.institution || existing.institution,
      major: extracted.major || existing.major,
      githubUrl: extracted.githubUrl || existing.githubUrl,
      linkedinUrl: extracted.linkedinUrl || existing.linkedinUrl,
      portfolioUrl: extracted.portfolioUrl || existing.portfolioUrl,
      skills: extracted.skills.length > 0 ? extracted.skills : existing.skills,
      languages: extracted.languages.length > 0 ? extracted.languages : existing.languages,
      education: extracted.education.length > 0 ? extracted.education : existing.education,
      projects: extracted.projects.length > 0 ? extracted.projects : existing.projects,
      experience: extracted.experience.length > 0 ? extracted.experience : existing.experience,
      targetDomains:
        extracted.targetDomains.length > 0 ? extracted.targetDomains : existing.targetDomains,
      recommendedRoles:
        extracted.recommendedRoles.length > 0
          ? extracted.recommendedRoles
          : existing.recommendedRoles,
      resumeFilename: filename,
      resumeRawText: rawText,
    });

    return NextResponse.json({
      profile: updated,
      aiProvider,
      extractedCharacters: rawText.length,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Resume parsing failed" },
      { status: 500 }
    );
  }
}
