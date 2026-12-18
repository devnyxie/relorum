import type { ImageMetadata } from "astro";
import endOfDayAutumn from "../assets/paintings/end-of-day-autumn.jpg";
import sunsetSnow from "../assets/paintings/sunset-snow.jpg";
import thawSunset from "../assets/paintings/thaw-sunset.jpg";
import snowOvercast from "../assets/paintings/snow-overcast.jpg";
import stackOfWheat from "../assets/paintings/stack-of-wheat.jpg";
import waterLilyPond from "../assets/paintings/water-lily-pond.jpg";
import waterlooBridge from "../assets/paintings/waterloo-bridge.jpg";
import windSweptSands from "../assets/paintings/wind-swept-sands.jpg";
import onTheNile from "../assets/paintings/on-the-nile.jpg";
import ravineNearBiskra from "../assets/paintings/ravine-near-biskra.jpg";
import newMexicoHills from "../assets/paintings/new-mexico-hills.jpg";
import mistRisingSunset from "../assets/paintings/mist-rising-sunset.jpg";
import innessSunset from "../assets/paintings/inness-sunset.jpg";
import smallBeachSunrise from "../assets/paintings/small-beach-sunrise.jpg";
import vernetMorning from "../assets/paintings/vernet-morning.jpg";
import viewOfCotopaxi from "../assets/paintings/view-of-cotopaxi.jpg";

// Public domain, from the Art Institute of Chicago's open-access collection
// (CC0 scans).
export type Painting = {
  image: ImageMetadata;
  title: string;
  artist: string;
  year: string;
  alt: string;
  position: string;
};

const painting = (
  image: ImageMetadata,
  title: string,
  artist: string,
  year: string,
  alt: string,
  position = "50% 50%",
): Painting => ({ image, title, artist, year, alt, position });

const MONET = "Claude Monet";

export const PAINTINGS = {
  endOfDayAutumn: painting(endOfDayAutumn, "Stacks of Wheat (End of Day, Autumn)", MONET, "1890–91", "Wheat stacks glowing red at the end of an autumn day.", "50% 60%"),
  sunsetSnow: painting(sunsetSnow, "Stacks of Wheat (Sunset, Snow Effect)", MONET, "1890–91", "Snow-covered wheat stacks under an orange winter sunset.", "50% 55%"),
  thawSunset: painting(thawSunset, "Stack of Wheat (Thaw, Sunset)", MONET, "1890–91", "A single wheat stack at sunset as the snow thaws.", "50% 55%"),
  snowOvercast: painting(snowOvercast, "Stack of Wheat (Snow Effect, Overcast Day)", MONET, "1890–91", "A wheat stack in a snowy field on an overcast day.", "50% 50%"),
  stackOfWheat: painting(stackOfWheat, "Stack of Wheat", MONET, "1890–91", "A single wheat stack against a blue winter landscape.", "50% 52%"),
  waterLilyPond: painting(waterLilyPond, "Water Lily Pond", MONET, "1900", "A Japanese footbridge over a pond full of water lilies.", "50% 40%"),
  waterlooBridge: painting(waterlooBridge, "Waterloo Bridge, Gray Weather", MONET, "1900", "Waterloo Bridge in London, hazy in grey weather.", "50% 58%"),
  windSweptSands: painting(windSweptSands, "Wind-Swept Sands", "William Merritt Chase", "1894", "Pale sand dunes with tufts of grass under a cloudy sky.", "50% 70%"),
  onTheNile: painting(onTheNile, "On the Nile", "Eugène Fromentin", "1871", "Boats with tall sails moored on a sandy bank of the Nile at dusk.", "50% 88%"),
  ravineNearBiskra: painting(ravineNearBiskra, "Ravine Near Biskra", "Victor Pierre Huguet", "c. 1895", "Riders crossing a stream in a desert ravine under a glowing evening sky.", "50% 35%"),
  newMexicoHills: painting(newMexicoHills, "Landscape No. 3, Cash Entry Mines, New Mexico", "Marsden Hartley", "1920", "Rounded pink and ochre desert hills under a pale sky.", "50% 45%"),
  mistRisingSunset: painting(mistRisingSunset, "Mist Rising at Sunset in the Catskills", "Sanford Robinson Gifford", "c. 1861", "Orange clouds over a dark, misty forest at sunset.", "50% 35%"),
  innessSunset: painting(innessSunset, "Landscape, Sunset", "George Inness", "1887–89", "A red sunset glowing through trees across a dark meadow.", "50% 40%"),
  smallBeachSunrise: painting(smallBeachSunrise, "Cliffs on the Sea Coast: Small Beach, Sunrise", "Gustave Courbet", "1865", "A quiet beach below green cliffs in soft morning light.", "50% 78%"),
  vernetMorning: painting(vernetMorning, "Morning", "Claude Joseph Vernet", "1760", "Fishermen on the rocks of a harbour as the morning mist lifts.", "50% 45%"),
  viewOfCotopaxi: painting(viewOfCotopaxi, "View of Cotopaxi", "Frederic Edwin Church", "1857", "A snow-capped volcano above a tropical valley and waterfall.", "50% 40%"),
} satisfies Record<string, Painting>;

// Every docs page has its own painting; the build fails for one that doesn't.
const DOC_PAINTINGS: Record<string, Painting> = {
  introduction: PAINTINGS.mistRisingSunset,
  install: PAINTINGS.onTheNile,
  "enable-banking": PAINTINGS.viewOfCotopaxi,
  "first-steps": PAINTINGS.smallBeachSunrise,
  configuration: PAINTINGS.newMexicoHills,
  "sign-in": PAINTINGS.vernetMorning,
  "place-data": PAINTINGS.ravineNearBiskra,
  updating: PAINTINGS.endOfDayAutumn,
  backups: PAINTINGS.thawSunset,
  https: PAINTINGS.innessSunset,
  troubleshooting: PAINTINGS.windSweptSands,
  "how-sync-works": PAINTINGS.sunsetSnow,
  commands: PAINTINGS.stackOfWheat,
  development: PAINTINGS.waterlooBridge,
};

export function docPainting(id: string): Painting {
  const found = DOC_PAINTINGS[id];
  if (!found) throw new Error(`docs page "${id}" has no painting: add it to DOC_PAINTINGS in src/lib/paintings.ts`);
  return found;
}
