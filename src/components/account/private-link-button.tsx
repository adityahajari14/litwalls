"use client";

/**
 * Opens a customer's own page or file (courier tracking, their photo) in a new
 * tab. A button rather than a link because Microsoft Clarity records the full
 * address of every link clicked, even inside a masked element.
 */
export function PrivateLinkButton({
  url,
  label,
  className,
  children,
}: {
  url: string;
  /** For screen readers, when the content is only an image. */
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className={className}
      onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
    >
      {children}
    </button>
  );
}
