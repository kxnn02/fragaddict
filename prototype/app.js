(() => {
  'use strict';

  const ACCORD_COLORS = {
    'Gourmand': '#9B6B43',
    'Sweet': '#B67B4E',
    'Smoky': '#554E48',
    'Woody': '#6B5642',
    'Amber': '#A66A2C',
    'Spicy': '#8E4A2B',
    'Warm Spicy': '#9A4B2B',
    'Citrus': '#B59438',
    'Fresh': '#4E7D78',
    'Aquatic': '#3B6F82',
    'Marine': '#34697B',
    'Aromatic': '#466E57',
    'Green': '#3F6A4F',
    'Fruity': '#A8624B',
    'Tropical Fruity': '#B88336',
    'Floral': '#8F6A7A',
    'White Floral': '#9E8D78',
    'Musky': '#7C776F',
    'Powdery': '#9C8F82',
    'Vanilla': '#B9945B',
    'Earthy': '#645A4D',
    'Mossy': '#4A614A',
    'Tobacco': '#6A4430',
    'Oud': '#4E3B31',
    'Leather': '#594235',
    'Balsamic': '#7C513A',
    'Ozonic': '#5B7F8A',
    'Petrichor': '#4E6B6B',
    'Salty': '#6F868C',
    'Resinous': '#8A562C',
    'Caramel': '#A56A33',
    'Nutty': '#8B6B4A',
    'Chocolate': '#54382A'
  };

  const WEAR_COLORS = {
    'Commute / Heat': 'var(--heat-fill)',
    'Aircon / Office': 'var(--office-fill)',
    'Night Out / Date': 'var(--night-fill)',
    'Rainy / Cool': 'var(--rain-fill)',
    'Casual / Everyday': 'var(--casual-fill)'
  };

  const LONGEVITY_STEPS = ['<2h', '2–4h', '4–6h', '6–8h', '8h+'];
  const PROJECTION_STEPS = ['Skin Scent', 'Moderate', 'Strong', 'Beast Mode'];

  // Curated local photo framing: omit watermarked retailer banner (rasasi-hawas-for-him)
  // so it renders cleanly as a typographic specimen card; frame editorial lifestyle shot as cover.
  const EXCLUDED_WATERMARK_SLUGS = new Set(['rasasi-hawas-for-him']);
  const COVER_PHOTO_SLUGS = new Set(['scent-therapy-woody-sage']);
  const WIDE_PAD_SLUGS = new Set(['lattafa-khamrah', 'wren-atelier-smoky-gourmand', 'creed-aventus']);
  const SOFT_BG_SLUGS = new Set(['wren-atelier-smoky-gourmand', 'afnan-supremacy-not-only-intense', 'creed-aventus', 'sol-de-janeiro-cheirosa-62']);

  // Editorial display order on Discover so real bottle photography and typographic
  // specimen cards interleave cleanly across 2-col mobile and 4-col desktop rows.
  const DISCOVER_ORDER = [
    'wren-atelier-smoky-gourmand',
    'symmetry-lab-ecstatic-rouge',
    'simoy-ng-haraya-ulan',
    'lattafa-khamrah',
    'scent-therapy-woody-sage',
    'parfums-astraux-yosi-break',
    'mfk-baccarat-rouge-540-extrait',
    'armaf-club-de-nuit-intense-man-edt',
    'creed-aventus',
    'father-and-son-debonair',
    'french-avenue-liquid-brun',
    'jo-malone-wood-sage-sea-salt',
    'parfums-de-marly-althair',
    'labondance-creme-de-coco',
    'afnan-supremacy-not-only-intense',
    'versace-dylan-blue-pour-homme',
    'sol-de-janeiro-cheirosa-62',
    'chanel-bleu-de-chanel-edp',
    'rasasi-hawas-for-him',
    'al-rehab-choco-musk-oil'
  ];

  const state = {
    seed: null,
    manifest: {},
    view: 'discover', // 'discover' | 'detail' | 'shelf' | 'recs' | 'copilot'
    selectedSlug: null,
    activeCollectorHandle: '@jelo.fragcom',
    shelfTab: 'Owned',
    shelfViewMode: 'wall', // 'wall' (A) | 'tray' (B) | 'spotlight' (C)
    shelfSpotlight: 'All',
    shelfSelectedSlug: null,
    wearingByCollector: {
      '@mikoscent': 'chanel-bleu-de-chanel-edp',
      '@claire.sniffs': 'jo-malone-wood-sage-sea-salt',
      '@jelo.fragcom': 'wren-atelier-smoky-gourmand'
    },
    justSpritzedSlug: null,
    viewingAsOwner: true,
    filters: {
      query: '',
      wearContext: 'All',
      origin: 'All',
      priceTier: 'All',
      dupesOnly: false
    },
    detailReviewOwnedOnly: false,
    detailReviewWear: null,
    sheetSlug: null,
    sheetStatus: 'Owned',
    sheetFormat: 'Full Bottle',
    toastTimer: null
  };

  const els = {
    main: document.getElementById('app-main'),
    appFrame: document.getElementById('app-frame'),
    headerHandle: document.getElementById('header-handle'),
    headerCount: document.getElementById('header-shelf-count'),
    shelfSheet: document.getElementById('shelf-sheet'),
    sheetHouse: document.getElementById('shelf-sheet-house'),
    sheetTitle: document.getElementById('shelf-sheet-title'),
    sheetNote: document.getElementById('sheet-private-note'),
    sheetRemove: document.getElementById('sheet-remove-btn'),
    sheetSave: document.getElementById('sheet-save-btn'),
    ogModal: document.getElementById('og-modal'),
    ogStage: document.getElementById('og-stage'),
    ogUrlText: document.getElementById('og-url-text'),
    ogCopyBtn: document.getElementById('og-copy-btn'),
    spotlightModal: document.getElementById('spotlight-modal'),
    spotlightContent: document.getElementById('spotlight-content'),
    toast: document.getElementById('toast'),
    toggleFrameBtn: document.getElementById('toggle-frame-btn')
  };

  const escapeHtml = (str) => String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2200);
  }

  function getHouse(houseSlug) {
    return state.seed.houses.find((h) => h.slug === houseSlug);
  }

  function getFragrance(slug) {
    return state.seed.fragrances.find((f) => f.slug === slug);
  }

  function getCollector(handle = state.activeCollectorHandle) {
    return state.seed.sampleCollectors.find((c) => c.handle === handle) || state.seed.sampleCollectors[0];
  }

  function getLocalPhoto(slug) {
    if (EXCLUDED_WATERMARK_SLUGS.has(slug)) return null;
    return state.manifest[slug] || null;
  }

  function getPhotoKind(slug, src) {
    if (!src) return 'typographic';
    if (COVER_PHOTO_SLUGS.has(slug)) return 'cover';
    if (src.endsWith('.png')) return 'png';
    return 'cutout';
  }

  function getReviewsFor(slug) {
    return state.seed.sampleReviews.filter((r) => r.fragranceSlug === slug);
  }

  function getAverageRating(slug) {
    const revs = getReviewsFor(slug);
    if (!revs.length) return null;
    const avg = revs.reduce((sum, r) => sum + r.rating, 0) / revs.length;
    return { avg: avg.toFixed(1), count: revs.length };
  }

  function getInspiredLinksFor(slug) {
    const asClone = state.seed.inspiredByLinks.filter((l) => l.inspiredFragranceSlug === slug);
    const asOriginal = state.seed.inspiredByLinks.filter((l) => l.originalFragranceSlug === slug);
    return { asClone, asOriginal };
  }

  function getSimilaritiesFor(slug) {
    return state.seed.similarityVotes
      .filter((s) => s.fragranceSlugA === slug || s.fragranceSlugB === slug)
      .map((s) => ({
        ...s,
        otherSlug: s.fragranceSlugA === slug ? s.fragranceSlugB : s.fragranceSlugA
      }));
  }

  function getShelfEntry(slug, handle = state.activeCollectorHandle) {
    const collector = getCollector(handle);
    return collector.shelfEntries.find((e) => e.fragranceSlug === slug) || null;
  }

  function getWearSummary(slug) {
    const revs = getReviewsFor(slug);
    const contexts = state.seed.meta.canonicalWearContexts;
    const counts = Object.fromEntries(contexts.map((c) => [c, 0]));
    revs.forEach((r) => {
      (r.wearContexts || []).forEach((c) => {
        if (counts[c] !== undefined) counts[c] += 1;
      });
    });
    return contexts.map((ctx) => ({
      context: ctx,
      count: counts[ctx],
      pct: revs.length ? Math.round((counts[ctx] / revs.length) * 100) : 0
    }));
  }

  function getAccordColor(accord) {
    return ACCORD_COLORS[accord] || '#7A756D';
  }

  function renderAccordStrip(accords) {
    const top = (accords || []).slice(0, 3);
    const weights = [5, 3, 2];
    return `<div class="accord-strip" aria-hidden="true">${top.map((a, i) =>
      `<span style="flex:${weights[i] || 2};background:${getAccordColor(a)}"></span>`
    ).join('')}</div>`;
  }

  function renderSpecimenVisual(frag, { showOrigin = true, compactTypo = false } = {}) {
    const house = getHouse(frag.houseSlug);
    const src = getLocalPhoto(frag.slug);
    const kind = getPhotoKind(frag.slug, src);

    if (kind === 'typographic') {
      const flatNotes = [
        ...(frag.notes.top || []),
        ...(frag.notes.heart || []),
        ...(frag.notes.base || [])
      ].slice(0, 3).join(' · ');

      return `
        <div class="specimen-plinth is-typographic">
          <div class="typo-frame">
            <div class="typo-house">${escapeHtml(house?.name || '')}</div>
            <div class="typo-center">
              <div class="typo-name">${escapeHtml(frag.name)}</div>
              ${compactTypo ? '' : `<div class="typo-notes">${escapeHtml(flatNotes)}</div>`}
            </div>
            ${renderAccordStrip(frag.accords)}
          </div>
        </div>`;
    }

    const extraClasses = [
      WIDE_PAD_SLUGS.has(frag.slug) ? 'is-wide-pad' : '',
      SOFT_BG_SLUGS.has(frag.slug) ? 'is-soft-bg' : ''
    ].filter(Boolean).join(' ');

    const imgClass = kind === 'cover'
      ? 'specimen-photo is-cover'
      : kind === 'png'
        ? 'specimen-photo is-png'
        : `specimen-photo ${extraClasses}`.trim();

    return `
      <div class="specimen-plinth ${kind === 'cover' ? 'is-cover' : ''}">
        ${showOrigin ? `<span class="origin-tag">${escapeHtml(frag.originTier)}</span>` : ''}
        <img class="${imgClass}" src="${escapeHtml(src)}" alt="${escapeHtml(house?.name || '')} ${escapeHtml(frag.name)} bottle">
      </div>`;
  }

  function matchesFilters(frag) {
    const house = getHouse(frag.houseSlug);
    const q = state.filters.query.trim().toLowerCase();
    const links = getInspiredLinksFor(frag.slug);

    if (q) {
      const targetNames = links.asClone
        .map((l) => getFragrance(l.originalFragranceSlug)?.name || '')
        .join(' ');
      const haystack = [
        frag.name,
        house?.name,
        frag.originTier,
        frag.concentration,
        ...(frag.accords || []),
        ...(frag.notes.top || []),
        ...(frag.notes.heart || []),
        ...(frag.notes.base || []),
        targetNames
      ].join(' ').toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    if (state.filters.origin !== 'All') {
      if (state.filters.origin === 'Global') {
        if (!['Global Niche', 'Global Designer', 'Mass-Market'].includes(frag.originTier)) return false;
      } else if (frag.originTier !== state.filters.origin) {
        return false;
      }
    }

    if (state.filters.priceTier !== 'All' && frag.priceTier !== state.filters.priceTier) {
      return false;
    }

    if (state.filters.dupesOnly && links.asClone.length === 0 && links.asOriginal.length === 0) {
      return false;
    }

    if (state.filters.wearContext !== 'All') {
      const revs = getReviewsFor(frag.slug);
      const hasContext = revs.some((r) => (r.wearContexts || []).includes(state.filters.wearContext));
      if (!hasContext) return false;
    }

    return true;
  }

  function renderDiscover() {
    const orderIndex = (slug) => {
      const idx = DISCOVER_ORDER.indexOf(slug);
      return idx === -1 ? 999 : idx;
    };
    const filtered = state.seed.fragrances
      .filter(matchesFilters)
      .sort((a, b) => orderIndex(a.slug) - orderIndex(b.slug));
    const contexts = ['All', ...state.seed.meta.canonicalWearContexts];

    const gridHtml = filtered.length
      ? filtered.map((frag) => {
          const house = getHouse(frag.houseSlug);
          const rating = getAverageRating(frag.slug);
          const entry = getShelfEntry(frag.slug);
          const { asClone, asOriginal } = getInspiredLinksFor(frag.slug);
          let dupeBadge = '';
          if (asClone.length) {
            const target = getFragrance(asClone[0].originalFragranceSlug);
            const score = asClone[0].communityRatings?.closenessScore;
            dupeBadge = `<div class="frag-dupe-line">→ ${escapeHtml(target?.name || '')}${score ? ` · ${score}% sample` : ''}</div>`;
          } else if (asOriginal.length) {
            dupeBadge = `<div class="frag-dupe-line">${asOriginal.length} inspired-by ${asOriginal.length === 1 ? 'alternative' : 'alternatives'}</div>`;
          }

          return `
            <article class="frag-cell">
              <button type="button" class="quick-shelf-btn ${entry ? 'is-saved' : ''}" data-open-sheet="${escapeHtml(frag.slug)}" aria-label="${entry ? `Edit ${frag.name} on Shelf` : `Add ${frag.name} to Shelf`}" title="${entry ? `${entry.status} · ${entry.bottleFormat}` : 'Add to Shelf'}">
                ${entry
                  ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
                  : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'}
              </button>
              <button type="button" class="frag-link" data-open-detail="${escapeHtml(frag.slug)}">
                ${renderSpecimenVisual(frag)}
                <div class="frag-meta">
                  <div class="frag-house">${escapeHtml(house?.name || '')}</div>
                  <div class="frag-name">${escapeHtml(frag.name)}</div>
                  ${dupeBadge}
                  <div class="frag-specs">
                    <span>${escapeHtml(frag.concentration)} · ${escapeHtml(frag.priceTier)}</span>
                    ${rating
                      ? `<span class="frag-rating"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8l2.5 5.1 5.6.8-4 3.9.9 5.6L10 14.6 5 17.2l.9-5.6-4-3.9 5.6-.8z"/></svg>${rating.avg}</span>`
                      : '<span style="color:var(--ink-3)">New</span>'}
                  </div>
                </div>
              </button>
            </article>`;
        }).join('')
      : `<div style="padding:36px 20px;grid-column:1/-1;color:var(--ink-2)">No cataloged Fragrances match those filters yet. Try clearing a Wear Context or Origin filter.</div>`;

    els.main.innerHTML = `
      <section class="discover-controls" aria-label="Search and filter catalog">
        <div class="search-wrap">
          <svg class="search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>
          <input type="search" id="discover-search" class="search-input" placeholder="Search House, Fragrance, note, or dupe target…" value="${escapeHtml(state.filters.query)}" autocomplete="off">
          ${state.filters.query ? '<button type="button" class="search-clear" id="search-clear-btn" aria-label="Clear search"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' : ''}
        </div>
        <div class="chip-scroll" role="group" aria-label="Tropical Wear Context filter">
          ${contexts.map((c) => `
            <button type="button" class="filter-chip" data-wear-filter="${escapeHtml(c)}" aria-pressed="${state.filters.wearContext === c}">${escapeHtml(c)}</button>
          `).join('')}
        </div>
        <div class="sub-facets">
          <div class="facet-group">
            <select id="origin-select" class="facet-select" aria-label="House origin tier">
              <option value="All" ${state.filters.origin === 'All' ? 'selected' : ''}>All Houses</option>
              <option value="Filipino Artisan" ${state.filters.origin === 'Filipino Artisan' ? 'selected' : ''}>Filipino Artisan</option>
              <option value="Filipino Inspired-By" ${state.filters.origin === 'Filipino Inspired-By' ? 'selected' : ''}>Filipino Inspired-By</option>
              <option value="Middle Eastern" ${state.filters.origin === 'Middle Eastern' ? 'selected' : ''}>Middle Eastern</option>
              <option value="Global" ${state.filters.origin === 'Global' ? 'selected' : ''}>Global Designer &amp; Niche</option>
            </select>
            <select id="price-select" class="facet-select" aria-label="PHP Price Tier">
              <option value="All" ${state.filters.priceTier === 'All' ? 'selected' : ''}>All Tiers</option>
              <option value="₱" ${state.filters.priceTier === '₱' ? 'selected' : ''}>₱ (&lt; ₱1k)</option>
              <option value="₱₱" ${state.filters.priceTier === '₱₱' ? 'selected' : ''}>₱₱ (₱1k–₱3k)</option>
              <option value="₱₱₱" ${state.filters.priceTier === '₱₱₱' ? 'selected' : ''}>₱₱₱ (₱3k–₱8k)</option>
              <option value="₱₱₱₱" ${state.filters.priceTier === '₱₱₱₱' ? 'selected' : ''}>₱₱₱₱ (₱8k+)</option>
            </select>
            <button type="button" class="facet-toggle" id="dupes-toggle" aria-pressed="${state.filters.dupesOnly}">Has / Is Dupe</button>
          </div>
          <span class="results-meta">${filtered.length} of ${state.seed.fragrances.length} Fragrances</span>
        </div>
      </section>

      <section class="catalog-grid" aria-label="Fragrance catalog">${gridHtml}</section>

      <section class="shelf-nudge" aria-label="Shelf preview">
        <div>
          <h2>Build a shareable Philippine Shelf</h2>
          <p>Log Full Bottles, Decants, and Samples, then share a clean /@handle card on r/fragheadph.</p>
        </div>
        <button type="button" class="btn-primary" data-nav="shelf">Inspect @mikoscent Shelf</button>
      </section>
    `;

    const searchInput = document.getElementById('discover-search');
    searchInput.addEventListener('input', (e) => {
      state.filters.query = e.target.value;
      const pos = e.target.selectionStart;
      renderDiscover();
      const nextInput = document.getElementById('discover-search');
      nextInput.focus();
      nextInput.setSelectionRange(pos, pos);
    });

    document.getElementById('search-clear-btn')?.addEventListener('click', () => {
      state.filters.query = '';
      renderDiscover();
    });

    els.main.querySelectorAll('[data-wear-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.wearContext = btn.dataset.wearFilter;
        renderDiscover();
      });
    });

    document.getElementById('origin-select').addEventListener('change', (e) => {
      state.filters.origin = e.target.value;
      renderDiscover();
    });

    document.getElementById('price-select').addEventListener('change', (e) => {
      state.filters.priceTier = e.target.value;
      renderDiscover();
    });

    document.getElementById('dupes-toggle').addEventListener('click', () => {
      state.filters.dupesOnly = !state.filters.dupesOnly;
      renderDiscover();
    });
  }

  function renderDetail() {
    const frag = getFragrance(state.selectedSlug) || state.seed.fragrances[0];
    const house = getHouse(frag.houseSlug);
    const entry = getShelfEntry(frag.slug);
    const rating = getAverageRating(frag.slug);
    const wearSummary = getWearSummary(frag.slug);
    const allReviews = getReviewsFor(frag.slug);
    const { asClone, asOriginal } = getInspiredLinksFor(frag.slug);
    const similarities = getSimilaritiesFor(frag.slug);
    const priceBand = state.seed.meta.priceTierBands[frag.priceTier] || '';

    const visibleReviews = allReviews.filter((r) => {
      if (state.detailReviewOwnedOnly && !['Owned Full Bottle', 'Owned Decant', 'Tried'].includes(r.ownershipBadge)) {
        return false;
      }
      if (state.detailReviewWear && !(r.wearContexts || []).includes(state.detailReviewWear)) {
        return false;
      }
      return true;
    });

    // Derive consensus longevity & projection from reviews
    const topLongevity = allReviews[0]?.longevity || null;
    const topProjection = allReviews[0]?.projection || null;
    const longIdx = topLongevity ? LONGEVITY_STEPS.indexOf(topLongevity) + 1 : 0;
    const projIdx = topProjection ? PROJECTION_STEPS.indexOf(topProjection) + 1 : 0;

    const src = getLocalPhoto(frag.slug);
    const kind = getPhotoKind(frag.slug, src);
    const detailPlinthHtml = kind === 'typographic'
      ? `<div class="detail-plinth is-typographic">
           <div class="typo-frame">
             <div class="typo-house">${escapeHtml(house?.name || '')}</div>
             <div class="typo-center">
               <div class="typo-name">${escapeHtml(frag.name)}</div>
               <div class="typo-notes">${escapeHtml([...(frag.notes.top || []), ...(frag.notes.heart || [])].slice(0, 4).join(' · '))}</div>
             </div>
             ${renderAccordStrip(frag.accords)}
           </div>
         </div>`
      : `<div class="detail-plinth ${kind === 'cover' ? 'is-cover' : ''}">
           <img class="${kind === 'cover' ? 'specimen-photo is-cover' : kind === 'png' ? 'specimen-photo is-png' : 'specimen-photo'}" src="${escapeHtml(src)}" alt="${escapeHtml(house?.name || '')} ${escapeHtml(frag.name)}">
         </div>`;

    const renderIblItem = (link, direction) => {
      const otherSlug = direction === 'clone' ? link.originalFragranceSlug : link.inspiredFragranceSlug;
      const other = getFragrance(otherSlug);
      const otherHouse = getHouse(other.houseSlug);
      const otherSrc = getLocalPhoto(other.slug);
      const otherKind = getPhotoKind(other.slug, otherSrc);
      const cr = link.communityRatings;

      return `
        <button type="button" class="ibl-card" data-open-detail="${escapeHtml(other.slug)}">
          <div class="ibl-thumb">
            ${otherKind === 'typographic'
              ? `<span class="ibl-thumb-typo">${escapeHtml(other.name)}</span>`
              : `<img class="${otherKind === 'cover' ? 'is-cover' : ''}" src="${escapeHtml(otherSrc)}" alt="${escapeHtml(other.name)}">`}
          </div>
          <div class="ibl-body">
            <span class="ibl-rel">${direction === 'clone' ? 'Inspired by original' : `${escapeHtml(other.originTier)} alternative`}</span>
            <span class="ibl-name">${escapeHtml(otherHouse?.name || '')} — ${escapeHtml(other.name)}</span>
            <div class="ibl-metrics">
              <span>${escapeHtml(other.concentration)} · ${escapeHtml(other.priceTier)}</span>
              ${cr ? `<span><strong>${cr.closenessScore}%</strong> close (${cr.voteCount} sample votes)</span>` : ''}
              ${cr ? `<span class="perf-pill">${escapeHtml(cr.performanceVsOriginal)}</span>` : ''}
            </div>
            ${cr?.summaryNote ? `<span class="ibl-note">${escapeHtml(cr.summaryNote)}</span>` : ''}
          </div>
        </button>`;
    };

    els.main.innerHTML = `
      <div class="detail-topbar">
        <button type="button" class="back-btn" data-nav="discover">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>
          <span>Back to Discover</span>
        </button>
        <span class="results-meta">/fragrances/${escapeHtml(frag.slug)}</span>
      </div>

      <div class="detail-layout">
        <div class="detail-visual-col">${detailPlinthHtml}</div>

        <div class="detail-info-col">
          <header class="detail-header">
            <div class="detail-house-row">
              <span>${escapeHtml(house?.name || '')}</span>
              <span class="origin-pill">${escapeHtml(frag.originTier)}</span>
              ${frag.launchYear ? `<span>${frag.launchYear}</span>` : ''}
            </div>
            <h1 class="detail-title">${escapeHtml(frag.name)}</h1>

            <div class="spec-ledger">
              <div class="spec-cell">
                <span class="spec-label">Concentration</span>
                <span class="spec-val">${escapeHtml(frag.concentration)}</span>
              </div>
              <div class="spec-cell">
                <span class="spec-label">Price Tier (${escapeHtml(priceBand)})</span>
                <span class="spec-val">${escapeHtml(frag.priceTier)}</span>
              </div>
              <div class="spec-cell">
                <span class="spec-label">Sample Rating</span>
                <span class="spec-val">${rating ? `${rating.avg} / 5 (${rating.count})` : 'Unrated'}</span>
              </div>
            </div>

            <div class="detail-actions">
              <button type="button" class="btn-primary" data-open-sheet="${escapeHtml(frag.slug)}">
                ${entry ? `On Shelf · ${escapeHtml(entry.status)} (${escapeHtml(entry.bottleFormat)})` : 'Add to Shelf'}
              </button>
              <button type="button" class="btn-secondary" data-nav="shelf">View Shelf</button>
            </div>

            ${frag.needsSpotCheck ? `
              <div class="spotcheck-note">
                <strong>Primary-source spot check flagged:</strong> ${escapeHtml(frag.spotCheckNote)}
              </div>` : ''}
          </header>

          <section class="detail-section" aria-label="Olfactory profile">
            <div class="section-head">
              <h2 class="section-title">Olfactory Profile</h2>
              <span class="section-sub">Verified from primary sources</span>
            </div>
            <div class="accords-list">
              ${(frag.accords || []).map((acc, i) => `
                <div class="accord-row">
                  <span class="accord-label">${escapeHtml(acc)}</span>
                  <div class="accord-track"><div class="accord-fill" style="width:${Math.max(36, 94 - i * 14)}%;background:${getAccordColor(acc)}"></div></div>
                </div>
              `).join('')}
            </div>
            <div class="notes-grid">
              <div>
                <span class="note-tier-label">Top</span>
                <span class="note-tier-list">${escapeHtml((frag.notes.top || []).join(', ') || 'Linear / unlisted')}</span>
              </div>
              <div>
                <span class="note-tier-label">Heart</span>
                <span class="note-tier-list">${escapeHtml((frag.notes.heart || []).join(', ') || 'Linear / unlisted')}</span>
              </div>
              <div>
                <span class="note-tier-label">Base</span>
                <span class="note-tier-list">${escapeHtml((frag.notes.base || []).join(', ') || 'Linear / unlisted')}</span>
              </div>
            </div>
            <p class="prose">${escapeHtml(frag.description)}</p>
            ${frag.whereToSniff ? `<div class="sniff-box"><strong>Where to Sniff:</strong> ${escapeHtml(frag.whereToSniff)}</div>` : ''}
          </section>

          <section class="detail-section" aria-label="Tropical Wear Context and performance">
            <div class="section-head">
              <h2 class="section-title">Tropical Wear Context</h2>
              <span class="section-sub">${allReviews.length ? `Tap a bar to filter ${allReviews.length} sample ${allReviews.length === 1 ? 'Review' : 'Reviews'}` : 'Needs tropical wear reports'}</span>
            </div>

            ${allReviews.length ? `
              <div class="wear-list">
                ${wearSummary.map((w) => `
                  <button type="button" class="wear-bar-btn" data-detail-wear="${escapeHtml(w.context)}" aria-pressed="${state.detailReviewWear === w.context}">
                    <span class="wear-name">${escapeHtml(w.context)}</span>
                    <div class="wear-track"><div class="wear-fill" style="width:${w.pct}%;background:${WEAR_COLORS[w.context]}"></div></div>
                    <span class="wear-pct">${w.pct}%</span>
                  </button>
                `).join('')}
              </div>
              <div class="perf-strips">
                <div class="perf-box">
                  <span class="perf-box-label">Longevity (PH climate)</span>
                  <span class="perf-box-val">${escapeHtml(topLongevity || '—')}</span>
                  <div class="perf-segments">${LONGEVITY_STEPS.map((_, i) => `<span class="${i < longIdx ? 'on' : ''}"></span>`).join('')}</div>
                </div>
                <div class="perf-box">
                  <span class="perf-box-label">Projection</span>
                  <span class="perf-box-val">${escapeHtml(topProjection || '—')}</span>
                  <div class="perf-segments four">${PROJECTION_STEPS.map((_, i) => `<span class="${i < projIdx ? 'on' : ''}"></span>`).join('')}</div>
                </div>
              </div>
            ` : `<div class="empty-telemetry">No tropical Wear Context logs yet for this entry — add it to your Shelf after wear-testing in Manila heat or office AC.</div>`}
          </section>

          ${(asClone.length || asOriginal.length) ? `
            <section class="detail-section" aria-label="Inspired-By Links">
              <div class="section-head">
                <h2 class="section-title">${asClone.length ? 'Inspired-By Link' : 'Notable Inspired-By Alternatives'}</h2>
                <span class="section-sub">Explicit clone relationship · non-ecommerce</span>
              </div>
              <div class="ibl-list">
                ${asClone.map((l) => renderIblItem(l, 'clone')).join('')}
                ${asOriginal.map((l) => renderIblItem(l, 'original')).join('')}
              </div>
            </section>` : ''}

          ${similarities.length ? `
            <section class="detail-section" aria-label="Similarity Votes">
              <div class="section-head">
                <h2 class="section-title">Similarity Votes</h2>
                <span class="section-sub">Smells in the same lane (non-clone)</span>
              </div>
              <div class="sim-row">
                ${similarities.map((s) => {
                  const other = getFragrance(s.otherSlug);
                  const otherHouse = getHouse(other.houseSlug);
                  return `
                    <button type="button" class="sim-item" data-open-detail="${escapeHtml(other.slug)}">
                      <div class="sim-head">
                        <span>${escapeHtml(otherHouse?.name || '')} — ${escapeHtml(other.name)}</span>
                        <span class="sim-votes">${s.upvoteCount} sample votes · ${escapeHtml(other.priceTier)}</span>
                      </div>
                      <span class="sim-why">${escapeHtml(s.rationale)}</span>
                    </button>`;
                }).join('')}
              </div>
            </section>` : ''}

          <section class="detail-section" aria-label="Community Reviews">
            <div class="section-head">
              <h2 class="section-title">Reviews (${visibleReviews.length})</h2>
              <span class="section-sub">Prototype sample data</span>
            </div>
            <div class="review-controls">
              <button type="button" class="facet-toggle" id="owned-only-toggle" aria-pressed="${state.detailReviewOwnedOnly}">Owned / Tried only</button>
              ${state.detailReviewWear ? `<button type="button" class="facet-toggle" id="clear-wear-rev" aria-pressed="true">${escapeHtml(state.detailReviewWear)} ×</button>` : ''}
            </div>
            <div class="review-list">
              ${visibleReviews.length ? visibleReviews.map((r) => `
                <article class="review-card">
                  <div class="review-head">
                    <div class="review-author-group">
                      <button type="button" class="review-handle" data-open-collector="${escapeHtml(r.collectorHandle)}">${escapeHtml(r.collectorHandle)}</button>
                      <span class="ownership-badge">${escapeHtml(r.ownershipBadge)}</span>
                    </div>
                    <span class="review-score">${r.rating} / 5</span>
                  </div>
                  <div class="review-tags">
                    ${(r.wearContexts || []).map((wc) => `<span class="mini-tag">${escapeHtml(wc)}</span>`).join('')}
                    <span class="mini-tag">${escapeHtml(r.longevity)}</span>
                    <span class="mini-tag">${escapeHtml(r.projection)}</span>
                  </div>
                  <p class="review-text">${escapeHtml(r.commentary)}</p>
                </article>
              `).join('') : '<div class="empty-telemetry">No sample Reviews match this filter yet.</div>'}
            </div>
          </section>
        </div>
      </div>
    `;

    els.main.querySelectorAll('[data-detail-wear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ctx = btn.dataset.detailWear;
        state.detailReviewWear = state.detailReviewWear === ctx ? null : ctx;
        renderDetail();
      });
    });

    document.getElementById('owned-only-toggle')?.addEventListener('click', () => {
      state.detailReviewOwnedOnly = !state.detailReviewOwnedOnly;
      renderDetail();
    });

    document.getElementById('clear-wear-rev')?.addEventListener('click', () => {
      state.detailReviewWear = null;
      renderDetail();
    });
  }

  function computeShelfBreakdown(collector) {
    const owned = collector.shelfEntries.filter((e) => e.status === 'Owned');
    const accordCounts = {};
    const formatCounts = { 'Full Bottle': 0, Decant: 0, Sample: 0 };
    const wearCovered = new Set();

    owned.forEach((e) => {
      if (formatCounts[e.bottleFormat] !== undefined) formatCounts[e.bottleFormat] += 1;
      const frag = getFragrance(e.fragranceSlug);
      if (!frag) return;
      (frag.accords || []).slice(0, 3).forEach((acc) => {
        accordCounts[acc] = (accordCounts[acc] || 0) + 1;
      });
      getReviewsFor(frag.slug).forEach((r) => {
        (r.wearContexts || []).forEach((wc) => wearCovered.add(wc));
      });
    });

    const topAccords = Object.entries(accordCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    const wearGaps = state.seed.meta.canonicalWearContexts.filter((wc) => !wearCovered.has(wc));
    return { owned, topAccords, formatCounts, wearGaps };
  }

  function getWearContextsForFragrance(slug) {
    const revs = getReviewsFor(slug);
    return [...new Set(revs.flatMap((r) => r.wearContexts || []))];
  }

  function getShelfMood(spotlight) {
    if (spotlight === 'Commute / Heat') return 'heat';
    if (spotlight === 'Aircon / Office') return 'office';
    if (spotlight === 'Night Out / Date') return 'night';
    if (spotlight === 'Rainy / Cool') return 'rain';
    return 'day';
  }

  function getPairedShelfSlugs(slug, entries) {
    if (!slug || slug.startsWith('__')) return [];
    const { asClone, asOriginal } = getInspiredLinksFor(slug);
    const linked = new Set([
      ...asClone.map((l) => l.originalFragranceSlug),
      ...asOriginal.map((l) => l.inspiredFragranceSlug)
    ]);
    return entries.filter((e) => linked.has(e.fragranceSlug)).map((e) => e.fragranceSlug);
  }

  function moveShelfEntry(slug, delta) {
    const collector = getCollector();
    const sameBucket = collector.shelfEntries.filter((e) => e.status === state.shelfTab);
    const idx = sameBucket.findIndex((e) => e.fragranceSlug === slug);
    const swapIdx = idx + delta;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sameBucket.length) return;
    const itemA = sameBucket[idx];
    const itemB = sameBucket[swapIdx];
    const posA = collector.shelfEntries.indexOf(itemA);
    const posB = collector.shelfEntries.indexOf(itemB);
    collector.shelfEntries[posA] = itemB;
    collector.shelfEntries[posB] = itemA;
    renderShelf();
  }

  function renderWallArtifact(frag, item, { isPending = false, forceBottle = false, goldCap = false } = {}) {
    const house = isPending ? { name: 'Elnaris MNL' } : getHouse(frag.houseSlug);
    const aura = getAccordColor((frag.accords || [])[0]);

    if (!forceBottle && !isPending && item.bottleFormat === 'Decant') {
      return `
        <div class="atomizer-vial" style="--unit-aura:${aura}">
          <div class="atomizer-cap ${goldCap ? 'is-gold' : ''}"></div>
          <div class="atomizer-glass">
            <div class="atomizer-juice"></div>
            <div class="atomizer-lbl">${escapeHtml(house?.name || '')}<br>${escapeHtml(frag.name.split(' ')[0])}</div>
            <span class="atomizer-ml">10ml</span>
          </div>
        </div>`;
    }

    if (!forceBottle && !isPending && item.bottleFormat === 'Sample') {
      return `
        <div class="folded-sample">
          <span>${escapeHtml(house?.name || '')}</span>
          <strong>${escapeHtml(frag.name)}</strong>
          <em>2ml</em>
        </div>`;
    }

    const src = isPending ? null : getLocalPhoto(frag.slug);
    const kind = getPhotoKind(frag.slug, src);

    if (kind === 'typographic') {
      return `
        <div class="archival-box ${isPending ? 'is-pending' : ''}">
          <div class="archival-box-house">${escapeHtml(house?.name || '')}</div>
          <div class="archival-box-title">${escapeHtml(frag.name)}</div>
          <div class="archival-box-foot">${isPending ? 'Pending' : escapeHtml(frag.concentration)}</div>
        </div>`;
    }

    const extra = [
      SOFT_BG_SLUGS.has(frag.slug) ? 'is-soft-bg' : '',
      WIDE_PAD_SLUGS.has(frag.slug) ? 'is-wide-pad' : ''
    ].filter(Boolean).join(' ');

    const imgCls = kind === 'cover'
      ? 'wall-bottle-img is-cover-framed'
      : kind === 'png'
        ? 'wall-bottle-img is-png'
        : `wall-bottle-img ${extra}`.trim();

    return `<img class="${imgCls}" src="${escapeHtml(src)}" alt="${escapeHtml(house?.name || '')} ${escapeHtml(frag.name)}">`;
  }

  function renderShelf() {
    const collector = getCollector();
    const { owned, topAccords } = computeShelfBreakdown(collector);
    const counts = {
      Owned: collector.shelfEntries.filter((e) => e.status === 'Owned').length,
      Wishlist: collector.shelfEntries.filter((e) => e.status === 'Wishlist').length,
      Tried: collector.shelfEntries.filter((e) => e.status === 'Tried').length
    };

    const tabEntries = collector.shelfEntries.filter((e) => e.status === state.shelfTab);
    const wearingSlug = state.wearingByCollector[collector.handle] || null;
    const wearingFrag = wearingSlug ? getFragrance(wearingSlug) : null;
    const wearingHouse = wearingFrag ? getHouse(wearingFrag.houseSlug) : null;
    const wearingAura = wearingFrag ? getAccordColor((wearingFrag.accords || [])[0]) : '#C9964B';
    const roomMood = getShelfMood(state.shelfSpotlight);

    if (!state.shelfSelectedSlug || !tabEntries.some((e) => e.fragranceSlug === state.shelfSelectedSlug)) {
      state.shelfSelectedSlug = tabEntries[0]?.fragranceSlug || null;
    }

    const spotlightMatches = state.shelfSpotlight === 'All'
      ? tabEntries.length
      : tabEntries.filter((e) => getWearContextsForFragrance(e.fragranceSlug).includes(state.shelfSpotlight)).length;

    let bodyHtml = '';

    if (state.shelfViewMode === 'wall') {
      // ================================================================
      // CONCEPT A — MULTI-TIERED FLOATING VANITY WALL (Faithful to Comp A)
      // ================================================================
      const fullBottles = tabEntries.filter((e) => e.bottleFormat === 'Full Bottle');
      const decantsSamples = tabEntries.filter((e) => e.bottleFormat !== 'Full Bottle');

      // Tier 1: Daily Rotation (top 3 full bottles)
      // Tier 2: Full Bottles (remaining full bottles, or all if <= 3)
      // Tier 3: Decants & Samples (plus a subtle example 2ml sample if none on Owned)
      const tiers = [];
      if (fullBottles.length > 3) {
        tiers.push({ title: 'Daily Rotation', items: fullBottles.slice(0, 3), slim: false });
        tiers.push({ title: 'Full Bottles', items: fullBottles.slice(3), slim: false });
      } else if (fullBottles.length) {
        tiers.push({ title: 'Daily Rotation', items: fullBottles, slim: false });
      }

      const trayItems = [...decantsSamples];
      if (state.shelfTab === 'Owned' && trayItems.length === 0) {
        // Show collector's Wishlist decant/sample + example 2ml sample card so Tier 3 stays alive
        const wishDecants = collector.shelfEntries.filter((e) => e.status !== 'Owned' && e.bottleFormat !== 'Full Bottle').slice(0, 2);
        wishDecants.forEach((w) => trayItems.push({ ...w, isPreviewDecant: true }));
      }
      if (trayItems.length) {
        tiers.push({ title: 'Decants & Samples', items: trayItems, slim: true });
      }

      const renderTier = (tier) => {
        const units = tier.items.map((item, idx) => {
          const frag = getFragrance(item.fragranceSlug);
          const wcs = getWearContextsForFragrance(frag.slug);
          const spotOn = state.shelfSpotlight !== 'All';
          const match = !spotOn || wcs.includes(state.shelfSpotlight);
          const fmtCls = item.bottleFormat === 'Decant' ? 'is-decant' : item.bottleFormat === 'Sample' ? 'is-sample' : '';

          return `
            <button type="button" class="wall-unit ${fmtCls} ${spotOn && !match ? 'is-dimmed' : ''}" data-jump-spotlight="${escapeHtml(frag.slug)}" title="Spotlight ${escapeHtml(frag.name)}">
              ${renderWallArtifact(frag, item, { goldCap: idx % 2 === 1 })}
            </button>`;
        }).join('');

        const captions = tier.items.map((item) => {
          const frag = getFragrance(item.fragranceSlug);
          const house = getHouse(frag.houseSlug);
          const wcs = getWearContextsForFragrance(frag.slug);
          const spotOn = state.shelfSpotlight !== 'All';
          const match = !spotOn || wcs.includes(state.shelfSpotlight);
          const lbl = item.bottleFormat === 'Decant'
            ? `${frag.name} 10ml`
            : item.bottleFormat === 'Sample'
              ? `${frag.name} 2ml`
              : `${house?.name || ''} · ${frag.name}`;
          return `<div class="slab-caption ${spotOn && !match ? 'is-dimmed' : ''}">${escapeHtml(lbl)}</div>`;
        }).join('');

        return `
          <div class="wall-tier">
            <h2 class="wall-tier-label">${escapeHtml(tier.title)}</h2>
            <div class="wall-scroll">
              <div class="wall-slab-wrap">
                <div class="wall-bottles-row">${units}</div>
                <div class="stone-slab ${tier.slim ? 'is-slim' : ''}">${captions}</div>
              </div>
            </div>
          </div>`;
      };

      const shortLabels = [
        ['All', 'All'],
        ['Commute / Heat', 'Heat'],
        ['Aircon / Office', 'Office'],
        ['Night Out / Date', 'Night'],
        ['Rainy / Cool', 'Rain']
      ];

      bodyHtml = tiers.length
        ? `<section class="wall-canvas" data-mood="${roomMood}" aria-label="Floating Vanity Wall">
             ${tiers.map(renderTier).join('')}
             <div class="wall-climate-dock">
               <div class="wall-climate-pill" role="group" aria-label="Tropical climate spotlight">
                 ${shortLabels.map(([val, lbl]) => `
                   <button type="button" class="climate-pill-btn" data-shelf-spotlight="${escapeHtml(val)}" aria-pressed="${state.shelfSpotlight === val}">${lbl}</button>
                 `).join('')}
               </div>
               <span class="climate-dock-note ${state.shelfSpotlight !== 'All' && spotlightMatches === 0 ? 'is-gap' : ''}">
                 ${state.shelfSpotlight === 'All'
                   ? 'Tap any bottle to open Spotlight (C) · try Night for lit vitrine'
                   : spotlightMatches === 0
                     ? `0 of ${tabEntries.length} logged for ${state.shelfSpotlight} — Shelf gap`
                     : `${spotlightMatches} of ${tabEntries.length} fit ${state.shelfSpotlight}`}
               </span>
             </div>
           </section>`
        : `<div class="wall-canvas" style="padding:36px 20px"><div class="empty-telemetry">No Fragrances under ${escapeHtml(state.shelfTab)} yet.</div></div>`;
    } else if (state.shelfViewMode === 'tray') {
      // ================================================================
      // CONCEPT B — SCULPTED VANITY TRAY & ARCHIVE DRAWER (Faithful to Comp B)
      // ================================================================
      const trayItems = tabEntries.slice(0, 4);
      const heatN = owned.filter((e) => getWearContextsForFragrance(e.fragranceSlug).includes('Commute / Heat')).length;
      const officeN = owned.filter((e) => getWearContextsForFragrance(e.fragranceSlug).includes('Aircon / Office')).length;
      const nightN = owned.filter((e) => getWearContextsForFragrance(e.fragranceSlug).includes('Night Out / Date')).length;
      const tickColors = topAccords.slice(0, 4).map(([a]) => getAccordColor(a));
      while (tickColors.length < 4) tickColors.push('#9B958B');

      bodyHtml = `
        <section class="tray-canvas" aria-label="Sculpted Vanity Tray">
          <div class="tray-hero-stage">
            <div class="sculpted-tray-wrap">
              <div class="tray-cluster">
                ${trayItems.map((item, idx) => {
                  const frag = getFragrance(item.fragranceSlug);
                  const fmtCls = item.bottleFormat === 'Decant' ? 'is-decant' : item.bottleFormat === 'Sample' ? 'is-sample' : '';
                  return `
                    <button type="button" class="wall-unit ${fmtCls}" data-jump-spotlight="${escapeHtml(frag.slug)}" title="Spotlight ${escapeHtml(frag.name)}">
                      ${renderWallArtifact(frag, item, { goldCap: idx % 2 === 1 })}
                    </button>`;
                }).join('')}
              </div>
              <div class="sculpted-tray-dish" aria-hidden="true"></div>
            </div>

            <div class="tray-curve-block">
              <svg class="tray-curve-svg" viewBox="0 0 320 40" fill="none" aria-hidden="true">
                <path d="M 16 6 Q 160 40 304 6" stroke="#CFCBC2" stroke-width="1.25" fill="none"/>
                <line x1="52" y1="12" x2="48" y2="21" stroke="${tickColors[0]}" stroke-width="2.2" stroke-linecap="round"/>
                <line x1="122" y1="20" x2="120" y2="29" stroke="${tickColors[1]}" stroke-width="2.2" stroke-linecap="round"/>
                <line x1="198" y1="20" x2="200" y2="29" stroke="${tickColors[2]}" stroke-width="2.2" stroke-linecap="round"/>
                <line x1="268" y1="12" x2="272" y2="21" stroke="${tickColors[3]}" stroke-width="2.2" stroke-linecap="round"/>
              </svg>
              <span class="tray-curve-label">Signature Tray · ${trayItems.length} of ${tabEntries.length} ${escapeHtml(state.shelfTab)}</span>
            </div>
          </div>

          <div class="tray-archive-drawer">
            <div class="archive-head">
              <strong>Full Archive</strong>
              <span>· Owned ${counts.Owned} · Wishlist ${counts.Wishlist} · Tried ${counts.Tried}</span>
            </div>
            <div class="archive-rail">
              ${collector.shelfEntries.map((e) => {
                const f = getFragrance(e.fragranceSlug);
                const h = getHouse(f.houseSlug);
                const src = getLocalPhoto(f.slug);
                const kind = getPhotoKind(f.slug, src);
                return `
                  <button type="button" class="archive-card" data-jump-spotlight="${escapeHtml(f.slug)}" data-jump-status="${escapeHtml(e.status)}">
                    <div class="archive-thumb">
                      ${kind === 'typographic'
                        ? `<div class="archival-box" style="width:28px;height:40px;padding:3px;box-shadow:2px 0 0 #E4E0D7"><span style="font-size:6px;font-family:var(--font-title);line-height:1">${escapeHtml(f.name.split(' ')[0])}</span></div>`
                        : `<img src="${escapeHtml(src)}" alt="${escapeHtml(f.name)}">`}
                    </div>
                    <div class="archive-house">${escapeHtml(h?.name || '')}</div>
                    <div class="archive-title">${escapeHtml(f.name)}</div>
                    <div class="archive-status">${escapeHtml(e.status)} · ${escapeHtml(e.bottleFormat)}</div>
                  </button>`;
              }).join('')}
            </div>
            <div class="tray-balance-bar">
              <div class="balance-track" aria-hidden="true">
                <span style="flex:${Math.max(0.5, heatN)};background:#6C6860"></span>
                <span style="flex:${Math.max(0.5, officeN)};background:#9E978B"></span>
                <span style="flex:${Math.max(0.5, nightN)};background:#C9C3B8"></span>
              </div>
              <span class="balance-legend">Commute ${heatN} · Office ${officeN} · Night ${nightN}</span>
            </div>
          </div>
        </section>`;
    } else {
      // ================================================================
      // CONCEPT C — HERO SPOTLIGHT PLINTH + NUMBERED SHELF RAIL (Faithful to Comp C)
      // ================================================================
      const selIdx = tabEntries.findIndex((e) => e.fragranceSlug === state.shelfSelectedSlug);
      const selEntry = selIdx >= 0 ? tabEntries[selIdx] : tabEntries[0];
      const selFrag = selEntry ? getFragrance(selEntry.fragranceSlug) : null;

      if (!selFrag) {
        bodyHtml = `<div class="spotlight-canvas" style="padding:36px 20px"><div class="empty-telemetry">No Fragrances under ${escapeHtml(state.shelfTab)} yet.</div></div>`;
      } else {
        const selHouse = getHouse(selFrag.houseSlug);
        const aura = getAccordColor((selFrag.accords || [])[0]);
        const wcs = getWearContextsForFragrance(selFrag.slug);
        const rev = getReviewsFor(selFrag.slug)[0];
        const isWearing = wearingSlug === selFrag.slug;
        const isSpritzing = state.justSpritzedSlug === selFrag.slug;
        const pairedFrags = getPairedShelfSlugs(selFrag.slug, tabEntries).map((s) => getFragrance(s)).filter(Boolean);

        const railBottles = tabEntries.map((e) => {
          const f = getFragrance(e.fragranceSlug);
          const src = getLocalPhoto(f.slug);
          const kind = getPhotoKind(f.slug, src);
          return `
            <button type="button" class="c-rail-btn" data-select-c="${escapeHtml(f.slug)}" aria-current="${f.slug === selFrag.slug}" title="${escapeHtml(f.name)}">
              ${kind === 'typographic'
                ? `<div class="archival-box" style="width:46px;height:68px;padding:6px 4px;box-shadow:3px 0 0 #E4E0D7"><span style="font-size:6px;letter-spacing:0.06em;text-transform:uppercase;color:var(--ink-3)">${escapeHtml(getHouse(f.houseSlug)?.name || '')}</span><strong style="font-family:var(--font-title);font-size:9.5px;line-height:1.1;color:var(--ink)">${escapeHtml(f.name)}</strong><span></span></div>`
                : `<img src="${escapeHtml(src)}" alt="${escapeHtml(f.name)}">`}
            </button>`;
        }).join('');

        const railUnderlines = tabEntries.map((e) =>
          `<div class="c-rail-underline ${e.fragranceSlug === selFrag.slug ? 'is-active' : ''}"></div>`
        ).join('');

        const railLabels = tabEntries.map((e, i) => {
          const f = getFragrance(e.fragranceSlug);
          return `
            <button type="button" class="c-rail-lbl ${f.slug === selFrag.slug ? 'is-active' : ''}" data-select-c="${escapeHtml(f.slug)}">
              <span class="c-rail-num">${String(i + 1).padStart(2, '0')}.</span>
              <span class="c-rail-name">${escapeHtml(f.name)}</span>
            </button>`;
        }).join('');

        bodyHtml = `
          <section class="spotlight-canvas" aria-label="Hero Spotlight Shelf">
            <div>
              <div class="c-hero-stage ${isSpritzing ? 'is-spritzing' : ''}" style="--hero-aura:${aura}">
                <span class="c-mist-ring" aria-hidden="true"></span>
                <div class="c-hero-figure">
                  ${renderWallArtifact(selFrag, selEntry, { forceBottle: true })}
                </div>
                <div class="c-floating-plinth" aria-hidden="true"></div>
              </div>

              <div class="c-dossier">
                <div class="c-house">${escapeHtml(selHouse?.name || '')}</div>
                <h2 class="c-title">${escapeHtml(selFrag.name)}</h2>
                <div class="c-meta">
                  ${escapeHtml(selEntry.status)} · ${escapeHtml(selEntry.bottleFormat)}${selEntry.personalRating ? ` · ${selEntry.personalRating}/5` : ''} · ${escapeHtml(selFrag.concentration)} · ${escapeHtml(selFrag.priceTier)}
                </div>
                <div class="c-tags">
                  ${wcs.map((w) => `<span class="c-tag">${escapeHtml(w)}</span>`).join('')}
                  ${rev?.longevity ? `<span class="c-tag">${escapeHtml(rev.longevity)}</span>` : ''}
                </div>
                ${selEntry.privateNote ? `<p class="c-quote-note">${escapeHtml(selEntry.privateNote)}</p>` : ''}
                ${pairedFrags.length ? `
                  <div class="paired-strip">
                    <span>Dupe pair on this Shelf:</span>
                    ${pairedFrags.map((p) => `<button type="button" class="paired-jump" data-select-c="${escapeHtml(p.slug)}">${escapeHtml(getHouse(p.houseSlug)?.name || '')} ${escapeHtml(p.name)}</button>`).join(' · ')}
                  </div>` : ''}
                <div class="c-actions">
                  <div class="reorder-group" role="group" aria-label="Reorder bottle on shelf">
                    <button type="button" class="reorder-btn" data-move-bottle="${escapeHtml(selFrag.slug)}" data-move-delta="-1" ${selIdx === 0 ? 'disabled' : ''} title="Move left">←</button>
                    <button type="button" class="reorder-btn" data-move-bottle="${escapeHtml(selFrag.slug)}" data-move-delta="1" ${selIdx === tabEntries.length - 1 ? 'disabled' : ''} title="Move right">→</button>
                  </div>
                  ${state.shelfTab === 'Owned' ? `<button type="button" class="share-pill-btn" data-wear-today="${escapeHtml(selFrag.slug)}">${isWearing ? '✓ Wearing Today' : 'Wear Today'}</button>` : ''}
                  <button type="button" class="share-pill-btn" data-open-sheet="${escapeHtml(selFrag.slug)}">Edit</button>
                  <button type="button" class="btn-primary" data-open-detail="${escapeHtml(selFrag.slug)}">Full Detail →</button>
                </div>
              </div>
            </div>

            <div class="c-rail-section" aria-label="Shelf rail">
              <div class="c-rail-inner">
                <div class="c-rail-bottles">${railBottles}</div>
                <div class="c-rail-plank">${railUnderlines}</div>
                <div class="c-rail-labels">${railLabels}</div>
              </div>
            </div>
          </section>`;
      }
    }

    els.main.innerHTML = `
      <section class="shelf-abc-header">
        <div class="shelf-abc-top">
          <div class="shelf-handle-group">
            <div class="handle-select-wrap">
              <select id="collector-handle-select" class="handle-select" aria-label="Switch sample Collector profile">
                ${state.seed.sampleCollectors.map((c) => `
                  <option value="${escapeHtml(c.handle)}" ${c.handle === collector.handle ? 'selected' : ''}>${escapeHtml(c.handle)}</option>
                `).join('')}
              </select>
              <svg class="handle-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </div>
            ${wearingFrag ? `<span class="wearing-pill" style="--wearing-aura:${wearingAura}"><span class="wearing-dot" aria-hidden="true"></span>Wearing: ${escapeHtml(wearingHouse?.name || '')} ${escapeHtml(wearingFrag.name)}</span>` : ''}
          </div>

          <div class="shelf-top-right">
            <span class="shelf-counts-inline">${counts.Owned} Owned · ${counts.Wishlist} Wishlist</span>
            <button type="button" class="share-pill-btn" id="open-og-btn">Share</button>
          </div>
        </div>

        <div class="shelf-abc-navrow">
          <div class="pill-tabs" role="tablist" aria-label="Shelf status">
            ${['Owned', 'Wishlist', 'Tried'].map((tab) => `
              <button type="button" class="pill-tab" role="tab" data-shelf-tab="${tab}" aria-selected="${state.shelfTab === tab}">${tab}</button>
            `).join('')}
          </div>

          <div class="mode-switch" role="group" aria-label="Shelf layout">
            <button type="button" class="mode-btn" data-shelf-view="wall" aria-pressed="${state.shelfViewMode === 'wall'}">Wall (A)</button>
            <button type="button" class="mode-btn" data-shelf-view="tray" aria-pressed="${state.shelfViewMode === 'tray'}">Tray (B)</button>
            <button type="button" class="mode-btn" data-shelf-view="spotlight" aria-pressed="${state.shelfViewMode === 'spotlight'}">Spotlight (C)</button>
          </div>
        </div>
      </section>

      ${bodyHtml}
    `;

    state.justSpritzedSlug = null;

    document.getElementById('collector-handle-select')?.addEventListener('change', (e) => {
      state.activeCollectorHandle = e.target.value;
      state.shelfTab = 'Owned';
      state.shelfSpotlight = 'All';
      state.shelfSelectedSlug = null;
      render();
    });

    document.getElementById('open-og-btn')?.addEventListener('click', openOgModal);

    els.main.querySelectorAll('[data-shelf-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.shelfTab = btn.dataset.shelfTab;
        state.shelfSpotlight = 'All';
        state.shelfSelectedSlug = null;
        renderShelf();
      });
    });

    els.main.querySelectorAll('[data-shelf-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.shelfViewMode = btn.dataset.shelfView;
        renderShelf();
      });
    });

    els.main.querySelectorAll('[data-shelf-spotlight]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.shelfSpotlight = btn.dataset.shelfSpotlight;
        renderShelf();
      });
    });

    els.main.querySelectorAll('[data-jump-spotlight]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.jumpStatus) state.shelfTab = btn.dataset.jumpStatus;
        state.shelfSelectedSlug = btn.dataset.jumpSpotlight;
        state.shelfViewMode = 'spotlight';
        renderShelf();
      });
    });

    els.main.querySelectorAll('[data-select-c]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.shelfSelectedSlug = btn.dataset.selectC;
        renderShelf();
      });
    });

    els.main.querySelectorAll('[data-move-bottle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        moveShelfEntry(btn.dataset.moveBottle, Number(btn.dataset.moveDelta));
      });
    });

    els.main.querySelectorAll('[data-wear-today]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = btn.dataset.wearToday;
        state.wearingByCollector[collector.handle] = s;
        state.justSpritzedSlug = s;
        const f = getFragrance(s);
        showToast(`Wearing ${f?.name || 'scent'} today`);
        renderShelf();
      });
    });
  }

  function renderDeferredTab(name) {
    const label = name === 'recs' ? 'Human-Only Rec Requests (/recs)' : 'Catalog-Grounded AI Copilot (/copilot)';
    els.main.innerHTML = `
      <section class="deferred-view">
        <h1>${label}</h1>
        <p class="prose">Per our prototype scope, this 3-screen validation focuses on <strong>Discover</strong>, <strong>Fragrance Detail</strong>, and <strong>Collector Shelf</strong> before locking <code>DESIGN.md</code>. Once one light finish is approved, <strong>${escapeHtml(label)}</strong> will inherit the exact same visual system.</p>
        <div><button type="button" class="btn-primary" data-nav="discover">Return to Discover</button></div>
      </section>
    `;
  }

  function openShelfSheet(slug) {
    const frag = getFragrance(slug);
    const house = getHouse(frag.houseSlug);
    const existing = getShelfEntry(slug);

    state.sheetSlug = slug;
    state.sheetStatus = existing ? existing.status : 'Owned';
    state.sheetFormat = existing ? existing.bottleFormat : 'Full Bottle';

    els.sheetHouse.textContent = house?.name || '';
    els.sheetTitle.textContent = frag.name;
    els.sheetNote.value = existing?.privateNote || '';
    els.sheetRemove.hidden = !existing;
    syncSheetButtons();
    els.shelfSheet.showModal();
  }

  function syncSheetButtons() {
    els.shelfSheet.querySelectorAll('[data-status]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.status === state.sheetStatus));
    });
    els.shelfSheet.querySelectorAll('[data-format]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.format === state.sheetFormat));
    });
  }

  function openOgModal() {
    const collector = getCollector();
    const { owned, topAccords, formatCounts } = computeShelfBreakdown(collector);
    const items = owned.slice(0, 4).map((e) => {
      const f = getFragrance(e.fragranceSlug);
      const h = getHouse(f.houseSlug);
      const src = getLocalPhoto(f.slug);
      const kind = getPhotoKind(f.slug, src);
      return `<div class="og-ledge-item">${kind === 'typographic'
        ? `<div class="standing-box" style="width:66px;height:94px"><div class="standing-box-house">${escapeHtml(h?.name || '')}</div><div class="standing-box-title">${escapeHtml(f.name)}</div>${renderAccordStrip(f.accords)}</div>`
        : `<img class="${kind === 'cover' ? 'is-cover' : ''}" src="${escapeHtml(src)}" alt="${escapeHtml(f.name)}">`}</div>`;
    }).join('');

    els.ogStage.innerHTML = `
      <div class="og-card">
        <div class="og-top">
          <span class="og-handle">${escapeHtml(collector.handle)}’s Shelf</span>
          <span class="og-brand">FragAddict · PH</span>
        </div>
        <div class="og-ledge-stage">
          <div class="og-ledge-bottles">${items}</div>
          <div class="og-ledge-plank" aria-hidden="true"></div>
        </div>
        <div class="og-bottom">
          <span>${owned.length} Owned · ${formatCounts['Full Bottle']} Full Bottle · ${formatCounts.Decant} Decant · ${formatCounts.Sample} Sample</span>
          <span>Top Accords: ${escapeHtml(topAccords.slice(0, 2).map(([a]) => a).join(' · '))}</span>
        </div>
      </div>`;
    els.ogUrlText.textContent = `fragaddict.ph/${collector.handle}`;
    els.ogModal.showModal();
  }

  function syncNavChrome() {
    const collector = getCollector();
    els.headerHandle.textContent = collector.handle;
    els.headerCount.textContent = String(collector.shelfEntries.filter((e) => e.status === 'Owned').length);

    const activeNav = state.view === 'detail' ? 'discover' : state.view;
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      if (btn.classList.contains('brand-btn') || btn.classList.contains('header-shelf-btn')) return;
      if (btn.dataset.nav === activeNav) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
  }

  function render() {
    syncNavChrome();
    if (state.view === 'discover') renderDiscover();
    else if (state.view === 'detail') renderDetail();
    else if (state.view === 'shelf') renderShelf();
    else renderDeferredTab(state.view);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // Delegated click handlers
  document.addEventListener('click', (e) => {
    const finishBtn = e.target.closest('[data-set-finish]');
    if (finishBtn) {
      const finish = finishBtn.dataset.setFinish;
      document.documentElement.setAttribute('data-finish', finish);
      document.querySelectorAll('[data-set-finish]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.setFinish === finish));
      });
      return;
    }

    const closeBtn = e.target.closest('[data-close-dialog]');
    if (closeBtn) {
      document.getElementById(closeBtn.dataset.closeDialog)?.close();
      return;
    }

    const sheetTrigger = e.target.closest('[data-open-sheet]');
    if (sheetTrigger) {
      e.stopPropagation();
      openShelfSheet(sheetTrigger.dataset.openSheet);
      return;
    }

    const detailTrigger = e.target.closest('[data-open-detail]');
    if (detailTrigger) {
      state.selectedSlug = detailTrigger.dataset.openDetail;
      state.detailReviewWear = null;
      state.detailReviewOwnedOnly = false;
      state.view = 'detail';
      render();
      return;
    }

    const collectorTrigger = e.target.closest('[data-open-collector]');
    if (collectorTrigger) {
      state.activeCollectorHandle = collectorTrigger.dataset.openCollector;
      state.shelfTab = 'Owned';
      state.shelfSelectedSlug = null;
      state.shelfSpotlight = 'All';
      state.shelfFormatFilter = 'All';
      state.view = 'shelf';
      render();
      return;
    }

    const navTrigger = e.target.closest('[data-nav]');
    if (navTrigger) {
      state.view = navTrigger.dataset.nav;
      render();
      return;
    }

    const statusBtn = e.target.closest('[data-status]');
    if (statusBtn) {
      state.sheetStatus = statusBtn.dataset.status;
      syncSheetButtons();
      return;
    }

    const formatBtn = e.target.closest('[data-format]');
    if (formatBtn) {
      state.sheetFormat = formatBtn.dataset.format;
      syncSheetButtons();
    }
  });

  els.toggleFrameBtn.addEventListener('click', () => {
    const on = els.appFrame.classList.toggle('mobile-preview');
    els.toggleFrameBtn.setAttribute('aria-pressed', String(on));
  });

  els.sheetSave.addEventListener('click', () => {
    const collector = getCollector();
    const existing = getShelfEntry(state.sheetSlug);
    const note = els.sheetNote.value.trim() || null;
    if (existing) {
      existing.status = state.sheetStatus;
      existing.bottleFormat = state.sheetFormat;
      existing.privateNote = note;
    } else {
      collector.shelfEntries.unshift({
        fragranceSlug: state.sheetSlug,
        status: state.sheetStatus,
        bottleFormat: state.sheetFormat,
        personalRating: null,
        privateNote: note
      });
    }
    els.shelfSheet.close();
    showToast(`Saved to ${collector.handle} · ${state.sheetStatus} (${state.sheetFormat})`);
    render();
  });

  els.sheetRemove.addEventListener('click', () => {
    const collector = getCollector();
    collector.shelfEntries = collector.shelfEntries.filter((e) => e.fragranceSlug !== state.sheetSlug);
    els.shelfSheet.close();
    showToast(`Removed from ${collector.handle}'s Shelf`);
    render();
  });

  els.ogCopyBtn.addEventListener('click', () => {
    navigator.clipboard?.writeText(`https://${els.ogUrlText.textContent}`).catch(() => {});
    showToast(`Copied https://${els.ogUrlText.textContent}`);
  });

  // Boot: load verified seed and local bottle manifest
  Promise.all([
    fetch('../data/prototype-seed.json').then((r) => r.json()),
    fetch('assets/bottles/manifest.json').then((r) => r.json()).catch(() => ({}))
  ])
    .then(([seed, manifest]) => {
      state.seed = seed;
      state.manifest = manifest;
      const params = new URLSearchParams(window.location.search);
      if (params.get('view')) state.view = params.get('view');
      if (params.get('collector')) state.activeCollectorHandle = params.get('collector');
      if (params.get('mode')) state.shelfViewMode = params.get('mode');
      if (params.get('slug')) { state.selectedSlug = params.get('slug'); state.view = 'detail'; }
      if (window.location.hash === '#shelf/wall') { state.view = 'shelf'; state.shelfViewMode = 'wall'; }
      if (window.location.hash === '#shelf/tray') { state.view = 'shelf'; state.shelfViewMode = 'tray'; }
      if (window.location.hash === '#shelf/spotlight') { state.view = 'shelf'; state.shelfViewMode = 'spotlight'; }
      render();
    })
    .catch((err) => {
      els.main.innerHTML = `<div class="loading-state">Could not load prototype seed (${escapeHtml(err.message)}). Serve from repo root via HTTP.</div>`;
    });
})();
