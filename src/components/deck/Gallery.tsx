"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Media } from "@/lib/details/media";
import styles from "./gallery.module.css";

const GAP = 10; // px between tiles; matches gallery.module.css

/**
 * The details sheet's media strip (ADR 0017): trailers first, then screenshots, in a
 * horizontal strip that snaps tile by tile. Three ways to move through it, so nobody gets
 * stuck: swipe (touch), the arrow buttons, or click-and-drag (mouse). Clicking a
 * screenshot opens it full size in a viewer, without leaving the app.
 */
export function Gallery({ media, title }: { media: Media; title: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const drag = useRef<{ startX: number; startScroll: number; moved: boolean } | null>(null);
  const total = media.trailers.length + media.screenshots.length;
  const firstShot = media.trailers.length;

  const tileWidth = useCallback(() => {
    const tile = strip.current?.firstElementChild as HTMLElement | null;
    return (tile?.offsetWidth ?? 0) + GAP;
  }, []);

  function onScroll() {
    const el = strip.current;
    const width = tileWidth();
    if (el && width > GAP) setIndex(Math.round(el.scrollLeft / width));
  }

  function step(direction: -1 | 1) {
    strip.current?.scrollBy({ left: direction * tileWidth(), behavior: "smooth" });
  }

  // Click-and-drag scrolling for mice (touch already scrolls natively).
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || event.button !== 0 || !strip.current) return;
    drag.current = { startX: event.clientX, startScroll: strip.current.scrollLeft, moved: false };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const el = strip.current;
    const d = drag.current;
    if (!el || !d) return;
    const dx = event.clientX - d.startX;
    if (!d.moved && Math.abs(dx) < 5) return;
    if (!d.moved) {
      d.moved = true;
      el.setPointerCapture(event.pointerId);
      el.dataset.dragging = ""; // turns off snapping while dragging (see the CSS)
    }
    el.scrollLeft = d.startScroll - dx;
  }

  function onPointerUp() {
    const el = strip.current;
    const d = drag.current;
    drag.current = null;
    if (!el || !d?.moved) return;
    delete el.dataset.dragging;
    // Settle on the nearest tile, like a swipe would.
    const width = tileWidth();
    el.scrollTo({ left: Math.round(el.scrollLeft / width) * width, behavior: "smooth" });
    // Swallow the click that follows a drag, so it doesn't open a screenshot. If no click
    // comes, disarm right away: a lingering trap would eat the next real click (it did, in
    // testing: the screenshot viewer refused to open after a drag).
    const swallow = (e: Event) => e.stopPropagation();
    el.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => el.removeEventListener("click", swallow, { capture: true }), 60);
  }

  const showInStrip = useCallback(
    (shot: number) => strip.current?.scrollTo({ left: (firstShot + shot) * tileWidth() }),
    [firstShot, tileWidth],
  );
  const closeViewer = useCallback(() => setViewing(null), []);

  if (total === 0) return null;

  return (
    <div className={styles.gallery}>
      <div
        ref={strip}
        className={styles.strip}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        aria-label={`${title} media`}
      >
        {media.trailers.map((trailer, i) => (
          <Trailer
            key={trailer.hls}
            src={trailer.hls}
            name={trailer.name}
            // Trailer thumbnails are tiny (293x165); a screenshot makes a sharper poster.
            poster={media.screenshots[i]?.thumb ?? trailer.poster}
          />
        ))}
        {media.screenshots.map((shot, i) => (
          <button
            key={shot.thumb}
            type="button"
            className={styles.tile}
            onClick={() => setViewing(i)}
            aria-label={`Screenshot ${i + 1} of ${media.screenshots.length}: view full size`}
          >
            <Image
              src={shot.thumb}
              alt=""
              fill
              sizes="(max-width: 560px) 85vw, 470px"
              unoptimized
              draggable={false}
            />
          </button>
        ))}
      </div>

      {total > 1 && (
        <>
          <button
            type="button"
            className={styles.arrow}
            data-side="prev"
            onClick={() => step(-1)}
            disabled={index === 0}
            aria-label="Previous"
          >
            <Chevron direction="left" />
          </button>
          <button
            type="button"
            className={styles.arrow}
            data-side="next"
            onClick={() => step(1)}
            disabled={index >= total - 1}
            aria-label="Next"
          >
            <Chevron direction="right" />
          </button>
          <p className={styles.counter} aria-hidden>
            {Math.min(index + 1, total)} / {total}
          </p>
        </>
      )}

      {viewing !== null && (
        <Viewer
          shots={media.screenshots.map((s) => s.full)}
          start={viewing}
          onClose={closeViewer}
          onShow={showInStrip}
        />
      )}
    </div>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 8 14" aria-hidden>
      <path
        d={direction === "left" ? "M7 1 1 7l6 6" : "m1 1 6 6-6 6"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

/**
 * Full-size screenshots over everything, with previous/next and close. Rendered into
 * <body> (a portal) because the sheet is transformed, and a transformed parent would trap
 * a fixed-position overlay inside it.
 */
function Viewer({
  shots,
  start,
  onClose,
  onShow,
}: {
  shots: string[];
  start: number;
  onClose: () => void;
  onShow: (index: number) => void;
}) {
  const [current, setCurrent] = useState(start);
  const closeButton = useRef<HTMLButtonElement>(null);

  const go = useCallback(
    (delta: number) =>
      setCurrent((n) => {
        const next = (n + delta + shots.length) % shots.length;
        onShow(next); // keep the strip in step with the viewer
        return next;
      }),
    [onShow, shots.length],
  );

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    // Capture phase + preventDefault: the deck's own keys (and Esc closing the sheet)
    // must not also fire while the viewer is open.
    function onKeyDown(event: KeyboardEvent) {
      if (!["Escape", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      previous?.focus?.();
    };
  }, [onClose, go]);

  return createPortal(
    <div className={styles.viewer} role="dialog" aria-modal="true" aria-label="Screenshot viewer">
      <button
        type="button"
        className={styles.viewerBackdrop}
        onClick={onClose}
        aria-label="Close"
        tabIndex={-1}
      />
      <div className={styles.viewerImage}>
        <Image
          src={shots[current]!}
          alt={`Screenshot ${current + 1} of ${shots.length}`}
          fill
          sizes="100vw"
          unoptimized
        />
      </div>
      <p className={styles.viewerCount}>
        {current + 1} / {shots.length}
      </p>
      <button ref={closeButton} type="button" className={styles.viewerClose} onClick={onClose}>
        Close
      </button>
      {shots.length > 1 && (
        <>
          <button
            type="button"
            className={styles.viewerArrow}
            data-side="prev"
            onClick={() => go(-1)}
            aria-label="Previous screenshot"
          >
            <Chevron direction="left" />
          </button>
          <button
            type="button"
            className={styles.viewerArrow}
            data-side="next"
            onClick={() => go(1)}
            aria-label="Next screenshot"
          >
            <Chevron direction="right" />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}

/**
 * A trailer tile. Steam serves trailers only as HLS streams: Safari plays those natively;
 * other browsers get hls.js, loaded only when someone presses play.
 */
function Trailer({ src, name, poster }: { src: string; name: string; poster: string | null }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = video.current;
    if (!playing || !el) return;
    let destroy: (() => void) | undefined;
    let cancelled = false;

    if (el.canPlayType("application/vnd.apple.mpegurl")) {
      el.src = src; // Safari: native HLS
      void el.play().catch(() => {});
    } else {
      import("hls.js").then(
        ({ default: Hls }) => {
          if (cancelled) return;
          if (!Hls.isSupported()) return setFailed(true);
          // Don't fetch 1080p for a phone-width tile.
          const hls = new Hls({ capLevelToPlayerSize: true });
          hls.on(Hls.Events.ERROR, (_event, data) => data.fatal && setFailed(true));
          hls.loadSource(src);
          hls.attachMedia(el);
          void el.play().catch(() => {});
          destroy = () => hls.destroy();
        },
        () => setFailed(true),
      );
    }
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [playing, src]);

  if (failed) {
    return (
      <div className={styles.tile} data-kind="message">
        <p>This trailer won&apos;t play here. It&apos;s on the game&apos;s Steam page.</p>
      </div>
    );
  }

  return (
    <div className={styles.tile} data-kind="trailer">
      {playing ? (
        <video
          ref={video}
          className={styles.video}
          controls
          playsInline
          poster={poster ?? undefined}
        />
      ) : (
        <button type="button" className={styles.play} onClick={() => setPlaying(true)}>
          {poster && (
            <Image src={poster} alt="" fill sizes="(max-width: 560px) 85vw, 470px" unoptimized />
          )}
          <span className={styles.playBadge}>
            <svg viewBox="0 0 12 14" aria-hidden>
              <path d="M1 1v12l10-6z" fill="currentColor" />
            </svg>
            Play trailer
          </span>
          <span className={styles.trailerName}>{name}</span>
        </button>
      )}
    </div>
  );
}
