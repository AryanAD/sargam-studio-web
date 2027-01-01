import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, PlayCircle } from 'lucide-react';

export interface SourceEmbedBarProps {
  embedUrl?: string;
  sourceUrl?: string;
  sourcePlatform?: 'youtube' | 'spotify' | 'audio_url' | 'mic';
  songTitle?: string;
  defaultExpanded?: boolean;
}

function formatPlatformName(platform?: SourceEmbedBarProps['sourcePlatform']): string {
  switch (platform) {
    case 'youtube':
      return 'YouTube';
    case 'spotify':
      return 'Spotify';
    case 'audio_url':
      return 'Audio';
    default:
      return 'Original';
  }
}

export function SourceEmbedBar({
  embedUrl,
  sourceUrl,
  sourcePlatform,
  songTitle,
  defaultExpanded = false,
}: SourceEmbedBarProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (!embedUrl) return null;

  const isSpotify = sourcePlatform === 'spotify' || embedUrl.includes('spotify.com');
  const platformLabel = formatPlatformName(sourcePlatform);

  return (
    <section className="source-embed-bar no-print" aria-label="Original song reference player">
      <div className="source-embed-header">
        <div className="source-embed-meta">
          <PlayCircle size={16} className="source-embed-icon" aria-hidden="true" />
          <span className="source-embed-title">
            Reference Player · {platformLabel}
            {songTitle ? ` — ${songTitle}` : ''}
          </span>
        </div>

        <div className="source-embed-actions">
          {sourceUrl && (
            <a
              className="source-embed-ext"
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open original source in a new tab"
            >
              <ExternalLink size={14} aria-hidden="true" />
              <span>Open</span>
            </a>
          )}
          <button
            type="button"
            className="toggle-pill"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? (
              <>
                <ChevronUp size={15} aria-hidden="true" />
                <span>Hide</span>
              </>
            ) : (
              <>
                <ChevronDown size={15} aria-hidden="true" />
                <span>Show Original Song</span>
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div
          className={`source-embed-frame-wrap${isSpotify ? ' is-spotify' : ''}`}
          data-testid="source-embed-frame-wrap"
        >
          <iframe
            className="source-embed-iframe"
            src={embedUrl}
            title={songTitle ? `${songTitle} (${platformLabel} reference)` : `${platformLabel} reference player`}
            allow="encrypted-media; picture-in-picture"
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-presentation"
          />
        </div>
      )}
    </section>
  );
}
