import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
} from '@/domain/catalog';

const AuditHouseSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  originTier: z.enum(HOUSE_ORIGIN_TIERS),
  country: z.string().min(1),
  foundedYear: z.number().int().nullable(),
  summary: z.string().min(1),
  whereToSniff: z.array(z.string()),
  sources: z.array(z.string()),
});

const AuditFragranceSchema = z.object({
  slug: z.string().min(1),
  houseSlug: z.string().min(1),
  name: z.string().min(1),
  concentration: z.enum(CONCENTRATIONS),
  launchYear: z.number().int().nullable(),
  priceTier: z.enum(PRICE_TIERS),
  originTier: z.enum(HOUSE_ORIGIN_TIERS),
  accords: z.array(z.string()).min(1),
  notes: z.object({
    top: z.array(z.string()),
    heart: z.array(z.string()),
    base: z.array(z.string()),
  }),
  description: z.string().min(20),
  whereToSniff: z.string().nullable().optional(),
  imageMode: z.string(),
  referenceImageUrl: z.string().nullable().optional(),
  sources: z.array(z.string()),
  needsSpotCheck: z.boolean(),
  spotCheckNote: z.string().nullable(),
});

const AuditInspiredByLinkSchema = z.object({
  id: z.string().min(1),
  inspiredFragranceSlug: z.string().min(1),
  originalFragranceSlug: z.string().min(1),
  linkVerified: z.boolean(),
  verificationNote: z.string().nullable().optional(),
});

