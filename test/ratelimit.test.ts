import { test } from "bun:test";
import { deepEqual as assertEquals } from "node:assert/strict";
import { createLimiter, decide, LIMITS } from "../src/ratelimit.ts";

test("decide refuses once the Worker-wide window is full", () => {
  assertEquals(decide(0, LIMITS.global).ok, false);
  assertEquals(decide(0, LIMITS.global - 1).ok, true);
});

test("decide refuses one caller before the Worker-wide cap", () => {
  assertEquals(decide(LIMITS.perIp, 0).ok, false);
  assertEquals(decide(LIMITS.perIp - 1, 0).ok, true);
});

test("the limiter counts a caller and then stops them", () => {
  let t = 1_000_000;
  const limiter = createLimiter(() => t);
  for (let i = 0; i < LIMITS.perIp; i++) assertEquals(limiter.take("a").ok, true);
  assertEquals(limiter.take("a").ok, false);
  // A different caller still fits while the Worker-wide window has room.
  if (LIMITS.perIp < LIMITS.global) assertEquals(limiter.take("b").ok, true);
  t += LIMITS.perIpWindowMs + 1;
  assertEquals(limiter.take("a").ok, true);
});
