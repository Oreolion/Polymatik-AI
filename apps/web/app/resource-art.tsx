'use client';
import { useEffect, useRef, useState } from 'react';
import type { WebResource } from '../src/catalog';

/** Only the validated versioned same-origin key; never a provider thumbnail URL. */
export default function ResourceArt({
  resource,
  detail = false,
  detailHref,
}: {
  resource: WebResource;
  detail?: boolean;
  detailHref?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const image = useRef<HTMLImageElement>(null);
  const cover = 'cover' in resource ? resource.cover : null;
  const source = cover ? `/${cover.key}` : '';
  useEffect(() => {
    // A fast failed SSR request can finish before React attaches onError.
    if (source && image.current?.complete && image.current.naturalWidth === 0)
      setFailed(source);
  }, [source]);
  if (!cover)
    return !detail && resource.kind === 'Video' ? (
      <figure className="resource-art resource-video-preview">
        <a
          className="video-card-link"
          href={`${detailHref ?? `/resource/${resource.id}`}#resource-video`}
          aria-label={`Watch ${resource.title}`}
        >
          <span className="eyebrow">{resource.topic}</span>
          <span className="video-card-play" aria-hidden="true">
            ▷
          </span>
          <span>
            Watch &amp; explore <span aria-hidden="true">↗</span>
          </span>
        </a>
      </figure>
    ) : null;
  return (
    <figure className={`resource-art ${detail ? 'resource-art-detail' : ''}`}>
      <div className="resource-art-window">
        {failed === source ? (
          <div className="resource-art-fallback">
            <span>{resource.topic}</span>
            <p>Illustration unavailable</p>
          </div>
        ) : (
          <img
            ref={image}
            src={source}
            alt={cover.alt}
            width={cover.width}
            height={cover.height}
            loading={detail ? 'eager' : 'lazy'}
            decoding="async"
            onError={() => setFailed(source)}
          />
        )}
        {!detail && resource.kind === 'Video' && (
          <a
            className="resource-cover-watch"
            href={`${detailHref ?? `/resource/${resource.id}`}#resource-video`}
            aria-label={`Watch ${resource.title}`}
          >
            <span aria-hidden="true">▷</span> Watch lesson
          </a>
        )}
      </div>
      {detail && (
        <figcaption>
          Editorial concept illustration · {resource.topic}
        </figcaption>
      )}
    </figure>
  );
}
