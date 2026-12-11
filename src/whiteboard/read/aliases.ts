// What a box's label says it is (GH-94). Product names map to their catalogue profile; common nouns
// to the generic one. In "Timeline cache" or "Fan-out workers" the thing is the last noun, so the
// match furthest along the label wins. Unmatched labels are left alone (and logged, stage 5).
import type { ComponentType } from "@/src/contracts";

type Alias = { type: ComponentType; profile: string };
const A = (type: ComponentType, profile = "generic"): Alias => ({ type, profile });

// Keys are lower case, single words or phrases; a trailing plural "s" is also accepted.
export const ALIASES: Record<string, Alias> = {
  // products
  redis: A("cache", "redis"),
  valkey: A("cache", "redis"),
  memcached: A("cache", "memcached"),
  postgres: A("database", "postgres"),
  postgresql: A("database", "postgres"),
  mysql: A("database", "mysql"),
  cassandra: A("database", "cassandra"),
  mongodb: A("database"),
  mongo: A("database"),
  dynamodb: A("database"),
  kafka: A("queue", "kafka"),
  sqs: A("queue", "sqs"),
  rabbitmq: A("queue"),
  s3: A("object_store", "s3"),
  gcs: A("object_store", "gcs"),
  elasticsearch: A("search_index", "elasticsearch"),
  opensearch: A("search_index", "opensearch"),
  nginx: A("load_balancer", "nginx"),
  alb: A("load_balancer", "aws_alb"),
  elb: A("load_balancer", "aws_alb"),
  cloudfront: A("cdn", "cloudfront"),
  cloudflare: A("cdn", "cloudflare"),
  kong: A("api_gateway", "kong"),
  claude: A("llm_call"),
  gpt: A("llm_call"),
  gemini: A("llm_call"),
  openai: A("llm_call"),
  // More products, each mapped to the component it is sold as (source: the product's own docs). A
  // product compatible with one we model takes that profile; the rest take the generic one.
  haproxy: A("load_balancer"), // https://www.haproxy.org/ "load balancer"
  envoy: A("load_balancer"), // https://www.envoyproxy.io/docs "edge and service proxy", load balancing
  traefik: A("load_balancer"), // https://doc.traefik.io/traefik/ "reverse proxy and load balancer"
  nlb: A("load_balancer", "aws_alb"), // https://docs.aws.amazon.com/elasticloadbalancing/latest/network/introduction.html
  apigee: A("api_gateway"), // https://cloud.google.com/apigee/docs "API management"
  apigw: A("api_gateway", "aws_api_gateway"), // https://docs.aws.amazon.com/apigateway/ (its short name)
  elasticache: A("cache"), // https://docs.aws.amazon.com/elasticache/ "in-memory cache"
  keydb: A("cache", "redis"), // https://docs.keydb.dev/ "fully compatible with Redis"
  dragonfly: A("cache", "redis"), // https://www.dragonflydb.io/docs "drop-in Redis replacement"
  mariadb: A("database", "mysql"), // https://mariadb.org/ "fork of MySQL"
  aurora: A("database"), // https://aws.amazon.com/rds/aurora/ "MySQL and PostgreSQL-compatible"
  rds: A("database"), // https://docs.aws.amazon.com/rds/ "relational database service"
  spanner: A("database"), // https://cloud.google.com/spanner/docs
  cockroachdb: A("database"), // https://www.cockroachlabs.com/docs/
  cockroach: A("database"),
  scylla: A("database", "cassandra"), // https://docs.scylladb.com/ "Apache Cassandra compatible"
  scylladb: A("database", "cassandra"),
  bigtable: A("database"), // https://cloud.google.com/bigtable/docs
  firestore: A("database"), // https://firebase.google.com/docs/firestore
  cosmosdb: A("database"), // https://learn.microsoft.com/azure/cosmos-db/
  cosmos: A("database"),
  redpanda: A("queue", "kafka"), // https://docs.redpanda.com/ "Kafka API compatible"
  pulsar: A("queue"), // https://pulsar.apache.org/docs/ "messaging and streaming"
  nats: A("queue"), // https://docs.nats.io/
  kinesis: A("queue"), // https://docs.aws.amazon.com/streams/latest/dev/introduction.html
  pubsub: A("queue"), // https://cloud.google.com/pubsub/docs/overview
  "pub sub": A("queue"),
  activemq: A("queue"), // https://activemq.apache.org/
  sns: A("queue"), // https://docs.aws.amazon.com/sns/ "pub/sub messaging"
  celery: A("worker"), // https://docs.celeryq.dev/ "distributed task queue" workers
  sidekiq: A("worker"), // https://github.com/sidekiq/sidekiq/wiki "background processing"
  fastly: A("cdn"), // https://docs.fastly.com/
  akamai: A("cdn"), // https://www.akamai.com/solutions/content-delivery-network
  minio: A("object_store", "s3"), // https://min.io/docs/ "S3 compatible"
  r2: A("object_store", "s3"), // https://developers.cloudflare.com/r2/ "S3-compatible"
  solr: A("search_index"), // https://solr.apache.org/guide/
  algolia: A("search_index"), // https://www.algolia.com/doc/
  meilisearch: A("search_index"), // https://www.meilisearch.com/docs
  typesense: A("search_index"), // https://typesense.org/docs/
  // abbreviations learners write on boards
  q: A("queue"),
  mq: A("queue"),
  pg: A("database", "postgres"),
  kv: A("database"),
  sql: A("database"),
  nosql: A("database"),
  rdbms: A("database"),
  srv: A("app_server"),
  // common nouns
  client: A("client", "browser"),
  browser: A("client", "browser"),
  user: A("client", "browser"),
  customer: A("client", "browser"),
  reader: A("client", "browser"),
  shopper: A("client", "browser"),
  "mobile app": A("client", "browser"),
  buyer: A("client", "browser"),
  rider: A("client", "browser"),
  passenger: A("client", "browser"),
  player: A("client", "browser"),
  viewer: A("client", "browser"),
  visitor: A("client", "browser"),
  phone: A("client", "browser"),
  tv: A("client", "browser"),
  tvs: A("client", "browser"),
  device: A("client", "browser"),
  "web app": A("client", "browser"),
  "load balancer": A("load_balancer"),
  lb: A("load_balancer"),
  balancer: A("load_balancer"),
  "api gateway": A("api_gateway"),
  gateway: A("api_gateway"),
  gw: A("api_gateway"),
  "rate limiter": A("rate_limiter"),
  limiter: A("rate_limiter"),
  "waiting room": A("rate_limiter"),
  throttle: A("rate_limiter"),
  server: A("app_server"),
  service: A("app_server"),
  svc: A("app_server"),
  microservice: A("app_server"),
  api: A("app_server"),
  backend: A("app_server"),
  app: A("app_server"),
  "web server": A("app_server"),
  cache: A("cache"),
  database: A("database"),
  db: A("database"),
  store: A("database"),
  "document store": A("database"),
  documents: A("database"),
  table: A("database"),
  replica: A("database"),
  queue: A("queue"),
  "message queue": A("queue"),
  log: A("queue"),
  topic: A("queue"),
  stream: A("queue"),
  jobs: A("queue"),
  worker: A("worker"),
  consumer: A("worker"),
  writer: A("worker"),
  processor: A("worker"),
  matcher: A("worker"),
  cdn: A("cdn"),
  "edge cache": A("cdn"),
  "object store": A("object_store"),
  "object storage": A("object_store"),
  bucket: A("object_store"),
  blob: A("object_store"),
  "blob store": A("object_store"),
  "search index": A("search_index"),
  search: A("search_index"),
  index: A("search_index"),
  llm: A("llm_call"),
  "llm call": A("llm_call"),
  model: A("llm_call"),
  "language model": A("llm_call"),
  prompt: A("llm_call"),
};

const words = (label: string) => label.toLowerCase().replace(/[’']s\b/g, "").split(/[^a-z0-9]+/).filter(Boolean);
const stem = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

// The alias furthest along the label; a longer phrase beats a word inside it ("load balancer", not "load").
export function aliasOf(label: string): (Alias & { word: string }) | null {
  const ws = words(label);
  let best: (Alias & { word: string; end: number; len: number }) | null = null;
  for (let i = 0; i < ws.length; i++) {
    for (let len = 1; len <= 3 && i + len <= ws.length; len++) {
      const phrase = ws.slice(i, i + len);
      const keys = [phrase.join(" "), [...phrase.slice(0, -1), stem(phrase[len - 1])].join(" ")];
      const key = keys.find((k) => ALIASES[k]);
      if (!key) continue;
      const end = i + len;
      if (!best || end > best.end || (end === best.end && len > best.len)) best = { ...ALIASES[key], word: key, end, len };
    }
  }
  return best ? { type: best.type, profile: best.profile, word: best.word } : null;
}
