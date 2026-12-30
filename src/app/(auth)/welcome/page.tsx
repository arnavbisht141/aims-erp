import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireViewer } from "@/server/authz/viewer";
import { getEditableProfile, listPopularLabels } from "@/server/data/people";
import { Onboarding } from "./onboarding";

export const metadata: Metadata = { title: "Welcome" };

export default function WelcomePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <WelcomeContent />
    </Suspense>
  );
}

async function WelcomeContent() {
  const viewer = await requireViewer({ allowUnonboarded: true });
  if (viewer.onboarded) redirect("/");
  const [profile, skills, interests] = await Promise.all([
    getEditableProfile(viewer),
    listPopularLabels(viewer, "skills"),
    listPopularLabels(viewer, "interests"),
  ]);
  if (!profile) redirect("/sign-in");
  return (
    <Onboarding
      profile={profile}
      skillSuggestions={skills.length ? skills : DEFAULT_SKILLS}
      interestSuggestions={interests.length ? interests : DEFAULT_INTERESTS}
    />
  );
}

const DEFAULT_SKILLS = [
  "Python",
  "PyTorch",
  "TensorFlow",
  "scikit-learn",
  "React",
  "TypeScript",
  "C++",
  "SQL",
  "Figma",
  "Public speaking",
];
const DEFAULT_INTERESTS = [
  "NLP",
  "Computer vision",
  "LLMs",
  "Reinforcement learning",
  "MLOps",
  "Research",
  "Competitive programming",
  "Design",
];
