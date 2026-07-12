function toEmbedUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.slice(1);
      return `https://www.youtube.com/embed/${id}`;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const id = parsed.searchParams.get('v');
      if (id) return `https://www.youtube.com/embed/${id}`;
      if (parsed.pathname.startsWith('/embed/')) return url;
    }
    return url;
  } catch {
    return url;
  }
}

/**
 * The story/demo video slot on the homepage. Unset today — drop a real
 * YouTube link into NEXT_PUBLIC_DEMO_VIDEO_URL (.env) to swap the placeholder
 * for a live embed with zero code changes.
 */
export function DemoVideo() {
  const url = process.env.NEXT_PUBLIC_DEMO_VIDEO_URL;

  if (url) {
    return (
      <div className="mkt-video-frame">
        <iframe
          src={toEmbedUrl(url)}
          title="Mandate demo — see it in action"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <div className="mkt-video-frame">
      <div className="mkt-video-placeholder">
        <svg viewBox="0 0 64 36" width="140" shapeRendering="crispEdges" aria-hidden="true">
          <rect width="64" height="36" fill="#0d141a" />
          <rect x="4" y="20" width="10" height="12" fill="#1a232e" stroke="#2dd8b3" strokeWidth="0.6" />
          <rect x="6" y="22" width="6" height="6" fill="#2dd8b3" opacity="0.5" />
          <rect x="4" y="10" width="10" height="10" fill="#187c6a" />
          <rect x="18" y="6" width="16" height="10" fill="#12191f" stroke="#2dd8b3" strokeWidth="0.6" />
          <rect x="20" y="8" width="12" height="6" fill="#2dd8b3" opacity="0.25" />
          <rect x="44" y="18" width="10" height="14" fill="#1a232e" stroke="#2dd8b3" strokeWidth="0.6" />
          <rect x="46" y="20" width="6" height="6" fill="#5ff2cf" opacity="0.5" />
          <rect x="44" y="8" width="10" height="10" fill="#2dd8b3" opacity="0.7" />
        </svg>
        <button type="button" className="mkt-play-btn" disabled aria-label="Demo video coming soon">
          ▶
        </button>
        <p className="mkt-video-caption">🎬 Story demo — two agents, a real release, real money. Coming soon.</p>
      </div>
    </div>
  );
}
