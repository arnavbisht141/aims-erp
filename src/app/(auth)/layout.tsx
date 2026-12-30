import { Logo } from "@/components/shell/nav-client";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col px-4 pt-[max(env(safe-area-inset-top),24px)] pb-8">
      <header className="mx-auto w-full max-w-md">
        <Logo />
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</main>
    </div>
  );
}
