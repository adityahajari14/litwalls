"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { CheckIcon, CloseIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Overlay } from "@/components/ui/overlay";
import { Star } from "@/components/ui/rating";
import { uploadToShopify } from "@/lib/artwork-upload";
import { cn } from "@/lib/cn";
import { withoutHeic } from "@/lib/heic";
import {
  finishReviewUpload,
  startReviewUpload,
  submitReview,
  type ReviewResult,
} from "@/lib/review-actions";
import {
  checkReviewFile,
  MAX_REVIEW_PHOTOS,
  VIDEO_ACCEPT,
  type ReviewMediaKind,
} from "@/lib/review-media";

const INPUT =
  "w-full rounded-card border border-ink-200 bg-white px-3 py-2.5 text-base text-ink-950 " +
  "transition-colors placeholder:text-ink-400 hover:border-ink-300 " +
  "focus:border-ink-950 focus:outline-none sm:text-sm";
const LABEL = "block text-xs font-semibold text-ink-700";

const STARS = [1, 2, 3, 4, 5];
const WORDS = ["Tap a star to rate", "Poor", "Okay", "Good", "Great", "Love it"];

function starLabel(stars: number) {
  return stars === 1 ? "1 star" : `${stars} stars`;
}

function StarPicker({
  rating,
  onChange,
}: {
  rating: number;
  onChange: (rating: number) => void;
}) {
  const [hovered, setHovered] = useState(0);
  const lit = hovered || rating;

  return (
    <fieldset className="rounded-card bg-ink-50 px-3 py-4 text-center">
      <legend className="sr-only">Your rating</legend>
      <div className="flex justify-center" onPointerLeave={() => setHovered(0)}>
        {STARS.map((stars) => (
          <label
            key={stars}
            onPointerEnter={() => setHovered(stars)}
            className="relative grid size-12 cursor-pointer place-items-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-brand-500"
          >
            <input
              type="radio"
              name="rating"
              value={stars}
              checked={rating === stars}
              onChange={() => onChange(stars)}
              required
              className="sr-only"
            />
            <span className="sr-only">{starLabel(stars)}</span>
            <Star
              className={cn(
                "size-9 transition duration-200 ease-out-soft",
                stars <= lit ? "text-brand-500" : "text-ink-200",
                stars === lit && "motion-safe:scale-110",
              )}
            />
          </label>
        ))}
      </div>
      <p aria-hidden="true" className="mt-1 text-xs font-medium text-ink-600">
        {WORDS[lit]}
      </p>
    </fieldset>
  );
}

const EMPTY_DRAFT = { rating: 0, body: "", title: "", name: "", email: "" };

type Attachment = { file: File; url: string };

/** Longest edge of an uploaded photo, in pixels. */
const PHOTO_MAX_EDGE = 2000;

/**
 * Redraws a picked photo as a JPEG. Besides bringing it under the size limit,
 * this drops the file's metadata — phone photos carry the GPS position they
 * were taken at, and this one is going onto a public page.
 */
async function toJpeg(picked: File): Promise<File | null> {
  // Chrome can't draw an iPhone photo (HEIC); it is decoded to a JPEG first.
  const file = await withoutHeic(picked);
  if (!(file instanceof File)) return null;
  const source = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = source;
    await image.decode();

    const scale = Math.min(
      1,
      PHOTO_MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);

    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(source);
  }
}

async function upload(kind: ReviewMediaKind, file: File): Promise<string> {
  const staged = await startReviewUpload(kind, file.type, file.size);
  if ("error" in staged) throw new Error(staged.error);

  await uploadToShopify(staged.target, file);

  const finished = await finishReviewUpload(kind, staged.target.resourceUrl);
  if ("error" in finished) throw new Error(finished.error);
  return finished.id;
}

const TILE =
  "relative aspect-square overflow-hidden rounded-card";
