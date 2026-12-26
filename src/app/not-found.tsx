import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="placeholder-stage" aria-label="Page not found">
      <div className="placeholder-label">404 · Not Found</div>
      <h1 className="placeholder-title">Entry not found</h1>
      <p className="placeholder-body">
        This Fragrance, House, or page is not in the published catalog. Browse Discover to explore
        available Filipino, Middle Eastern, and global entries.
      </p>
      <Link href="/" className="btn-primary">
        Back to Discover
      </Link>
    </section>
  );
}
