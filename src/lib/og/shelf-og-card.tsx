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
import { OG_STONE_PLINTH_HEX, type PreparedOgBottleAsset } from '@/lib/og/assets';

type RenderShelfOgCardInput = {
  shelf: PublicCollectorShelf;
  showcaseEntries: readonly PublicShelfEntry[];
  assetsBySlug: ReadonlyMap<string, PreparedOgBottleAsset>;
};

const SLOT_WIDTH = 236;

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
          height: 206,
        }}
      >
        <div
          style={{
            display: 'flex',
            width: 50,
            height: 38,
            borderTopLeftRadius: 3,
            borderTopRightRadius: 3,
            border: isGoldCap ? '1px solid #8E7037' : '1px solid #969288',
            borderBottom: 'none',
            background: isGoldCap
              ? 'linear-gradient(90deg, #B59557 0%, #E7D29B 44%, #9A7B3F 100%)'
              : 'linear-gradient(90deg, #B9B5AC 0%, #ECEAE4 42%, #9F9B92 100%)',
          }}
        />
        <div
          style={{
            display: 'flex',
            position: 'relative',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: 66,
            height: 168,
            border: '1px solid #BDB8AC',
            borderBottomLeftRadius: 7,
            borderBottomRightRadius: 7,
            paddingTop: 14,
            paddingBottom: 10,
            paddingLeft: 4,
            paddingRight: 4,
            background:
              'linear-gradient(90deg, rgba(255,255,255,0.92) 0%, rgba(242,239,232,0.9) 58%, rgba(214,209,200,0.95) 100%)',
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
              height: '56%',
              backgroundColor: primaryAccordColor,
              opacity: 0.24,
              borderBottomLeftRadius: 4,
              borderBottomRightRadius: 4,
            }}
          />
          <div
            style={{
              display: 'flex',
              position: 'relative',
              flexDirection: 'column',
              alignItems: 'center',
              width: '100%',
              backgroundColor: '#FCFBF9',
              border: '1px solid #DDDAD1',
              paddingTop: 7,
              paddingBottom: 7,
              paddingLeft: 3,
              paddingRight: 3,
              textAlign: 'center',
            }}
          >
            <span
              style={{
                fontFamily: 'Hanken Grotesk',
                fontSize: 6.5,
                fontWeight: 700,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                color: '#52504B',
                lineHeight: 1.2,
              }}
            >
              {shortHouse}
            </span>
            <span
              style={{
                fontFamily: 'Baskervville',
                fontSize: 10,
                fontWeight: 400,
                color: '#141413',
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
              letterSpacing: '0.04em',
              color: '#34322E',
            }}
          >
            10ml
          </span>
        </div>
      </div>
    );
  }

  if (bottleFormat === 'Sample') {
    const sampleTitle = truncateOgLabel(fragrance.name, 26);

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: 146,
          height: 162,
          backgroundColor: '#FAF9F6',
          border: '1px solid #D4CFC5',
          boxShadow: '10px 0 0 #E3DFD6, 11px 0 0 #C8C3B8',
          paddingTop: 15,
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
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#6C6962',
            lineHeight: 1.25,
          }}
        >
          {truncateOgLabel(fragrance.house.name, 20)}
        </span>
        <span
          style={{
            fontFamily: 'Baskervville',
            fontSize: sampleTitle.length > 18 ? 16 : 18,
            fontWeight: 400,
            color: '#141413',
            lineHeight: 1.18,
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
            borderTop: '1px solid #E5E1D8',
            paddingTop: 6,
          }}
        >
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 11,
              fontWeight: 700,
              color: '#141413',
            }}
          >
            2ml
          </span>
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 9,
              fontWeight: 600,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#6C6962',
            }}
          >
            SAMPLE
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
          width: 148,
          height: 214,
          border: '1px solid #C5C1B6',
          borderRadius: 2,
          backgroundColor: '#FCFBF9',
          overflow: 'hidden',
        }}
      >
        <img
          src={asset.dataUri}
          width={146}
          height={212}
          alt={`${fragrance.house.name} ${fragrance.name}`}
          style={{ display: 'flex', objectFit: 'cover' }}
        />
      </div>
    );
  }

  if (asset) {
    const fitted = fitWithin(asset.width, asset.height, 172, 232);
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

  // Upright minimalist archival perfume box fallback when no approved cutout exists.
  const topAccords = fragrance.accords.slice(0, 3);
  const accordWeights = [5, 3, 2];
  const boxTitle = truncateOgLabel(fragrance.name, 26);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        alignItems: 'center',
        textAlign: 'center',
        width: 152,
        height: 220,
        backgroundColor: '#FAF9F6',
        border: '1px solid #D4CFC5',
        boxShadow: '10px 0 0 #E1DDD3',
        paddingTop: 18,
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
          letterSpacing: '0.09em',
          textTransform: 'uppercase',
          color: '#52504B',
          lineHeight: 1.25,
        }}
      >
        {truncateOgLabel(fragrance.house.name, 20)}
      </span>
      <span
        style={{
          fontFamily: 'Baskervville',
          fontSize: boxTitle.length > 18 ? 17 : 20,
          fontWeight: 400,
          color: '#141413',
          lineHeight: 1.15,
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
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#6C6962',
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
 * Pure Gallery Monochrome 1200x630 Open Graph card JSX tree for Satori (`next/og`).
 * Consumes strictly `PublicCollectorShelf` / `PublicShelfEntry` — never private notes
 * or auth identifiers.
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
        backgroundColor: '#F7F6F3',
        paddingTop: 36,
        paddingRight: 48,
        paddingBottom: 32,
        paddingLeft: 48,
        fontFamily: 'Hanken Grotesk',
        color: '#141413',
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          paddingBottom: 18,
          borderBottom: '1px solid #DDDAD1',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <span
            style={{
              fontFamily: 'Baskervville',
              fontSize: 46,
              fontWeight: 400,
              lineHeight: 1.05,
              letterSpacing: '-0.015em',
              color: '#141413',
            }}
          >
            {displayHandle}
          </span>
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 18,
              fontWeight: 400,
              color: '#52504B',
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
            gap: 6,
            paddingTop: 4,
          }}
        >
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 16,
              fontWeight: 700,
              letterSpacing: '0.16em',
              color: '#141413',
            }}
          >
            {`${BRAND.name.toUpperCase()} · ${BRAND.regionLabel}`}
          </span>
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: '0.12em',
              color: '#6C6962',
            }}
          >
            COLLECTOR SHELF
          </span>
        </div>
      </div>

      {/* Centerpiece: Stone Plinth & Limestone Ledge */}
      <div
        style={{
          display: 'flex',
          flex: 1,
          flexDirection: 'column',
          justifyContent: 'flex-end',
          marginTop: 18,
          marginBottom: 18,
          backgroundColor: OG_STONE_PLINTH_HEX,
          border: '1px solid #DDDAD1',
        }}
      >
        <div
          style={{
            display: 'flex',
            flex: 1,
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: showcaseEntries.length > 0 ? 'space-around' : 'center',
            paddingTop: 22,
            paddingRight: 40,
            paddingBottom: 0,
            paddingLeft: 40,
          }}
        >
          {showcaseEntries.length > 0 ? (
            showcaseEntries.map((entry, idx) => (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  width: SLOT_WIDTH,
                  height: '100%',
                }}
              >
                {renderArtifact(entry, assetsBySlug.get(entry.fragrance.slug), idx)}
              </div>
            ))
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: '100%',
                paddingBottom: 24,
              }}
            >
              <span
                style={{
                  fontFamily: 'Baskervville',
                  fontSize: 22,
                  color: '#6C6962',
                }}
              >
                {`Curating first Fragrances on ${BRAND.name}`}
              </span>
            </div>
          )}
        </div>

        {/* Limestone Ledge Slab */}
        <div
          style={{
            display: 'flex',
            position: 'relative',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: showcaseEntries.length > 0 ? 'space-around' : 'center',
            height: 52,
            paddingTop: 4,
            paddingLeft: 40,
            paddingRight: 40,
            borderTop: '1px solid #C5C0B4',
            background:
              'linear-gradient(180deg, #EAE5DA 0%, #DFD9CC 65%, #CFC9BC 100%)',
          }}
        >
          {showcaseEntries.map((entry) => {
            const metaLine =
              entry.bottleFormat === 'Decant'
                ? `${truncateOgLabel(entry.fragrance.house.name, 22)} · 10ml`
                : entry.bottleFormat === 'Sample'
                  ? `${truncateOgLabel(entry.fragrance.house.name, 22)} · 2ml`
                  : truncateOgLabel(entry.fragrance.house.name, 26);

            const shadowWidth =
              entry.bottleFormat === 'Decant'
                ? 76
                : entry.bottleFormat === 'Sample'
                  ? 148
                  : 158;

            return (
              <div
                key={`${entry.id}-caption`}
                style={{
                  display: 'flex',
                  position: 'relative',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: SLOT_WIDTH,
                  height: '100%',
                  gap: 2,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    position: 'absolute',
                    top: -4,
                    width: shadowWidth,
                    height: 6,
                    background:
                      'radial-gradient(ellipse at center, rgba(20, 20, 19, 0.24) 0%, rgba(20, 20, 19, 0) 76%)',
                  }}
                />
                <span
                  style={{
                    fontFamily: 'Hanken Grotesk',
                    fontSize: 10,
                    fontWeight: 600,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: '#6C6962',
                    textAlign: 'center',
                    lineHeight: 1.1,
                  }}
                >
                  {metaLine}
                </span>
                <span
                  style={{
                    fontFamily: 'Hanken Grotesk',
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#2A2825',
                    textAlign: 'center',
                    lineHeight: 1.15,
                  }}
                >
                  {truncateOgLabel(entry.fragrance.name, 28)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Telemetry Ledger */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 14,
          borderTop: '1px solid #DDDAD1',
          gap: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 20,
              fontWeight: 700,
              color: '#141413',
            }}
          >
            {`${shelf.counts.Owned} Owned`}
          </span>
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 18,
              color: '#C5C1B6',
            }}
          >
            ·
          </span>
          <span
            style={{
              fontFamily: 'Hanken Grotesk',
              fontSize: 16,
              fontWeight: 500,
              color: '#52504B',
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
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.09em',
                color: '#6C6962',
                marginRight: 4,
              }}
            >
              TOP ACCORDS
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
                  backgroundColor: '#FCFBF9',
                  border: '1px solid #DDDAD1',
                  borderRadius: 4,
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
                    color: '#141413',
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
