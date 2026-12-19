"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import {
  Book,
  Newspaper,
  FileText,
  MoreHorizontal,
  type LucideIcon,
} from "lucide-react";

import { Chip } from "@/components/ui/chip";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
import type { Document } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { getDocumentSessionCount } from "@/lib/actions/documents";
import { DeleteDocumentDialog } from "./delete-document-dialog";

const TYPE_ICON: Record<string, LucideIcon> = {
  literature: Book,
  news: Newspaper,
  personal: FileText,
  other: FileText,
};

export function DocumentRow({
  document: doc,
  errorCount = 0,
}: {
  document: Document;
  errorCount?: number;
}) {
  const Icon = TYPE_ICON[doc.type] ?? FileText;
  const level = (doc.estimatedLevel ?? "B1") as CefrLevel;
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sessionCount, setSessionCount] = useState<number>(0);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleMouseDown(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    window.document.addEventListener("mousedown", handleMouseDown);
    return () => window.document.removeEventListener("mousedown", handleMouseDown);
  }, [menuOpen]);

  return (
    <>
      <div className="group relative flex items-center gap-4 rounded-[16px] border border-transparent px-4 py-3.5 transition-colors hover:bg-surface-blue/70">
        {/* Full-row link overlay */}
        <Link
          href={`/documents/${doc.id}`}
          className="absolute inset-0 rounded-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          aria-label={`Open ${doc.title}`}
        />

        {/* Type icon */}
        <div className="pointer-events-none relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground transition-colors group-hover:bg-accent-soft group-hover:text-accent">
          <Icon className="h-4 w-4" strokeWidth={1.7} />
        </div>

        {/* Title + meta */}
        <div className="min-w-0 flex-1 relative z-10 pointer-events-none">
          <div className="text-base font-medium text-foreground truncate">
            {doc.title}
          </div>
          <div className="text-xs text-muted-foreground truncate">
            {doc.source ? `${doc.source} · ` : ""}
            {doc.wordCount.toLocaleString()} words · added{" "}
            {formatDistanceToNow(new Date(doc.createdAt), { addSuffix: true })}
          </div>
        </div>

        {/* Level chip + error count */}
        <div className="pointer-events-none relative z-10 flex shrink-0 items-center gap-2">
          <Chip className={cn("ring-0", CEFR_CHIP_CLASSES[level])}>{level}</Chip>
          <Link
            href={`/progress?documentId=${doc.id}`}
            className="pointer-events-auto relative z-10 hidden w-16 rounded text-right text-xs tabular-nums text-muted-foreground transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:inline"
            onClick={(e) => e.stopPropagation()}
          >
            {errorCount} {errorCount === 1 ? "error" : "errors"}
          </Link>
        </div>

        {/* Row actions menu */}
        <div
          ref={menuRef}
          className="relative z-10 shrink-0"
          onKeyDown={(e) => {
            if (e.key === "Escape") setMenuOpen(false);
          }}
        >
          <button
            type="button"
            aria-label={`Actions for ${doc.title}`}
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.preventDefault();
              setMenuOpen((o) => !o);
            }}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:h-8 sm:w-8",
              "sm:opacity-0 sm:group-hover:opacity-100",
              "hover:bg-surface-muted hover:text-foreground",
              menuOpen && "bg-surface-muted text-foreground sm:opacity-100",
            )}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-full mt-1 w-36 rounded-xl border border-border bg-surface shadow-lg py-1">
              <button
                type="button"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-danger hover:bg-danger-soft rounded-lg transition-colors w-full"
                onClick={async (e) => {
                  e.preventDefault();
                  setMenuOpen(false);
                  const n = await getDocumentSessionCount(doc.id);
                  setSessionCount(n);
                  setDeleteOpen(true);
                }}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 6h18" />
                  <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                  <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                </svg>
                Delete
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Dialog is always mounted outside the menu conditional so it survives menu close */}
      <DeleteDocumentDialog
        id={doc.id}
        title={doc.title}
        sessionCount={sessionCount}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
      />
    </>
  );
}
