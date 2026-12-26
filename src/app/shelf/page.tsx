import Link from 'next/link';
import { ArrowRight, MapPin } from '@phosphor-icons/react/ssr';
import { listPublicCollectorsDirectory } from '@/db/queries/shelf';
import { formatCollectorHandle } from '@/domain/shelf';

export const dynamic = 'force-dynamic';

export default async function ShelfPage() {
  const collectors = await listPublicCollectorsDirectory();

  return (
    <div className="shelf-directory-page">
      <section className="shelf-directory-hero">
        <div className="placeholder-label">Collector Showcase · Public Shelves Live</div>
        <h1 className="placeholder-title">Your Shelf</h1>
        <p className="placeholder-body">
          Personal account sign-in and private Shelf editing arrive in #20–#21. Until then, explore
          seeded public Collector Shelves across Wall, Tray, and Spotlight modes without logging in.
        </p>
        <div className="shelf-directory-actions">
          <Link href="/" className="btn-primary">
            Browse the Catalog
          </Link>
        </div>
      </section>

      <section className="shelf-directory-section" aria-label="Public Collector Shelves">
        <div className="section-head">
          <h2 className="section-title">Sample Public Collector Shelves</h2>
          <span className="section-sub tabular">{collectors.length} public profiles</span>
        </div>

        <div className="collector-dir-grid">
          {collectors.map((item) => {
            const handle = formatCollectorHandle(item.collector.handle);
            const baseHref = `/${handle}`;
            const topAccordWeights = [5, 3, 2];

            return (
              <article className="collector-dir-card" key={item.collector.id}>
                <Link href={baseHref} className="collector-dir-main" prefetch={false}>
                  <div className="collector-dir-stage">
                    {item.previews.map((preview) => {
                      const isTypo = !preview.imageUrl || preview.imageFraming === 'typographic';
                      if (preview.bottleFormat === 'Decant') {
                        return (
                          <div className="dir-preview-slot" key={preview.slug}>
                            <div className="dir-mini-vial">
                              <span>10ml</span>
                            </div>
                          </div>
                        );
                      }
                      if (preview.bottleFormat === 'Sample') {
                        return (
                          <div className="dir-preview-slot" key={preview.slug}>
                            <div className="dir-mini-sample">
                              <span>2ml</span>
                            </div>
                          </div>
                        );
                      }
                      if (isTypo) {
                        return (
                          <div className="dir-preview-slot" key={preview.slug}>
                            <div className="dir-mini-box">{preview.name.split(' ')[0]}</div>
                          </div>
                        );
                      }
                      const imgClass = [
                        'dir-preview-img',
                        preview.imageFraming === 'png' ? 'is-png' : '',
                        preview.imageFraming === 'cover' ? 'is-cover' : '',
                        preview.imageFraming === 'cutout' && preview.imageSoftBg
                          ? 'is-soft-bg'
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <div className="dir-preview-slot" key={preview.slug}>
                          <img
                            className={imgClass}
                            src={preview.imageUrl ?? undefined}
                            alt={`${preview.houseName} ${preview.name}`}
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="collector-dir-body">
                    <div className="collector-dir-top">
                      <span className="collector-dir-handle">{handle}</span>
                      <span className="collector-dir-counts tabular">
                        {item.counts.Owned} Owned
                      </span>
                    </div>
                    <div className="collector-dir-name">{item.collector.displayName}</div>
                    {item.collector.location ? (
                      <div className="collector-dir-loc">
                        <MapPin size={12} weight="light" aria-hidden="true" />
                        <span>{item.collector.location}</span>
                      </div>
                    ) : null}
                    {item.collector.bio ? (
                      <p className="collector-dir-bio">{item.collector.bio}</p>
                    ) : null}

                    {item.dominantAccords.length > 0 ? (
                      <div className="accord-strip" aria-hidden="true">
                        {item.dominantAccords.map((accord, idx) => (
                          <span
                            key={`${item.collector.handle}-${accord.accord}`}
                            style={{
                              flex: topAccordWeights[idx] ?? 2,
                              backgroundColor: accord.color,
                            }}
                          />
                        ))}
                      </div>
                    ) : null}

                    <div className="collector-dir-specs tabular">
                      {item.formatCounts['Full Bottle']} Full · {item.formatCounts.Decant} Decant ·{' '}
                      {item.formatCounts.Sample} Sample
                    </div>
                  </div>
                </Link>

                <div className="collector-dir-modes">
                  <Link href={baseHref} className="dir-mode-link" prefetch={false}>
                    Wall
                  </Link>
                  <Link
                    href={`${baseHref}?mode=tray`}
                    className="dir-mode-link"
                    prefetch={false}
                  >
                    Tray
                  </Link>
                  <Link
                    href={`${baseHref}?mode=spotlight`}
                    className="dir-mode-link"
                    prefetch={false}
                  >
                    Spotlight
                  </Link>
                  <Link href={baseHref} className="dir-open-link" prefetch={false}>
                    Open
                    <ArrowRight size={12} weight="light" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
