import { describe, expect, it } from "vitest";
import { Banknote, Coffee, Lightbulb, ShoppingBag } from "lucide-react";
import { resolveItemIcon, suggestedIconsFor } from "./icon-map";

// Real merchant names from bank transactions and Foursquare places.
function iconOf(name: string) {
  const icon = resolveItemIcon({ name, type: "consumable" });
  return icon.kind === "brand-svg" ? icon.src.split("/")[2] : icon.kind === "generic" ? icon.Icon : icon.kind;
}

describe("resolveItemIcon brand logos", () => {
  it.each([
    ["Żabka", "zabka"],
    ["ZABKA Z1234 K.1", "zabka"],
    ['"Żabka" Sklep', "zabka"],
    ["Žabka", "zabka"],
    ["Help.hbomax.com", "hbo-max"],
    ["Media Markt P507 K.101", "mediamarkt"],
    ["MediaMarkt", "mediamarkt"],
    ["Pizza Hut Express", "pizza-hut"],
    ["Kodak Express", "kodak"],
    ["Uber Eats", "uber-eats"],
    ["Google Play", "google-play"],
    ["Discord Nitro", "discord"],
    ["Orange Polska S.A.", "orange"],
    ["Orange (mobile/internet)", "orange"],
    ["Supermarkety Drogeryjne Rossmann Sp. z o.o.", "rossmann"],
    ["Sklep Carrefour Express", "carrefour"],
    ["DPD Pickup - nadania i odbiory paczek", "dpd"],
    ["H&M", "handm"],
    ["McDonald’s", "mcdonald-s"],
    ["Intermarché", "intermarche"],
    ["Lidl", "lidl"],
    ["Spotify", "spotify"],
  ])("%s → %s", (name, slug) => {
    expect(iconOf(name)).toBe(slug);
  });
});

describe("resolveItemIcon keeps the wrong logo off", () => {
  it.each([
    "Kuchnia Marche Express",
    "Express Oriental",
    "rtv euro agd (on-line)",
    "Getin Noble Bank S.A. Punkt Obsługi Klienta",
    "Automat DHL POP BOX",
    "Fresh Market",
    "Planet Cash",
    "C&A",
    "X-kom Sp. Z O. O.",
    "Dr.Max",
  ])("%s", (name) => {
    expect(typeof iconOf(name)).not.toBe("string");
  });
});

describe("resolveItemIcon generic icons", () => {
  it.each([
    ["Electricity", Lightbulb],
    ["Enea (electricity)", Lightbulb],
    ["Coffee Ocean", Coffee],
    ["Loan installment", Banknote],
    ["Full Syntax Test", ShoppingBag],
    ["Bakery", ShoppingBag],
  ])("%s", (name, Icon) => {
    expect(iconOf(name)).toBe(Icon);
  });
});

describe("suggestedIconsFor", () => {
  it("puts the automatic icon first", () => {
    expect(suggestedIconsFor("Pizza Hut Express")[0].key).toBe("brand:pizza-hut");
  });
});
