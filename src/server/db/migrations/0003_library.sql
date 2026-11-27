CREATE TABLE "character" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"group_id" uuid,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"stage_names" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"speech_voice_code" text,
	"chapter_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"body" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"position" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_kind_ck" CHECK ("character"."kind" in ('character', 'group', 'note'))
);
--> statement-breakpoint
CREATE TABLE "character_bible" (
	"book_id" uuid PRIMARY KEY NOT NULL,
	"intro" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "character_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"title" text NOT NULL,
	"intro" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "colour_script" (
	"book_id" uuid PRIMARY KEY NOT NULL,
	"curve" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "colour_script_row" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"scenario_id" uuid,
	"label" text DEFAULT '' NOT NULL,
	"chapters" text DEFAULT '' NOT NULL,
	"dominant" text DEFAULT '' NOT NULL,
	"accent" text DEFAULT '' NOT NULL,
	"light" text DEFAULT '' NOT NULL,
	"air" text DEFAULT '' NOT NULL,
	"feeling" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "continuity_fact" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"category" text NOT NULL,
	"text" text NOT NULL,
	"paragraph_refs" text[] DEFAULT '{}'::text[] NOT NULL,
	"character_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "continuity_fact_category_ck" CHECK ("continuity_fact"."category" in ('character', 'place', 'object', 'date', 'money', 'open-thread'))
);
--> statement-breakpoint
CREATE TABLE "lexicon_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"word" text NOT NULL,
	"origin_language" text DEFAULT '' NOT NULL,
	"terms" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"used_by" text DEFAULT '' NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lexicon_entry_kind_ck" CHECK ("lexicon_entry"."kind" in ('word', 'saying'))
);
--> statement-breakpoint
CREATE TABLE "research_doc" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"folder_id" uuid,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"body" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"truth_label" text,
	"file_key" text,
	"file_name" text,
	"content_type" text,
	"size_bytes" bigint,
	"owner_id" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "research_doc_kind_ck" CHECK ("research_doc"."kind" in ('md', 'pdf', 'image')),
	CONSTRAINT "research_doc_content_ck" CHECK (("research_doc"."kind" = 'md' and "research_doc"."body" is not null and "research_doc"."file_key" is null)
        or ("research_doc"."kind" <> 'md' and "research_doc"."file_key" is not null and "research_doc"."content_type" is not null and "research_doc"."size_bytes" is not null))
);
--> statement-breakpoint
CREATE TABLE "research_folder" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"parent_id" uuid,
	"name" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scenario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"base_id" uuid,
	"place" text NOT NULL,
	"period" text,
	"truth_line" text DEFAULT '' NOT NULL,
	"used_by" text DEFAULT '' NOT NULL,
	"body" jsonb NOT NULL,
	"traps" jsonb NOT NULL,
	"established" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"position" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scenario_kind_ck" CHECK ("scenario"."kind" in ('base', 'period')),
	CONSTRAINT "scenario_period_ck" CHECK (("scenario"."kind" = 'base' and "scenario"."base_id" is null) or ("scenario"."kind" = 'period' and "scenario"."base_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "scenario_spot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scenario_id" uuid NOT NULL,
	"book_id" uuid NOT NULL,
	"key" text NOT NULL,
	"body" jsonb NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "character" ADD CONSTRAINT "character_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character" ADD CONSTRAINT "character_group_id_character_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."character_group"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_bible" ADD CONSTRAINT "character_bible_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_group" ADD CONSTRAINT "character_group_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "colour_script" ADD CONSTRAINT "colour_script_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "colour_script_row" ADD CONSTRAINT "colour_script_row_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "colour_script_row" ADD CONSTRAINT "colour_script_row_scenario_id_scenario_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenario"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "continuity_fact" ADD CONSTRAINT "continuity_fact_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "continuity_fact" ADD CONSTRAINT "continuity_fact_character_id_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."character"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lexicon_entry" ADD CONSTRAINT "lexicon_entry_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_doc" ADD CONSTRAINT "research_doc_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_doc" ADD CONSTRAINT "research_doc_folder_id_research_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."research_folder"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_folder" ADD CONSTRAINT "research_folder_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_folder" ADD CONSTRAINT "research_folder_parent_id_research_folder_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."research_folder"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario" ADD CONSTRAINT "scenario_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario" ADD CONSTRAINT "scenario_base_id_scenario_id_fk" FOREIGN KEY ("base_id") REFERENCES "public"."scenario"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario_spot" ADD CONSTRAINT "scenario_spot_scenario_id_scenario_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario_spot" ADD CONSTRAINT "scenario_spot_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "character_group_idx" ON "character" USING btree ("book_id","group_id","position");--> statement-breakpoint
CREATE INDEX "character_group_book_idx" ON "character_group" USING btree ("book_id","position");--> statement-breakpoint
CREATE INDEX "colour_script_row_book_idx" ON "colour_script_row" USING btree ("book_id","position");--> statement-breakpoint
CREATE INDEX "continuity_fact_book_idx" ON "continuity_fact" USING btree ("book_id","category","created_at");--> statement-breakpoint
CREATE INDEX "continuity_fact_character_idx" ON "continuity_fact" USING btree ("character_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lexicon_entry_key_uq" ON "lexicon_entry" USING btree ("book_id","key");--> statement-breakpoint
CREATE INDEX "research_doc_folder_idx" ON "research_doc" USING btree ("book_id","folder_id","position");--> statement-breakpoint
CREATE INDEX "research_doc_owner_idx" ON "research_doc" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "research_folder_name_uq" ON "research_folder" USING btree ("book_id",coalesce("parent_id", '00000000-0000-0000-0000-000000000000'::uuid),lower("name"));--> statement-breakpoint
CREATE INDEX "research_folder_parent_idx" ON "research_folder" USING btree ("book_id","parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "scenario_key_uq" ON "scenario" USING btree ("book_id","key");--> statement-breakpoint
CREATE INDEX "scenario_base_idx" ON "scenario" USING btree ("book_id","base_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "scenario_spot_key_uq" ON "scenario_spot" USING btree ("scenario_id","key");