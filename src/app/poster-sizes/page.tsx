import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/json-ld";
import { SizeGuide } from "@/components/product/size-guide";
import { Container } from "@/components/ui/container";
import { PRINT_SIZES } from "@/lib/custom-poster";
import { priceGroup } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { SPLIT_PATH } from "@/lib/split-seo";

/**
 * The size guide as a page of its own, for searches like "a3 vs a4 poster"
 * and "13x19 poster size in cm". Every number is derived from PRINT_SIZES and
 * the price list; the advice repeats what the FAQ already tells shoppers.
 */
export const metadata: Metadata = pageMetadata({
  title: "Poster Size Guide – A5, A4, A3 & 13×19 in cm and Inches",
  description:
    "Compare poster sizes A5, A4, A3 and 13×19 inches in mm, cm and inches, see which size suits a desk, a wall or above a bed, and how big a 3-piece split poster is.",
  path: "/poster-sizes",
});

/** Where each size works. Mirrors the FAQ answer on sizes. */
const ADVICE: Record<string, string> = {
  A5: "A desk, a shelf, or one frame in a gallery cluster.",
  A4: "The safe default for most walls.",
  A3: "The statement size. Pick it if the poster is going above a bed or sofa.",
  "13x19": "The largest size we print.",
};

const mm = (value: string) =>
  value.split(" × ").map((edge) => Number.parseInt(edge, 10)) as [number, number];
const cm = (millimetres: number) => (millimetres / 10).toFixed(1).replace(/\.0$/, "");
const inches = (millimetres: number) => (millimetres / 25.4).toFixed(1).replace(/\.0$/, "");

const posterGroup = priceGroup("poster");
const splitGroup = priceGroup("split");

const ROWS = PRINT_SIZES.map((size) => {
  const [width, height] = mm(size.mm);
  const tier = posterGroup?.tiers.find((entry) => entry.dimensions === size.mm);
  return {
    id: size.id,
    label: size.label.replaceAll('"', "″"),
    width,
    height,
    price: tier?.price ?? null,
    advice: ADVICE[size.id] ?? "",
  };
});

const SPLIT_SIZES = PRINT_SIZES.filter((size) =>
  splitGroup?.tiers.some((tier) => tier.label.replaceAll('"', "″") === size.label.replaceAll('"', "″")),
);

const SPLIT_ROWS = SPLIT_SIZES.map((size) => {
  const [width, height] = mm(size.mm);
  const tier = splitGroup?.tiers.find(
    (entry) => entry.label.replaceAll('"', "″") === size.label.replaceAll('"', "″"),
  );
  return {
    id: size.id,
    label: size.label.replaceAll('"', "″"),
    width,
    height,
    price: tier?.price ?? null,
  };
});

const byId = (id: string) => ROWS.find((row) => row.id === id);
const a4 = byId("A4");
const a3 = byId("A3");
const big = byId("13x19");

/** Plain-text questions, answered with the same numbers as the tables. */
const FAQS = [
  a4 && {
    question: "What size is an A4 poster?",
    answer: `An A4 poster is ${a4.width} × ${a4.height} mm, which is ${cm(a4.width)} × ${cm(a4.height)} cm or about ${inches(a4.width)} × ${inches(a4.height)} inches.`,
  },
  a3 && {
    question: "What size is an A3 poster?",
    answer: `An A3 poster is ${a3.width} × ${a3.height} mm, which is ${cm(a3.width)} × ${cm(a3.height)} cm or about ${inches(a3.width)} × ${inches(a3.height)} inches. It is twice the area of A4.`,
  },
  a3 && big && {
    question: "Is 13×19 bigger than A3?",
    answer: `Yes. A 13×19 inch poster is ${big.width} × ${big.height} mm (${cm(big.width)} × ${cm(big.height)} cm), against ${a3.width} × ${a3.height} mm for A3, so it is wider and taller.`,
  },
  {
    question: "Which poster size should I choose?",
    answer:
      "A5 suits a desk or a gallery cluster. A4 is the safe default for most walls. A3 is the statement size: pick it if the poster is going above a bed or sofa. 13×19 inches is the largest we print. Split posters spread one image across three panels for a wider wall.",
  },
].filter((item): item is { question: string; answer: string } => Boolean(item));

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: item.answer },
  })),
};

const breadcrumbSchema = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
    { "@type": "ListItem", position: 2, name: "Poster size guide", item: absoluteUrl("/poster-sizes") },
  ],
};

const cell = "border-b border-ink-200 px-3 py-3 text-left align-top";
/** Measurements and prices read as one unit, so they never wrap mid-figure. */
const figure = `${cell} whitespace-nowrap`;
const link = "font-medium text-brand-700 underline underline-offset-4";

