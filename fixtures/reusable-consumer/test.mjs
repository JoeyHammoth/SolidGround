import assert from "node:assert/strict";
import * as solid from "solid-js";

// The reusable workflow rewrites this fixture's declared `^1.9.0` to the version
// under test, so a non-empty import proves the pin reached the dependency graph.
assert.ok(Object.keys(solid).length > 0, "solid-js resolved but exported nothing");
console.log(
  `imported solid-js with ${Object.keys(solid).length} exports; ` +
    `SOLID_VERSION=${process.env.SOLID_VERSION ?? "unset"}`,
);
