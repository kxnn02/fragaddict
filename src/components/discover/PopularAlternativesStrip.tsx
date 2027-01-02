import Link from 'next/link';
import { ArrowRight } from '@phosphor-icons/react/ssr';
import type { PopularAlternativeItem } from '@/db/queries/catalog';

type PopularAlternativesStripProps = {
  items: PopularAlternativeItem[];
};

export function PopularAlternativesStrip({ items }: PopularAlternativesStripProps) {
  if (items.length === 0) return null;

  return (
    <section
      className="discover-editorial-section"
      aria-labelledby="popular-alternatives-heading"
    >
      <div className="discover-section-head">
        <div>
          <h2 id="popular-alternatives-heading" className="discover-section-title">
            Popular Alternatives
          </h2>
          <p className="discover-section-subtitle">
            Top community-rated inspired-by pairings for everyday PH budgets.
          </p>
        </div>
        <Link href="/catalog?dupe=is-dupe" className="discover-section-link">
          <span>Browse all alternatives</span>
          <ArrowRight size={14} weight="light" aria-hidden="true" />
        </Link>
      </div>

      <div className="discover-alternatives-grid">
        {items.map((item) => (
          <Link
            key={item.id}
            href={`/fragrances/${item.inspired.slug}`}
            className="discover-alt-card"
            data-alternative-slug={item.inspired.slug}
          >
            <div className="discover-alt-main">
              <div className="discover-alt-house-row">
                <span className="discover-alt-house">{item.inspired.houseName}</span>
                {item.inspired.priceTier ? (
                  <span className="discover-alt-price tabular">
                    {item.inspired.priceTier}
                  </span>
                ) : null}
              </div>
              <span className="discover-alt-name">{item.inspired.name}</span>
              <span className="discover-alt-target">
                <ArrowRight size={12} weight="light" aria-hidden="true" />
                <span>
                  Inspired by {item.original.name}
                </span>
              </span>
            </div>

            {item.closenessScore !== null ? (
              <span
                className="discover-closeness-pill tabular"
                aria-label={`${item.closenessScore}% closeness`}
              >
                {item.closenessScore}%
              </span>
            ) : null}
          </Link>
        ))}
      </div>
    </section>
  );
}
