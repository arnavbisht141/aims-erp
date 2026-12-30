import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { NotificationPrefsForm } from "@/features/notifications/prefs-form";
import { ProfileForm } from "@/features/people/profile-form";
import { str, type SP } from "@/lib/search-params";
import { requireViewer } from "@/server/authz/viewer";
import { getNotificationPrefs } from "@/server/data/notifications";
import { getEditableProfile, listPopularLabels } from "@/server/data/people";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage(props: PageProps<"/settings">) {
  return (
    <>
      <PageHeader title="Settings" />
      <Suspense fallback={<DetailSkeleton />}>
        <SettingsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function SettingsContent({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const target = str(sp, "member") ?? viewer.memberId;
  const [profile, skills, interests, prefs] = await Promise.all([
    getEditableProfile(viewer, target),
    listPopularLabels(viewer, "skills"),
    listPopularLabels(viewer, "interests"),
    getNotificationPrefs(viewer),
  ]);
  if (!profile) notFound();
  const editingOther = target !== viewer.memberId;
  return (
    <div className="flex max-w-2xl flex-col gap-10">
      <section>
        <SectionHeader title={editingOther ? `Profile: ${profile.name}` : "Your profile"} />
        <ProfileForm
          profile={profile}
          skillSuggestions={skills}
          interestSuggestions={interests}
          allowRollNo={viewer.isTechAdmin}
        />
      </section>
      {!editingOther ? (
        <section>
          <SectionHeader title="Email notifications" />
          <p className="mb-3 text-sm text-fg-muted">
            In-app notifications are always on. Choose what also lands in your inbox.
          </p>
          <NotificationPrefsForm prefs={prefs} />
        </section>
      ) : null}
    </div>
  );
}
