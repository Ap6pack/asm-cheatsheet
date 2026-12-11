import { afterEach, describe, expect, it, vi } from "vitest";
import { track } from "./track";

type W = { plausible?: unknown; umami?: unknown };

afterEach(() => {
  delete (window as unknown as W).plausible;
  delete (window as unknown as W).umami;
});

describe("track", () => {
  it("does nothing when no analytics script is loaded", () => {
    expect(() => track("Code Copied")).not.toThrow();
  });

  it("sends the event and props to Plausible", () => {
    const plausible = vi.fn();
    (window as unknown as W).plausible = plausible;
    track("Lab Completed", { lab: "triage-first-scan" });
    expect(plausible).toHaveBeenCalledWith("Lab Completed", {
      props: { lab: "triage-first-scan" },
    });
  });

  it("falls back to Umami", () => {
    const umami = { track: vi.fn() };
    (window as unknown as W).umami = umami;
    track("Quiz Submitted", { module: "module-1", passed: true });
    expect(umami.track).toHaveBeenCalledWith("Quiz Submitted", {
      module: "module-1",
      passed: true,
    });
  });

  it("never lets an analytics error reach the page", () => {
    (window as unknown as W).plausible = () => {
      throw new Error("blocked");
    };
    expect(() => track("Code Copied")).not.toThrow();
  });
});
