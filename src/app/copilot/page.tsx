import Link from 'next/link';

export default function CopilotPage() {
  return (
    <section className="placeholder-stage">
      <div className="placeholder-label">Grounded AI Assistant · Coming in #26–#27</div>
      <h1 className="placeholder-title">Copilot</h1>
      <p className="placeholder-body">
        Catalog-grounded Vibe &amp; Dupe Finder, Shelf Audit, and What to Wear Today—backed by
        published Fragrances and community Reviews, never hallucinated bottles.
      </p>
      <Link href="/" className="btn-secondary">
        Back to Discover
      </Link>
    </section>
  );
}
