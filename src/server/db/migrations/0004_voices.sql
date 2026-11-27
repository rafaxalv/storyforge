CREATE TABLE "author_library_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"name" text NOT NULL,
	"work" text DEFAULT '' NOT NULL,
	"tags" jsonb NOT NULL,
	"portrait" text DEFAULT '' NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"scores" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chapter_style" (
	"chapter_id" uuid PRIMARY KEY NOT NULL,
	"book_id" uuid NOT NULL,
	"voice_id" uuid
);
--> statement-breakpoint
CREATE TABLE "chapter_voice_setting" (
	"chapter_id" uuid NOT NULL,
	"voice_id" uuid NOT NULL,
	"book_id" uuid NOT NULL,
	"tuning" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"overrides" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'to_settle' NOT NULL,
	"texture" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chapter_voice_setting_chapter_id_voice_id_pk" PRIMARY KEY("chapter_id","voice_id"),
	CONSTRAINT "chapter_voice_setting_status_ck" CHECK ("chapter_voice_setting"."status" in ('to_settle', 'settled'))
);
--> statement-breakpoint
CREATE TABLE "voice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"code" text NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"content" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "voice_type_ck" CHECK ("voice"."type" in ('narrator', 'author', 'base-voice', 'base-speech', 'character-speech', 'document')),
	CONSTRAINT "voice_status_ck" CHECK ("voice"."status" in ('draft', 'active', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "voice_version" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voice_id" uuid NOT NULL,
	"book_id" uuid NOT NULL,
	"major" integer NOT NULL,
	"minor" integer NOT NULL,
	"change_log" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "author_library_entry" ADD CONSTRAINT "author_library_entry_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_style" ADD CONSTRAINT "chapter_style_chapter_id_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapter"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_style" ADD CONSTRAINT "chapter_style_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_style" ADD CONSTRAINT "chapter_style_voice_id_voice_id_fk" FOREIGN KEY ("voice_id") REFERENCES "public"."voice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_voice_setting" ADD CONSTRAINT "chapter_voice_setting_chapter_id_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapter"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_voice_setting" ADD CONSTRAINT "chapter_voice_setting_voice_id_voice_id_fk" FOREIGN KEY ("voice_id") REFERENCES "public"."voice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_voice_setting" ADD CONSTRAINT "chapter_voice_setting_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice" ADD CONSTRAINT "voice_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_version" ADD CONSTRAINT "voice_version_voice_id_voice_id_fk" FOREIGN KEY ("voice_id") REFERENCES "public"."voice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_version" ADD CONSTRAINT "voice_version_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "author_library_entry_name_uq" ON "author_library_entry" USING btree ("book_id",lower("name"));--> statement-breakpoint
CREATE INDEX "chapter_style_voice_idx" ON "chapter_style" USING btree ("voice_id");--> statement-breakpoint
CREATE INDEX "chapter_style_book_idx" ON "chapter_style" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "chapter_voice_setting_voice_idx" ON "chapter_voice_setting" USING btree ("voice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "voice_code_uq" ON "voice" USING btree ("book_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "voice_version_number_uq" ON "voice_version" USING btree ("voice_id","major","minor");--> statement-breakpoint
CREATE INDEX "voice_version_book_idx" ON "voice_version" USING btree ("book_id");