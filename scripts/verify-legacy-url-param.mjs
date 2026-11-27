// Verifies that every partner redirect drops the legacy Makeswift "url" parameter.
// Run after deploy: node scripts/verify-legacy-url-param.mjs
//
// If url= reaches www, the WAF (OWASP rule 931130) blocks the visitor with a 403.
// Plain links (no url=) are covered by the existing per-partner verify scripts.

const LEGACY_URL = "url=https%3A%2F%2Fexample.com%2Ftest"; // synthetic test value
const WWW = "https://www.grassrootslabs.com";

// [subdomain, source value, [path, status, destination path]...]
const partners = [
  ["impacthealthsharing", "impact-health", [
    ["/", 302, "/impact-health-members"],
    ["/unknown-path", 302, "/impact-health-members"],
  ]],
  ["altrua", "altrua", [
    ["/members", 301, "/ahs-members"],
    ["/enrollment", 301, "/ahs-enrollment"],
    ["/providers", 301, "/altrua-providers"],
    ["/", 302, "/ahs-members"],
    ["/unknown-path", 302, "/ahs-members"],
  ]],
  ["providers", "providers", [
    ["/sq2", 301, "/sq2-members"],
    ["/birthingwaymidwifery", 301, "/birthing-way-midwifery"],
    ["/seacoastwholehealth", 301, "/seacoast-members"],
    ["/tnawc", 301, "/tnawc"],
    ["/", 302, "/providers"],
    ["/unknown-path", 302, "/providers"],
  ]],
  ["medi-share", "medi-share", [
    ["/members", 301, "/medi-share-members"],
    ["/hpp", 301, "/medi-share-health-partnership"],
    ["/", 302, "/medi-share-members"],
    ["/unknown-path", 302, "/medi-share-members"],
  ]],
];

const checks = [];

for (const [subdomain, source, paths] of partners) {
  const host = `https://${subdomain}.grassrootslabs.com`;

  // url= on every path: dropped, replaced with the fixed source value
  for (const [path, status, destination] of paths) {
    checks.push({
      url: `${host}${path}?${LEGACY_URL}`,
      status,
      location: `${WWW}${destination}?source=${source}`,
    });
  }

  const [, rootStatus, rootDestination] = paths.find(([p]) => p === "/");

  // Tracking parameters without url= must still pass through unchanged
  checks.push({
    url: `${host}/?utm_source=test`,
    status: rootStatus,
    location: `${WWW}${rootDestination}?utm_source=test`,
  });

  // url= mixed with other parameters: the hard requirement is that url= is gone
  checks.push({
    url: `${host}/?utm_source=test&${LEGACY_URL}`,
    status: rootStatus,
    locationStartsWith: `${WWW}${rootDestination}`,
    locationMustNotContain: "url=",
  });
}

let failures = 0;

for (const check of checks) {
  const response = await fetch(check.url, { method: "HEAD", redirect: "manual" });
  const actualLocation = response.headers.get("location") || "";

  let passed = response.status === check.status;
  if (check.location !== undefined) {
    passed = passed && actualLocation === check.location;
  }
  if (check.locationStartsWith !== undefined) {
    passed = passed && actualLocation.startsWith(check.locationStartsWith);
  }
  if (check.locationMustNotContain !== undefined) {
    passed = passed && !actualLocation.includes(check.locationMustNotContain);
  }

  const expected =
    check.location ??
    `${check.locationStartsWith}… (without "${check.locationMustNotContain}")`;

  if (passed) {
    console.log(`PASS ${check.url}`);
  } else {
    failures += 1;
    console.error(
      [
        `FAIL ${check.url}`,
        `  expected: ${check.status} ${expected}`,
        `  actual:   ${response.status} ${actualLocation}`,
      ].join("\n")
    );
  }
}

console.log(`\n${checks.length - failures}/${checks.length} checks passed`);
if (failures > 0) {
  process.exitCode = 1;
}
