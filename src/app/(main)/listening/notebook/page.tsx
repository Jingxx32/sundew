import { redirect } from "next/navigation";

/** The per-skill notebooks became one page (2026-12-03 notebook-cards spec §5.2). */
export default function ListeningNotebookPage() {
  redirect("/notebook?source=listening");
}
