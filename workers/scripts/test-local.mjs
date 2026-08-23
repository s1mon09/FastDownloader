// Local smoke test for FastDownloader workers (run against `wrangler dev`).
const BASE_URL = process.argv[2] ?? "http://127.0.0.1:8790";

let passed = 0;
let failed = 0;
function assert(name, condition, detail = "") {
  if (condition) { passed += 1; console.log(`  PASS  ${name}`); }
  else { failed += 1; console.error(`  FAIL  ${name}  ${detail}`); }
}

async function main() {
  console.log(`Testing FastDownloader workers at ${BASE_URL}\n`);

  console.log("[health]");
  let res = await fetch(`${BASE_URL}/api/health`);
  assert("health endpoint responds 200", res.status === 200, `got ${res.status}`);
  const health = await res.json();
  assert("health payload is JSON", health && typeof health === "object");

  console.log("\n[catalog]");
  res = await fetch(`${BASE_URL}/api/catalog`);
  assert("catalog list responds 200", res.status === 200, `got ${res.status}`);
  const catalog = await res.json().catch(() => null);
  const items = Array.isArray(catalog) ? catalog : catalog?.items ?? catalog?.data ?? catalog?.software;
  assert("catalog returns a list", Array.isArray(items) && items.length > 0, `shape: ${JSON.stringify(catalog).slice(0, 120)}`);
  const sample = items?.[0];
  const sampleId = sample?.id ?? sample?.key ?? sample?.slug;

  if (sampleId) {
    res = await fetch(`${BASE_URL}/api/catalog/${encodeURIComponent(sampleId)}`);
    assert("single catalog item responds", res.status === 200, `got ${res.status}`);
  }

  console.log("\n[guide]");
  res = await fetch(`${BASE_URL}/api/guide`);
  assert("guides endpoint responds 200", res.status === 200, `got ${res.status}`);

  console.log("\n[stats]");
  res = await fetch(`${BASE_URL}/api/stats`);
  assert("stats GET responds 200", res.status === 200, `got ${res.status}`);

  console.log("\n[sync auth]");
  res = await fetch(`${BASE_URL}/api/sync`, { method: "POST" });
  assert("sync POST without token is rejected (401/403/503)", [401, 403, 503].includes(res.status), `got ${res.status}`);
  res = await fetch(`${BASE_URL}/api/sync`, { method: "POST", headers: { authorization: "Bearer wrong-token" } });
  assert("sync POST with wrong token is rejected", [401, 403, 503].includes(res.status), `got ${res.status}`);
  res = await fetch(`${BASE_URL}/api/sync`);
  assert("sync GET (read-only) is allowed", res.status === 200, `got ${res.status}`);

  console.log("\n[routing]");
  res = await fetch(`${BASE_URL}/api/nonexistent`);
  assert("unknown API route returns 404", res.status === 404, `got ${res.status}`);

  console.log(`\n${failed === 0 ? "ALL TESTS PASSED" : "FAILURES DETECTED"}: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => { console.error("crashed:", e); process.exit(1); });
