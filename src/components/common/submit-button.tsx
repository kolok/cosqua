"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export function SubmitButton({
  children,
  pending: forcedPending,
  disabled,
  ...props
}: React.ComponentProps<typeof Button> & { pending?: boolean }) {
  const { pending } = useFormStatus();
  const busy = forcedPending ?? pending;
  return (
    <Button type="submit" {...props} disabled={busy || disabled}>
      {busy && <Spinner />}
      {children}
    </Button>
  );
}
