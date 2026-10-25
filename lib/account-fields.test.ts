import { describe, expect, it } from "vitest";
import { isPlausibleEmail } from "./account-fields";

describe("isPlausibleEmail", () => {
  it.each(["anna@example.com", " Anna.Nowak@Example.COM ", "a+tag@mail.example.co.uk", "jan@łódź.pl"])("accepts %s", (e) =>
    expect(isPlausibleEmail(e)).toBe(true),
  );
  it.each(["anna", "anna@", "anna@example", "anna@example.c", "anna nowak@example.com", "Anna <anna@example.com>", "anna@-x.com", "anna@x..com"])(
    "rejects %s",
    (e) => expect(isPlausibleEmail(e)).toBe(false),
  );
});
