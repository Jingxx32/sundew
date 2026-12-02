CREATE TABLE "dictionary_surface_stats" (
	"form" text PRIMARY KEY NOT NULL,
	"first_level" "tcf_level" NOT NULL,
	"question_count" integer NOT NULL
);
