// Custom topics (max 3) and generated rubric-verified questions for the "custom-topics" track.

export const MAX_CUSTOM_TOPICS = 3;
export const MAX_TOPIC_LENGTH = 48;

// Clean, dedupe and validate a list of custom topics.
// Returns { topics, error }. error is a message string when the list is invalid.
export function normalizeTopics(rawTopics) {
  if (!Array.isArray(rawTopics)) {
    return { topics: [], error: "customTopics must be an array of topic names" };
  }

  const topics = [];
  for (const raw of rawTopics) {
    if (typeof raw !== "string") continue;
    const topic = raw.trim().replace(/\s+/g, " ");
    if (!topic) continue;
    if (topic.length > MAX_TOPIC_LENGTH) {
      return {
        topics: [],
        error: `Topic is too long. Use ${MAX_TOPIC_LENGTH} characters or fewer.`,
      };
    }
    if (topics.some((t) => t.toLowerCase() === topic.toLowerCase())) continue;
    topics.push(topic);
  }

  if (topics.length === 0) {
    return { topics: [], error: "Add at least one custom topic first." };
  }
  if (topics.length > MAX_CUSTOM_TOPICS) {
    return {
      topics: [],
      error: `You can add a maximum of ${MAX_CUSTOM_TOPICS} custom topics.`,
    };
  }
  return { topics, error: null };
}

// Build two rubric-verified questions for one custom topic.
// Each question covers the topic itself plus core engineering dimensions.
function buildTopicQuestions(topic) {
  const t = topic;
  const lower = t.toLowerCase();

  return [
    {
      difficulty: "Custom Topic",
      question: `Explain the core principles, architecture, and production trade-offs of ${t}.`,
      modelAnswer:
        `For ${t}, I start by clarifying the core concepts and where it sits in the architecture. ` +
        `In production we evaluate trade-offs around performance, reliability, and operational complexity. ` +
        `We enforce security boundaries, validate inputs, and add observability such as structured logs, metrics, and distributed tracing. ` +
        `We back changes with automated testing—unit, integration, and load tests—and roll out safely using feature flags, canary releases, and rollback plans.`,
      sample:
        `For ${t}, clarify core concepts and architecture, evaluate performance and reliability trade-offs, ` +
        `enforce security and validation, add observability with logs metrics and tracing, automate unit and integration tests, ` +
        `and roll out with canary and rollback.`,
      verifiedPoints: [
        {
          label: `Core concepts of ${t}`,
          terms: [lower, "core concept", "architecture", "definition"],
        },
        {
          label: "Trade-offs (performance/reliability)",
          terms: ["trade-off", "tradeoff", "performance", "reliability", "latency"],
        },
        {
          label: "Security & validation",
          terms: ["security", "validate", "boundary", "least privilege"],
        },
        {
          label: "Observability (logs/metrics/traces)",
          terms: ["observability", "logs", "metrics", "trace", "monitoring"],
        },
        {
          label: "Automated testing",
          terms: ["unit test", "integration", "load test", "automated", "ci"],
        },
        {
          label: "Safe rollout & rollback",
          terms: ["feature flag", "canary", "rollback", "blue-green"],
        },
      ],
    },
    {
      difficulty: "Custom Topic",
      question: `How do you design, verify, and troubleshoot ${t} in a high-scale production environment?`,
      modelAnswer:
        `When designing ${t} at scale, we define SLIs and SLOs first, then isolate bottlenecks with profiling and load benchmarks. ` +
        `We apply caching, partitioning, or async buffering where appropriate, enforce rate limits and backpressure, and use idempotency for retries. ` +
        `Troubleshooting follows telemetry: correlate traces and recent deploys, mitigate first with rollback or flags, then run a blameless postmortem and add regression tests.`,
      sample:
        `For ${t} at scale, define SLIs and SLOs, benchmark and profile bottlenecks, apply caching partitioning or async buffering, ` +
        `enforce rate limits and backpressure, use idempotency for retries, correlate traces with deploys, mitigate via rollback, ` +
        `and run blameless postmortem with regression tests.`,
      verifiedPoints: [
        {
          label: "SLIs / SLOs / scaling goals",
          terms: ["sli", "slo", "scale", "throughput", "latency"],
        },
        {
          label: "Profiling / benchmarking",
          terms: ["profile", "benchmark", "flame graph", "bottleneck"],
        },
        {
          label: "Caching / partitioning / buffering",
          terms: ["cache", "partition", "shard", "buffer", "async"],
        },
        {
          label: "Rate limits & backpressure",
          terms: ["rate limit", "backpressure", "throttle", "load shed"],
        },
        {
          label: "Idempotency & retries",
          terms: ["idempotent", "retry", "backoff", "jitter"],
        },
        {
          label: "Troubleshooting & postmortem",
          terms: ["trace", "telemetry", "rollback", "postmortem", "regression"],
        },
      ],
    },
  ];
}

// Generate the full question list for the given (already validated) topics.
export function generateCustomQuestions(topics) {
  return topics.flatMap((topic) => buildTopicQuestions(topic));
}
