import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { MotionProvider } from "@/components/chrome/MotionProvider";
import { PlatformModeProvider } from "@/components/chrome/PlatformModeProvider";
import { SmoothScrollProvider } from "@/components/chrome/SmoothScrollProvider";
import { Navbar } from "@/components/chrome/Navbar";
import { ScrollProgressBar } from "@/components/chrome/ScrollProgressBar";
import { PageTransition } from "@/components/chrome/PageTransition";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "InternOps | AI Internship & Career Intelligence Workspace",
  description:
    "Discover, verify eligibility, score fit, tailor resumes, practice mock interviews, and export direct-apply sheets for global tech internships and jobs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#09090B] font-sans text-zinc-100 antialiased selection:bg-indigo-500/30 selection:text-indigo-200"
      >
        <MotionProvider>
          <SmoothScrollProvider>
            <PlatformModeProvider>
              <ScrollProgressBar />
              <Navbar />
              <main className="relative min-h-screen">
                <PageTransition>{children}</PageTransition>
              </main>
            </PlatformModeProvider>
          </SmoothScrollProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
