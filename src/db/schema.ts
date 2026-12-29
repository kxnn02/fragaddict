import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import type {
  ModerationAction,
  ModerationTargetType,
} from '@/domain/admin';
import type {
  CopilotTool,
  CopilotUsageStatus,
  ShelfAuditCachedPayload,
} from '@/domain/copilot';
import type {
  CatalogStatus,
  Concentration,
  FragranceNotes,
  HouseOriginTier,
  ImageFraming,
  LongevityBand,
  PerformanceVsOriginal,
  PriceTier,
  ProjectionBand,
  WearContext,
} from '@/domain/catalog';
import type {
  RecReplyReportReason,
  RecReplyReportStatus,
  RecReplyStatus,
  RecRequestShelfSnapshotItem,
  RecRequestStatus,
} from '@/domain/recs';
import type {
  ReviewReportReason,
  ReviewReportStatus,
  ReviewStatus,
} from '@/domain/reviews';
import type { BottleFormat, CollectorRole, ShelfStatus } from '@/domain/shelf';

export const houses = pgTable(
  'houses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    originTier: text('origin_tier').$type<HouseOriginTier>().notNull(),
    country: text('country').notNull(),
    foundedYear: integer('founded_year'),
    summary: text('summary').notNull(),
    whereToSniff: jsonb('where_to_sniff').$type<string[]>().notNull().default([]),
    sources: jsonb('sources').$type<string[]>().notNull().default([]),
    // Cross-ticket contract #1: unapproved proposed Houses stay hidden until approved (#23 -> #24).
    status: text('status').$type<CatalogStatus>().notNull().default('published'),
    submittedByCollectorId: uuid('submitted_by_collector_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('houses_status_idx').on(table.status),
    index('houses_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
  ],
);

export const fragrances = pgTable(
  'fragrances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    houseId: uuid('house_id')
      .notNull()
      .references(() => houses.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    aliases: text('aliases')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    aliasesText: text('aliases_text').notNull().default(''),
    concentration: text('concentration').$type<Concentration>().notNull(),
    launchYear: integer('launch_year'),
    priceTier: text('price_tier').$type<PriceTier>(),
    accords: jsonb('accords').$type<string[]>().notNull().default([]),
    notes: jsonb('notes')
      .$type<FragranceNotes>()
      .notNull()
      .default({ top: [], heart: [], base: [] }),
    description: text('description').notNull(),
    whereToSniff: text('where_to_sniff'),
    imageUrl: text('image_url'),
    imageFraming: text('image_framing')
      .$type<ImageFraming>()
      .notNull()
      .default('typographic'),
    imageWidePad: boolean('image_wide_pad').notNull().default(false),
    imageSoftBg: boolean('image_soft_bg').notNull().default(false),
    needsSpotCheck: boolean('needs_spot_check').notNull().default(false),
    spotCheckNote: text('spot_check_note'),
    sources: jsonb('sources').$type<string[]>().notNull().default([]),
    featuredOrder: integer('featured_order').notNull().default(999),
    // Cross-ticket contract #1: all public catalog/search/Copilot reads filter on status = 'published'.
    status: text('status').$type<CatalogStatus>().notNull().default('published'),
    submittedByCollectorId: uuid('submitted_by_collector_id'),
    mergedIntoFragranceId: uuid('merged_into_fragrance_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('fragrances_status_idx').on(table.status),
    index('fragrances_submitted_by_idx').on(table.submittedByCollectorId),
    index('fragrances_house_id_idx').on(table.houseId),
    index('fragrances_featured_order_idx').on(table.featuredOrder),
    index('fragrances_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
    index('fragrances_aliases_text_trgm_idx').using('gin', table.aliasesText.op('gin_trgm_ops')),
  ],
);

export const inspiredByLinks = pgTable(
  'inspired_by_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inspiredFragranceId: uuid('inspired_fragrance_id')
      .notNull()
      .references(() => fragrances.id, { onDelete: 'cascade' }),
    originalFragranceId: uuid('original_fragrance_id')
      .notNull()
      .references(() => fragrances.id, { onDelete: 'cascade' }),
    linkVerified: boolean('link_verified').notNull().default(false),
    verificationNote: text('verification_note'),
    closenessScore: integer('closeness_score'),
    performanceVsOriginal: text('performance_vs_original').$type<PerformanceVsOriginal>(),
    ratingCount: integer('rating_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('inspired_by_links_pair_uidx').on(
      table.inspiredFragranceId,
      table.originalFragranceId,
    ),
    index('inspired_by_links_original_idx').on(table.originalFragranceId),
  ],
);

export const similarityVotes = pgTable(
  'similarity_votes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    fragranceAId: uuid('fragrance_a_id')
      .notNull()
      .references(() => fragrances.id, { onDelete: 'cascade' }),
    fragranceBId: uuid('fragrance_b_id')
      .notNull()
      .references(() => fragrances.id, { onDelete: 'cascade' }),
    rationale: text('rationale'),
    voteCount: integer('vote_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('similarity_votes_pair_uidx').on(table.fragranceAId, table.fragranceBId),
    index('similarity_votes_a_idx').on(table.fragranceAId),
    index('similarity_votes_b_idx').on(table.fragranceBId),
  ],
);

// Better Auth core tables (provider: 'pg') wired via better-auth/adapters/drizzle (#20).
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [index('session_user_id_idx').on(table.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('account_user_id_idx').on(table.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
);

export const collectors = pgTable(
  'collectors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    // Cross-ticket contract #2: nullable unique bridge to Better Auth user.id (#20).
    authUserId: text('auth_user_id')
      .unique()
      .references(() => user.id, { onDelete: 'set null' }),
    // Unique lowercase handle stored without leading '@'.
    handle: text('handle').notNull().unique(),
    role: text('role').$type<CollectorRole>().notNull().default('collector'),
    displayName: text('display_name').notNull(),
    location: text('location'),
    bio: text('bio'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('collectors_role_idx').on(table.role)],
);

export const shelfEntries = pgTable(
  'shelf_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    fragranceId: uuid('fragrance_id')
      .notNull()
      .references(() => fragrances.id, { onDelete: 'cascade' }),
    status: text('status').$type<ShelfStatus>().notNull().default('Owned'),
    bottleFormat: text('bottle_format').$type<BottleFormat>().notNull().default('Full Bottle'),
    personalRating: integer('personal_rating'),
    // Cross-ticket contract #4: NEVER select or serialize privateNote on public Shelf reads.
    privateNote: text('private_note'),
    displayOrder: integer('display_order').notNull().default(0),
    isSignatureTray: boolean('is_signature_tray').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('shelf_entries_collector_fragrance_uidx').on(
      table.collectorId,
      table.fragranceId,
    ),
    index('shelf_entries_collector_status_order_idx').on(
      table.collectorId,
      table.status,
      table.displayOrder,
    ),
    index('shelf_entries_fragrance_id_idx').on(table.fragranceId),
  ],
);

export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    fragranceId: uuid('fragrance_id')
      .notNull()
      .references(() => fragrances.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    wearContexts: jsonb('wear_contexts').$type<WearContext[]>().notNull().default([]),
    longevity: text('longevity').$type<LongevityBand>().notNull(),
    projection: text('projection').$type<ProjectionBand>().notNull(),
    commentary: text('commentary'),
    status: text('status').$type<ReviewStatus>().notNull().default('visible'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('reviews_collector_fragrance_uidx').on(table.collectorId, table.fragranceId),
    index('reviews_fragrance_status_updated_idx').on(
      table.fragranceId,
      table.status,
      table.updatedAt,
    ),
    index('reviews_collector_id_idx').on(table.collectorId),
  ],
);

export const similarityVoteEntries = pgTable(
  'similarity_vote_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    similarityVoteId: uuid('similarity_vote_id')
      .notNull()
      .references(() => similarityVotes.id, { onDelete: 'cascade' }),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('similarity_vote_entries_pair_collector_uidx').on(
      table.similarityVoteId,
      table.collectorId,
    ),
    index('similarity_vote_entries_collector_idx').on(table.collectorId),
  ],
);

export const inspiredByRatings = pgTable(
  'inspired_by_ratings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inspiredByLinkId: uuid('inspired_by_link_id')
      .notNull()
      .references(() => inspiredByLinks.id, { onDelete: 'cascade' }),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    closenessScore: integer('closeness_score').notNull(),
    performanceVsOriginal: text('performance_vs_original')
      .$type<PerformanceVsOriginal>()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('inspired_by_ratings_link_collector_uidx').on(
      table.inspiredByLinkId,
      table.collectorId,
    ),
    index('inspired_by_ratings_collector_idx').on(table.collectorId),
  ],
);

export const reviewReports = pgTable(
  'review_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    reason: text('reason').$type<ReviewReportReason>().notNull(),
    details: text('details'),
    status: text('status').$type<ReviewReportStatus>().notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('review_reports_review_collector_uidx').on(
      table.reviewId,
      table.collectorId,
    ),
    index('review_reports_status_idx').on(table.status),
  ],
);

