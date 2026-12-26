import Link from 'next/link';

export default function ShelfPage() {
  return (
    <section className="placeholder-stage">
      <div className="placeholder-label">Collector Showcase · Coming in #18–#21</div>
      <h1 className="placeholder-title">Your Shelf</h1>
      <p className="placeholder-body">
        Curate Full Bottles, Decants, and Samples across Wall, Tray, and Spotlight views, then share
        your /@handle link with a dynamic preview card.
      </p>
      <Link href="/" className="btn-primary">
        Browse the Catalog
      </Link>
    </section>
  );
}
