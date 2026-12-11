import { describe, expect, it } from "vitest";
import { aliasOf } from "./aliases";

describe("aliasOf", () => {
  it.each([
    ["Redis", "cache", "redis"],
    ["Postgres", "database", "postgres"],
    ["Kafka", "queue", "kafka"],
    ["S3", "object_store", "s3"],
    ["Timeline cache", "cache", "generic"],
    ["Fan-out workers", "worker", "generic"],
    ["Load balancer", "load_balancer", "generic"],
    ["Answer jobs", "queue", "generic"],
    ["Fans' browsers", "client", "browser"],
    ["Tweet and follow store", "database", "generic"],
    // GH-98: vendor names and abbreviations seen on real boards
    ["orders q", "queue", "generic"],
    ["pg primary", "database", "postgres"],
    ["ScyllaDB", "database", "cassandra"],
    ["Redpanda", "queue", "kafka"],
    ["HAProxy", "load_balancer", "generic"],
    ["MinIO", "object_store", "s3"],
    ["Celery workers", "worker", "generic"],
    ["Phones / TVs", "client", "browser"],
    ["Waiting room", "rate_limiter", "generic"],
    ["Event svc x20", "app_server", "generic"],
    ["Redis cluster", "cache", "redis"],
    ["API servers", "app_server", "generic"],
  ])("%s is a %s (%s)", (label, type, profile) => {
    expect(aliasOf(label)).toMatchObject({ type, profile });
  });

  it("leaves labels it cannot place alone", () => {
    expect(aliasOf("Input safety check")).toBeNull();
    expect(aliasOf("")).toBeNull();
  });
});
