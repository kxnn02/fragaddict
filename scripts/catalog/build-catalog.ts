import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
  type Concentration,
  type HouseOriginTier,
  type PriceTier,
} from '@/domain/catalog';

// ---------------------------------------------------------------------------
// Zod schemas (matching src/db/seed.ts)
// ---------------------------------------------------------------------------

const SeedHouseSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  originTier: z.enum(HOUSE_ORIGIN_TIERS),
  country: z.string().min(1),
  foundedYear: z.number().int().nullable(),
  summary: z.string().min(1),
  whereToSniff: z.array(z.string()),
  sources: z.array(z.string()),
});

const SeedFragranceSchema = z.object({
  slug: z.string().min(1),
  houseSlug: z.string().min(1),
  name: z.string().min(1),
  concentration: z.enum(CONCENTRATIONS),
  launchYear: z.number().int().nullable(),
  priceTier: z.enum(PRICE_TIERS),
  originTier: z.enum(HOUSE_ORIGIN_TIERS),
  accords: z.array(z.string()),
  notes: z.object({
    top: z.array(z.string()),
    heart: z.array(z.string()),
    base: z.array(z.string()),
  }),
  description: z.string().min(1),
  whereToSniff: z.string().nullable().optional(),
  imageMode: z.string(),
  referenceImageUrl: z.string().nullable().optional(),
  sources: z.array(z.string()),
  needsSpotCheck: z.boolean(),
  spotCheckNote: z.string().nullable(),
});

const SeedInspiredByLinkSchema = z.object({
  id: z.string().min(1),
  inspiredFragranceSlug: z.string().min(1),
  originalFragranceSlug: z.string().min(1),
  linkVerified: z.boolean(),
  verificationNote: z.string().nullable().optional(),
});

type SeedHouse = z.infer<typeof SeedHouseSchema>;
type SeedFragrance = z.infer<typeof SeedFragranceSchema>;
type SeedInspiredByLink = z.infer<typeof SeedInspiredByLinkSchema>;

// ---------------------------------------------------------------------------
// Public $0 data sources
// ---------------------------------------------------------------------------

const SCENTO_PERFUMES_URL =
  'https://raw.githubusercontent.com/Scento-com/perfume-dataset/main/perfumes.jsonl';
const SCENTO_HOUSES_URL =
  'https://raw.githubusercontent.com/Scento-com/perfume-dataset/main/houses.csv';

// Public PH reseller price-list CSV exports (used strictly for PH demand
// filtering and PHP priceTier computation; reseller names/links are discarded
// per ADR-0002).
const PH_PRICE_SHEET_URLS = [
  'https://docs.google.com/spreadsheets/d/10G9vIl6qhltlRSVyApcI26Di4zwI33FHroExAAZHmgQ/export?format=csv',
  'https://docs.google.com/spreadsheets/d/10Rw-N0Eqzcxl_YXf_ze1ytbt2Sv1EGOfc05ILCaPIqM/export?format=csv',
  'https://docs.google.com/spreadsheets/d/18Gt9DgYhZKD1MguCmGHKVNx0lqyZjoDM/export?format=csv&gid=1292179439',
  'https://docs.google.com/spreadsheets/d/18Gt9DgYhZKD1MguCmGHKVNx0lqyZjoDM/export?format=csv&gid=337381773',
  'https://docs.google.com/spreadsheets/d/1nQb1TomlvhTpMueKTFg4XuDkujtb0___uDrAt6539Xo/export?format=csv',
  'https://docs.google.com/spreadsheets/d/1-rMr3obw_abzimGys-jL2bua1AdhRBpDDBP5-agXh3s/export?format=csv',
  'https://docs.google.com/spreadsheets/d/1smC0XLQbJwXJOx6bBgaIo5z3jXZKSwdjCXbp8w0T8R0/export?format=csv&gid=0',
  'https://docs.google.com/spreadsheets/d/1x7MzPlfCEU-UMKg7ki8a6al5w6gwLLOxI2iJOBhddnI/export?format=csv&gid=618207975',
] as const;

// ---------------------------------------------------------------------------
// Text, CSV, slug & normalization helpers
// ---------------------------------------------------------------------------

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

