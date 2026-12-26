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

export type HouseRow = typeof houses.$inferSelect;
export type FragranceRow = typeof fragrances.$inferSelect;
export type InspiredByLinkRow = typeof inspiredByLinks.$inferSelect;
export type SimilarityVoteRow = typeof similarityVotes.$inferSelect;
