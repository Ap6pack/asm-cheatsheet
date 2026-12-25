import { describe, expect, it } from "vitest";
import { extractCommands } from "@/lib/content/extractors";
import { copyableCommand, countCommands, splitCommands } from "@/lib/content/split-commands";

describe("splitCommands", () => {
  it("gives each command the comment above it", () => {
    expect(splitCommands("# Basic\nsubfinder -d example.com\n\n# All sources\nsubfinder -all")).toEqual([
      { notes: ["Basic"], code: "subfinder -d example.com" },
      { notes: ["All sources"], code: "subfinder -all" },
    ]);
  });

  it("separates commands listed under one comment", () => {
    expect(splitCommands("# Scripts\nnmap --script vuln a\nnmap --script http-enum a")).toEqual([
      { notes: ["Scripts"], code: "nmap --script vuln a" },
      { notes: [], code: "nmap --script http-enum a" },
    ]);
  });

  it.each([
    ["a continued line", "scan -a \\\n  -b"],
    ["a loop", 'for u in x; do\n    curl "$u"\ndone'],
    ["a file built by appending", "echo a > f\ncat b >> f"],
  ])("keeps %s in one piece", (_, code) => {
    expect(splitCommands(code)).toEqual([{ notes: [], code }]);
  });

  it("keeps a warning that has no command", () => {
    expect(splitCommands("# Get permission first\n\n# Scan\nnmap a")[0]).toEqual({
      notes: ["Get permission first"],
      code: "",
    });
  });

  it("loses nothing from the real cheatsheet", () => {
    for (const block of extractCommands()) {
      const rebuilt = splitCommands(block.code).flatMap((e) => [...e.notes, ...(e.code ? e.code.split("\n") : [])]);
      const source = block.code.split("\n").filter((l) => l.trim()).map((l) => l.replace(/^#+\s*/, ""));
      expect(rebuilt, block.name).toEqual(source);
    }
    expect(countCommands(extractCommands())).toBeGreaterThan(100);
  });
});

describe("copyableCommand", () => {
  it("drops a trailing note but keeps a # that is part of the command", () => {
    expect(copyableCommand("nmap -oA out target.com  # All formats")).toBe("nmap -oA out target.com");
    expect(copyableCommand("curl 'https://a.example/#top'")).toBe("curl 'https://a.example/#top'");
  });

  it("leaves no trailing note in any real command", () => {
    for (const block of extractCommands())
      for (const { code } of splitCommands(block.code)) expect(copyableCommand(code)).not.toMatch(/\s#\s/);
  });
});
