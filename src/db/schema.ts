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
} from 'drizzle-orm/pg-core';
import type {
  CatalogStatus,
  Concentration,
  FragranceNotes,
  HouseOriginTier,
  ImageFraming,
  PerformanceVsOriginal,
  PriceTier,
} from '@/domain/catalog';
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
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('houses_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops'))],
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
    priceTier: text('price_tier').$type<PriceTier>().notNull(),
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

export type AuthUserRow = typeof user.$inferSelect;
export type AuthSessionRow = typeof session.$inferSelect;
export type HouseRow = typeof houses.$inferSelect;
export type FragranceRow = typeof fragrances.$inferSelect;
export type InspiredByLinkRow = typeof inspiredByLinks.$inferSelect;
export type SimilarityVoteRow = typeof similarityVotes.$inferSelect;
export type CollectorRow = typeof collectors.$inferSelect;
export type ShelfEntryRow = typeof shelfEntries.$inferSelect;
