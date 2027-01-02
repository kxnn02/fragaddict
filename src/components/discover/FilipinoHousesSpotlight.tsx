import Link from 'next/link';
import { ArrowRight } from '@phosphor-icons/react/ssr';
import type { FilipinoHouseSpotlightItem } from '@/db/queries/catalog';

type FilipinoHousesSpotlightProps = {
  houses: FilipinoHouseSpotlightItem[];
};

export function FilipinoHousesSpotlight({ houses }: FilipinoHousesSpotlightProps) {
  if (houses.length === 0) return null;

  return (
    <section
      className="discover-editorial-section"
      aria-labelledby="filipino-houses-heading"
    >
      <div className="discover-section-head">
        <div>
          <h2 id="filipino-houses-heading" className="discover-section-title">
            Filipino Houses Spotlight
          </h2>
          <p className="discover-section-subtitle">
            Homegrown artisan perfumers and local inspired-by houses worth sniffing.
          </p>
        </div>
        <Link
          href="/catalog?origin=Filipino+Artisan"
          className="discover-section-link"
        >
          <span>All local houses</span>
          <ArrowRight size={14} weight="light" aria-hidden="true" />
        </Link>
      </div>

      <div className="discover-house-grid">
        {houses.map((house) => (
          <Link
            key={house.id}
            href={`/houses/${house.slug}`}
            className="discover-house-card"
            data-spotlight-house={house.slug}
          >
            <div className="discover-house-card-top">
              <span className="discover-origin-badge">{house.originTier}</span>
              <span className="discover-house-count tabular">
                {house.fragranceCount}{' '}
                {house.fragranceCount === 1 ? 'fragrance' : 'fragrances'}
              </span>
            </div>
            <h3 className="discover-house-name">{house.name}</h3>
            <p className="discover-house-signature">
              Signature: <span>{house.signatureFragranceName}</span>
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