const BANNED_NAME_NOISE =
  /(&#|&amp;|\*|\b\d+\s*ml\b|\bdecant\b|\bvial\b|\btester\b|\bcandle\b|\bdiffuser\b|\blotion\b|\bdiscovery set\b|\bbundle\b)/i;
const RESELLER_LEAK_PATTERN =
  /perfumejunkie|perfumania|golden drop|odyssey mnl|que bros|byriza|uaesthetic/i;

function main() {
  const repoRoot = process.cwd();
  const catalogPath = path.join(repoRoot, 'data', 'catalog-seed.json');
  const prototypePath = path.join(repoRoot, 'data', 'prototype-seed.json');

  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const prototype = JSON.parse(fs.readFileSync(prototypePath, 'utf8'));
  const starterSlugs = new Set<string>(
    (prototype.fragrances as Array<{ slug: string }>).map((f) => f.slug),
  );

  const errors: string[] = [];
  const warnings: string[] = [];

  const houseSlugs = new Set<string>();
  for (const h of catalog.houses ?? []) {
    const res = AuditHouseSchema.safeParse(h);
    if (!res.success) {
      errors.push(`Invalid house "${h?.slug}": ${res.error.issues[0]?.message}`);
      continue;
    }
    if (houseSlugs.has(res.data.slug)) {
      errors.push(`Duplicate house slug: "${res.data.slug}"`);
    }
    houseSlugs.add(res.data.slug);
  }

  const fragSlugs = new Set<string>();
  const houseNameConcPairs = new Set<string>();
  const houseNamePairs = new Map<string, string>();
  let missingNotesCount = 0;

  for (const f of catalog.fragrances ?? []) {
    const res = AuditFragranceSchema.safeParse(f);
    if (!res.success) {
      errors.push(`Invalid fragrance "${f?.slug}": ${res.error.issues[0]?.message}`);
      continue;
    }
    const data = res.data;
    if (fragSlugs.has(data.slug)) {
      errors.push(`Duplicate fragrance slug: "${data.slug}"`);
    }
    fragSlugs.add(data.slug);

    if (!houseSlugs.has(data.houseSlug)) {
      errors.push(`Dangling houseSlug "${data.houseSlug}" on fragrance "${data.slug}"`);
    }

    const normName = data.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const hnc = `${data.houseSlug}::${normName}::${data.concentration}`;
    if (houseNameConcPairs.has(hnc)) {
      errors.push(`Duplicate (house, name, concentration): "${data.slug}"`);
    }
    houseNameConcPairs.add(hnc);

    const hn = `${data.houseSlug}::${normName}`;
    if (houseNamePairs.has(hn)) {
      const existing = houseNamePairs.get(hn)!;
      if (starterSlugs.has(existing) || starterSlugs.has(data.slug)) {
        errors.push(`Duplicate of starter fragrance: "${existing}" vs "${data.slug}"`);
      } else {
        warnings.push(`Multiple concentrations for same fragrance: "${existing}" vs "${data.slug}"`);
      }
    } else {
      houseNamePairs.set(hn, data.slug);
    }

    if (BANNED_NAME_NOISE.test(data.name)) {
      errors.push(`Noisy/invalid fragrance name: "${data.name}" (${data.slug})`);
    }
    if (RESELLER_LEAK_PATTERN.test(JSON.stringify(data))) {
      errors.push(`Reseller metadata leak (ADR-0002) in fragrance: "${data.slug}"`);
    }
    if (!starterSlugs.has(data.slug) && data.referenceImageUrl) {
      errors.push(`Non-starter fragrance has external referenceImageUrl: "${data.slug}"`);
    }
    if (
      (data.originTier === 'Global Niche' && data.priceTier === '₱') ||
      (data.originTier === 'Filipino Inspired-By' &&
        (data.priceTier === '₱₱₱' || data.priceTier === '₱₱₱₱')) ||
      (data.originTier === 'Filipino Artisan' && data.priceTier === '₱₱₱₱')
    ) {
      errors.push(`Suspicious priceTier "${data.priceTier}" for ${data.originTier}: "${data.slug}"`);
    }

    const noteCount = data.notes.top.length + data.notes.heart.length + data.notes.base.length;
    if (noteCount === 0) {
      missingNotesCount += 1;
      const isScento = data.sources.some((s) => s.includes('scento.com'));
      if (isScento) {
        errors.push(`Scento fragrance missing all notes (check flat notes fallback): "${data.slug}"`);
      }
    }
  }

  // Verify every starter fragrance is preserved
  for (const slug of starterSlugs) {
    if (!fragSlugs.has(slug)) {
      errors.push(`Missing required starter fragrance: "${slug}"`);
    }
  }

  // Verify inspired-by links
  for (const link of catalog.inspiredByLinks ?? []) {
    const res = AuditInspiredByLinkSchema.safeParse(link);
    if (!res.success) {
      errors.push(`Invalid inspiredByLink "${link?.id}": ${res.error.issues[0]?.message}`);
      continue;
    }
    if (!fragSlugs.has(res.data.inspiredFragranceSlug)) {
      errors.push(`Dangling inspiredFragranceSlug "${res.data.inspiredFragranceSlug}" in "${res.data.id}"`);
    }
    if (!fragSlugs.has(res.data.originalFragranceSlug)) {
      errors.push(`Dangling originalFragranceSlug "${res.data.originalFragranceSlug}" in "${res.data.id}"`);
    }
    if (res.data.inspiredFragranceSlug === res.data.originalFragranceSlug) {
      errors.push(`Self-referential inspiredByLink "${res.data.id}"`);
    }
  }

  console.log(
    `Catalog audit checked ${houseSlugs.size} houses, ${fragSlugs.size} fragrances, ${(catalog.inspiredByLinks ?? []).length} inspired-by links.`,
  );
  console.log(
    `Missing notes (storefront-only entries flagged needsSpotCheck): ${missingNotesCount} | Warnings: ${warnings.length} | Errors: ${errors.length}`,
  );

  if (errors.length > 0) {
    console.error('\nAUDIT FAILED — fix these errors before seeding:');
    for (const err of errors.slice(0, 30)) {
      console.error(`  - ${err}`);
    }
    if (errors.length > 30) {
      console.error(`  ... and ${errors.length - 30} more errors.`);
    }
    process.exit(1);
  }

  console.log('\nAUDIT PASSED: 0 errors — catalog-seed.json is clean and safe to seed.');
}

main();