export const recRequests = pgTable(
  'rec_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    prompt: text('prompt').notNull(),
    wearContext: text('wear_context').$type<WearContext>(),
    priceTier: text('price_tier').$type<PriceTier>(),
    preferredNotes: jsonb('preferred_notes').$type<string[]>().notNull().default([]),
    avoidedNotes: jsonb('avoided_notes').$type<string[]>().notNull().default([]),
    // Cross-ticket contract #4: public Owned Shelf snapshot ONLY (never privateNote).
    shelfSnapshot: jsonb('shelf_snapshot')
      .$type<RecRequestShelfSnapshotItem[]>()
      .notNull()
      .default([]),
    status: text('status').$type<RecRequestStatus>().notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('rec_requests_status_created_idx').on(table.status, table.createdAt),
    index('rec_requests_wear_context_idx').on(table.wearContext),
    index('rec_requests_price_tier_idx').on(table.priceTier),
    index('rec_requests_collector_idx').on(table.collectorId),
  ],
);

export const recReplies = pgTable(
  'rec_replies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recRequestId: uuid('rec_request_id')
      .notNull()
      .references(() => recRequests.id, { onDelete: 'cascade' }),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    explanation: text('explanation').notNull(),
    isPicked: boolean('is_picked').notNull().default(false),
    pickedAt: timestamp('picked_at', { withTimezone: true }),
    status: text('status').$type<RecReplyStatus>().notNull().default('visible'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('rec_replies_request_status_idx').on(
      table.recRequestId,
      table.status,
      table.createdAt,
    ),
    index('rec_replies_collector_idx').on(table.collectorId),
  ],
);

