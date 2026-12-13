import type { ImageMetadata } from "astro";
import endOfSummer from "../assets/paintings/end-of-summer.jpg";
import endOfDayAutumn from "../assets/paintings/end-of-day-autumn.jpg";
import sunsetSnow from "../assets/paintings/sunset-snow.jpg";
import thawSunset from "../assets/paintings/thaw-sunset.jpg";
import snowOvercast from "../assets/paintings/snow-overcast.jpg";
import stackOfWheat from "../assets/paintings/stack-of-wheat.jpg";
import waterLilyPond from "../assets/paintings/water-lily-pond.jpg";
import waterlooBridge from "../assets/paintings/waterloo-bridge.jpg";

// Claude Monet, public domain. Scans by the Art Institute of Chicago
// (CC0), via Wikimedia Commons.
export type Painting = {
  image: ImageMetadata;
  title: string;
  year: string;
  alt: string;
  position: string;
};

const monet = (image: ImageMetadata, title: string, year: string, alt: string, position = "50% 50%"): Painting => ({
  image,
  title,
  year,
  alt,
  position,
});

export const PAINTINGS = {
  endOfSummer: monet(endOfSummer, "Stacks of Wheat (End of Summer)", "1890–91", "Two wheat stacks in a field under a pale summer sky.", "50% 62%"),
  endOfDayAutumn: monet(endOfDayAutumn, "Stacks of Wheat (End of Day, Autumn)", "1890–91", "Wheat stacks glowing red at the end of an autumn day.", "50% 60%"),
  sunsetSnow: monet(sunsetSnow, "Stacks of Wheat (Sunset, Snow Effect)", "1890–91", "Snow-covered wheat stacks under an orange winter sunset.", "50% 55%"),
  thawSunset: monet(thawSunset, "Stack of Wheat (Thaw, Sunset)", "1890–91", "A single wheat stack at sunset as the snow thaws.", "50% 55%"),
  snowOvercast: monet(snowOvercast, "Stack of Wheat (Snow Effect, Overcast Day)", "1890–91", "A wheat stack in a snowy field on an overcast day.", "50% 50%"),
  stackOfWheat: monet(stackOfWheat, "Stack of Wheat", "1890–91", "A single wheat stack against a blue winter landscape.", "50% 52%"),
  waterLilyPond: monet(waterLilyPond, "Water Lily Pond", "1900", "A Japanese footbridge over a pond full of water lilies.", "50% 40%"),
  waterlooBridge: monet(waterlooBridge, "Waterloo Bridge, Gray Weather", "1900", "Waterloo Bridge in London, hazy in grey weather.", "50% 58%"),
} satisfies Record<string, Painting>;

// One painting per sidebar group, in order, so each part of the docs keeps
// its own season.
export const GROUP_PAINTINGS: Painting[] = [PAINTINGS.endOfSummer, PAINTINGS.endOfDayAutumn, PAINTINGS.sunsetSnow];