function normalizeMatchKey(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#038;|&amp;/g, '&')
    .replace(/&#8217;|&#x2019;|&rsquo;/g, "'")
    .replace(/&#8216;|&#x2018;|&lsquo;/g, "'")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function stripHtml(html: string | null | undefined): string {
  if (!html) return '';
  return decodeHtmlEntities(
    html
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

function parsePhpPrice(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  if (!raw) return null;
  const cleaned = String(raw).replace(/[₱$,\sPHPphp]/g, '');
  const match = cleaned.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) && num >= 50 && num <= 250000 ? num : null;
}

function phpToPriceTier(php: number | null | undefined, fallback: PriceTier = '₱₱'): PriceTier {
  if (!php || !Number.isFinite(php) || php <= 0) return fallback;
  if (php < 1000) return '₱';
  if (php < 3000) return '₱₱';
  if (php < 8000) return '₱₱₱';
  return '₱₱₱₱';
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function mapConcentration(raw: string | null | undefined, fallback: Concentration = 'EDP'): Concentration {
  const s = (raw ?? '').toLowerCase().replace(/[-_]+/g, ' ');
  if (/\b(eau de parfum|edp)\b/.test(s)) return 'EDP';
  if (/\b(eau de toilette|edt)\b/.test(s)) return 'EDT';
  if (/\b(eau de cologne|cologne|edc)\b/.test(s)) return 'Cologne';
  if (/\b(extrait|parfum extrait|pure parfum|elixirs?|parfum)\b/.test(s)) return 'Extrait';
  if (/\b(perfume oil|attar|roll on|concentrated oil|oil)\b/.test(s)) return 'Perfume Oil';
  if (/\b(body mist|hair & body|perfume mist|fragrance mist|mist)\b/.test(s)) return 'Body Mist';
  return fallback;
}

const ACCORD_MAP: Record<string, string> = {
  floral: 'Floral',
  'white floral': 'White Floral',
  'white-floral': 'White Floral',
  creamy: 'Creamy',
  fresh: 'Fresh',
  citrus: 'Citrus',
  citrusy: 'Citrus',
  sweet: 'Sweet',
  warm: 'Warm Spicy',
  'warm spicy': 'Warm Spicy',
  spicy: 'Spicy',
  'fresh spicy': 'Fresh Spicy',
  powdery: 'Powdery',
  woody: 'Woody',
  woods: 'Woody',
  amber: 'Amber',
  ambery: 'Amber',
  gourmand: 'Gourmand',
  smoky: 'Smoky',
  smoke: 'Smoky',
  aquatic: 'Aquatic',
  marine: 'Marine',
  aromatic: 'Aromatic',
  green: 'Green',
  herbal: 'Aromatic',
  fruity: 'Fruity',
  tropical: 'Tropical',
  coconut: 'Coconut',
  musky: 'Musky',
  musk: 'Musky',
  vanilla: 'Vanilla',
  earthy: 'Earthy',
  mossy: 'Mossy',
  tobacco: 'Tobacco',
  oud: 'Oud',
  leather: 'Leather',
  leathery: 'Leather',
  balsamic: 'Balsamic',
  ozonic: 'Ozonic',
  petrichor: 'Petrichor',
  salty: 'Salty',
  resinous: 'Resinous',
  caramel: 'Caramel',
  nutty: 'Nutty',
  chocolate: 'Chocolate',
  almond: 'Almond',
  metallic: 'Metallic',
  clean: 'Fresh',
  soapy: 'Fresh',
  lactonic: 'Creamy',
  boozy: 'Warm Spicy',
  incense: 'Smoky',
};

function mapAccords(rawTags: string[], notes: { top: string[]; heart: string[]; base: string[] }, description = ''): string[] {
  const result: string[] = [];
  const push = (accord: string) => {
    if (!result.includes(accord)) result.push(accord);
  };

  for (const tag of rawTags) {
    const mapped = ACCORD_MAP[tag.toLowerCase().trim()];
    if (mapped) push(mapped);
  }

  if (result.length < 3) {
    const blob = [...notes.top, ...notes.heart, ...notes.base, description].join(' ').toLowerCase();
    const heuristics: Array<[RegExp, string]> = [
      [/\b(bergamot|lemon|lime|grapefruit|mandarin|orange|yuzu|citron|neroli)\b/, 'Citrus'],
      [/\b(vanilla|tonka|praline|marshmallow|sugar|cotton candy)\b/, 'Vanilla'],
      [/\b(oud|agarwood)\b/, 'Oud'],
      [/\b(cedar|sandalwood|vetiver|patchouli|guaiac|cashmeran|iso e|woody|woods)\b/, 'Woody'],
      [/\b(amber|ambergris|ambroxan|labdanum|benzoin)\b/, 'Amber'],
      [/\b(rose|jasmine|iris|violet|peony|magnolia|tuberose|orange blossom|ylang|lily|floral)\b/, 'Floral'],
      [/\b(musk|ambrette|skin scent)\b/, 'Musky'],
      [/\b(cinnamon|cardamom|pepper|nutmeg|clove|saffron|ginger|spice|spicy)\b/, 'Warm Spicy'],
      [/\b(sea salt|marine|ocean|aquatic|watery|calone|seaweed)\b/, 'Aquatic'],
      [/\b(coconut|milk|lactonic|cream|creamy)\b/, 'Creamy'],
      [/\b(coffee|cocoa|chocolate|caramel|honey|pistachio|almond|gourmand)\b/, 'Gourmand'],
      [/\b(apple|pear|peach|plum|berry|raspberry|pineapple|mango|fig|blackcurrant|cherry|fruity)\b/, 'Fruity'],
      [/\b(lavender|sage|rosemary|mint|basil|tea|aromatic)\b/, 'Aromatic'],
      [/\b(leather|suede)\b/, 'Leather'],
      [/\b(tobacco)\b/, 'Tobacco'],
      [/\b(smoke|smoky|incense|birch tar)\b/, 'Smoky'],
      [/\b(green|galbanum|grass|leaf|bamboo|petrichor|rain)\b/, 'Green'],
      [/\b(moss|oakmoss|earthy)\b/, 'Earthy'],
    ];
    for (const [pattern, accord] of heuristics) {
      if (pattern.test(blob)) push(accord);
      if (result.length >= 4) break;
    }
  }

  if (result.length === 0) push('Aromatic');
  return result.slice(0, 5);
}

// ---------------------------------------------------------------------------
// House origin tier classification
// ---------------------------------------------------------------------------

const MIDDLE_EASTERN_HOUSES = new Set([
  'lattafa',
  'armaf',
  'afnan',
  'rasasi',
  'al-rehab',
  'al-haramain',
  'french-avenue',
  'maison-alhambra',
  'zimaya',
  'swiss-arabian',
  'khadlaj',
  'paris-corner',
  'fragrance-world',
  'dumont',
  'amouage',
  'kayali',
  'gissah',
  'ajmal',
  'arabian-oud',
  'ahmed-al-maghribi',
  'ibrahim-al-qurashi',
  'nabeel',
  'orientica',
  'rayhaan',
  'riiffs',
  'rue-broca',
  'velixir',
]);

const GLOBAL_DESIGNER_HOUSES = new Set([
  'dior',
  'christian-dior',
  'chanel',
  'yves-saint-laurent',
  'ysl',
  'giorgio-armani',
  'emporio-armani',
  'armani',
  'versace',
  'prada',
  'gucci',
  'valentino',
  'givenchy',
  'jean-paul-gaultier',
  'paco-rabanne',
  'rabanne',
  'carolina-herrera',
  'mugler',
  'thierry-mugler',
  'viktor-and-rolf',
  'viktor-rolf',
  'burberry',
  'calvin-klein',
  'hugo-boss',
  'boss',
  'dolce-and-gabbana',
  'dolce-gabbana',
  'bvlgari',
  'bulgari',
  'hermes',
  'issey-miyake',
  'kenzo',
  'lancome',
  'marc-jacobs',
  'montblanc',
  'mont-blanc',
  'narciso-rodriguez',
  'ralph-lauren',
  'azzaro',
  'chloe',
  'coach',
  'jimmy-choo',
  'lacoste',
  'loewe',
  'maison-margiela',
  'moschino',
  'rochas',
  'salvatore-ferragamo',
  'tom-ford',
  'bottega-veneta',
  'cartier',
  'celine',
  'balenciaga',
  'van-cleef-and-arpels',
  'guerlain',
  'acapulco',
  'diesel',
  'dkny',
  'elizabeth-arden',
  'estee-lauder',
  'michael-kors',
  'nina-ricci',
  'tory-burch',
  'yohji-yamamoto',
  'dunhill',
  'davidoff',
  'clinique',
  'acqua-di-parma',
]);

const MASS_MARKET_HOUSES = new Set([
  'sol-de-janeiro',
  'bath-and-body-works',
  'victorias-secret',
  'zara',
  'ariana-grande',
  'billie-eilish',
  'britney-spears',
  'glossier',
  'phlur',
  'sabrina-carpenter',
  'lush',
  'nautica',
  'abercrombie-and-fitch',
  'hollister',
  'guess',
  'benetton',
  'banana-republic',
  'bench',
  'penshoppe',
  'body-fantasies',
]);

// Canonical house slug aliases so Scento / storefronts merge cleanly with
// starter houses and never create duplicate house entries.
const HOUSE_SLUG_ALIASES: Record<string, string> = {
  'jo-malone': 'jo-malone-london',
  mfk: 'maison-francis-kurkdjian',
  ysl: 'yves-saint-laurent',
  'christian-dior': 'dior',
  bulgari: 'bvlgari',
  'maison-margiela-fragrances': 'maison-margiela',
  'armani': 'giorgio-armani',
  'mont-blanc': 'montblanc',
  'paco-rabanne': 'rabanne',
  'thierry-mugler': 'mugler',
  'viktor-rolf': 'viktor-and-rolf',
  'dolce-gabbana': 'dolce-and-gabbana',
  'van-cleef-arpels': 'van-cleef-and-arpels',
};

function canonicalizeHouseSlug(rawSlug: string): string {
  return HOUSE_SLUG_ALIASES[rawSlug] ?? rawSlug;
}

function classifyGlobalHouseTier(houseSlug: string, country: string): HouseOriginTier {
  if (MIDDLE_EASTERN_HOUSES.has(houseSlug)) return 'Middle Eastern';
  const c = country.toLowerCase();
  if (c.includes('emirates') || c.includes('uae') || c.includes('oman') || c.includes('saudi') || c.includes('kuwait') || c.includes('dubai')) {
    return 'Middle Eastern';
  }
  if (MASS_MARKET_HOUSES.has(houseSlug)) return 'Mass-Market';
  if (GLOBAL_DESIGNER_HOUSES.has(houseSlug)) return 'Global Designer';
  return 'Global Niche';
}

// ---------------------------------------------------------------------------
// Note extraction from storefront prose / structured HTML text
// ---------------------------------------------------------------------------

function cleanNoteList(raw: string): string[] {
  return raw
    .replace(/\b(and|with|notes?|accord|accords)\b/gi, ',')
    .split(/[,•·/|;]+/)
    .map((n) => n.replace(/^[\s\-–—:.*]+|[\s\-–—:.*]+$/g, '').trim())
    .filter((n) => n.length >= 2 && n.length <= 36 && !/^\d+$/.test(n) && !/^(ml|edp|edt|php|price|size|bottle)$/i.test(n))
    .slice(0, 6);
}

function extractNotesFromText(text: string): { top: string[]; heart: string[]; base: string[] } {
  const top: string[] = [];
  const heart: string[] = [];
  const base: string[] = [];

  const topMatch = text.match(/(?:top|opening|head)\s*(?:notes?)?\s*[:\-–]\s*([^\n.]+)/i);
  const heartMatch = text.match(/(?:heart|middle|mid)\s*(?:notes?)?\s*[:\-–]\s*([^\n.]+)/i);
  const baseMatch = text.match(/(?:base|dry[- ]?down|bottom)\s*(?:notes?)?\s*[:\-–]\s*([^\n.]+)/i);

  if (topMatch) top.push(...cleanNoteList(topMatch[1]));
  if (heartMatch) heart.push(...cleanNoteList(heartMatch[1]));
  if (baseMatch) base.push(...cleanNoteList(baseMatch[1]));

  if (top.length === 0 && heart.length === 0 && base.length === 0) {
    const opensMatch = text.match(/opens?\s+with\s+([^.;]+)/i);
    const heartProseMatch = text.match(/(?:heart\s+of|blooms?\s+into\s+(?:a\s+)?(?:delicate\s+)?heart\s+of|middle\s+of)\s+([^.;]+)/i);
    const baseProseMatch = text.match(/(?:settles?\s+(?:on|into)\s+(?:a\s+)?(?:soft\s+|warm\s+)?(?:base\s+of)?|base\s+of|finishes?\s+with)\s+([^.;]+)/i);
    if (opensMatch) top.push(...cleanNoteList(opensMatch[1]));
    if (heartProseMatch) heart.push(...cleanNoteList(heartProseMatch[1]));
    if (baseProseMatch) base.push(...cleanNoteList(baseProseMatch[1]));
  }

  if (top.length === 0 && heart.length === 0 && base.length === 0) {
    const genericNotes = text.match(/(?:key\s+notes?|scent\s+notes?|notes?)\s*[:\-–]\s*([^\n.]+)/i);
    if (genericNotes) {
      const parsed = cleanNoteList(genericNotes[1]);
      if (parsed.length > 0) top.push(...parsed.slice(0, 5));
    }
  }

  return { top, heart, base };
}

function summarizeDescription(text: string, fallback: string): string {
  const cleaned = text
    .replace(/\s+/g, ' ')
    .replace(/Limited stock available\.[^.]*\./gi, '')
    .trim();
  if (cleaned.length < 25) return fallback;
  if (cleaned.length <= 280) return cleaned;
  const cut = cleaned.slice(0, 275);
  const lastPeriod = cut.lastIndexOf('.');
  if (lastPeriod > 120) return cut.slice(0, lastPeriod + 1).trim();
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

// ---------------------------------------------------------------------------
// Stage A: PH Reseller Sheets (demand + PHP priceTier index)
// ---------------------------------------------------------------------------

type PhPriceIndexEntry = {
  brandNorm: string;
  titleNorm: string;
  prices: number[];
};

async function fetchPhPriceIndex(): Promise<{
  entries: PhPriceIndexEntry[];
  fullCorpus: string;
  totalRows: number;
}> {
  const entries: PhPriceIndexEntry[] = [];
  const corpusChunks: string[] = [];
  let totalRows = 0;

  for (const url of PH_PRICE_SHEET_URLS) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) continue;
      const txt = await res.text();
      const rows = parseCsv(txt);
      totalRows += rows.length;
      corpusChunks.push(normalizeMatchKey(txt));

      // Locate header row
      let headerIdx = -1;
      let brandCol = -1;
      let nameCol = -1;
      let priceCol = -1;
      let sizeCol = -1;

      for (let r = 0; r < Math.min(rows.length, 25); r += 1) {
        const lower = rows[r].map((c) => c.toLowerCase());
        const bIdx = lower.findIndex((c) => c === 'brand' || c === 'brand name' || c === 'brand/house' || c === 'house');
        const nIdx = lower.findIndex((c) => c === 'perfume' || c === 'perfumes' || c === 'name' || c === 'fragrance name' || c === 'item');
        const pIdx = lower.findIndex((c) => c.includes('price') || c === 'retail');
        const sIdx = lower.findIndex((c) => c.includes('size') || c === 'ml');
        if (bIdx !== -1 && nIdx !== -1 && pIdx !== -1) {
          headerIdx = r;
          brandCol = bIdx;
          nameCol = nIdx;
          priceCol = pIdx;
          sizeCol = sIdx;
          break;
        }
      }

      if (headerIdx === -1) continue;

      for (let r = headerIdx + 1; r < rows.length; r += 1) {
        const row = rows[r];
        const brand = row[brandCol] ?? '';
        const title = row[nameCol] ?? '';
        const price = parsePhpPrice(row[priceCol]);
        const sizeText = sizeCol !== -1 ? (row[sizeCol] ?? '') : title;

        if (!brand || !title || !price) continue;
        // Exclude tiny decants/vials (< 25ml) when estimating full-bottle price tiers
        const mlMatch = `${sizeText} ${title}`.match(/\b(\d+(?:\.\d+)?)\s*ml\b/i);
        if (mlMatch && Number(mlMatch[1]) < 25) continue;
        if (/\b(decant|vial|sample|miniature|mini|partial|juice level)\b/i.test(title)) continue;

        entries.push({
          brandNorm: normalizeMatchKey(brand),
          titleNorm: normalizeMatchKey(`${brand} ${title}`),
          prices: [price],
        });
      }
    } catch {
      // Skip transient sheet timeout cleanly
    }
  }

  return {
    entries,
    fullCorpus: corpusChunks.join('\n'),
    totalRows,
  };
}

function findPhPricesForPerfume(
  houseName: string,
  perfumeName: string,
  phIndex: PhPriceIndexEntry[],
): number[] {
  const houseTokens = normalizeMatchKey(houseName)
    .split(' ')
    .filter((t) => t.length >= 3 && !['parfums', 'maison', 'london', 'paris', 'perfumes', 'fragrance', 'fragrances'].includes(t));
  const nameNorm = normalizeMatchKey(perfumeName);
  if (nameNorm.length < 3) return [];

  const matchedPrices: number[] = [];
  for (const row of phIndex) {
    const houseMatches =
      houseTokens.length === 0
        ? true
        : houseTokens.some((tok) => row.brandNorm.includes(tok) || row.titleNorm.includes(tok));
    if (!houseMatches) continue;
    if (row.titleNorm.includes(nameNorm)) {
      matchedPrices.push(...row.prices);
    }
  }
  return matchedPrices;
}

// ---------------------------------------------------------------------------
// Stage B: Scento CC BY 4.0 ingestion (filtered to PH demand)
// ---------------------------------------------------------------------------

type ScentoPerfume = {
  id: string;
  name: string;
  house_id: string;
  house: string;
  year: number | null;
  concentration: string | null;
  character: string[];
  top_notes: string[];
  heart_notes: string[];
  base_notes: string[];
  notes?: string[];
  description: string | null;
  popularity_rank: number | null;
  url: string | null;
};

async function fetchScentoData(): Promise<{
  perfumes: ScentoPerfume[];
  houseMetaById: Map<string, { name: string; country: string; foundedYear: number | null; website: string | null }>;
}> {
  const [perfumesText, housesText] = await Promise.all([
    fetch(SCENTO_PERFUMES_URL, { signal: AbortSignal.timeout(20000) }).then((r) => r.text()),
    fetch(SCENTO_HOUSES_URL, { signal: AbortSignal.timeout(20000) }).then((r) => r.text()),
  ]);

  const perfumes = perfumesText
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as ScentoPerfume);

  const houseRows = parseCsv(housesText);
  const header = (houseRows[0] ?? []).map((h) => h.toLowerCase());
  const idIdx = header.indexOf('id');
  const nameIdx = header.indexOf('name');
  const countryIdx = header.indexOf('country');
  const foundedIdx = header.indexOf('founded');
  const websiteIdx = header.indexOf('website');

  const houseMetaById = new Map<
    string,
    { name: string; country: string; foundedYear: number | null; website: string | null }
  >();
  for (let i = 1; i < houseRows.length; i += 1) {
    const r = houseRows[i];
    const id = r[idIdx];
    if (!id) continue;
    const yr = foundedIdx !== -1 && r[foundedIdx] ? Number(r[foundedIdx]) : null;
    houseMetaById.set(id, {
      name: r[nameIdx] ?? id,
      country: (countryIdx !== -1 && r[countryIdx]) || 'International',
      foundedYear: yr && Number.isInteger(yr) && yr > 1700 && yr <= 2026 ? yr : null,
      website: websiteIdx !== -1 && r[websiteIdx] ? r[websiteIdx] : null,
    });
  }

  return { perfumes, houseMetaById };
}

// ---------------------------------------------------------------------------
// Stage C: Live PH Local & Middle Eastern Storefront Fetchers
// ---------------------------------------------------------------------------

type ShopifyProduct = {
  title: string;
  handle: string;
  body_html?: string;
  vendor?: string;
  product_type?: string;
  tags?: string[];
  variants?: Array<{ title?: string; price?: string }>;
};

type WooProduct = {
  name: string;
  slug: string;
  permalink?: string;
  description?: string;
  short_description?: string;
  prices?: { price?: string; currency_minor_unit?: number };
  categories?: Array<{ name: string }>;
};

const NON_PERFUME_PATTERN =
  /\b(decant|vial|sample|takal|split|miniature|mini|candle|diffuser|room spray|linen spray|reed|hand cream|body lotion|body wash|shower gel|soap|gift card|voucher|discovery set|sample set|sampler|bundle|duo|trio|set of|gift set|travel case|atomizer|pouch|tote|bag|incense cone|home scent|car scent|car diffuser|air freshener|oil burner|balm)\b/i;

function cleanStorefrontPerfumeName(rawTitle: string, houseName: string, bodyText = ''): string {
  // For Filipino inspired-by houses that put their own scent name in the description
  // (e.g. "CLOUD CREAM (OUR VERSION OF BLANCHE BETE)") while censoring the title with "*",
  // prefer the clean house scent name.
  if (rawTitle.includes('*') || /\binspired perfume\b/i.test(rawTitle)) {
    const houseOwnName = bodyText.match(/^([A-Z][A-Z0-9 &'’\-]{2,36})\s*\(\s*OUR VERSION OF/i);
    if (houseOwnName && !houseOwnName[1].includes('*')) {
      return houseOwnName[1]
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .trim();
    }
  }

  let name = decodeHtmlEntities(rawTitle).trim();
  // Remove leading house name if repeated
  const houseEscaped = houseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  name = name.replace(new RegExp(`^${houseEscaped}\\s*[-–—:]?\\s*`, 'i'), '');
  // Remove trailing sizes, concentration tags, inspired suffixes, parentheticals
  name = name
    .replace(/\b\d+(?:\.\d+)?\s*(?:ml|oz|fl\.?\s*oz)\b/gi, '')
    .replace(/\b(eau de parfum|eau de toilette|extrait de parfum|eau de cologne|inspired perfume|perfume|for men|for women|unisex|edp|edt|edc|extrait|tester|bnib|spray|spy)\b/gi, '')
    .replace(/\([^)]*(?:ml|inspired|version|tester|set|bundle|dupe|,\s*,)[^)]*\)/gi, '')
    .replace(/\(\s*[,.\s]*\)/g, '')
    .replace(/[-–—|:/]+\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return name;
}

function extractInspiredTargetQuery(title: string, desc: string): string | null {
  const combined = `${title}\n${desc}`;
  const patterns = [
    /our version of\s*\(?\s*([^)\n.]{3,60})/i,
    /inspired by\s*\(?\s*([^)\n.]{3,60})/i,
    /dupe of\s*\(?\s*([^)\n.]{3,60})/i,
    /alternative to\s*\(?\s*([^)\n.]{3,60})/i,
  ];
  for (const pat of patterns) {
    const m = combined.match(pat);
    if (m && m[1]) {
      const cleaned = m[1]
        .replace(/\*/g, '')
        .replace(/\b(by|from|perfume|fragrance|cologne|edp|edt|extrait)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length >= 4 && !/mythical|nature|morning|summer|filipino|heritage|memories/i.test(cleaned)) {
        return cleaned;
      }
    }
  }
  return null;
}

type StorefrontConfig = {
  kind: 'shopify' | 'woo';
  url: string;
  baseUrl: string;
  fixedHouse?: SeedHouse;
  originTier: HouseOriginTier;
  country: string;
  defaultConcentration: Concentration;
  allowedProductTypes?: RegExp;
  allowedVendors?: RegExp;
  maxItems?: number;
};

const STOREFRONT_CONFIGS: readonly StorefrontConfig[] = [
  {
    kind: 'shopify',
    url: 'https://www.symmetrylabparfums.com/products.json?limit=250',
    baseUrl: 'https://www.symmetrylabparfums.com/products/',
    fixedHouse: {
      slug: 'symmetry-lab',
      name: 'Symmetry Lab',
      originTier: 'Filipino Inspired-By',
      country: 'Philippines',
      foundedYear: null,
      summary:
        'Prominent Philippine inspired-by perfumery widely discussed in r/fragheadph for locally bottled, high-oil interpretations of global designer and niche releases.',
      whereToSniff: [
        'Symmetry Lab — Century City Mall, Makati',
        'Official website: https://www.symmetrylabparfums.com',
      ],
      sources: ['https://www.symmetrylabparfums.com'],
    },
    originTier: 'Filipino Inspired-By',
    country: 'Philippines',
    defaultConcentration: 'EDP',
  },
  {
    kind: 'shopify',
    url: 'https://www.fatherandson.ph/products.json?limit=250',
    baseUrl: 'https://www.fatherandson.ph/products/',
    fixedHouse: {
      slug: 'father-and-son',
      name: 'Father & Son',
      originTier: 'Filipino Inspired-By',
      country: 'Philippines',
      foundedYear: null,
      summary:
        'Filipino inspired-by fragrance house popular on r/fragheadph for high-concentration Extrait interpretations of global designer and niche favorites.',
      whereToSniff: ['Official website: https://www.fatherandson.ph'],
      sources: ['https://www.fatherandson.ph'],
    },
    originTier: 'Filipino Inspired-By',
    country: 'Philippines',
    defaultConcentration: 'Extrait',
  },
  {
    kind: 'woo',
    url: 'https://scenttherapyperfumes.com/wp-json/wc/store/v1/products?per_page=100',
    baseUrl: 'https://scenttherapyperfumes.com/product/',
    fixedHouse: {
      slug: 'scent-therapy-ph',
      name: 'Scent Therapy PH',
      originTier: 'Filipino Inspired-By',
      country: 'Philippines',
      foundedYear: null,
      summary:
        'Accessible Philippine inspired-by house known for skin-scent, clean, and niche-inspired daily drivers across sample vials and full bottles.',
      whereToSniff: ['Official website: https://scenttherapyperfumes.com'],
      sources: ['https://scenttherapyperfumes.com'],
    },
    originTier: 'Filipino Inspired-By',
    country: 'Philippines',
    defaultConcentration: 'EDP',
  },
  {
    kind: 'shopify',
    url: 'https://www.simoyngharaya.com/products.json?limit=250',
    baseUrl: 'https://www.simoyngharaya.com/products/',
    fixedHouse: {
      slug: 'simoy-ng-haraya',
      name: 'Simoy ng Haraya',
      originTier: 'Filipino Artisan',
      country: 'Philippines',
      foundedYear: 2011,
      summary:
        'Homegrown Manila artisan fragrance studio founded by Lala de Leon, translating Filipino emotions, weather, and everyday memories into small-batch perfumes and home scents.',
      whereToSniff: ['Official website: https://www.simoyngharaya.com'],
      sources: ['https://www.simoyngharaya.com'],
    },
    originTier: 'Filipino Artisan',
    country: 'Philippines',
    defaultConcentration: 'EDP',
    allowedProductTypes: /^perfume$/i,
  },
  {
    kind: 'shopify',
    url: 'https://tadhana.ph/products.json?limit=250',
    baseUrl: 'https://tadhana.ph/products/',
    fixedHouse: {
      slug: 'tadhana',
      name: 'Tadhana',
      originTier: 'Filipino Artisan',
      country: 'Philippines',
      foundedYear: 2023,
      summary:
        'Modern Filipino fine perfumery crafting original, storytelling-driven fragrances rooted in contemporary Asian and Philippine sensibilities.',
      whereToSniff: ['Official website: https://tadhana.ph', 'Kultura & selected Metro Manila concept boutiques'],
      sources: ['https://tadhana.ph'],
    },
    originTier: 'Filipino Artisan',
    country: 'Philippines',
    defaultConcentration: 'EDP',
    allowedProductTypes: /fine fragrances|perfume/i,
  },
  {
    kind: 'shopify',
    url: 'https://perfumevaultmnl.com/products.json?limit=250',
    baseUrl: 'https://perfumevaultmnl.com/products/',
    originTier: 'Filipino Artisan',
    country: 'Philippines',
    defaultConcentration: 'EDP',
    allowedProductTypes: /perfume/i,
    allowedVendors: /parfums astraux|domus emeterius|wren atelier|tadhana|oscar mejia|al & marie|fonds|orca|ysven/i,
  },
  {
    kind: 'shopify',
    url: 'https://dubaifragranceshop.ph/products.json?limit=250',
    baseUrl: 'https://dubaifragranceshop.ph/products/',
    originTier: 'Middle Eastern',
    country: 'United Arab Emirates',
    defaultConcentration: 'EDP',
    allowedProductTypes: /eau de parfum|eau de toilette|extrait|parfum|perfume|fragrance|cologne|mist|oil/i,
    maxItems: 160,
  },
];

// ---------------------------------------------------------------------------
// Stage D: Optional drop-in local CSVs (data/raw-local/*.csv)
// ---------------------------------------------------------------------------

function loadDropInLocalCsvs(repoRoot: string): Array<{
  houseName: string;
  originTier: HouseOriginTier;
  name: string;
  concentration: Concentration;
  priceTier: PriceTier;
  notes: { top: string[]; heart: string[]; base: string[] };
  description: string;
  inspiredBy?: string;
}> {
  const dir = path.join(repoRoot, 'data', 'raw-local');
  if (!fs.existsSync(dir)) return [];

  const results: Array<{
    houseName: string;
    originTier: HouseOriginTier;
    name: string;
    concentration: Concentration;
    priceTier: PriceTier;
    notes: { top: string[]; heart: string[]; base: string[] };
    description: string;
    inspiredBy?: string;
  }> = [];

  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.csv')) continue;
    const rows = parseCsv(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (rows.length < 2) continue;
    const header = rows[0].map((h) => h.toLowerCase().trim());
    const idx = (key: string) => header.indexOf(key);

    for (let i = 1; i < rows.length; i += 1) {
      const r = rows[i];
      const houseName = r[idx('house')]?.trim();
      const name = r[idx('name')]?.trim();
      if (!houseName || !name) continue;
      const rawTier = r[idx('origin_tier')]?.trim() as HouseOriginTier | undefined;
      const originTier: HouseOriginTier =
        rawTier && (HOUSE_ORIGIN_TIERS as readonly string[]).includes(rawTier)
          ? rawTier
          : 'Filipino Inspired-By';
      const concentration = mapConcentration(r[idx('concentration')], 'EDP');
      const phpPrice = parsePhpPrice(r[idx('php_price')]);
      const priceTier = phpPrice ? phpToPriceTier(phpPrice) : ((r[idx('price_tier')] as PriceTier) || '₱');
      const notes = {
        top: cleanNoteList(r[idx('top_notes')] ?? ''),
        heart: cleanNoteList(r[idx('heart_notes')] ?? ''),
        base: cleanNoteList(r[idx('base_notes')] ?? ''),
      };
      const description =
        r[idx('description')]?.trim() || `${name} by ${houseName} (${concentration}).`;
      const inspiredBy = r[idx('inspired_by')]?.trim() || undefined;
      results.push({ houseName, originTier, name, concentration, priceTier, notes, description, inspiredBy });
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Main pipeline
// ---------------------------------------------------------------------------

async function main() {
  const repoRoot = process.cwd();
  const prototypePath = path.join(repoRoot, 'data', 'prototype-seed.json');
  const prototype = JSON.parse(fs.readFileSync(prototypePath, 'utf8'));

  const houseBySlug = new Map<string, SeedHouse>();
  const fragranceBySlug = new Map<string, SeedFragrance>();
  const dedupeKeySet = new Set<string>();
  const starterHouseNameSet = new Set<string>();
  const inspiredByLinks: SeedInspiredByLink[] = [];
  const inspiredPairSet = new Set<string>();

  const makeDedupeKey = (houseSlug: string, name: string, conc: Concentration) =>
    `${houseSlug}::${normalizeMatchKey(name)}::${conc}`;
  const makeHouseNameKey = (houseSlug: string, name: string) =>
    `${houseSlug}::${normalizeMatchKey(name)}`;

  // 1. Seed immutable base from prototype-seed.json (20 starter fragrances)
  for (const h of prototype.houses as SeedHouse[]) {
    const parsed = SeedHouseSchema.parse(h);
    houseBySlug.set(parsed.slug, parsed);
  }
  for (const f of prototype.fragrances as SeedFragrance[]) {
    const parsed = SeedFragranceSchema.parse(f);
    fragranceBySlug.set(parsed.slug, parsed);
    dedupeKeySet.add(makeDedupeKey(parsed.houseSlug, parsed.name, parsed.concentration));
    starterHouseNameSet.add(makeHouseNameKey(parsed.houseSlug, parsed.name));
  }
  for (const link of prototype.inspiredByLinks as SeedInspiredByLink[]) {
    const parsed = SeedInspiredByLinkSchema.parse(link);
    inspiredByLinks.push(parsed);
    inspiredPairSet.add(`${parsed.inspiredFragranceSlug}=>${parsed.originalFragranceSlug}`);
  }

  console.log(`Base starter seed loaded: ${houseBySlug.size} houses, ${fragranceBySlug.size} fragrances.`);

  // 2. Fetch PH reseller price sheets + Scento CC BY 4.0 dataset in parallel
  console.log('Fetching 8 PH reseller sheets and Scento CC BY 4.0 dataset...');
  const [phData, scentoData] = await Promise.all([fetchPhPriceIndex(), fetchScentoData()]);
  console.log(
    `Loaded ${phData.entries.length} full-bottle PH price rows (from ${phData.totalRows} CSV lines) and ${scentoData.perfumes.length} Scento perfumes.`,
  );

  // 3. Join Scento against PH demand + PHP priceTier
  let scentoAdded = 0;
  for (const sp of scentoData.perfumes) {
    const houseMeta = scentoData.houseMetaById.get(sp.house_id);
    const houseName = houseMeta?.name || sp.house;
    const houseSlug = canonicalizeHouseSlug(slugify(houseName));
    if (!houseSlug || !sp.name?.trim()) continue;

    // Require PH market presence (either matched price row or strong corpus hit)
    const matchedPrices = findPhPricesForPerfume(houseName, sp.name, phData.entries);
    const nameKey = normalizeMatchKey(sp.name);
    const houseKey = normalizeMatchKey(houseName).split(' ')[0] ?? '';
    const inCorpus =
      matchedPrices.length > 0 ||
      (nameKey.length >= 5 &&
        houseKey.length >= 3 &&
        phData.fullCorpus.includes(nameKey) &&
        phData.fullCorpus.includes(houseKey));

    if (!inCorpus) continue;

    const originTier = classifyGlobalHouseTier(houseSlug, houseMeta?.country ?? 'International');
    const conc = mapConcentration(sp.concentration, 'EDP');
    const dedupeKey = makeDedupeKey(houseSlug, sp.name, conc);
    const houseNameKey = makeHouseNameKey(houseSlug, sp.name);
    if (dedupeKeySet.has(dedupeKey) || starterHouseNameSet.has(houseNameKey)) continue;

    if (!houseBySlug.has(houseSlug)) {
      const country = houseMeta?.country || (originTier === 'Middle Eastern' ? 'United Arab Emirates' : 'International');
      houseBySlug.set(
        houseSlug,
        SeedHouseSchema.parse({
          slug: houseSlug,
          name: houseName,
          originTier,
          country,
          foundedYear: houseMeta?.foundedYear ?? null,
          summary: `${houseName} (${originTier}, ${country}) — cataloged in FragAddict from verified Scento open perfume metadata.`,
          whereToSniff: houseMeta?.website ? [`Official website: ${houseMeta.website}`] : [],
          sources: [
            ...(houseMeta?.website ? [houseMeta.website] : []),
            'https://www.scento.com/perfume-database',
          ],
        }),
      );
    }

    const medPrice = median(matchedPrices);
    const fallbackTier: PriceTier =
      originTier === 'Middle Eastern'
        ? '₱₱'
        : originTier === 'Mass-Market'
          ? '₱₱'
          : originTier === 'Global Niche'
            ? '₱₱₱₱'
            : '₱₱₱';
    const priceTier = phpToPriceTier(medPrice, fallbackTier);

    const baseSlug = slugify(`${houseName}-${sp.name}`);
    const slug = fragranceBySlug.has(baseSlug) ? slugify(`${baseSlug}-${conc}`) : baseSlug;
    if (!slug || fragranceBySlug.has(slug)) continue;

    const topNotes = (sp.top_notes ?? []).slice(0, 6);
    const heartNotes = (sp.heart_notes ?? []).slice(0, 6);
    const baseNotes = (sp.base_notes ?? []).slice(0, 6);
    const hasPyramid = topNotes.length + heartNotes.length + baseNotes.length > 0;
    const notes = hasPyramid
      ? { top: topNotes, heart: heartNotes, base: baseNotes }
      : { top: [], heart: (sp.notes ?? []).slice(0, 8), base: [] };
    const accords = mapAccords(sp.character ?? [], notes, sp.description ?? '');
    const description = summarizeDescription(
      sp.description ?? '',
      `${sp.name} by ${houseName} (${conc}).`,
    );

    const entry = SeedFragranceSchema.parse({
      slug,
      houseSlug,
      name: sp.name.trim(),
      concentration: conc,
      launchYear: sp.year && Number.isInteger(sp.year) && sp.year > 1800 && sp.year <= 2026 ? sp.year : null,
      priceTier,
      originTier,
      accords,
      notes,
      description,
      whereToSniff: null,
      imageMode: 'typographic-fallback',
      referenceImageUrl: null,
      sources: [
        ...(sp.url ? [sp.url] : []),
        'https://www.scento.com/perfume-database',
      ],
      needsSpotCheck: medPrice === null,
      spotCheckNote: medPrice === null ? 'PHP price tier estimated from origin tier; confirm PH street/retail pricing.' : null,
    });

    fragranceBySlug.set(slug, entry);
    dedupeKeySet.add(dedupeKey);
    scentoAdded += 1;
  }
  console.log(`Added ${scentoAdded} PH-matched fragrances from Scento (CC BY 4.0).`);

  // 4. Fetch live PH local & Middle Eastern storefronts
  const pendingInspiredMatches: Array<{ inspiredSlug: string; targetQuery: string; sourceUrl: string }> = [];
  let storefrontAdded = 0;

  for (const cfg of STOREFRONT_CONFIGS) {
    try {
      const res = await fetch(cfg.url, {
        signal: AbortSignal.timeout(15000),
        headers: { 'User-Agent': 'FragAddictCatalogBuilder/1.0' },
      });
      if (!res.ok) {
        console.warn(`Storefront ${cfg.url} returned HTTP ${res.status}, skipping.`);
        continue;
      }
      const raw = await res.json();
      const rawItems = cfg.kind === 'shopify' ? (raw.products as ShopifyProduct[] ?? []) : (raw as WooProduct[] ?? []);
      let addedFromSite = 0;

      for (const item of rawItems) {
        if (cfg.maxItems && addedFromSite >= cfg.maxItems) break;

        const rawTitle = cfg.kind === 'shopify' ? (item as ShopifyProduct).title : (item as WooProduct).name;
        const productType =
          cfg.kind === 'shopify'
            ? ((item as ShopifyProduct).product_type ?? '')
            : ((item as WooProduct).categories ?? []).map((c) => c.name).join(', ');
        const vendor = cfg.kind === 'shopify' ? ((item as ShopifyProduct).vendor ?? '') : '';

        if (!rawTitle || NON_PERFUME_PATTERN.test(rawTitle) || NON_PERFUME_PATTERN.test(productType)) {
          continue;
        }
        if (cfg.allowedProductTypes && !cfg.allowedProductTypes.test(productType)) {
          continue;
        }
        if (cfg.allowedVendors && !cfg.allowedVendors.test(vendor)) {
          continue;
        }

        // Determine house
        let house: SeedHouse;
        if (cfg.fixedHouse) {
          house = cfg.fixedHouse;
        } else {
          const vName = decodeHtmlEntities(vendor).trim();
          if (!vName) continue;
          const hSlug = slugify(vName);
          if (!hSlug) continue;
          house = houseBySlug.get(hSlug) ?? {
            slug: hSlug,
            name: vName,
            originTier: cfg.originTier,
            country: cfg.country,
            foundedYear: null,
            summary: `${vName} (${cfg.originTier}) — available in the Philippine fragrance community.`,
            whereToSniff: [`Stockist reference: ${cfg.baseUrl.replace(/\/products?\/$/, '')}`],
            sources: [cfg.baseUrl.replace(/\/products?\/$/, '')],
          };
        }

        const bodyText =
          cfg.kind === 'shopify'
            ? stripHtml((item as ShopifyProduct).body_html)
            : stripHtml(`${(item as WooProduct).short_description ?? ''}\n${(item as WooProduct).description ?? ''}`);

        const cleanName = cleanStorefrontPerfumeName(rawTitle, house.name, bodyText);
        if (
          cleanName.length < 2 ||
          cleanName.includes('*') ||
          NON_PERFUME_PATTERN.test(cleanName)
        ) {
          continue;
        }

        const conc = mapConcentration(`${rawTitle} ${productType} ${bodyText.slice(0, 120)}`, cfg.defaultConcentration);
        const dedupeKey = makeDedupeKey(house.slug, cleanName, conc);
        const houseNameKey = makeHouseNameKey(house.slug, cleanName);
        if (dedupeKeySet.has(dedupeKey) || starterHouseNameSet.has(houseNameKey)) continue;

        // Extract full-bottle PHP price (prefer highest variant if multiple sizes like 10ml/50ml/100ml)
        let phpPrice: number | null = null;
        if (cfg.kind === 'shopify') {
          const prices = ((item as ShopifyProduct).variants ?? [])
            .map((v) => parsePhpPrice(v.price))
            .filter((p): p is number => p !== null);
          phpPrice = prices.length > 0 ? Math.max(...prices) : null;
        } else {
          const woo = item as WooProduct;
          const minor = woo.prices?.currency_minor_unit ?? 2;
          const rawP = woo.prices?.price ? Number(woo.prices.price) / Math.pow(10, minor) : null;
          phpPrice = parsePhpPrice(rawP);
        }

        const priceTier = phpToPriceTier(phpPrice, cfg.originTier === 'Filipino Inspired-By' ? '₱' : '₱₱');
        const notes = extractNotesFromText(bodyText);
        const accords = mapAccords([], notes, bodyText);
        const description = summarizeDescription(
          bodyText,
          `${cleanName} by ${house.name} (${conc}).`,
        );

        const productUrl =
          cfg.kind === 'shopify'
            ? `${cfg.baseUrl}${(item as ShopifyProduct).handle}`
            : (item as WooProduct).permalink || `${cfg.baseUrl}${(item as WooProduct).slug}`;

        const baseSlug = slugify(`${house.name}-${cleanName}`);
        const slug = fragranceBySlug.has(baseSlug) ? slugify(`${baseSlug}-${conc}`) : baseSlug;
        if (!slug || fragranceBySlug.has(slug)) continue;

        if (!houseBySlug.has(house.slug)) {
          houseBySlug.set(house.slug, SeedHouseSchema.parse(house));
        }

        const hasNotes = notes.top.length + notes.heart.length + notes.base.length > 0;
        const entry = SeedFragranceSchema.parse({
          slug,
          houseSlug: house.slug,
          name: cleanName,
          concentration: conc,
          launchYear: null,
          priceTier,
          originTier: house.originTier,
          accords,
          notes,
          description,
          whereToSniff: null,
          imageMode: 'typographic-fallback',
          referenceImageUrl: null,
          sources: [productUrl],
          needsSpotCheck: !hasNotes,
          spotCheckNote: !hasNotes ? 'Structured note pyramid not listed on product page; spot-check notes.' : null,
        });

        fragranceBySlug.set(slug, entry);
        dedupeKeySet.add(dedupeKey);
        addedFromSite += 1;
        storefrontAdded += 1;

        if (house.originTier === 'Filipino Inspired-By' || house.originTier === 'Middle Eastern') {
          const targetQuery = extractInspiredTargetQuery(rawTitle, bodyText);
          if (targetQuery) {
            pendingInspiredMatches.push({ inspiredSlug: slug, targetQuery, sourceUrl: productUrl });
          }
        }
      }
      console.log(`Storefront ${cfg.baseUrl}: added ${addedFromSite} fragrances.`);
    } catch (err) {
      console.warn(`Failed storefront ${cfg.url}:`, err instanceof Error ? err.message : String(err));
    }
  }

  // 5. Merge optional drop-in CSVs from data/raw-local/*.csv
  const dropInItems = loadDropInLocalCsvs(repoRoot);
  let dropInAdded = 0;
  for (const item of dropInItems) {
    const houseSlug = slugify(item.houseName);
    if (!houseSlug) continue;
    const dedupeKey = makeDedupeKey(houseSlug, item.name, item.concentration);
    if (dedupeKeySet.has(dedupeKey)) continue;

    if (!houseBySlug.has(houseSlug)) {
      houseBySlug.set(
        houseSlug,
        SeedHouseSchema.parse({
          slug: houseSlug,
          name: item.houseName,
          originTier: item.originTier,
          country: item.originTier.startsWith('Filipino') ? 'Philippines' : 'International',
          foundedYear: null,
          summary: `${item.houseName} (${item.originTier}) — Philippine community-cataloged house.`,
          whereToSniff: [],
          sources: [],
        }),
      );
    }

    const baseSlug = slugify(`${item.houseName}-${item.name}`);
    const slug = fragranceBySlug.has(baseSlug) ? slugify(`${baseSlug}-${item.concentration}`) : baseSlug;
    if (!slug || fragranceBySlug.has(slug)) continue;

    fragranceBySlug.set(
      slug,
      SeedFragranceSchema.parse({
        slug,
        houseSlug,
        name: item.name,
        concentration: item.concentration,
        launchYear: null,
        priceTier: item.priceTier,
        originTier: item.originTier,
        accords: mapAccords([], item.notes, item.description),
        notes: item.notes,
        description: item.description,
        whereToSniff: null,
        imageMode: 'typographic-fallback',
        referenceImageUrl: null,
        sources: [],
        needsSpotCheck: item.notes.top.length + item.notes.heart.length + item.notes.base.length === 0,
        spotCheckNote: null,
      }),
    );
    dedupeKeySet.add(dedupeKey);
    dropInAdded += 1;

    if (item.inspiredBy) {
      pendingInspiredMatches.push({
        inspiredSlug: slug,
        targetQuery: item.inspiredBy,
        sourceUrl: 'local-csv',
      });
    }
  }
  if (dropInAdded > 0) {
    console.log(`Added ${dropInAdded} fragrances from data/raw-local/*.csv.`);
  }

  // 6. Auto-wire Inspired-By Links against Global catalog originals (high-precision)
  const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const globalTargets = [...fragranceBySlug.values()]
    .filter((f) => f.originTier === 'Global Niche' || f.originTier === 'Global Designer' || f.originTier === 'Mass-Market')
    .map((f) => {
      const h = houseBySlug.get(f.houseSlug);
      const houseNorm = normalizeMatchKey(h?.name ?? '');
      const houseTokens = houseNorm
        .split(' ')
        .filter((w) => w.length >= 3 && !['parfums', 'maison', 'london', 'paris', 'perfumes', 'fragrances'].includes(w));
      return {
        slug: f.slug,
        nameNorm: normalizeMatchKey(f.name),
        fullNorm: normalizeMatchKey(`${h?.name ?? ''} ${f.name}`),
        houseTokens,
      };
    });

  let autoLinksAdded = 0;
  for (const cand of pendingInspiredMatches) {
    const qNorm = normalizeMatchKey(cand.targetQuery);
    if (qNorm.length < 5) continue;

    const match = globalTargets.find((t) => {
      if (t.nameNorm.length < 5) return false;
      if (qNorm === t.nameNorm || qNorm === t.fullNorm) return true;

      const wordCount = t.nameNorm.split(' ').length;
      const wholeNameRegex = new RegExp(`\\b${escapeRegExp(t.nameNorm)}\\b`);
      if (!wholeNameRegex.test(qNorm)) return false;

      // Multi-word distinctive fragrance names (e.g. "baccarat rouge 540", "cedrat boise", "jazz club")
      if (wordCount >= 2 && t.nameNorm.length >= 9) return true;

      // Single-word names (e.g. "layton", "babycat", "orpheon", "libre") require a matching house token
      return t.houseTokens.some((ht) => new RegExp(`\\b${escapeRegExp(ht)}\\b`).test(qNorm));
    });

    if (!match || match.slug === cand.inspiredSlug) continue;
    const pairKey = `${cand.inspiredSlug}=>${match.slug}`;
    if (inspiredPairSet.has(pairKey)) continue;

    inspiredPairSet.add(pairKey);
    autoLinksAdded += 1;
    inspiredByLinks.push(
      SeedInspiredByLinkSchema.parse({
        id: `ibl-auto-${String(autoLinksAdded).padStart(4, '0')}`,
        inspiredFragranceSlug: cand.inspiredSlug,
        originalFragranceSlug: match.slug,
        linkVerified: true,
        verificationNote: `Auto-linked from official product description (${cand.sourceUrl}).`,
      }),
    );
  }

  // 7. Compute summary & write data/catalog-seed.json
  const houses = [...houseBySlug.values()];
  const fragrances = [...fragranceBySlug.values()];

  const byOriginTier: Record<string, number> = {};
  const byConcentration: Record<string, number> = {};
  const byPriceTier: Record<string, number> = {};
  let needsSpotCheckCount = 0;

  for (const f of fragrances) {
    byOriginTier[f.originTier] = (byOriginTier[f.originTier] ?? 0) + 1;
    byConcentration[f.concentration] = (byConcentration[f.concentration] ?? 0) + 1;
    byPriceTier[f.priceTier] = (byPriceTier[f.priceTier] ?? 0) + 1;
    if (f.needsSpotCheck) needsSpotCheckCount += 1;
  }

  const output = {
    meta: {
      codename: 'FragAddict',
      schemaVersion: '1.1.0',
      generatedAt: new Date().toISOString().slice(0, 10),
      currency: 'PHP',
      attribution: [
        'Scento Perfume Dataset (CC BY 4.0) — https://www.scento.com/perfume-database',
      ],
      summary: {
        houseCount: houses.length,
        fragranceCount: fragrances.length,
        inspiredByLinkCount: inspiredByLinks.length,
        similarityVoteCount: prototype.similarityVotes.length,
        sampleCollectorCount: prototype.sampleCollectors.length,
        needsSpotCheckCount,
        byOriginTier,
        byConcentration,
        byPriceTier,
      },
    },
    houses,
    fragrances,
    inspiredByLinks,
    similarityVotes: prototype.similarityVotes,
    sampleCollectors: prototype.sampleCollectors,
  };

  const outPath = path.join(repoRoot, 'data', 'catalog-seed.json');
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');

  console.log('\n=== CATALOG BUILD COMPLETE ===');
  console.log(`Output: ${outPath}`);
  console.log(`Houses: ${houses.length} | Fragrances: ${fragrances.length} | Inspired-By Links: ${inspiredByLinks.length} (+${autoLinksAdded} auto-linked)`);
  console.log(`Breakdown by originTier:`, byOriginTier);
  console.log(`Breakdown by priceTier:`, byPriceTier);
  console.log(`Breakdown by concentration:`, byConcentration);
  console.log(`Storefront added: ${storefrontAdded} | Scento added: ${scentoAdded} | Spot-check flagged: ${needsSpotCheckCount}`);
}

main().catch((err) => {
  console.error('Catalog build failed:', err);
  process.exit(1);
});
