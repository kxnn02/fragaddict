import Link from 'next/link';
import { MapPin } from '@phosphor-icons/react/ssr';
import { WEAR_CONTEXT_COLORS } from '@/domain/catalog';
import {
  formatCollectorHandle,
  type OwnedShelfBreakdown as OwnedShelfBreakdownData,
  type PublicCollectorProfile,
} from '@/domain/shelf';

type OwnedShelfBreakdownProps = {
  collector: PublicCollectorProfile;
  breakdown: OwnedShelfBreakdownData;
};

const FORMAT_BAR_COLORS: Record<string, string> = {
  'Full Bottle': '#0E5B63',
  Decant: '#4A575D',
  Sample: '#CBD7D9',
};

const ORIGIN_BAR_COLORS: Record<string, string> = {
  'Filipino Local': '#0E5B63',
  'Middle Eastern': '#B4620A',
  Designer: '#4A575D',
  Niche: '#16794B',
};

export function OwnedShelfBreakdown({
  collector,
  breakdown,
}: OwnedShelfBreakdownProps) {
  const {
    totalOwned,
    dominantAccords,
    wearContextCoverage,
    wearContextGaps,
    lightestWearContext,
    formatMix,
    houseDistribution,
    originTierDistribution,
  } = breakdown;

  return (
    <section className="shelf-lower-band" aria-label="Collector profile and Owned Shelf breakdown">
      <div className="collector-dossier-strip">
        <div className="collector-dossier-id">
          <div className="collector-dossier-name-row">
            <h2 className="collector-display-name">{collector.displayName}</h2>
            <span className="collector-handle-muted">{formatCollectorHandle(collector.handle)}</span>
          </div>
          {collector.location ? (
            <p className="collector-location">
              <MapPin size={13} weight="light" aria-hidden="true" />
              <span>{collector.location}</span>
            </p>
          ) : null}
        </div>
        {collector.bio ? <p className="collector-bio">{collector.bio}</p> : null}
      </div>

      <section className="bd-section" aria-label="Owned Shelf breakdown">
        <div className="section-head">
          <h2 className="section-title">Owned Shelf Breakdown</h2>
          <span className="section-sub tabular">
            {totalOwned} Owned {totalOwned === 1 ? 'Fragrance' : 'Fragrances'} · deterministic summary
          </span>
        </div>

        {totalOwned === 0 ? (
          <div className="empty-telemetry">
            No Owned Fragrances are logged on {formatCollectorHandle(collector.handle)}’s Shelf
            yet. Once Owned entries are added, accords, tropical Wear Context gaps, Bottle Format
            mix, and House distribution compute here automatically.
          </div>
        ) : (
          <div className="bd-ledger-grid">
            {/* 1. Dominant Accords */}
            <div className="bd-card" data-breakdown-card="accords">
              <div className="bd-card-head">
                <h3 className="bd-card-title">Dominant Accords</h3>
                <span className="bd-card-sub">Top 3 per Owned bottle</span>
              </div>
              <div className="bd-bars-list">
                {dominantAccords.map((item) => (
                  <div className="bd-bar-row" key={item.accord}>
                    <span className="bd-bar-label">{item.accord}</span>
                    <div className="bd-bar-track" aria-hidden="true">
                      <div
                        className="bd-bar-fill"
                        style={{
                          width: `${Math.max(10, item.sharePct)}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                    <span className="bd-bar-val tabular">
                      {item.count} · {item.sharePct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 2. Tropical Wear Context Coverage & Gaps */}
            <div className="bd-card" data-breakdown-card="wear-contexts">
              <div className="bd-card-head">
                <h3 className="bd-card-title">Tropical Wear Context</h3>
                <span className="bd-card-sub">Coverage &amp; gaps</span>
              </div>
              <div className="bd-bars-list">
                {wearContextCoverage.map((item) => (
                  <div className="bd-bar-row is-wear" key={item.context}>
                    <span className="bd-bar-label">{item.context}</span>
                    <div className="bd-bar-track" aria-hidden="true">
                      <div
                        className="bd-bar-fill"
                        style={{
                          width: item.isGap ? '0%' : `${Math.max(8, item.sharePct)}%`,
                          backgroundColor: item.isGap
                            ? 'transparent'
                            : WEAR_CONTEXT_COLORS[item.context],
                        }}
                      />
                    </div>
                    {item.isGap ? (
                      <span className="bd-gap-badge">Gap</span>
                    ) : (
                      <span className="bd-bar-val tabular">
                        {item.count}/{totalOwned}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <p className={`bd-card-note ${wearContextGaps.length > 0 ? 'is-gap' : ''}`}>
                {wearContextGaps.length > 0
                  ? `Gaps: ${wearContextGaps.join(', ')}`
                  : `All 5 tropical contexts covered · Lightest: ${lightestWearContext}`}
              </p>
            </div>

            {/* 3. Bottle Format Mix */}
            <div className="bd-card" data-breakdown-card="formats">
              <div className="bd-card-head">
                <h3 className="bd-card-title">Bottle Format Mix</h3>
                <span className="bd-card-sub">Owned physical forms</span>
              </div>
              <div className="bd-stacked-track" aria-hidden="true">
                {formatMix
                  .filter((item) => item.count > 0)
                  .map((item) => (
                    <span
                      key={item.format}
                      style={{
                        flex: item.count,
                        backgroundColor: FORMAT_BAR_COLORS[item.format] ?? '#6C6962',
                      }}
                    />
                  ))}
              </div>
              <div className="bd-kv-list">
                {formatMix.map((item) => (
                  <div className="bd-kv-row" key={item.format}>
                    <span className="bd-kv-label">
                      <span
                        className="bd-swatch"
                        style={{ backgroundColor: FORMAT_BAR_COLORS[item.format] ?? '#6C6962' }}
                        aria-hidden="true"
                      />
                      {item.format}
                    </span>
                    <span className="bd-kv-val tabular">
                      {item.count} ({item.sharePct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 4. House Distribution */}
            <div className="bd-card" data-breakdown-card="houses">
              <div className="bd-card-head">
                <h3 className="bd-card-title">House Distribution</h3>
                <span className="bd-card-sub tabular">
                  {houseDistribution.length} {houseDistribution.length === 1 ? 'House' : 'Houses'}
                </span>
              </div>
              <div className="bd-kv-list">
                {houseDistribution.map((house) => (
                  <div className="bd-kv-row" key={house.houseId}>
                    {house.houseStatus === 'pending' ? (
                      <div className="bd-house-link is-pending-house">
                        <span className="bd-house-name">
                          {house.houseName}{' '}
                          <span className="pending-pill is-inline">Pending</span>
                        </span>
                        <span className="bd-house-origin">{house.originTier}</span>
                      </div>
                    ) : (
                      <Link
                        href={`/houses/${house.houseSlug}`}
                        className="bd-house-link"
                        prefetch={false}
                      >
                        <span className="bd-house-name">{house.houseName}</span>
                        <span className="bd-house-origin">{house.originTier}</span>
                      </Link>
                    )}
                    <span className="bd-kv-val tabular">
                      {house.count} ({house.sharePct}%)
                    </span>
                  </div>
                ))}
              </div>
              {originTierDistribution.length > 0 ? (
                <div className="bd-origin-bar-block">
                  <div className="bd-origin-bar-head">
                    <span>Origin Tier Mix</span>
                    <span className="bd-card-sub mono-num">
                      {originTierDistribution.length}{' '}
                      {originTierDistribution.length === 1 ? 'tier' : 'tiers'}
                    </span>
                  </div>
                  <div className="bd-stacked-track" aria-hidden="true">
                    {originTierDistribution.map((item) => (
                      <span
                        key={`${item.originTier}-bar`}
                        style={{
                          flex: item.count,
                          backgroundColor: ORIGIN_BAR_COLORS[item.originTier] ?? '#68767C',
                        }}
                      />
                    ))}
                  </div>
                  <div className="bd-pills">
                    {originTierDistribution.map((item) => (
                      <span className="bd-pill mono-num" key={item.originTier}>
                        {item.originTier} · {item.count}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </section>
    </section>
  );
}
