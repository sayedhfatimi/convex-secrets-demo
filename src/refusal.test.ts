import { ConvexError } from "convex/values";
import { describe, expect, test } from "vitest";
import { refusalOf } from "./refusal";

const FALLBACK = "Something went wrong. Try again in a moment.";

describe("refusalOf", () => {
  test("a ConvexError with a code and a message keeps both", () => {
    const error = new ConvexError({
      code: "YOUR_LIMIT",
      message: "You have 10 secrets. Delete one first.",
    });
    expect(refusalOf(error)).toEqual({
      code: "YOUR_LIMIT",
      message: "You have 10 secrets. Delete one first.",
    });
  });

  test("a surfaced component error keeps its code and message only", () => {
    const error = new ConvexError({
      code: "not_found",
      message: "no such secret",
      group: "user:abc",
      name: "openai-key",
    });
    expect(refusalOf(error)).toEqual({
      code: "not_found",
      message: "no such secret",
    });
  });

  test("a ConvexError carrying a string gets the generic message", () => {
    expect(refusalOf(new ConvexError("a string"))).toEqual({
      message: FALLBACK,
    });
  });

  test("a ConvexError whose data has no message keeps the code and the generic message", () => {
    expect(refusalOf(new ConvexError({ code: "BUSY" }))).toEqual({
      code: "BUSY",
      message: FALLBACK,
    });
  });

  test("a plain Error gets the generic message and never leaks its own", () => {
    expect(refusalOf(new Error("secret internals"))).toEqual({
      message: FALLBACK,
    });
  });
});
