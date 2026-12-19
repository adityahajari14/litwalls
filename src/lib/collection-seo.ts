import { FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import { ENTRY_PRICE, priceGroup } from "@/lib/pricing";
import { describeFrom, sentences } from "@/lib/seo";

/**
 * Search copy for each collection page, keyed by Shopify handle.
 *
 * Collections are the pages that can rank for the head terms people actually
 * type ("anime posters", "f1 posters india", "marvel posters"), but Shopify
 * holds only a one-word title and no description for them. That gave
 * `<title>Marvel | Litwalls</title>`, an `h1` of "Marvel" and no meta
 * description at all.
 *
 * `subjects` names what the collection really stocks most of (counted from the
 * live catalogue on 2026-12-17). Keep it honest when the range changes: a
 * snippet promising a poster the page doesn't have costs the click back.
 * Never claim licensing, framing or anything not on the product page.
 */
type CollectionSeoEntry = {
  /** The `h1` and the head term, e.g. "Marvel Posters". */
  heading: string;
  /** `<title>`, without the brand suffix. Aim for 45–60 characters. */
  title: string;
  /** The most-stocked subjects, best known first. */
  subjects: string[];
  /** A short visible paragraph under the grid. Plain text. */
  intro: string;
  /** Meta description, when the "Heading: subjects & more" pattern reads badly. */
  description?: string;
};

const ENTRIES: Record<string, CollectionSeoEntry> = {
  anime: {
    heading: "Anime Posters",
    title: "Anime Posters – Naruto, One Piece & Demon Slayer",
    subjects: ["Naruto", "One Piece", "Demon Slayer", "Dragon Ball", "Studio Ghibli"],
    intro:
      "Anime posters for bedrooms, desks and gaming setups: Naruto and Pain, Zoro, Luffy and Gol D. Roger from One Piece, Goku, Demon Slayer's Rengoku, Inosuke and Zenitsu, Jujutsu Kaisen, Bleach, and Studio Ghibli scenes like My Neighbor Totoro and Spirited Away, plus films such as Your Name and A Silent Voice.",
  },
  f1: {
    heading: "F1 Posters",
    title: "F1 Posters – Ferrari, Red Bull, McLaren & Mercedes",
    subjects: ["Ferrari", "Red Bull", "Charles Leclerc", "Mercedes", "McLaren"],
    intro:
      "Formula 1 posters for race fans: team cars from Scuderia Ferrari, Red Bull Racing, Mercedes, McLaren and Williams, drivers including Charles Leclerc, Max Verstappen, Lewis Hamilton and Michael Schumacher, and art from F1 The Movie.",
  },
  cars: {
    heading: "Car Posters",
    title: "Car Posters – Porsche, Ferrari, BMW & JDM",
    subjects: ["Porsche", "Ferrari F40", "BMW M4", "Toyota Supra", "Nissan Skyline GT-R"],
    intro:
      "Car posters for a dream-garage wall: the Porsche 911 in GT3, GT3 RS, GT2 RS and RSR form, Ferrari F40, BMW M4 Competition, McLaren Senna GTR, and JDM icons like the Toyota Supra, Nissan Skyline GT-R and 240SX.",
  },
  marvel: {
    heading: "Marvel Posters",
    title: "Marvel Posters – Spider-Man, Iron Man & Avengers",
    subjects: ["Spider-Man", "Iron Man", "Moon Knight", "Captain America", "Loki"],
    intro:
      "Marvel posters for every fan, with the biggest range of Spider-Man posters we print, including Homecoming, Far From Home and Into the Spider-Verse. Also Iron Man, Moon Knight, Captain America, Loki, Thor, Doctor Strange, Doctor Doom, Deadpool, Daredevil, Thanos and Avengers: Infinity War.",
  },
  dc: {
    heading: "DC Posters",
    title: "DC Posters – Batman, Superman & The Flash",
    subjects: ["Batman", "Superman", "The Flash", "Wonder Woman", "Aquaman"],
    intro:
      "DC superhero posters led by Batman and The Dark Knight, with Superman, The Flash, Wonder Woman, Aquaman and Batman v Superman: Dawn of Justice.",
  },
  "movies-tv": {
    heading: "Movie & TV Show Posters",
    title: "Movie & TV Posters – Breaking Bad, Peaky Blinders",
    subjects: ["Breaking Bad", "Peaky Blinders", "Stranger Things", "Game of Thrones", "John Wick"],
    intro:
      "Posters from the films and series people rewatch: Breaking Bad, Peaky Blinders, Stranger Things, Game of Thrones, House of the Dragon, The Boys, Squid Game and The Last of Us, and films including John Wick, Fight Club, Joker, Oppenheimer, Drive and The Truman Show.",
  },
  music: {
    heading: "Music Posters",
    title: "Music Posters – Travis Scott, The Weeknd & More",
    subjects: ["Travis Scott", "The Weeknd", "Billie Eilish", "BTS", "Diljit Dosanjh"],
    intro:
      "Album art and artist posters: Travis Scott, The Weeknd, Billie Eilish, Justin Bieber, Eminem, Drake, Taylor Swift, Dua Lipa, Ed Sheeran, Alan Walker and Marshmello, K-pop from BTS and BLACKPINK, and Indian artists such as Diljit Dosanjh and Yo Yo Honey Singh.",
  },
  "video-games": {
    heading: "Video Game Posters",
    title: "Video Game Posters – GTA, Red Dead, Valorant & More",
    subjects: ["GTA VI", "Red Dead Redemption", "Valorant", "Need for Speed", "Ghost of Tsushima"],
    intro:
      "Gaming posters for your setup: Grand Theft Auto VI, GTA V and Vice City, Red Dead Redemption II, Valorant agents, Need for Speed Most Wanted and Underground, Call of Duty's Ghost, Resident Evil, Watch Dogs and Ghost of Tsushima.",
  },
  aesthetic: {
    heading: "Aesthetic Posters",
    title: "Aesthetic Posters – Landscapes & Minimal Room Decor",
    subjects: ["landscapes", "Japanese scenery", "minimal art"],
    intro:
      "Aesthetic posters for a calm room: soft landscapes, Japanese scenery and minimal art that sit well in a bedroom, study or hostel room, alone or in a gallery wall.",
  },
  motivational: {
    heading: "Motivational Posters",
    title: "Motivational Posters – Quotes for Study & Gym",
    subjects: ["Bruce Lee", "Muhammad Ali", "Virat Kohli", "Krishna", "discipline quotes"],
    intro:
      "Motivational posters and quote posters for a study table, gym or office: Bruce Lee, Muhammad Ali, Virat Kohli, Krishna, Gladiator, and lines on discipline and comebacks.",
  },
  "harry-potter": {
    heading: "Harry Potter Posters",
    title: "Harry Potter Posters – Wizarding World Wall Art",
    subjects: ["Harry Potter", "the Philosopher's Stone"],
    intro:
      "Harry Potter posters for Potterheads, including art from Harry Potter and the Philosopher's Stone and the wider wizarding world.",
  },
  "custom-prints": {
    heading: "Custom Posters & Photo Prints",
    title: "Custom Photo Prints – Retro, Pocket & Split Posters",
    subjects: ["custom posters", "custom split posters", "retro prints", "mini pocket prints"],
    description: `Print your own photo as a custom poster, split poster, retro prints or mini pocket prints. Upload, crop and preview online. Delivered across India.`,
    intro:
      "Print your own photo or artwork as a wall poster, a three-panel split poster, retro prints or mini pocket prints. Upload from your phone, crop and preview it at the size you choose, and we print it on the same 300gsm matte paper as the rest of our range.",
  },
};

export type CollectionSeo = {
  heading: string;
  title: string;
  description: string;
  intro: string | null;
};

const posterSizes = priceGroup("poster")
  ?.tiers.map((tier) => tier.label)
  .join(", ");

/**
 * "Heading: subject, subject & more." with as many subjects as leave room for
 * the price line after it, so the lead is never cut in half.
 */
function fittingLead(heading: string, subjects: string[]): string {
  const room = 160 - " 300gsm matte, from ₹999.".length;
  for (let count = subjects.length; count > 1; count--) {
    const lead = `${heading}: ${subjects.slice(0, count).join(", ")} & more.`;
    if (lead.length <= room) return lead;
  }
  return `${heading}: ${subjects.slice(0, 1).join(", ")} & more.`;
}

/**
 * Title, description, heading and intro for a collection.
 *
 * Handles not in the map — a collection added in Shopify later — fall back to
 * "<Title> Posters" and Shopify's own description, so a new collection still
 * gets a keyworded title on its first day.
 */
export function collectionSeo(collection: {
  handle: string;
  title: string;
  description: string;
}): CollectionSeo {
  const entry = ENTRIES[collection.handle];
  const heading =
    entry?.heading ??
    (/posters?$/i.test(collection.title.trim())
      ? collection.title.trim()
      : `${collection.title.trim()} Posters`);

  const lead = entry
    ? `${heading}: ${entry.subjects.join(", ")} & more.`
    : collection.description.trim() || `Shop ${heading.toLowerCase()} online in India.`;

  // Whole sentences only: what doesn't fit is left out, never cut in half.
  const description = describeFrom(
    entry?.description
      ? sentences(entry.description)
      : [
          entry ? fittingLead(heading, entry.subjects) : lead,
          `300gsm matte, from ₹${ENTRY_PRICE}.`,
          `Free delivery over ₹${FREE_SHIPPING_THRESHOLD}.`,
          "COD available.",
        ],
  );

  const sizeLine = posterSizes
    ? ` Every poster is printed to order on 300gsm matte paper in ${posterSizes}, from ₹${ENTRY_PRICE}, and ships rolled in a tube anywhere in India.`
    : "";

  return {
    heading,
    title: entry?.title ?? `${heading} Online in India`,
    description,
    intro: entry ? `${entry.intro}${sizeLine}` : collection.description.trim() || null,
  };
}
