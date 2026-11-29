"use client";

import { useState } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";

export function SignOutButton({
  className,
  label = "Sign out",
  variant = "outline",
}: {
  className?: string;
  label?: React.ReactNode;
  variant?: ButtonProps["variant"];
}) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant={variant}
      className={className}
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await authClient.signOut();
        // A full load resets account-bound client state and tells other tabs.
        window.location.assign("/login");
      }}
    >
      {label}
    </Button>
  );
}
