'use client';
import { useEffect, useRef, useState } from 'react';
import type { WebResource } from '../src/catalog';
import { videoEmbed } from '../src/video';
import VideoNotebook from './video-notebook';
import VideoQueue from './video-queue';
import ActionIcon from './action-icon';

export default function ResourceVideo({
  resource,
  resumeAccountStudy = false,
}: {
  resource: WebResource;
  resumeAccountStudy?: boolean;
}) {
  const [opened, setOpened] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLIFrameElement>(null);
  const embed = videoEmbed(resource);
  useEffect(() => {
    if (opened) player.current?.focus();
  }, [opened]);
  return (
    <section
      className="video-study"
      id="resource-video"
      aria-labelledby="video-heading"
    >
      <div className="video-study-heading">
        <div>
          <p className="eyebrow">THE VIEWING ROOM</p>
          <h2 id="video-heading">Make time for an idea.</h2>
        </div>
        <span className="video-provider">{resource.publisher} · Video</span>
      </div>
      <div className="video-workspace">
        <div className="video-watch-column">
          <div className={`video-stage ${opened ? 'video-stage-open' : ''}`}>
            {opened && embed ? (
              <iframe
                ref={player}
                src={embed}
                title={`${resource.title} — YouTube player`}
                allow="encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : (
              <div className="video-invitation">
                <span className="video-play-mark" aria-hidden="true">
                  ▷
                </span>
                <p className="video-lesson-title">{resource.title}</p>
                <p>
                  {embed
                    ? 'A quiet place to watch, pause and think.'
                    : 'Watch the lesson in its original course context.'}
                </p>
                {embed ? (
                  <button
                    type="button"
                    ref={trigger}
                    className="detail-primary"
                    onClick={() => setOpened(true)}
                  >
                    <ActionIcon name="play" />
                    Load YouTube player
                  </button>
                ) : (
                  <a className="detail-primary" href={resource.url}>
                    Watch at {resource.publisher}{' '}
                    <span aria-hidden="true">↗</span>
                  </a>
                )}
              </div>
            )}
          </div>
          <div className="video-study-controls">
            <p aria-live="polite">
              {embed
                ? opened
                  ? 'Use the player’s Play button to begin. Captions and speed controls depend on the video.'
                  : 'Loading the player connects to YouTube. No external player or thumbnail is loaded before you choose it.'
                : 'The source page provides the player and any course notes, transcripts or accessibility options it offers.'}
            </p>
            {opened && (
              <button
                type="button"
                className="detail-save"
                onClick={() => {
                  setOpened(false);
                  requestAnimationFrame(() => trigger.current?.focus());
                }}
              >
                Close player
              </button>
            )}
            <a href={resource.url}>Open source ↗</a>
          </div>
          <aside className="video-reflection">
            <span className="eyebrow">PAUSE &amp; CONSIDER</span>
            <p>
              Which example makes the idea click? Pause there, explain it in
              your own words, then return to the source to check.
            </p>
          </aside>
        </div>
        <VideoNotebook
          key={resource.id}
          resource={resource}
          resumeAccountStudy={resumeAccountStudy}
        />
      </div>
      <VideoQueue resource={resource} closePlayer={() => setOpened(false)} />
    </section>
  );
}
