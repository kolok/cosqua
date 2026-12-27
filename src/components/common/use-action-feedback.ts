"use client";

import { useEffect, useEffectEvent } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { ActionResult, FieldErrors } from "@/lib/action";

/** Translate an action error code (falls back to "unexpected"). */
export function useErrorMessage() {
  const t = useTranslations("errors");
  return (code: string) => (t.has(code as never) ? t(code as never) : t("unexpected"));
}

/** Translate a field validation code. */
export function useFieldError() {
  const t = useTranslations("validation");
  return (errors: FieldErrors | undefined, field: string): string | undefined => {
    const code = errors?.[field]?.[0];
    if (!code) return undefined;
    return t.has(code as never) ? t(code as never) : code;
  };
}

/** Toast an ActionResult (success message optional). Returns result.ok. */
export function useActionToast() {
  const errorMessage = useErrorMessage();
  return (result: ActionResult<unknown>, success?: string) => {
    if (result.ok) {
      if (success) toast.success(success);
      return true;
    }
    toast.error(errorMessage(result.error));
    return false;
  };
}

/**
 * React once to each new `useActionState` result: `onSuccess`, or an error toast when the
 * error concerns no field. Re-renders (typing, server refresh) never repeat it.
 */
export function useActionFeedback(state: ActionResult<unknown> | null, onSuccess?: () => void) {
  const errorMessage = useErrorMessage();
  const notify = useEffectEvent((result: ActionResult<unknown>) => {
    if (result.ok) onSuccess?.();
    else if (!result.fieldErrors) toast.error(errorMessage(result.error));
  });
  useEffect(() => {
    if (state) notify(state);
  }, [state]);
}
