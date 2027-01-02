/* eslint-disable @next/next/no-img-element */
import type { ReactElement } from 'react';
import { BRAND } from '@/config/brand';
import type { PublicCollectorShelf } from '@/db/queries/shelf';
import { getAccordColor } from '@/domain/catalog';
import {
  formatCollectorHandle,
  formatOgBottleFormatSummary,
  truncateOgLabel,
  type PublicShelfEntry,
} from '@/domain/shelf';
import type { PreparedOgBottleAsset } from '@/lib/og/assets';

type RenderShelfOgCardInput = {
  shelf: PublicCollectorShelf;
  showcaseEntries: readonly PublicShelfEntry[];
  assetsBySlug: ReadonlyMap<string, PreparedOgBottleAsset>;
};

const BELI = {
  bg: '#FFFFFF',
  surface: '#F5F8F8',
  surface2: '#ECF2F2',
  border: '#E2E9EA',
  borderStrong: '#CBD7D9',
  ink: '#11181C',
  ink2: '#4A575D',
  ink3: '#68767C',
  teal: '#0E5B63',
  tealSoft: '#E7F2F3',
  tealBorder: '#C1DDE0',
} as const;

const SLOT_WIDTH = 248;

function fitWithin(
  srcWidth: number,
  srcHeight: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0) {
    return { width: maxWidth, height: maxHeight };
  }
  const scale = Math.min(maxWidth / srcWidth, maxHeight / srcHeight);
  return {
    width: Math.max(1, Math.round(srcWidth * scale)),
    height: Math.max(1, Math.round(srcHeight * scale)),
  };
}