export const recReplyFragrances = pgTable(
  'rec_reply_fragrances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    replyId: uuid('reply_id')
      .notNull()
      .references(() => recReplies.id, { onDelete: 'cascade' }),
    fragranceId: uuid('fragrance_id')
      .notNull()
      .references(() => fragrances.id, { onDelete: 'cascade' }),
    displayOrder: integer('display_order').notNull().default(0),
  },
  (table) => [
    uniqueIndex('rec_reply_fragrances_reply_fragrance_uidx').on(
      table.replyId,
      table.fragranceId,
    ),
    index('rec_reply_fragrances_fragrance_idx').on(table.fragranceId),
  ],
);

export const recReplyUpvotes = pgTable(
  'rec_reply_upvotes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    replyId: uuid('reply_id')
      .notNull()
      .references(() => recReplies.id, { onDelete: 'cascade' }),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('rec_reply_upvotes_reply_collector_uidx').on(
      table.replyId,
      table.collectorId,
    ),
    index('rec_reply_upvotes_collector_idx').on(table.collectorId),
  ],
);

export const recReplyReports = pgTable(
  'rec_reply_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    replyId: uuid('reply_id')
      .notNull()
      .references(() => recReplies.id, { onDelete: 'cascade' }),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    reason: text('reason').$type<RecReplyReportReason>().notNull(),
    details: text('details'),
    status: text('status').$type<RecReplyReportStatus>().notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('rec_reply_reports_reply_collector_uidx').on(
      table.replyId,
      table.collectorId,
    ),
    index('rec_reply_reports_status_idx').on(table.status),
  ],
);

export const recRequestReports = pgTable(
  'rec_request_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recRequestId: uuid('rec_request_id')
      .notNull()
      .references(() => recRequests.id, { onDelete: 'cascade' }),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    reason: text('reason').$type<RecReplyReportReason>().notNull(),
    details: text('details'),
    status: text('status').$type<RecReplyReportStatus>().notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('rec_request_reports_request_collector_uidx').on(
      table.recRequestId,
      table.collectorId,
    ),
    index('rec_request_reports_status_idx').on(table.status),
  ],
);

