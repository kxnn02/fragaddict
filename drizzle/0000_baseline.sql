CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collectors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_user_id" text,
	"handle" text NOT NULL,
	"role" text DEFAULT 'collector' NOT NULL,
	"display_name" text NOT NULL,
	"location" text,
	"bio" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collectors_auth_user_id_unique" UNIQUE("auth_user_id"),
	CONSTRAINT "collectors_handle_unique" UNIQUE("handle")
);
--> statement-breakpoint
CREATE TABLE "copilot_shelf_audit_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"collector_id" uuid NOT NULL,
	"shelf_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "copilot_usage_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"collector_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"usage_date" text NOT NULL,
	"status" text DEFAULT 'completed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fragrance_embeddings" (
	"fragrance_id" uuid PRIMARY KEY NOT NULL,
	"search_document" text NOT NULL,
	"content_hash" text NOT NULL,
	"embedding" vector(768) NOT NULL,
	"review_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fragrances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"house_id" uuid NOT NULL,
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"aliases_text" text DEFAULT '' NOT NULL,
	"concentration" text NOT NULL,
	"launch_year" integer,
	"price_tier" text,
	"accords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" jsonb DEFAULT '{"top":[],"heart":[],"base":[]}'::jsonb NOT NULL,
	"description" text NOT NULL,
	"where_to_sniff" text,
	"image_url" text,
	"image_framing" text DEFAULT 'typographic' NOT NULL,
	"image_wide_pad" boolean DEFAULT false NOT NULL,
	"image_soft_bg" boolean DEFAULT false NOT NULL,
	"needs_spot_check" boolean DEFAULT false NOT NULL,
	"spot_check_note" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"featured_order" integer DEFAULT 999 NOT NULL,
	"status" text DEFAULT 'published' NOT NULL,
	"submitted_by_collector_id" uuid,
	"merged_into_fragrance_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fragrances_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "houses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"origin_tier" text NOT NULL,
	"country" text NOT NULL,
	"founded_year" integer,
	"summary" text NOT NULL,
	"where_to_sniff" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'published' NOT NULL,
	"submitted_by_collector_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "houses_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "inspired_by_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inspired_fragrance_id" uuid NOT NULL,
	"original_fragrance_id" uuid NOT NULL,
	"link_verified" boolean DEFAULT false NOT NULL,
	"verification_note" text,
	"closeness_score" integer,
	"performance_vs_original" text,
	"rating_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inspired_by_ratings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inspired_by_link_id" uuid NOT NULL,
	"collector_id" uuid NOT NULL,
	"closeness_score" integer NOT NULL,
	"performance_vs_original" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moderation_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_collector_id" uuid,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rec_request_id" uuid NOT NULL,
	"collector_id" uuid NOT NULL,
	"explanation" text NOT NULL,
	"is_picked" boolean DEFAULT false NOT NULL,
	"picked_at" timestamp with time zone,
	"status" text DEFAULT 'visible' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_reply_fragrances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reply_id" uuid NOT NULL,
	"fragrance_id" uuid NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_reply_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reply_id" uuid NOT NULL,
	"collector_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_reply_upvotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reply_id" uuid NOT NULL,
	"collector_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_request_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rec_request_id" uuid NOT NULL,
	"collector_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"collector_id" uuid NOT NULL,
	"prompt" text NOT NULL,
	"wear_context" text,
	"price_tier" text,
	"preferred_notes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"avoided_notes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"shelf_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"collector_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"collector_id" uuid NOT NULL,
	"fragrance_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"wear_contexts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"longevity" text NOT NULL,
	"projection" text NOT NULL,
	"commentary" text,
	"status" text DEFAULT 'visible' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "shelf_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"collector_id" uuid NOT NULL,
	"fragrance_id" uuid NOT NULL,
	"status" text DEFAULT 'Owned' NOT NULL,
	"bottle_format" text DEFAULT 'Full Bottle' NOT NULL,
	"personal_rating" integer,
	"private_note" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_signature_tray" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "similarity_vote_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"similarity_vote_id" uuid NOT NULL,
	"collector_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "similarity_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fragrance_a_id" uuid NOT NULL,
	"fragrance_b_id" uuid NOT NULL,
	"rationale" text,
	"vote_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collectors" ADD CONSTRAINT "collectors_auth_user_id_user_id_fk" FOREIGN KEY ("auth_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copilot_shelf_audit_cache" ADD CONSTRAINT "copilot_shelf_audit_cache_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copilot_usage_events" ADD CONSTRAINT "copilot_usage_events_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_embeddings" ADD CONSTRAINT "fragrance_embeddings_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrances" ADD CONSTRAINT "fragrances_house_id_houses_id_fk" FOREIGN KEY ("house_id") REFERENCES "public"."houses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspired_by_links" ADD CONSTRAINT "inspired_by_links_inspired_fragrance_id_fragrances_id_fk" FOREIGN KEY ("inspired_fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspired_by_links" ADD CONSTRAINT "inspired_by_links_original_fragrance_id_fragrances_id_fk" FOREIGN KEY ("original_fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspired_by_ratings" ADD CONSTRAINT "inspired_by_ratings_inspired_by_link_id_inspired_by_links_id_fk" FOREIGN KEY ("inspired_by_link_id") REFERENCES "public"."inspired_by_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspired_by_ratings" ADD CONSTRAINT "inspired_by_ratings_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_audit_logs" ADD CONSTRAINT "moderation_audit_logs_actor_collector_id_collectors_id_fk" FOREIGN KEY ("actor_collector_id") REFERENCES "public"."collectors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_replies" ADD CONSTRAINT "rec_replies_rec_request_id_rec_requests_id_fk" FOREIGN KEY ("rec_request_id") REFERENCES "public"."rec_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_replies" ADD CONSTRAINT "rec_replies_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_reply_fragrances" ADD CONSTRAINT "rec_reply_fragrances_reply_id_rec_replies_id_fk" FOREIGN KEY ("reply_id") REFERENCES "public"."rec_replies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_reply_fragrances" ADD CONSTRAINT "rec_reply_fragrances_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_reply_reports" ADD CONSTRAINT "rec_reply_reports_reply_id_rec_replies_id_fk" FOREIGN KEY ("reply_id") REFERENCES "public"."rec_replies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_reply_reports" ADD CONSTRAINT "rec_reply_reports_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_reply_upvotes" ADD CONSTRAINT "rec_reply_upvotes_reply_id_rec_replies_id_fk" FOREIGN KEY ("reply_id") REFERENCES "public"."rec_replies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_reply_upvotes" ADD CONSTRAINT "rec_reply_upvotes_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_request_reports" ADD CONSTRAINT "rec_request_reports_rec_request_id_rec_requests_id_fk" FOREIGN KEY ("rec_request_id") REFERENCES "public"."rec_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_request_reports" ADD CONSTRAINT "rec_request_reports_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_requests" ADD CONSTRAINT "rec_requests_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_entries" ADD CONSTRAINT "shelf_entries_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_entries" ADD CONSTRAINT "shelf_entries_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "similarity_vote_entries" ADD CONSTRAINT "similarity_vote_entries_similarity_vote_id_similarity_votes_id_fk" FOREIGN KEY ("similarity_vote_id") REFERENCES "public"."similarity_votes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "similarity_vote_entries" ADD CONSTRAINT "similarity_vote_entries_collector_id_collectors_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."collectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "similarity_votes" ADD CONSTRAINT "similarity_votes_fragrance_a_id_fragrances_id_fk" FOREIGN KEY ("fragrance_a_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "similarity_votes" ADD CONSTRAINT "similarity_votes_fragrance_b_id_fragrances_id_fk" FOREIGN KEY ("fragrance_b_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "collectors_role_idx" ON "collectors" USING btree ("role");--> statement-breakpoint
CREATE UNIQUE INDEX "copilot_shelf_audit_cache_collector_hash_uidx" ON "copilot_shelf_audit_cache" USING btree ("collector_id","shelf_hash");--> statement-breakpoint
CREATE INDEX "copilot_shelf_audit_cache_collector_idx" ON "copilot_shelf_audit_cache" USING btree ("collector_id");--> statement-breakpoint
CREATE INDEX "copilot_usage_events_collector_date_idx" ON "copilot_usage_events" USING btree ("collector_id","usage_date");--> statement-breakpoint
CREATE INDEX "fragrance_embeddings_hnsw_idx" ON "fragrance_embeddings" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "fragrances_status_idx" ON "fragrances" USING btree ("status");--> statement-breakpoint
CREATE INDEX "fragrances_submitted_by_idx" ON "fragrances" USING btree ("submitted_by_collector_id");--> statement-breakpoint
CREATE INDEX "fragrances_house_id_idx" ON "fragrances" USING btree ("house_id");--> statement-breakpoint
CREATE INDEX "fragrances_featured_order_idx" ON "fragrances" USING btree ("featured_order");--> statement-breakpoint
CREATE INDEX "fragrances_name_trgm_idx" ON "fragrances" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "fragrances_aliases_text_trgm_idx" ON "fragrances" USING gin ("aliases_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "houses_status_idx" ON "houses" USING btree ("status");--> statement-breakpoint
CREATE INDEX "houses_name_trgm_idx" ON "houses" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "inspired_by_links_pair_uidx" ON "inspired_by_links" USING btree ("inspired_fragrance_id","original_fragrance_id");--> statement-breakpoint
CREATE INDEX "inspired_by_links_original_idx" ON "inspired_by_links" USING btree ("original_fragrance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inspired_by_ratings_link_collector_uidx" ON "inspired_by_ratings" USING btree ("inspired_by_link_id","collector_id");--> statement-breakpoint
CREATE INDEX "inspired_by_ratings_collector_idx" ON "inspired_by_ratings" USING btree ("collector_id");--> statement-breakpoint
CREATE INDEX "moderation_audit_logs_created_idx" ON "moderation_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "moderation_audit_logs_target_idx" ON "moderation_audit_logs" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "moderation_audit_logs_actor_idx" ON "moderation_audit_logs" USING btree ("actor_collector_id");--> statement-breakpoint
CREATE INDEX "rec_replies_request_status_idx" ON "rec_replies" USING btree ("rec_request_id","status","created_at");--> statement-breakpoint
CREATE INDEX "rec_replies_collector_idx" ON "rec_replies" USING btree ("collector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rec_reply_fragrances_reply_fragrance_uidx" ON "rec_reply_fragrances" USING btree ("reply_id","fragrance_id");--> statement-breakpoint
CREATE INDEX "rec_reply_fragrances_fragrance_idx" ON "rec_reply_fragrances" USING btree ("fragrance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rec_reply_reports_reply_collector_uidx" ON "rec_reply_reports" USING btree ("reply_id","collector_id");--> statement-breakpoint
CREATE INDEX "rec_reply_reports_status_idx" ON "rec_reply_reports" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "rec_reply_upvotes_reply_collector_uidx" ON "rec_reply_upvotes" USING btree ("reply_id","collector_id");--> statement-breakpoint
CREATE INDEX "rec_reply_upvotes_collector_idx" ON "rec_reply_upvotes" USING btree ("collector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rec_request_reports_request_collector_uidx" ON "rec_request_reports" USING btree ("rec_request_id","collector_id");--> statement-breakpoint
CREATE INDEX "rec_request_reports_status_idx" ON "rec_request_reports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "rec_requests_status_created_idx" ON "rec_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "rec_requests_wear_context_idx" ON "rec_requests" USING btree ("wear_context");--> statement-breakpoint
CREATE INDEX "rec_requests_price_tier_idx" ON "rec_requests" USING btree ("price_tier");--> statement-breakpoint
CREATE INDEX "rec_requests_collector_idx" ON "rec_requests" USING btree ("collector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "review_reports_review_collector_uidx" ON "review_reports" USING btree ("review_id","collector_id");--> statement-breakpoint
CREATE INDEX "review_reports_status_idx" ON "review_reports" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_collector_fragrance_uidx" ON "reviews" USING btree ("collector_id","fragrance_id");--> statement-breakpoint
CREATE INDEX "reviews_fragrance_status_updated_idx" ON "reviews" USING btree ("fragrance_id","status","updated_at");--> statement-breakpoint
CREATE INDEX "reviews_collector_id_idx" ON "reviews" USING btree ("collector_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shelf_entries_collector_fragrance_uidx" ON "shelf_entries" USING btree ("collector_id","fragrance_id");--> statement-breakpoint
CREATE INDEX "shelf_entries_collector_status_order_idx" ON "shelf_entries" USING btree ("collector_id","status","display_order");--> statement-breakpoint
CREATE INDEX "shelf_entries_fragrance_id_idx" ON "shelf_entries" USING btree ("fragrance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "similarity_vote_entries_pair_collector_uidx" ON "similarity_vote_entries" USING btree ("similarity_vote_id","collector_id");--> statement-breakpoint
CREATE INDEX "similarity_vote_entries_collector_idx" ON "similarity_vote_entries" USING btree ("collector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "similarity_votes_pair_uidx" ON "similarity_votes" USING btree ("fragrance_a_id","fragrance_b_id");--> statement-breakpoint
CREATE INDEX "similarity_votes_a_idx" ON "similarity_votes" USING btree ("fragrance_a_id");--> statement-breakpoint
CREATE INDEX "similarity_votes_b_idx" ON "similarity_votes" USING btree ("fragrance_b_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");