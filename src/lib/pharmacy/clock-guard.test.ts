import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CLOCK_MESSAGE,
  OFFLINE_LIMIT_MS,
  OFFLINE_MESSAGE,
  ROLLBACK_MS,
  applyServerTime,
  createHmacKey,
  decodeClock,
  encodeClock,
  evaluateClock,
  freshClock,
  importHmacKey,
  installClock,
  peekSalesBlock,
  signClock,
  takeClock,
  trustedMillis,
  verifyClock,
  type Sample,
} from "./clock-guard.ts";
import { phase } from "./license.ts";

const HOUR = 60 * 60 * 1000;
const T = Date.UTC(2026, 5, 1, 12, 0, 0);

function sample(wallMs: number, monoMs: number, session: string): Sample {
  return { wallMs, monoMs, session };
}

function opened(wallMs: number, session: string, monoMs = 1_000) {
  return evaluateClock(null, sample(wallMs, monoMs, session), { mode: "open" }).next;
}

describe("pharmacy clock guard", () => {
  it("لا ينقص أعلى وقت شوهد", () => {
    const prior = opened(T, "a");
    const back = evaluateClock(prior, sample(T - 9 * 60 * 1000, 5_000, "a"), { mode: "open" });
    assert.ok(back.next.maxSeenMs >= prior.maxSeenMs);
    assert.equal(back.block, null);
    const read = evaluateClock(back.next, sample(T - 60_000, 6_000, "a"), { mode: "read" });
    assert.equal(read.next.maxSeenMs, back.next.maxSeenMs);
  });

  it("يمنع البيع إذا رجعت الساعة أكثر من ١٠ دقائق", () => {
    const prior = opened(T, "a");
    const blocked = evaluateClock(prior, sample(T - ROLLBACK_MS - 1, 5_000, "a"), { mode: "read" });
    assert.equal(blocked.block, "clock");
    assert.equal(blocked.message, CLOCK_MESSAGE);
    assert.equal(blocked.rollback, true);
    const allowed = evaluateClock(prior, sample(T - ROLLBACK_MS, 5_000, "a"), { mode: "read" });
    assert.equal(allowed.block, null);
  });

  it("تقدم الساعة يرفع الوقت الموثوق ولا يمنع البيع", () => {
    const prior = opened(T, "a");
    const forward = evaluateClock(prior, sample(T + 2 * 24 * HOUR, 5_000, "a"), { mode: "open" });
    assert.equal(forward.block, null);
    assert.ok(forward.trustedMs >= T + 2 * 24 * HOUR);
    assert.ok(forward.next.maxSeenMs >= T + 2 * 24 * HOUR);
    const undone = evaluateClock(forward.next, sample(T, 6_000, "a"), { mode: "read" });
    assert.equal(undone.block, "clock");
    assert.ok(undone.next.maxSeenMs >= forward.next.maxSeenMs);
  });

  it("أثناء التشغيل يعتمد المدة الرتيبة لا ساعة الحائط", () => {
    const prior = applyServerTime(opened(T, "a", 50_000), T, sample(T, 50_000, "a"));
    const live = evaluateClock(prior, sample(T - 2 * HOUR, 50_000 + 30 * 60 * 1000, "a"), { mode: "read" });
    assert.equal(live.block, "clock");
    assert.ok((live.serverEstimateMs ?? 0) >= T + 30 * 60 * 1000 - 1);
    assert.ok((live.elapsedMs ?? 0) >= 30 * 60 * 1000 - 1);
  });

  it("بعد إعادة التشغيل يحسب المدة من فرق الساعة ويمنع الرجوع", () => {
    const prior = applyServerTime(opened(T, "boot1", 50_000), T, sample(T, 50_000, "boot1"));
    const rebooted = evaluateClock(prior, sample(T + HOUR, 20, "boot2"), { mode: "open" });
    assert.equal(rebooted.block, null);
    assert.ok((rebooted.serverEstimateMs ?? 0) >= T + HOUR - 1);
    const rolled = evaluateClock(prior, sample(T - HOUR, 20, "boot2"), { mode: "read" });
    assert.equal(rolled.block, "clock");
    assert.equal(rolled.message, CLOCK_MESSAGE);
    assert.ok((rolled.serverEstimateMs ?? 0) >= T);
  });

  it("يمنع البيع بعد أكثر من ٧ أيام بلا مزامنة", () => {
    const prior = applyServerTime(opened(T, "a", 1_000), T, sample(T, 1_000, "a"));
    const exact = evaluateClock(prior, sample(T + OFFLINE_LIMIT_MS, 1_000 + OFFLINE_LIMIT_MS, "a"), { mode: "read" });
    assert.equal(exact.block, null);
    const late = evaluateClock(prior, sample(T + OFFLINE_LIMIT_MS + 1, 1_000 + OFFLINE_LIMIT_MS + 1, "a"), {
      mode: "read",
    });
    assert.equal(late.block, "offline");
    assert.equal(late.message, OFFLINE_MESSAGE);
    assert.equal(late.rollback, false);
  });

  it("يعيد السماح بالبيع بعد مزامنة ناجحة", () => {
    const prior = applyServerTime(opened(T, "a", 1_000), T, sample(T, 1_000, "a"));
    const lateWall = T + OFFLINE_LIMIT_MS + 5_000;
    const blocked = evaluateClock(prior, sample(lateWall, 1_000 + OFFLINE_LIMIT_MS + 5_000, "a"), { mode: "open" });
    assert.equal(blocked.block, "offline");
    const healed = applyServerTime(blocked.next, lateWall, sample(lateWall, 80, "a"));
    const after = evaluateClock(healed, sample(lateWall, 80, "a"), { mode: "read" });
    assert.equal(after.block, null);
    assert.equal(after.rollback, false);
    assert.equal(after.offlineExpired, false);
  });

  it("الترخيص يأخذ الأحدث من الساعة والوقت المحفوظ ووقت السيرفر", () => {
    const license = {
      deviceId: "d",
      status: "active" as const,
      trialEnds: "2026-01-01",
      activeUntil: "2026-06-01",
    };
    const device = Date.parse("2026-05-01T00:00:00.000Z");
    const seen = Date.parse("2026-07-01T00:00:00.000Z");
    const server = Date.parse("2026-05-20T00:00:00.000Z");
    assert.equal(phase(license, new Date(device)), "active");
    assert.equal(phase(license, new Date(trustedMillis(device, seen, server))), "locked");
    assert.ok(trustedMillis(device, seen, server) >= seen);
  });

  it("التعديل اليدوي يوقف البيع حتى مزامنة ناجحة", async () => {
    const record = freshClock(sample(T, 10, "a"));
    const { raw } = await createHmacKey();
    const key = await importHmacKey(raw);
    const mac = await signClock(record, key);
    assert.equal(await verifyClock(record, mac, key), true);
    assert.deepEqual(decodeClock(encodeClock(record)), record);
    const edited = { ...record, maxSeenMs: record.maxSeenMs - 86_400_000 };
    assert.equal(await verifyClock(edited, mac, key), false);
    const tampered = evaluateClock(record, sample(T, 20, "a"), { tampered: true, mode: "open" });
    assert.equal(tampered.block, "clock");
    assert.equal(tampered.message, CLOCK_MESSAGE);
    assert.equal(tampered.next.tamperLatch, 1);
    const stuck = evaluateClock(tampered.next, sample(T, 30, "a"), { mode: "read" });
    assert.equal(stuck.block, "clock");
    const healed = applyServerTime(tampered.next, T, sample(T, 40, "a"));
    const open = evaluateClock(healed, sample(T, 40, "a"), { mode: "read" });
    assert.equal(open.block, null);
  });

  it("بوابة البيع تمنع العملية عند رجوع الساعة وتعود بعد المزامنة", () => {
    const prior = opened(T, "sale");
    installClock(prior, sample(T - ROLLBACK_MS - 1, 4_000, "sale"));
    const blocked = peekSalesBlock();
    assert.equal(blocked.block, true);
    if (blocked.block) {
      assert.equal(blocked.reason, "clock");
      assert.equal(blocked.message, CLOCK_MESSAGE);
    }
    assert.ok((takeClock()?.maxSeenMs ?? 0) >= T);
    const healed = applyServerTime(prior, T, sample(T, 4_000, "sale"));
    installClock(healed, sample(T, 4_000, "sale"));
    assert.deepEqual(peekSalesBlock(), { block: false });
  });
});
