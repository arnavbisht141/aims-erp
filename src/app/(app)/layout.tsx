import Link from "next/link";
import { Suspense } from "react";
import { BottomNav, Logo, Sidebar, TopBarActions } from "@/components/shell/nav-client";
import { getViewer } from "@/server/authz/viewer";
import { getShellData } from "@/server/data/shell";

/**
 * Signed-in shell: sidebar on desktop, bottom tabs on phones. The chrome itself is static; the
 * viewer-dependent parts stream in behind <Suspense> (Cache Components). Pages enforce access.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <Suspense fallback={<div className="hidden border-r border-border lg:block" />}>
        <ShellSidebar />
      </Suspense>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-border bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-bg/75">
          <div className="mx-auto flex h-14 max-w-[1100px] items-center justify-between px-4 lg:px-8">
            <Link href="/" className="lg:invisible" aria-label="AIMS home">
              <Logo />
            </Link>
            <Suspense fallback={<div className="h-11 w-24" />}>
              <ShellTopBar />
            </Suspense>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1100px] px-4 pt-6 pb-32 lg:px-8 lg:pb-16">
          {children}
        </main>
      </div>
      <Suspense fallback={null}>
        <ShellBottomNav />
      </Suspense>
    </div>
  );
}

async function shell() {
  const viewer = await getViewer();
  return viewer ? getShellData(viewer) : null;
}

async function ShellSidebar() {
  const data = await shell();
  return data ? <Sidebar {...data} /> : <div className="hidden lg:block" />;
}

async function ShellTopBar() {
  const data = await shell();
  return data ? <TopBarActions permissions={data.permissions} unread={data.unread} /> : null;
}

async function ShellBottomNav() {
  const data = await shell();
  return data ? <BottomNav {...data} /> : null;
}
