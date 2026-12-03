import { PRINT_SIZES } from "@/lib/custom-poster";

import styles from "./size-guide.module.css";

export function SizeGuide({
  sizes = PRINT_SIZES,
  panels = 1,
}: {
  sizes?: ReadonlyArray<(typeof PRINT_SIZES)[number]>;
  panels?: number;
}) {
  const prints = sizes.map((size) => {
    const [width, height] = size.mm.split(" × ").map((edge) => Number.parseInt(edge, 10));
    return { ...size, width, height };
  });
  const widest = Math.max(...prints.map((print) => print.width));
  const tallest = Math.max(...prints.map((print) => print.height));

  return (
    <figure aria-label="Poster size comparison">
      <ul
        aria-label="Print dimensions"
        className={`${styles.chart} grid grid-rows-[1fr_auto] overflow-hidden rounded-card border border-ink-200`}
        style={{ gridTemplateColumns: `repeat(${prints.length}, minmax(0, 1fr))` }}
      >
        {prints.map((print) => (
          <li key={print.id} className="group/size row-span-2 grid min-w-0 grid-rows-subgrid">
            <div
              aria-hidden="true"
              className="flex items-end justify-center px-1 pt-6 sm:px-2 sm:pt-8"
            >
              <div
                className="grid gap-px sm:gap-0.5"
                style={{
                  width: `${(print.width / widest) * 85}%`,
                  maxWidth: `${((print.width * panels) / tallest) * 10}rem`,
                  aspectRatio: `${print.width * panels} / ${print.height}`,
                  gridTemplateColumns: `repeat(${panels}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: panels }, (_, index) => (
                  <span key={index} className={styles.sheet} />
                ))}
              </div>
            </div>

            <div className="border-e border-t border-ink-200 bg-white px-1 py-3 text-center group-last/size:border-e-0 sm:px-2 sm:py-4">
              <p className="font-display text-lg leading-none whitespace-nowrap text-ink-950 sm:text-[1.75rem]">
                {print.label.replaceAll('"', "″")}
              </p>
              <p className="mt-1 text-[10px]/4 font-semibold whitespace-nowrap text-ink-700 tabular-nums sm:text-xs">
                {print.width} × {print.height}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <figcaption className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs/5 text-ink-600">
        <span>{panels > 1 ? "Width × height per panel, in mm" : "Width × height in mm"}</span>
        <span>{panels > 1 ? `${panels} panels per set` : "Drawn at the same scale"}</span>
      </figcaption>
    </figure>
  );
}
