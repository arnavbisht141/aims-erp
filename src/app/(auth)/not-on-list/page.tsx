import type { Metadata } from "next";
import { Suspense } from "react";
import { NotOnListContent } from "./content";

export const metadata: Metadata = { title: "Not on the list yet" };

export default function NotOnListPage(props: PageProps<"/not-on-list">) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: PageProps<"/not-on-list">["searchParams"] }) {
  const sp = await searchParams;
  const code = typeof sp.error === "string" ? sp.error : "not_on_list";
  return <NotOnListContent code={code} />;
}
