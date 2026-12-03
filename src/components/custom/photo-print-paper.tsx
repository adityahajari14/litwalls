import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/lib/cn";
import type { PhotoPrintFormat } from "@/lib/custom-products";

export function PhotoPrintPaper({
  format,
  className,
  style,
  children,
}: {
  format: PhotoPrintFormat;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const ratio = format.widthMm / format.heightMm;
  const { side, top, bottom } = format.border;

  return (
    <div
      className={cn("relative w-full overflow-hidden bg-white", className)}
      style={{ ...style, aspectRatio: ratio }}
    >
      <div
        className="absolute overflow-hidden"
        style={{ inset: `${top * ratio * 100}% ${side * 100}% ${bottom * ratio * 100}%` }}
      >
        {children}
      </div>
    </div>
  );
}
