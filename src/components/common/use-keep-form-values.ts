"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * React resets a `<form action={…}>` once its action returns, even on failure, which
 * loses what the user typed. Give `formRef` to the form to keep its values; call
 * `clearForm()` to empty it on purpose.
 */
export function useKeepFormValues() {
  const formRef = useRef<HTMLFormElement>(null);
  const clearing = useRef(false);

  useEffect(() => {
    const form = formRef.current;
    // Native listener: React ignores its own `onReset` while it commits the reset.
    const keep = (event: Event) => {
      if (!clearing.current) event.preventDefault();
    };
    form?.addEventListener("reset", keep);
    return () => form?.removeEventListener("reset", keep);
  }, []);

  const clearForm = useCallback(() => {
    clearing.current = true;
    formRef.current?.reset();
    clearing.current = false;
  }, []);

  return { formRef, clearForm };
}