export const moderationAuditLogs = pgTable(
  'moderation_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorCollectorId: uuid('actor_collector_id').references(() => collectors.id, {
      onDelete: 'set null',
    }),
    action: text('action').$type<ModerationAction>().notNull(),
    targetType: text('target_type').$type<ModerationTargetType>().notNull(),
    targetId: uuid('target_id').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('moderation_audit_logs_created_idx').on(table.createdAt),
    index('moderation_audit_logs_target_idx').on(table.targetType, table.targetId),
    index('moderation_audit_logs_actor_idx').on(table.actorCollectorId),
  ],
);

// Grounded AI Copilot 768-dim pgvector + FTS search index (#26, ADR-0005).
export const fragranceEmbeddings = pgTable(
  'fragrance_embeddings',
  {
    fragranceId: uuid('fragrance_id')
      .primaryKey()
      .references(() => fragrances.id, { onDelete: 'cascade' }),
    searchDocument: text('search_document').notNull(),
    contentHash: text('content_hash').notNull(),
    embedding: vector('embedding', { dimensions: 768 }).notNull(),
    reviewCount: integer('review_count').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('fragrance_embeddings_hnsw_idx').using(
      'hnsw',
      table.embedding.op('vector_cosine_ops'),
    ),
  ],
);

// Server-side 5 LLM calls/day free-tier quota tracking per Collector (#26).
export const copilotUsageEvents = pgTable(
  'copilot_usage_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    tool: text('tool').$type<CopilotTool>().notNull(),
    usageDate: text('usage_date').notNull(),
    status: text('status').$type<CopilotUsageStatus>().notNull().default('completed'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('copilot_usage_events_collector_date_idx').on(
      table.collectorId,
      table.usageDate,
    ),
  ],
);

// Per-Collector Shelf Audit cache keyed by deterministic Owned shelfHash (#27, ADR-0005).
export const copilotShelfAuditCache = pgTable(
  'copilot_shelf_audit_cache',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    collectorId: uuid('collector_id')
      .notNull()
      .references(() => collectors.id, { onDelete: 'cascade' }),
    shelfHash: text('shelf_hash').notNull(),
    payload: jsonb('payload').$type<ShelfAuditCachedPayload>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('copilot_shelf_audit_cache_collector_hash_uidx').on(
      table.collectorId,
      table.shelfHash,
    ),
    index('copilot_shelf_audit_cache_collector_idx').on(table.collectorId),
  ],
);

export type AuthUserRow = typeof user.$inferSelect;
export type AuthSessionRow = typeof session.$inferSelect;
export type HouseRow = typeof houses.$inferSelect;
export type FragranceRow = typeof fragrances.$inferSelect;
export type InspiredByLinkRow = typeof inspiredByLinks.$inferSelect;
export type SimilarityVoteRow = typeof similarityVotes.$inferSelect;
export type CollectorRow = typeof collectors.$inferSelect;
export type ShelfEntryRow = typeof shelfEntries.$inferSelect;
export type ReviewRow = typeof reviews.$inferSelect;
export type SimilarityVoteEntryRow = typeof similarityVoteEntries.$inferSelect;
export type InspiredByRatingRow = typeof inspiredByRatings.$inferSelect;
export type ReviewReportRow = typeof reviewReports.$inferSelect;
export type RecRequestRow = typeof recRequests.$inferSelect;
export type RecReplyRow = typeof recReplies.$inferSelect;
export type RecReplyFragranceRow = typeof recReplyFragrances.$inferSelect;
export type RecReplyUpvoteRow = typeof recReplyUpvotes.$inferSelect;
export type RecReplyReportRow = typeof recReplyReports.$inferSelect;
export type RecRequestReportRow = typeof recRequestReports.$inferSelect;
export type ModerationAuditLogRow = typeof moderationAuditLogs.$inferSelect;
export type FragranceEmbeddingRow = typeof fragranceEmbeddings.$inferSelect;
export type CopilotUsageEventRow = typeof copilotUsageEvents.$inferSelect;
export type CopilotShelfAuditCacheRow = typeof copilotShelfAuditCache.$inferSelect;