export default function PosterSizesPage() {
  return (
    <Container className="py-12 lg:py-16">
      <JsonLd data={faqSchema} />
      <JsonLd data={breadcrumbSchema} />

      <header className="max-w-2xl">
        <p className="text-xs font-semibold tracking-[0.18em] text-brand-600 uppercase">
          Size guide
        </p>
        <h1 className="mt-3 font-display text-5xl text-ink-950 sm:text-6xl">
          Poster sizes
        </h1>
        <p className="mt-4 text-lg text-ink-600 text-pretty">
          Every poster comes in {ROWS.map((row) => row.label).join(", ")}, all
          printed on 300gsm matte paper. Here is how they compare, and where
          each one works.
        </p>
      </header>

      <section aria-labelledby="sizes-compare" className="mt-12 max-w-3xl">
        <h2 id="sizes-compare" className="font-display text-3xl text-ink-950">
          The four sizes, side by side
        </h2>
        <div className="mt-5">
          <SizeGuide sizes={PRINT_SIZES} />
        </div>

        <div className="mt-8 overflow-x-auto rounded-card border border-ink-200 bg-white">
          <table className="w-full min-w-[36rem] border-collapse text-sm text-ink-700">
            <caption className="sr-only">Poster sizes in millimetres, centimetres and inches</caption>
            <thead className="bg-paper text-xs font-semibold tracking-wide text-ink-950 uppercase">
              <tr>
                <th scope="col" className={cell}>Size</th>
                <th scope="col" className={cell}>mm</th>
                <th scope="col" className={cell}>cm</th>
                <th scope="col" className={cell}>Inches (approx.)</th>
                <th scope="col" className={cell}>Price</th>
                <th scope="col" className={cell}>Best for</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {ROWS.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className={`${figure} font-semibold text-ink-950`}>{row.label}</th>
                  <td className={figure}>{row.width} × {row.height}</td>
                  <td className={figure}>{cm(row.width)} × {cm(row.height)}</td>
                  <td className={figure}>{inches(row.width)} × {inches(row.height)}</td>
                  <td className={figure}>{row.price !== null ? `₹${row.price}` : "–"}</td>
                  <td className={`${cell} min-w-48`}>{row.advice}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-ink-600 text-pretty">
          Posters come with a thin white border, or without one if you prefer.
          On A5, A4 and A3 the border adds 3 to 6 mm on each side of the size
          above. A 13&quot; × 19&quot; without a border measures 12.5&quot; ×
          18.5&quot;.
        </p>
      </section>

      {SPLIT_ROWS.length > 0 ? (
        <section aria-labelledby="sizes-split" className="mt-14 max-w-3xl">
          <h2 id="sizes-split" className="font-display text-3xl text-ink-950">
            Split poster sizes
          </h2>
          <p className="mt-3 text-ink-600 text-pretty">
            A{" "}
            <Link href={SPLIT_PATH} className={link}>split poster</Link>{" "}
            is one image across three panels that hang side by side. Panels are
            trimmed by hand and have no border, so each can vary slightly from
            the size listed. The set width below is the three panels without the
            gaps you leave between them.
          </p>
          <div className="mt-5">
            <SizeGuide sizes={SPLIT_SIZES} panels={3} />
          </div>
          <div className="mt-8 overflow-x-auto rounded-card border border-ink-200 bg-white">
            <table className="w-full min-w-[30rem] border-collapse text-sm text-ink-700">
              <caption className="sr-only">Split poster panel and set sizes</caption>
              <thead className="bg-paper text-xs font-semibold tracking-wide text-ink-950 uppercase">
                <tr>
                  <th scope="col" className={cell}>Panel size</th>
                  <th scope="col" className={cell}>Each panel (cm)</th>
                  <th scope="col" className={cell}>Set of 3, approx. (cm)</th>
                  <th scope="col" className={cell}>Price per set</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {SPLIT_ROWS.map((row) => (
                  <tr key={row.id}>
                    <th scope="row" className={`${figure} font-semibold text-ink-950`}>{row.label}</th>
                    <td className={figure}>{cm(row.width)} × {cm(row.height)}</td>
                    <td className={figure}>{cm(row.width * 3)} × {cm(row.height)}</td>
                    <td className={figure}>{row.price !== null ? `₹${row.price}` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="sizes-faq" className="mt-14 max-w-3xl">
        <h2 id="sizes-faq" className="font-display text-3xl text-ink-950">
          Size questions
        </h2>
        <dl className="mt-4 divide-y divide-ink-200 border-y border-ink-200">
          {FAQS.map((item) => (
            <div key={item.question} className="py-5">
              <dt className="font-medium text-ink-950">{item.question}</dt>
              <dd className="mt-2 text-ink-600 text-pretty">{item.answer}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 text-ink-600 text-pretty">
          Found your size?{" "}
          <Link href="/products" className={link}>Browse all posters</Link>, or{" "}
          <Link href="/custom" className={link}>print your own photo</Link>.
        </p>
      </section>
    </Container>
  );
}
