import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, MapPin } from '@phosphor-icons/react/ssr';
import '@/styles/beli-shelf.css';
import { listPublicCollectorsDirectory } from '@/db/queries/shelf';
import {
  buildOnboardingRedirectHref,
  sanitizeCallbackUrl,
} from '@/domain/auth';
import { formatCollectorHandle } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

type CollectionPageProps = {
  searchParams: Promise<{
    next?: string | string[];
  }>;
};

export default async function CollectionPage({ searchParams }: CollectionPageProps) {
  const [params, viewer] = await Promise.all([searchParams, getViewerContext()]);

  if (viewer.session) {
    const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
    if (viewer.collector) {
      const ownCollection = `/${formatCollectorHandle(viewer.collector.handle)}`;
      const safeNext = sanitizeCallbackUrl(rawNext, ownCollection);
      const safePathname = safeNext.split('?')[0].split('#')[0];
      redirect(
        safePathname === '/collection' || safePathname === '/shelf'
          ? ownCollection
          : safeNext,
      );
    }
    redirect(buildOnboardingRedirectHref(rawNext));
  }

  const collectors = await listPublicCollectorsDirectory();

  return (
    <div className="shelf-directory-page">
      <section className="shelf-directory-hero">
        <h1 className="shelf-directory-title">Your Collection</h1>
        <p className="shelf-directory-body">
          Sign in or claim your unique @handle to build a personal Collection across Wall, Tray, and
          Spotlight modes. You can also explore public Collector Collections below without an account.
        </p>
        <div className="shelf-directory-actions">
          <Link href="/login" className="btn-primary">
            Sign in
          </Link>
          <Link href="/login?tab=register" className="btn-secondary">
            Claim your @handle
          </Link>
          <Link href="/" className="shelf-browse-link">
            Browse Catalog
          </Link>
        </div>
      </section>

      <section className="shelf-directory-section" aria-label="Public Collector Collections">
        <div className="section-head">
          <h2 className="section-title">Sample Public Collections</h2>
          <span className="section-sub mono-num">{collectors.length} public profiles</span>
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