function renderArtifact(
  entry: PublicShelfEntry,
  asset: PreparedOgBottleAsset | undefined,
  slotIndex: number,
): ReactElement {
  const { fragrance, bottleFormat } = entry;
  const primaryAccordColor = getAccordColor(fragrance.accords[0] ?? '');

  if (bottleFormat === 'Decant') {
    const isGoldCap = slotIndex % 2 === 1;
    const firstWord = truncateOgLabel(fragrance.name.split(' ')[0] ?? fragrance.name, 11);
    const shortHouse = truncateOgLabel(fragrance.house.name, 18);

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          height: 186,
        }}
      >
        <div
          style={{
            display: 'flex',
            width: 46,
            height: 34,
            borderTopLeftRadius: 4,
            borderTopRightRadius: 4,
            border: isGoldCap ? '1px solid #96773C' : `1px solid ${BELI.borderStrong}`,
            borderBottom: 'none',
            background: isGoldCap
              ? 'linear-gradient(90deg, #B59557 0%, #E7D29B 44%, #9A7B3F 100%)'
              : 'linear-gradient(90deg, #CBD7D9 0%, #F5F8F8 44%, #AEBFC2 100%)',
          }}
        />
        <div
          style={{
            display: 'flex',
            position: 'relative',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: 62,
            height: 152,
            border: `1px solid ${BELI.borderStrong}`,
            borderBottomLeftRadius: 8,
            borderBottomRightRadius: 8,
            paddingTop: 12,
            paddingBottom: 9,
            paddingLeft: 4,
            paddingRight: 4,
            backgroundColor: BELI.bg,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              position: 'absolute',
              left: 3,
              right: 3,
              bottom: 3,
              height: '54%',
              backgroundColor: primaryAccordColor,
              opacity: 0.2,
              borderBottomLeftRadius: 5,
              borderBottomRightRadius: 5,
            }}
          />
          <div
            style={{
              display: 'flex',
              position: 'relative',
              flexDirection: 'column',
              alignItems: 'center',
              width: '100%',
              backgroundColor: BELI.bg,
              border: `1px solid ${BELI.border}`,
              borderRadius: 4,
              paddingTop: 6,
              paddingBottom: 6,
              paddingLeft: 3,
              paddingRight: 3,
              textAlign: 'center',
            }}
          >
            <span
              style={{
                fontFamily: 'Hanken Grotesk',
                fontSize: 7,
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: BELI.ink3,
                lineHeight: 1.2,
              }}
            >
              {shortHouse}
            </span>
            <span
              style={{
                fontFamily: 'Hanken Grotesk',
                fontSize: 10,
                fontWeight: 700,
                color: BELI.ink,
                marginTop: 2,
                lineHeight: 1.15,
              }}
            >
              {firstWord}
            </span>
          </div>
          <span
            style={{
              position: 'relative',
              fontFamily: 'Hanken Grotesk',
              fontSize: 11,
              fontWeight: 700,
              color: BELI.teal,
            }}
          >
            10ml
          </span>
        </div>
      </div>
    );
  }

  if (bottleFormat === 'Sample') {
    const sampleTitle = truncateOgLabel(fragrance.name, 24);

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: 144,
          height: 152,
          backgroundColor: BELI.bg,
          border: `1px solid ${BELI.borderStrong}`,
          borderRadius: 10,
          paddingTop: 14,
          paddingRight: 14,
          paddingBottom: 12,
          paddingLeft: 14,
        }}
      >
        <span
          style={{
            fontFamily: 'Hanken Grotesk',
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: '0.04em',
            color: BELI.ink3,
            lineHeight: 1.25,
          }}
        >
          {truncateOgLabel(fragrance.house.name, 20)}
        </span>
        <span
          style={{
            fontFamily: 'Hanken Grotesk',
            fontSize: sampleTitle.length > 18 ? 15 : 17,
            fontWeight: 700,
            color: BELI.ink,
            lineHeight: 1.2,
          }}
        >
          {sampleTitle}
        </span>
        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: `1px solid ${BELI.border}`,
            paddingTop: 7,
          }}
        >
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 12,
              fontWeight: 700,
              color: BELI.teal,
            }}
          >
            2ml
          </span>
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 10,
              fontWeight: 600,
              color: BELI.ink3,
            }}
          >
            Sample
          </span>
        </div>
      </div>
    );
  }

  if (asset && asset.framing === 'cover') {
    return (
      <div
        style={{
          display: 'flex',
          width: 136,
          height: 196,
          border: `1px solid ${BELI.borderStrong}`,
          borderRadius: 10,
          backgroundColor: BELI.bg,
          overflow: 'hidden',
        }}
      >
        <img
          src={asset.dataUri}
          width={134}
          height={194}
          alt={`${fragrance.house.name} ${fragrance.name}`}
          style={{ display: 'flex', objectFit: 'cover' }}
        />
      </div>
    );
  }

  if (asset) {
    const fitted = fitWithin(asset.width, asset.height, 160, 204);
    return (
      <img
        src={asset.dataUri}
        width={fitted.width}
        height={fitted.height}
        alt={`${fragrance.house.name} ${fragrance.name}`}
        style={{ display: 'flex' }}
      />
    );
  }

  // Upright minimalist archival specimen card when no cutout exists.
  const topAccords = fragrance.accords.slice(0, 3);
  const accordWeights = [5, 3, 2];
  const boxTitle = truncateOgLabel(fragrance.name, 24);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        alignItems: 'center',
        textAlign: 'center',
        width: 148,
        height: 198,
        backgroundColor: BELI.bg,
        border: `1px solid ${BELI.borderStrong}`,
        borderRadius: 10,
        paddingTop: 16,
        paddingRight: 14,
        paddingBottom: 14,
        paddingLeft: 14,
      }}
    >
      <span
        style={{
          fontFamily: 'Hanken Grotesk',
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.04em',
          color: BELI.ink3,
          lineHeight: 1.25,
        }}
      >
        {truncateOgLabel(fragrance.house.name, 20)}
      </span>
      <span
        style={{
          fontFamily: 'Hanken Grotesk',
          fontSize: boxTitle.length > 18 ? 16 : 18,
          fontWeight: 700,
          color: BELI.ink,
          lineHeight: 1.2,
        }}
      >
        {boxTitle}
      </span>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: '100%',
          gap: 7,
        }}
      >
        <span
          style={{
            fontFamily: 'Hanken Grotesk',
            fontSize: 11,
            fontWeight: 600,
            color: BELI.ink2,
          }}
        >
          {fragrance.concentration}
        </span>
        {topAccords.length > 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              width: '100%',
              height: 5,
              borderRadius: 999,
              overflow: 'hidden',
            }}
          >
            {topAccords.map((accord, idx) => (
              <div
                key={`${fragrance.slug}-${accord}`}
                style={{
                  display: 'flex',
                  flex: accordWeights[idx] ?? 2,
                  height: 5,
                  backgroundColor: getAccordColor(accord),
                }}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Beli OS 1200x630 Open Graph card JSX tree for Satori (`next/og`).
 * Consumes strictly public shelf DTOs — pure white canvas (#FFFFFF),
 * Beli Teal (#0E5B63) header accents, #F5F8F8 stepped plinths, and #E2E9EA hairlines.
 */
export function renderShelfOgCard({
  shelf,
  showcaseEntries,
  assetsBySlug,
}: RenderShelfOgCardInput): ReactElement {
  const displayHandle = formatCollectorHandle(shelf.collector.handle);
  const subtitleParts = [shelf.collector.displayName];
  if (shelf.collector.location) {
    subtitleParts.push(shelf.collector.location);
  }
  const subtitle = truncateOgLabel(subtitleParts.join(' · '), 62);
  const topAccords = shelf.breakdown.dominantAccords.slice(0, 3);
  const formatSummary = formatOgBottleFormatSummary(shelf.breakdown.formatCounts);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        backgroundColor: BELI.bg,
        paddingTop: 34,
        paddingRight: 44,
        paddingBottom: 30,
        paddingLeft: 44,
        fontFamily: 'Hanken Grotesk',
        color: BELI.ink,
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingBottom: 18,
          borderBottom: `1px solid ${BELI.border}`,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 42,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: '-0.025em',
              color: BELI.ink,
            }}
          >
            {displayHandle}
          </span>
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 18,
              fontWeight: 500,
              color: BELI.ink2,
            }}
          >
            {subtitle}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 8,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                width: 10,
                height: 10,
                borderRadius: 999,
                backgroundColor: BELI.teal,
              }}
            />
            <span
              style={{
                fontFamily: 'Hanken Grotesk',
                fontSize: 20,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: BELI.ink,
              }}
            >
              {BRAND.name}
            </span>
            <span
              style={{
                fontFamily: 'Hanken Grotesk',
                fontSize: 12,
                fontWeight: 700,
                color: BELI.teal,
                backgroundColor: BELI.tealSoft,
                border: `1px solid ${BELI.tealBorder}`,
                borderRadius: 999,
                paddingTop: 3,
                paddingRight: 9,
                paddingBottom: 3,
                paddingLeft: 9,
              }}
            >
              {BRAND.regionLabel}
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              paddingTop: 5,
              paddingRight: 14,
              paddingBottom: 5,
              paddingLeft: 14,
              borderRadius: 999,
              backgroundColor: BELI.teal,
              color: BELI.bg,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.06em',
            }}
          >
            COLLECTION
          </div>
        </div>
      </div>

      {/* Centerpiece: Top-4 Beli OS Stepped Plinths (#F5F8F8) */}
      <div
        style={{
          display: 'flex',
          flex: 1,
          flexDirection: 'row',
          alignItems: 'stretch',
          justifyContent: showcaseEntries.length > 0 ? 'space-between' : 'center',
          gap: 16,
          marginTop: 20,
          marginBottom: 20,
        }}
      >
        {showcaseEntries.length > 0 ? (
          showcaseEntries.map((entry, idx) => {
            const metaLine =
              entry.bottleFormat === 'Decant'
                ? `${truncateOgLabel(entry.fragrance.house.name, 20)} · 10ml`
                : entry.bottleFormat === 'Sample'
                  ? `${truncateOgLabel(entry.fragrance.house.name, 20)} · 2ml`
                  : truncateOgLabel(entry.fragrance.house.name, 24);

            return (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  flex: 1,
                  maxWidth: SLOT_WIDTH + 24,
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  backgroundColor: BELI.bg,
                  border: `1px solid ${BELI.border}`,
                  borderRadius: 16,
                  padding: 12,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flex: 1,
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    backgroundColor: BELI.surface,
                    borderRadius: 12,
                    paddingTop: 14,
                    paddingRight: 12,
                    paddingBottom: 14,
                    paddingLeft: 12,
                  }}
                >
                  {renderArtifact(entry, assetsBySlug.get(entry.fragrance.slug), idx)}
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingTop: 10,
                    paddingBottom: 2,
                    gap: 3,
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'Hanken Grotesk',
                      fontSize: 11,
                      fontWeight: 600,
                      color: BELI.ink3,
                      textAlign: 'center',
                      lineHeight: 1.15,
                    }}
                  >
                    {metaLine}
                  </span>
                  <span
                    style={{
                      fontFamily: 'Hanken Grotesk',
                      fontSize: 14,
                      fontWeight: 700,
                      color: BELI.ink,
                      textAlign: 'center',
                      lineHeight: 1.2,
                    }}
                  >
                    {truncateOgLabel(entry.fragrance.name, 26)}
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <div
            style={{
              display: 'flex',
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: BELI.surface,
              border: `1px solid ${BELI.border}`,
              borderRadius: 16,
            }}
          >
            <span
              style={{
                fontFamily: 'Hanken Grotesk',
                fontSize: 22,
                fontWeight: 600,
                color: BELI.ink2,
              }}
            >
              {`Building a fragrance collection on ${BRAND.name}`}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Telemetry Ledger */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 16,
          borderTop: `1px solid ${BELI.border}`,
          gap: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              paddingTop: 6,
              paddingRight: 14,
              paddingBottom: 6,
              paddingLeft: 14,
              borderRadius: 999,
              backgroundColor: BELI.tealSoft,
              border: `1px solid ${BELI.tealBorder}`,
              fontFamily: 'Hanken Grotesk',
              fontSize: 18,
              fontWeight: 700,
              color: BELI.teal,
            }}
          >
            {`${shelf.counts.Owned} Owned`}
          </div>
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 16,
              fontWeight: 500,
              color: BELI.ink2,
            }}
          >
            {formatSummary}
          </span>
        </div>

        {topAccords.length > 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span
              style={{
                fontFamily: 'Hanken Grotesk',
                fontSize: 12,
                fontWeight: 600,
                color: BELI.ink3,
                marginRight: 4,
              }}
            >
              Top Accords
            </span>
            {topAccords.map((accord) => (
              <div
                key={accord.accord}
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  paddingTop: 6,
                  paddingRight: 12,
                  paddingBottom: 6,
                  paddingLeft: 12,
                  backgroundColor: BELI.surface,
                  border: `1px solid ${BELI.border}`,
                  borderRadius: 999,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    backgroundColor: accord.color,
                  }}
                />
                <span
                  style={{
                    fontFamily: 'Hanken Grotesk',
                    fontSize: 14,
                    fontWeight: 600,
                    color: BELI.ink,
                  }}
                >
                  {accord.accord}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
