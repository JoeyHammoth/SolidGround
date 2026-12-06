import type { APIRoute } from "astro";
import { canary, meta } from "../../../lib/data";
import { CANARY_SCHEMA_URL } from "../../../lib/schema-urls";

/**
 * The advisory channel: the latest smoke cell per package against
 * `solid-js@next`. It is deliberately separate from the dataset, so a failing
 * prerelease can never remove a `verified` flag. An edition with no canary run
 * still answers with a valid, empty channel rather than a 404.
 */
export const GET: APIRoute = () => {
  const body = canary
    ? { $schema: CANARY_SCHEMA_URL, ...canary }
    : {
        $schema: CANARY_SCHEMA_URL,
        schemaVersion: 1,
        channel: "next",
        generatedAt: null,
        solid: meta.solid.next,
        results: [],
      };
  return new Response(JSON.stringify(body, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};
