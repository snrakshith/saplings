import { describe, expect, it } from "vitest";
import * as toolkit from "../src/index.js";
import { getPath, setPath } from "../src/utils/es-toolkit.js";
import { sha256, safeEqual, mapConcurrent } from "../src/server/server.js";

describe("unified application toolkit", () => {
  it("preserves original React and validation namespaces", () => {
    expect(typeof toolkit.hooks.useToggle).toBe("function");
    expect(typeof toolkit.state.createStore).toBe("function");
    expect(typeof toolkit.query.QueryClient).toBe("function");
    expect(toolkit.validation.v.number().int().parse(42)).toBe(42);
  });
  it("exposes utility families without export collisions", () => {
    const u = toolkit.utils;
    expect(u.chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(u.fp.identity("a")).toBe("a");
    expect(u.date.addDays(new Date(2026, 0, 1), 1).getDate()).toBe(2);
    expect([...u.iterators.rangeIter(0, 3)]).toEqual([0, 1, 2]);
    expect(u.types.ok(3)).toEqual({ ok: true, value: 3 });
    expect(u.hooks.createToggle().toggle()).toBe(true);
    const store = u.storage.createMemoryStore();
    store.set("x", 2); expect(store.get("x")).toBe(2);
    expect(u.i18n.createI18n({ locale: "en", messages: { en: { hello: "Hello" } } }).t("hello")).toBe("Hello");
    expect(new u.permissions.PermissionEngine().can({ principal: { id: "1" }, action: "read", resource: { type: "doc" } })).toBe(false);
  });
  it("supports string and readonly array property paths", () => {
    const value = { nested: { count: 1 } };
    expect(getPath(value, ["nested", "count"] as const)).toBe(1);
    setPath(value, "nested.count", 2);
    setPath(value, ["nested", "count"] as const, 3);
    expect(getPath(value, "nested.count")).toBe(3);
  });
  it("keeps Node helpers usable as a separate module", async () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(safeEqual("same", "same")).toBe(true);
    expect(await mapConcurrent([1, 2], 2, async n => n * 2)).toEqual([2, 4]);
  });
});
