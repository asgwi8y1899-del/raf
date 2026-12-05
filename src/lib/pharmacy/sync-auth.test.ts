import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { authorizeHeader, collectPushRows, parseAllowedKeys, pharmacyIdForKey } from "./sync-auth.ts";
import { pullStatement, upsertStatement } from "./sync-sql.ts";

describe("pharmacy sync key", () => {
  it("rejects a missing key", () => {
    assert.equal(authorizeHeader(null, ["secret-one"]).ok, false);
    assert.equal(authorizeHeader("   ", ["secret-one"]).ok, false);
    assert.equal(authorizeHeader("secret-one", []).ok, false);
  });

  it("rejects the wrong key and accepts the right one", () => {
    assert.equal(authorizeHeader("nope", ["secret-one", "secret-two"]).ok, false);
    const ok = authorizeHeader("secret-two", ["secret-one", "secret-two"]);
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.pharmacyId, pharmacyIdForKey("secret-two"));
  });

  it("keeps one pharmacy id per key", () => {
    assert.equal(pharmacyIdForKey("same"), pharmacyIdForKey("same"));
    assert.notEqual(pharmacyIdForKey("same"), pharmacyIdForKey("other"));
    assert.equal(pharmacyIdForKey("same").length, 32);
  });

  it("uses the server list when set, otherwise the file key", () => {
    assert.deepEqual(parseAllowedKeys(" alpha , beta ", "file"), ["alpha", "beta"]);
    assert.deepEqual(parseAllowedKeys("", "file-key"), ["file-key"]);
    assert.deepEqual(parseAllowedKeys("   ", "  "), []);
  });
});

describe("pharmacy sync payload", () => {
  it("keeps valid rows and skips broken ones", () => {
    const result = collectPushRows({
      tables: {
        medicines: [
          { id: "m1", updated_at: "2026-01-01T00:00:00.000Z", name: "بندول", sale_price: 50 },
          { name: "بدون معرف" },
        ],
      },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.tables.medicines.length, 1);
    assert.equal(result.tables.medicines[0]?.name, "بندول");
    assert.equal(result.tables.expenses.length, 0);
  });

  it("rejects a body that is not a table map", () => {
    assert.equal(collectPushRows(null).ok, false);
    assert.equal(collectPushRows({ tables: { medicines: "nope" } }).ok, false);
  });

  it("builds last-write-wins sql without splicing user text", () => {
    const sql = upsertStatement("medicines");
    assert.match(sql, /on conflict \(pharmacy_id, id\)/);
    assert.match(sql, /where medicines\.updated_at < excluded\.updated_at/);
    assert.match(pullStatement("batches"), /pharmacy_id = \$1/);
    assert.doesNotThrow(() => upsertStatement("license"));
  });
});