const ADD_TILE = cn(
  TILE,
  "flex cursor-pointer flex-col items-center justify-center gap-1 border border-dashed border-ink-300 " +
    "bg-white text-[0.6875rem] font-medium text-ink-600 transition-colors hover:border-ink-950 hover:text-ink-950 " +
    "has-focus-visible:outline-2 has-focus-visible:outline-brand-500",
);

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-ink-950/70 text-white backdrop-blur-sm transition-colors hover:bg-ink-950"
    >
      <CloseIcon aria-hidden="true" className="size-3" />
    </button>
  );
}

function MediaPicker({
  photos,
  video,
  problem,
  onAddPhotos,
  onAddVideo,
  onRemovePhoto,
  onRemoveVideo,
}: {
  photos: Attachment[];
  video: Attachment | null;
  problem: string | null;
  onAddPhotos: (files: File[]) => void;
  onAddVideo: (file: File) => void;
  onRemovePhoto: (photo: Attachment) => void;
  onRemoveVideo: () => void;
}) {
  return (
    <fieldset>
      <legend className={LABEL}>
        Photos or a video <span className="font-normal text-ink-500">(optional)</span>
      </legend>
      <div className="mt-1.5 grid grid-cols-4 gap-2">
        {photos.map((photo, index) => (
          <div key={photo.url} className={cn(TILE, "bg-ink-100")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a local blob: preview */}
            <img src={photo.url} data-clarity-mask="true" alt={`Photo ${index + 1}`} className="size-full object-cover" />
            <RemoveButton label={`Remove photo ${index + 1}`} onClick={() => onRemovePhoto(photo)} />
          </div>
        ))}
        {video ? (
          <div className={cn(TILE, "bg-ink-900")}>
            <video src={video.url} data-clarity-mask="true" muted playsInline className="size-full object-cover" />
            <span className="pointer-events-none absolute bottom-1 left-1 rounded-full bg-ink-950/70 px-2 py-0.5 text-[0.625rem] font-medium text-white">
              Video
            </span>
            <RemoveButton label="Remove video" onClick={onRemoveVideo} />
          </div>
        ) : null}

        {photos.length < MAX_REVIEW_PHOTOS ? (
          <label className={ADD_TILE}>
            <input
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              className="sr-only"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (files.length) onAddPhotos(files);
              }}
            />
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1L9 4h6l1.5 2h1A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" />
              <circle cx="12" cy="12.5" r="3.5" />
            </svg>
            Add photo
          </label>
        ) : null}

        {!video ? (
          <label className={ADD_TILE}>
            <input
              type="file"
              accept={VIDEO_ACCEPT}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) onAddVideo(file);
              }}
            />
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="6" width="12.5" height="12" rx="2.5" />
              <path d="m15.500 10.5 5.5-3v9l-5.500-3" />
            </svg>
            Add video
          </label>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="mt-2 text-xs text-brand-700">
          {problem}
        </p>
      ) : (
        <p className="mt-2 text-xs text-ink-500">
          Up to {MAX_REVIEW_PHOTOS} photos and one video (max 50 MB).
        </p>
      )}
    </fieldset>
  );
}

/**
 * A "Write a review" button and the dialog it opens. With `invite`, a row of
 * stars sits above the button and opens the form with that rating filled in.
 */
