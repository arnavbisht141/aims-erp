import { CalendarClock, ClipboardList, Clock, MapPin, Pencil, Users, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PersonChip } from "@/components/shared/person-chip";
import { RichText } from "@/components/shared/rich-text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Comments } from "@/features/comments/comments";
import { googleCalendarUrl } from "@/features/meets/calendar";
import { ExcuseForm } from "@/features/meets/excuse-form";
import { describeAudience, FLAG_STATUS, MODE_LABELS } from "@/features/meets/labels";
import { AddToCalendar, CancelMeetButton } from "@/features/meets/meet-actions";
import { FlagBadge } from "@/features/meets/meet-bits";
import { MinutesAndDocs } from "@/features/meets/minutes";
import { EXCUSE_CATEGORY_LABELS } from "@/features/meets/schemas";
import { formatDate, formatTime, formatWeekday, istDateString } from "@/lib/dates";
import { requireViewer, type Viewer } from "@/server/authz/viewer";
import { listAttendanceForMeet, type AttendanceRow } from "@/server/data/attendance";
import { getMeet, type MeetDetail } from "@/server/data/meets";
import { appUrl } from "@/server/env";

export const metadata: Metadata = { title: "Meet" };

const UUID = /^[0-9a-f-]{36}$/i;

export default function MeetPage(props: PageProps<"/meets/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <MeetContent params={props.params} />
    </Suspense>
  );
}

function whenText(m: Pick<MeetDetail, "startsAt" | "endsAt">) {
  const sameDay = istDateString(m.startsAt) === istDateString(m.endsAt);
  return sameDay
    ? `${formatWeekday(m.startsAt)} · ${formatTime(m.startsAt)}–${formatTime(m.endsAt)}`
    : `${formatWeekday(m.startsAt)} ${formatTime(m.startsAt)} – ${formatWeekday(m.endsAt)} ${formatTime(m.endsAt)}`;
}

