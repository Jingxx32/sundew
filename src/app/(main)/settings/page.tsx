export const dynamic = "force-dynamic";

import { BookOpen, KeyRound, CheckCircle, XCircle, ExternalLink, GraduationCap, Mic, Target, type LucideIcon } from "lucide-react";
import { testApiKey, getCefrLevel, getDailyWords, getSpeakingProfile, getStudyGoal } from "@/lib/actions/settings";
import { TestApiKeyButton } from "./_components/test-api-key-button";
import { CefrLevelPicker } from "./_components/cefr-level-picker";
import { SpeakingProfileEditor } from "./_components/speaking-profile-editor";
import { StudyGoalEditor } from "./_components/study-goal-editor";
import { DailyWordsEditor } from "./_components/daily-words-editor";
import { requireUser } from "@/lib/auth/session";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Settings" };

function SettingsSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[24px] border border-border bg-surface p-6 shadow-card sm:p-7">
      <div className="flex items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-[-0.015em] text-foreground">{title}</h2>
          {description && (
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export default async function SettingsPage() {
  const user = await requireUser();
  const [status, cefrLevel, speakingProfile, studyGoal, dailyWords] = await Promise.all([
    user.role === "admin" ? testApiKey() : Promise.resolve(null),
    getCefrLevel(),
    getSpeakingProfile(),
    getStudyGoal(),
    getDailyWords(),
  ]);

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 sm:px-10 sm:py-12">
      <header className="mb-9">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
          Settings
        </h1>
        <p className="mt-2.5 text-lg text-muted-foreground">
          Configuration for your study goal, level and personal speaking profile
        </p>
      </header>

      <div className="space-y-6">
        {status && (
          <SettingsSection icon={KeyRound} title="OpenAI API Key">
            <div className="space-y-5">
              {status.ok ? (
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success">
                    <CheckCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Key configured and verified</span>
                  </div>
                  <div className="rounded-xl bg-surface-muted px-4 py-3 font-mono text-xs tracking-wider text-muted-foreground">
                    {status.maskedKey}
                  </div>
                  <div className="space-y-1.5 rounded-xl bg-surface-muted px-4 py-3 text-xs text-muted-foreground">
                    <div className="flex justify-between gap-4">
                      <span>Word lookup</span>
                      <span className="font-mono text-foreground">{status.models.lookup}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>Task generation</span>
                      <span className="font-mono text-foreground">{status.models.task}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>Writing feedback</span>
                      <span className="font-mono text-foreground">{status.models.feedback}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{status.error}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Add your key to <code className="font-mono text-foreground">.env</code> as{" "}
                    <code className="font-mono text-foreground">OPENAI_API_KEY=…</code> and restart the dev server.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <TestApiKeyButton />
                <a
                  href="https://platform.openai.com/usage"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View usage on OpenAI
                </a>
              </div>
            </div>
          </SettingsSection>
        )}

        <SettingsSection
          icon={GraduationCap}
          title="Your CEFR Level"
          description="Sets the difficulty of AI-generated writing tasks. The AI also estimates your level after each submission — this is your self-declared baseline."
        >
          <CefrLevelPicker currentLevel={cefrLevel} />
        </SettingsSection>

        <SettingsSection
          icon={Target}
          title="Study goal"
          description="Choose daily French practice or TCF preparation. Exam details remain optional."
        >
          <StudyGoalEditor initial={studyGoal} />
        </SettingsSection>

        <SettingsSection
          icon={BookOpen}
          title="Daily words"
          description="How many leveled deck words Claude teaches you in a day. New words come first; old words due for review fill the rest."
        >
          <DailyWordsEditor initial={dailyWords.limits} timeZone={dailyWords.timeZone} />
        </SettingsSection>

        <SettingsSection
          icon={Mic}
          title="Speaking Profile"
          description="Personal background used to generate TCF speaking scripts — job, city, family, immigration goals, hobbies, go-to anecdotes. Any language."
        >
          <SpeakingProfileEditor initialValue={speakingProfile} />
        </SettingsSection>
      </div>
    </div>
  );
}