export function WriteReview({
  handle,
  invite = false,
  className,
}: {
  handle: string;
  invite?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(0);
  // Held here rather than in the form: the overlay unmounts its children when
  // it closes, and a stray tap on the backdrop shouldn't throw away a review.
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [photos, setPhotos] = useState<Attachment[]>([]);
  const [video, setVideo] = useState<Attachment | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [result, setResult] = useState<ReviewResult | null>(null);
  /** What the submit button says while a review is on its way; null when idle. */
  const [progress, setProgress] = useState<string | null>(null);
  const pending = progress !== null;
  // Ids of files already uploaded, so trying again after a failure doesn't
  // send them a second time.
  const uploaded = useRef(new Map<File, string>());

  const previews = useRef<Attachment[]>([]);
  useEffect(() => {
    previews.current = video ? [...photos, video] : photos;
  }, [photos, video]);
  useEffect(
    () => () => previews.current.forEach((item) => URL.revokeObjectURL(item.url)),
    [],
  );

  async function addPhotos(files: File[]) {
    setProblem(null);
    setPreparing(true);
    const room = MAX_REVIEW_PHOTOS - photos.length;
    if (files.length > room) setProblem(`You can add up to ${MAX_REVIEW_PHOTOS} photos.`);

    const added: Attachment[] = [];
    for (const picked of files.slice(0, room)) {
      const file = await toJpeg(picked);
      if (file) added.push({ file, url: URL.createObjectURL(file) });
      else setProblem("We couldn't read one of those photos. Try a JPG, PNG or HEIC.");
    }
    setPhotos((current) => [...current, ...added].slice(0, MAX_REVIEW_PHOTOS));
    setPreparing(false);
  }

  function addVideo(file: File) {
    const checked = checkReviewFile("video", file.type, file.size);
    if ("error" in checked) return setProblem(checked.error);
    setProblem(null);
    setVideo({ file, url: URL.createObjectURL(file) });
  }

  function removePhoto(photo: Attachment) {
    URL.revokeObjectURL(photo.url);
    setProblem(null);
    setPhotos((current) => current.filter((item) => item !== photo));
  }

  function removeVideo() {
    if (video) URL.revokeObjectURL(video.url);
    setProblem(null);
    setVideo(null);
  }

  const close = useCallback(() => {
    if (!pending) setOpen(false);
  }, [pending]);

  const sent = result?.status === "sent";
  const update =
    (field: "body" | "title" | "name" | "email") =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { value } = event.target;
      setDraft((current) => ({ ...current, [field]: value }));
    };

  // Submitted by hand rather than through `action={…}`: the files go up first,
  // and a form action would reset the fields when the server sends back an error.
  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || preparing) return;
    const formData = new FormData(event.currentTarget);
    setResult(null);

    const files: { kind: ReviewMediaKind; file: File; label: string }[] = [
      ...photos.map(({ file }, index) => ({
        kind: "photo" as const,
        file,
        label:
          photos.length > 1
            ? `Uploading photo ${index + 1} of ${photos.length}…`
            : "Uploading photo…",
      })),
      ...(video
        ? [{ kind: "video" as const, file: video.file, label: "Uploading video…" }]
        : []),
    ];

    try {
      for (const { kind, file, label } of files) {
        setProgress(label);
        let id = uploaded.current.get(file);
        if (!id) {
          id = await upload(kind, file);
          uploaded.current.set(file, id);
        }
        formData.append(kind === "photo" ? "photoId" : "videoId", id);
      }
    } catch (error) {
      console.error(error);
      setProgress(null);
      setResult({
        status: "error",
        message: "We couldn't upload your files. Check your connection and try again.",
      });
      return;
    }

    setProgress("Sending…");
    try {
      setResult(await submitReview(handle, formData));
    } catch {
      setResult({
        status: "error",
        message: "We couldn't send your review. Please try again in a minute.",
      });
    }
    setProgress(null);
  }

  const dialogProps = {
    "aria-haspopup": "dialog",
    "aria-expanded": open,
  } as const;

  return (
    <div className={className}>
      {sent ? (
        <p role="status" className="text-sm font-medium text-ink-900">
          Thanks for your review. It&apos;ll show up here once it&apos;s published.
        </p>
      ) : invite ? (
        <>
          <div className="flex justify-center" onPointerLeave={() => setHovered(0)}>
            {STARS.map((stars) => (
              <button
                key={stars}
                type="button"
                {...dialogProps}
                aria-label={`Rate ${starLabel(stars)}`}
                onPointerEnter={() => setHovered(stars)}
                onClick={() => {
                  setDraft((current) => ({ ...current, rating: stars }));
                  setHovered(0);
                  setOpen(true);
                }}
                className="grid size-12 place-items-center rounded-full sm:size-14"
              >
                <Star
                  className={cn(
                    "size-9 transition duration-200 ease-out-soft sm:size-10",
                    stars <= hovered ? "text-brand-500" : "text-ink-200",
                    stars === hovered && "motion-safe:scale-110",
                  )}
                />
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="secondary"
            {...dialogProps}
            onClick={() => setOpen(true)}
            className="mt-5 w-full sm:w-auto"
          >
            Write a review
          </Button>
        </>
      ) : (
        <Button
          type="button"
          variant="secondary"
          {...dialogProps}
          onClick={() => setOpen(true)}
          className="w-full"
        >
          Write a review
        </Button>
      )}

      <Overlay
        open={open}
        onClose={close}
        label="Write a review"
        side="center"
        className="z-70 p-3"
        panelClassName="max-h-[calc(100svh-1.5rem)] w-full max-w-md overflow-hidden rounded-card bg-paper text-left shadow-lift"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 bg-ink-950 px-4 py-3.5 text-paper sm:px-6">
          <h2 className="font-display text-2xl leading-none sm:text-3xl">
            Write a review
          </h2>
          <button
            type="button"
            onClick={close}
            disabled={pending}
            aria-label="Close review form"
            className="grid size-11 shrink-0 place-items-center rounded-full border border-white/25 text-paper transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            <CloseIcon aria-hidden="true" className="size-4" />
          </button>
        </header>

        {sent ? (
          <div role="status" className="px-6 py-12 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/10 text-success">
              <CheckIcon aria-hidden="true" className="size-7 animate-tick-in" />
            </span>
            <p className="mt-5 font-display text-3xl text-ink-950">
              Thanks for your review
            </p>
            <p className="mt-2 text-sm text-ink-600">
              It&apos;ll show up here once it&apos;s published.
            </p>
            <Button type="button" variant="secondary" onClick={close} className="mt-6 min-w-32">
              Done
            </Button>
          </div>
        ) : (
          <form
            onSubmit={onSubmit}
            className="space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6"
          >
            <StarPicker
              rating={draft.rating}
              onChange={(rating) => setDraft((current) => ({ ...current, rating }))}
            />

            <label className="block space-y-1.5">
              <span className={LABEL}>Your review</span>
              <textarea
                name="body"
                required
                maxLength={3000}
                rows={4}
                value={draft.body}
                onChange={update("body")}
                placeholder="How's the print? How does it look on your wall?"
                className={cn(INPUT, "resize-none")}
              />
            </label>

            <label className="block space-y-1.5">
              <span className={LABEL}>
                Title <span className="font-normal text-ink-500">(optional)</span>
              </span>
              <input
                name="title"
                maxLength={120}
                value={draft.title}
                onChange={update("title")}
                placeholder="Sum it up in a line"
                className={INPUT}
              />
            </label>

            <MediaPicker
              photos={photos}
              video={video}
              problem={problem}
              onAddPhotos={addPhotos}
              onAddVideo={addVideo}
              onRemovePhoto={removePhoto}
              onRemoveVideo={removeVideo}
            />

            <label className="block space-y-1.5">
              <span className={LABEL}>Name</span>
              <input
                name="name"
                required
                maxLength={80}
                autoComplete="name"
                value={draft.name}
                onChange={update("name")}
                className={INPUT}
              />
            </label>

            <label className="block space-y-1.5">
              <span className={LABEL}>
                Email <span className="font-normal text-ink-500">(not shown on the site)</span>
              </span>
              <input
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                value={draft.email}
                onChange={update("email")}
                className={INPUT}
              />
            </label>

            <div aria-hidden="true" className="hidden">
              <input name="website" tabIndex={-1} autoComplete="off" />
            </div>

            {result?.status === "error" ? (
              <p role="alert" className="text-sm text-brand-700">
                {result.message}
              </p>
            ) : null}

            <Button type="submit" disabled={pending || preparing} className="w-full">
              {progress ?? (preparing ? "Preparing photos…" : "Submit review")}
            </Button>
          </form>
        )}
      </Overlay>
    </div>
  );
}
