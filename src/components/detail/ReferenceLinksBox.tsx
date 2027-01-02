import { ArrowUpRight, MapPin } from '@phosphor-icons/react/ssr';
import { extractReferenceLinks } from '@/domain/catalog';

type ReferenceLinksBoxProps = {
  sources: readonly string[];
  whereToSniff?: readonly string[] | string | null;
};

export function ReferenceLinksBox({ sources, whereToSniff }: ReferenceLinksBoxProps) {
  const { sniffSpots, links } = extractReferenceLinks(sources, whereToSniff);

  if (sniffSpots.length === 0 && links.length === 0) {
    return null;
  }

  return (
    <div className="sniff-box beli-sniff-box">
      <div className="sniff-box-head">
        <span className="beli-sniff-title-wrap">
          <MapPin size={15} weight="light" aria-hidden="true" />
          <strong>Official House &amp; Where to Sniff</strong>
        </span>
        <span className="section-sub">Official links &amp; places to test</span>
      </div>

      {sniffSpots.length > 0 ? (
        <ul className="sniff-list">
          {sniffSpots.map((spot) => (
            <li key={spot}>{spot}</li>
          ))}
        </ul>
      ) : null}

      {links.length > 0 ? (
        <div className="ref-links-list" aria-label="Official reference links">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="ref-link"
            >
              <span>{link.label}</span>
              <ArrowUpRight size={13} weight="light" aria-hidden="true" />
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