async function MeetContent({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const now = new Date();
  const m = await getMeet(viewer, id, now);
  if (!m) notFound();
  const started = m.startsAt.getTime() <= now.getTime();
  const ended = m.endsAt.getTime() < now.getTime();
  const cancelled = m.status === "cancelled";
  const link = `${appUrl()}/meets/${m.id}`;

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <Link href="/meets" className="text-sm text-fg-subtle hover:underline">
          Meets
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="outline">{m.typeLabel}</Chip>
          {cancelled ? (
            <Chip tone="danger">Cancelled</Chip>
          ) : m.status === "completed" ? (
            <Chip tone="success">Attendance in</Chip>
          ) : null}
          {!m.countsTowardStats ? <Chip tone="neutral">Optional</Chip> : null}
        </div>
        <h1
          className={`font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl ${cancelled ? "text-fg-subtle line-through" : ""}`}
        >
          {m.title}
        </h1>
        <ul className="flex flex-col gap-2 text-fg-muted">
          <li className="flex items-center gap-2">
            <Clock className="size-5 shrink-0 text-fg-subtle" aria-hidden />
            <span className="tabular">{whenText(m)}</span>
          </li>
          {m.mode !== "online" ? (
            <li className="flex items-center gap-2">
              <MapPin className="size-5 shrink-0 text-fg-subtle" aria-hidden />
              <span>{m.location ?? MODE_LABELS.offline}</span>
            </li>
          ) : null}
          {m.mode !== "offline" ? (
            <li className="flex items-center gap-2">
              <Video className="size-5 shrink-0 text-fg-subtle" aria-hidden />
              {m.meetLink ? (
                <a
                  href={m.meetLink}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-accent-ink hover:underline"
                >
                  {m.meetLink.replace(/^https?:\/\//, "")}
                </a>
              ) : (
                <span>Link coming soon</span>
              )}
            </li>
          ) : null}
          <li className="flex items-center gap-2">
            <Users className="size-5 shrink-0 text-fg-subtle" aria-hidden />
            <span>
              {describeAudience(m.audience, {
                projectTitle: m.projectTitle,
                customCount: m.customAudienceCount,
              })}
              {m.expectedForMe && !cancelled ? (
                <span className="text-fg-subtle"> · you&apos;re expected</span>
              ) : null}
            </span>
          </li>
        </ul>
        {!cancelled ? (
          <div className="flex flex-wrap gap-2">
            {m.mode !== "offline" && m.meetLink && !ended ? (
              <Button asChild>
                <a href={m.meetLink} target="_blank" rel="noreferrer">
                  <Video /> Join meet
                </a>
              </Button>
            ) : null}
            {!ended ? (
              <AddToCalendar icsHref={`/meets/${m.id}/calendar`} googleHref={googleCalendarUrl(m, link)} />
            ) : null}
            {m.can.record && started ? (
              <Button asChild variant={m.status === "completed" ? "secondary" : "primary"}>
                <Link href={`/meets/${m.id}/attendance`}>
                  <ClipboardList /> {m.status === "completed" ? "Attendance" : "Take attendance"}
                </Link>
              </Button>
            ) : null}
            {m.can.edit ? (
              <Button asChild variant="secondary">
                <Link href={`/meets/${m.id}/edit`}>
                  <Pencil /> Edit
                </Link>
              </Button>
            ) : null}
            {m.can.edit && m.status === "scheduled" && !ended ? (
              <CancelMeetButton meetId={m.id} title={m.title} />
            ) : null}
          </div>
        ) : null}
      </header>

      {m.headcount !== null ? <Headcount m={m} /> : null}
      {m.my ? <MyAttendance m={m} /> : null}

      {m.description ? (
        <section>
          <SectionHeader title="About" />
          <RichText text={m.description} className="max-w-prose text-fg" />
        </section>
      ) : null}

      {m.can.viewAttendance && m.headcount !== null ? (
        <Suspense fallback={null}>
          <WhoWasThere viewer={viewer} meetId={m.id} />
        </Suspense>
      ) : null}

      {m.minutes || m.documents.length || m.can.writeMinutes ? (
        <section>
          <SectionHeader title="Minutes and links" />
          <MinutesAndDocs
            meetId={m.id}
            minutes={m.minutes?.bodyMd ?? null}
            documents={m.documents}
            canEdit={m.can.writeMinutes}
          />
          {m.minutes?.updatedByName ? (
            <p className="mt-3 text-sm text-fg-subtle">
              Last edited by {m.minutes.updatedByName}, {formatDate(m.minutes.updatedAt)}
            </p>
          ) : null}
        </section>
      ) : null}

      {m.createdBy ? (
        <p className="flex items-center gap-2 text-sm text-fg-subtle">
          Scheduled by <PersonChip person={m.createdBy} subtle />
        </p>
      ) : null}

      <section>
        <SectionHeader title="Comments" />
        <Comments viewer={viewer} parentType="meet" parentId={m.id} />
      </section>
    </article>
  );
}

function Headcount({ m }: { m: MeetDetail }) {
  const pct = m.expectedCount ? Math.round(((m.headcount ?? 0) / m.expectedCount) * 100) : null;
  return (
    <Card className="flex items-center gap-4 p-4 sm:p-6">
      <span className="tabular font-display text-4xl font-semibold">{m.headcount}</span>
      <span className="flex flex-col">
        <span className="font-medium">{m.headcount === 1 ? "person showed up" : "people showed up"}</span>
        {m.expectedCount ? (
          <span className="tabular text-sm text-fg-subtle">
            of {m.expectedCount} expected{pct !== null ? ` · ${pct}%` : ""}
          </span>
        ) : null}
      </span>
    </Card>
  );
}

function MyAttendance({ m }: { m: MeetDetail }) {
  const my = m.my!;
  const absentNoReason = my.flag === "absent_none";
  return (
    <Card id="your-attendance" className="flex scroll-mt-20 flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Your attendance</h2>
        <FlagBadge flag={my.flag} />
      </div>
      {absentNoReason && my.canSubmitExcuse ? (
        <>
          <p className="text-fg-muted">
            Missed {m.title}? Tell us why. Takes 10 seconds.{" "}
            <span className="text-fg-subtle">Open until {formatDate(my.windowClosesAt)}.</span>
          </p>
          <ExcuseForm recordId={my.recordId} />
        </>
      ) : null}
      {my.flag !== "present" && my.excuseReason ? (
        <div className="rounded-lg bg-surface-sunken p-3 text-sm">
          <p className="text-fg-subtle">
            Your reason
            {my.excuseCategory
              ? ` · ${EXCUSE_CATEGORY_LABELS[my.excuseCategory as keyof typeof EXCUSE_CATEGORY_LABELS] ?? my.excuseCategory}`
              : ""}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-fg">{my.excuseReason}</p>
          {my.excuseReviewNote ? <p className="mt-2 text-fg-muted">Reviewer: {my.excuseReviewNote}</p> : null}
        </div>
      ) : null}
      {my.flag === "absent_rejected" && my.canSubmitExcuse ? (
        <ExcuseForm recordId={my.recordId} resubmit compact />
      ) : null}
      {absentNoReason && !my.canSubmitExcuse ? (
        <p className="flex items-center gap-2 text-sm text-fg-subtle">
          <CalendarClock className="size-4" aria-hidden /> The window for reasons closed on{" "}
          {formatDate(my.windowClosesAt)}.
        </p>
      ) : null}
    </Card>
  );
}

async function WhoWasThere({ viewer, meetId }: { viewer: Viewer; meetId: string }) {
  const rows = await listAttendanceForMeet(viewer, meetId);
  if (!rows?.length) return null;
  const present = rows.filter((r) => r.flag === "present");
  const absent = rows.filter((r) => r.flag !== "present");
  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <AttendanceGroup title="Present" rows={present} />
      <AttendanceGroup title="Absent" rows={absent} />
    </section>
  );
}

function AttendanceGroup({ title, rows }: { title: string; rows: AttendanceRow[] }) {
  return (
    <div>
      <SectionHeader title={title} count={rows.length} />
      {rows.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {rows.map((r) => (
            <li key={r.recordId} className="flex flex-col gap-1 px-4 py-3">
              <div className="flex min-h-8 items-center justify-between gap-3">
                <PersonChip person={r.member} />
                <span className="flex shrink-0 items-center gap-2">
                  {r.durationMinutes !== null ? (
                    <span className="tabular text-sm text-fg-subtle">{r.durationMinutes} min</span>
                  ) : null}
                  {!r.expected && r.flag === "present" ? <Chip tone="outline">Extra</Chip> : null}
                  {r.flag !== "present" ? <FlagBadge flag={r.flag} short /> : null}
                </span>
              </div>
              {r.excuseReason ? (
                <details className="text-sm">
                  <summary className="cursor-pointer text-fg-subtle select-none">
                    {FLAG_STATUS[r.flag].label}: read reason
                  </summary>
                  <p className="mt-1 whitespace-pre-wrap text-fg-muted">{r.excuseReason}</p>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-subtle">Nobody.</p>
      )}
    </div>
  );
}
