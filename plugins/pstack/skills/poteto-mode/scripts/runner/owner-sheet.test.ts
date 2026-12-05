import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { effortsOf, REGISTRY, resolveModel } from "./registry/index.ts";

const PLUGIN_ROOT = join(import.meta.dir, "../../../..");
const OWNER_SHEET = `feature, refactoring: claude:opus@high
bug-fix: claude:opus@high
perf-issue: claude:opus@high
hillclimb: claude:opus@high
judgment and prose: claude:opus@high
arena runners: claude:opus@high, agy:gemini-4-neon@xhigh
arena cross-judge pool: agy:gemini-4-neon@xhigh
swarm workers: claude:opus@high
interrogate reviewers: claude:opus@high, agy:gemini-4-neon@xhigh
`;

const ROUTED_SKILL_LINES: Record<string, string[]> = {
  how: [],
  why: [],
  reflect: [],
  arena: ["arena runners", "arena cross-judge pool"],
  architect: [],
  interrogate: ["interrogate reviewers"],
  swarm: ["swarm workers"],
};

const owner = new Map(OWNER_SHEET.trim().split("\n").map((line) => {
  const at = line.indexOf(": ");
  return [line.slice(0, at), line.slice(at + 2).split(", ")];
}));
const skill = (name: string) => readFileSync(join(PLUGIN_ROOT, "skills", name, "SKILL.md"), "utf8");

function citedLines(text: string): string[] {
  const cited = new Set<string>();
  for (const pattern of [
    /the `([^`]+)` (?:line|descriptor)/g,
    /(?:Use|from) `([^`]+)` (?:from|in)/g,
    /in place of Arena's `([^`]+)`/g,
    /^\| \w+ \| `([^`]+)` \|/gm,
  ]) {
    for (const match of text.matchAll(pattern)) cited.add(match[1]);
  }
  return [...cited].sort();
}

describe("routed skills read the owner's model sheet", () => {
  it("keeps every documented role in the owner's sheet", () => {
    expect([...owner.keys()]).toEqual(REGISTRY.roleDefaults.map((entry) => entry.role));
  });

  it("resolves every owner entry to its assigned registry family and a listed effort", () => {
    const expected = new Map<string, string[]>([
      ["arena runners", ["opus@high", "gemini-4-neon@xhigh"]],
      ["arena cross-judge pool", ["gemini-4-neon@xhigh"]],
      ["interrogate reviewers", ["opus@high", "gemini-4-neon@xhigh"]],
    ]);
    for (const [role, entries] of owner) {
      const families = entries.map((entry) => {
        if (entry === "inherit-parent" || entry === "auto") return entry;
        const match = /^([a-z]+):([a-z0-9.-]+)@([a-z]+)$/.exec(entry);
        if (match === null) throw new Error(`invalid descriptor: ${entry}`);
        const [, provider, model, effort] = match;
        const resolved = resolveModel(provider, model);
        if (resolved.kind !== "current") throw new Error(`unresolved owner entry: ${entry}`);
        expect(effortsOf(resolved.family) as readonly string[]).toContain(effort);
        return `${resolved.family.name}@${effort}`;
      });
      expect({ role, families }).toEqual({ role, families: expected.get(role) ?? ["opus@high"] });
    }
  });

  it("names only lines the owner's sheet carries", () => {
    for (const [name, expected] of Object.entries(ROUTED_SKILL_LINES)) {
      const cited = citedLines(skill(name));
      expect({ name, cited }).toEqual({ name, cited: [...expected].sort() });
      for (const line of cited) expect({ name, line, present: owner.has(line) }).toEqual({ name, line, present: true });
    }
    const poteto = skill("poteto-mode");
    for (const role of ["feature, refactoring", "bug-fix", "perf-issue", "hillclimb", "judgment and prose"]) {
      expect(poteto).toContain(`\`${role}\``);
      expect(owner.has(role)).toBe(true);
    }
  });

  it("never moves a configured entry to a default by its model-name prefix", () => {
    for (const name of readdirSync(join(PLUGIN_ROOT, "skills"))) {
      expect({ name, prefixFallback: /Families go by prefix|its family's default|table default of its family/.test(skill(name)) })
        .toEqual({ name, prefixFallback: false });
    }
  });
});
