import Link from 'next/link';

export default function RecsPage() {
  return (
    <section className="placeholder-stage">
      <div className="placeholder-label">Human-Only Community · Coming in #25</div>
      <h1 className="placeholder-title">Rec Requests</h1>
      <p className="placeholder-body">
        Ask FragCom PH what to wear or explore next—with your public Shelf attached for context and
        catalog-linked human replies only.
      </p>
      <Link href="/" className="btn-secondary">
        Back to Discover
      </Link>
    </section>
  );
}
