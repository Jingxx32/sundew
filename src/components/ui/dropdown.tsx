"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * A disclosure menu of links and actions. Radix Popover supplies the keyboard
 * contract: the trigger opens on Enter/Space, Esc closes and refocuses the
 * trigger, and a click or focus outside closes it.
 */
export const Dropdown = PopoverPrimitive.Root;
export const DropdownTrigger = PopoverPrimitive.Trigger;
export const DropdownClose = PopoverPrimitive.Close;

// Not portalled on purpose: the content stays next to its trigger in the DOM,
// so Tab past the last item moves on to the next header control (and closes the menu).
export const DropdownContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = "end", sideOffset = 8, ...props }, ref) => (
  <PopoverPrimitive.Content
    ref={ref}
    align={align}
    sideOffset={sideOffset}
    className={cn(
      "z-50 w-64 rounded-xl border border-border bg-surface p-1.5 shadow-lg focus-visible:outline-none",
      className,
    )}
    {...props}
  />
));
DropdownContent.displayName = "DropdownContent";

export const dropdownItemVariants = cva(
  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
  {
    variants: {
      active: {
        true: "bg-accent-soft text-accent",
        false: "text-muted-foreground hover:bg-surface-blue hover:text-foreground",
      },
    },
    defaultVariants: { active: false },
  },
);

export type DropdownItemVariants = VariantProps<typeof dropdownItemVariants>;

export function DropdownLabel({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground", className)}
      {...props}
    />
  );
}

export function DropdownSeparator({ className }: { className?: string }) {
  return <div role="separator" className={cn("-mx-1.5 my-1.5 h-px bg-border", className)} />;
}
