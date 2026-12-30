import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNextPath } from "@/lib/safe-redirect";
import { isDevLoginEnabled } from "@/server/env";
import { DevPersonas } from "./dev-personas";
import { GoogleButton } from "./google-button";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <div className="flex flex-col">
      <h1 className="font-display text-3xl font-bold tracking-tight text-balance">
        Everything AIMS, in one place.
      </h1>
      <p className="mt-3 text-pretty text-fg-muted">
        Meets, projects, opportunities and the people behind them. Sign in with the Google account the society
        has on its list.
      </p>
      <div className="mt-8">
        <Suspense fallback={<GoogleButton next="/" />}>
          <SignInActions searchParams={props.searchParams} />
        </Suspense>
      </div>
      <p className="mt-4 text-sm text-fg-subtle">
        Personal Gmail and DTU email both work, as long as it&apos;s on the list.
      </p>
    </div>
  );
}

async function SignInActions({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : null);
  return (
    <>
      <GoogleButton next={next} />
      {isDevLoginEnabled() ? <DevPersonas next={next} /> : null}
    </>
  );
}
