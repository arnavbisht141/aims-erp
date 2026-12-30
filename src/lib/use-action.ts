"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fieldErrors?: Record<string, string[]> } };

/**
 * Call a server action from a client component: pending state, field errors for forms, a friendly
 * toast on failure, and an optional success toast. The server action does all the checking.
 */
export function useAction<I, T>(fn: (input: I) => Promise<Result<T>>) {
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const router = useRouter();

  function run(
    input: I,
    opts: {
      success?: string | ((data: T) => string);
      onSuccess?: (data: T) => void;
      redirectTo?: string | ((data: T) => string);
    } = {},
  ): Promise<Result<T>> {
    return new Promise((resolve) => {
      startTransition(async () => {
        const res = await fn(input);
        if (res.ok) {
          setFieldErrors({});
          if (opts.success)
            toast.success(typeof opts.success === "function" ? opts.success(res.data) : opts.success);
          opts.onSuccess?.(res.data);
          if (opts.redirectTo)
            router.push(typeof opts.redirectTo === "function" ? opts.redirectTo(res.data) : opts.redirectTo);
        } else {
          setFieldErrors(res.error.fieldErrors ?? {});
          if (res.error.code === "unauthenticated") router.push("/sign-in");
          else toast.error(res.error.message);
        }
        resolve(res);
      });
    });
  }

  const errorFor = (field: string) => fieldErrors[field]?.[0] ?? null;
  return { run, pending, fieldErrors, errorFor, setFieldErrors };
}
