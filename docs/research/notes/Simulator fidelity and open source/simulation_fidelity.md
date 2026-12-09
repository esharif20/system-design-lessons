# Simulator fidelity: credible performance estimation without a real system

Research budget was exceeded slightly; several sub-questions (Postgres/Kafka numbers, Harchol-Balter, DeathStarBench, ns-3) were NOT researched and are listed under Gaps. Textbook queueing theory is stated under Inferences as standard theory, not cited.

## 1. Modelling methods and their accuracy trade-offs

### Takeaway
Analytical models (bottleneck/utilisation laws, MVA, USL) are cheap and good for means, throughput ceilings and "where is the bottleneck"; they are weak on tails, burstiness, retries and blocking, where simulation is the accepted fallback. JMT's own docs frame it this way: exact analytical solvers cannot handle multiclass networks with blocking, priorities, fork-join, burstiness, state-dependent routing, so use simulation.

### Cited Findings
- JMT suite has JMVA (Mean Value Analysis for closed networks), JABA (asymptotic bounds and bottleneck identification) and JSIM (discrete-event simulation). When product-form assumptions fail, simulation results replace JMVA results. JMT 1.5.0 is listed as latest (2 Nov 2026), source moved to GitHub — [JMT papers/site](https://www.doc.ic.ac.uk/~gcasale/content/pdfs/simutools09jmt.pdf); [jmt.sourceforge.net](https://jmt.sourceforge.net/). I found no dedicated JSIM-vs-JMVA validation study.
- Gunther's USL: throughput as a rational function (linear numerator, quadratic denominator) of N with contention (sigma) and coherency (kappa) parameters; shown equivalent to the synchronous throughput bound of a machine-repairman queueing model with state-dependent service rate; Amdahl and Gustafson are special cases. This is the author's own claim, not independently verified here — [Gunther, arXiv:0808.1431](https://arxiv.org/abs/0808.1431)
- The Tail at Scale: temporary high-latency episodes that are unimportant in moderate-size systems come to dominate overall latency at large scale / high utilisation; tail-tolerant techniques (hedged requests etc.) let utilisation rise without lengthening the tail — [Dean & Barroso, CACM 2013](https://research.google/pubs/the-tail-at-scale/)
- Coordinated omission: a load generator that waits for each response before sending the next misses the sends it should have made during a stall, so percentiles are understated. One reported YCSB experiment: correcting CO raised a Java service p99 from ~8 ms to 966 ms. HdrHistogram has a CO-correcting record mode (measure from scheduled send time). Sources are mailing-list posts/secondary write-ups — [Tene, mechanical-sympathy thread](https://groups.google.com/g/mechanical-sympathy/c/icNZJejUHfE/m/BfDekfBEs_sJ); [ScyllaDB](https://www.scylladb.com/2021/04/22/on-coordinated-omission/); [Friedrich et al.](https://vsis-www.informatik.uni-hamburg.de/getDoc.php/publications/569/Coordinated_Omission_in_NoSQL_Database_Benchmarking-Friedrich.pdf)

### Inferences
- Standard theory (uncited here; verify against Harchol-Balter, "Performance Modeling and Design of Computer Systems"): Little's law L=lambda*W; utilisation law U=X*S; bottleneck law (max throughput = 1/max service demand D_max); M/M/c and M/G/1 (Pollaczek-Khinchine: wait grows with service-time variance, so JSON-vs-protobuf variance matters, not just mean). Utilisation near 1 makes queue delay blow up hyperbolically, which is what teaches "tail explodes before saturation".
- Open-loop simulation (arrivals independent of responses) in the simulator avoids building coordinated omission into the tool; closed-loop clients should be an explicit, labelled option.
- Analytical is enough for: capacity/bottleneck/throughput ceiling, mean latency below ~70% utilisation, scale-up vs scale-out of a single stage. Use DES for: percentiles, fan-out max-of-N, retries/timeouts, bursts, GC-like pauses, finite queues.

### Gaps
- No primary quantitative source found on how wrong M/M/c is for tails vs. real systems; no source on retry-storm modelling.

## 2. Parameter values (reference numbers) and their variance

### Takeaway
Reference numbers exist but vary widely with payload, language, serializer, concurrency and network; present them as ranges with provenance. The only primary gRPC-vs-JSON data I fetched is Google's 2016 Android client benchmark; server-side and modern results are unfetched.

### Cited Findings
- "Numbers every programmer should know" by year: interactive page extrapolates Norvig's 2002 numbers with doubling-rate formulas, assumes 1 MB payload and 2 KB network payload; clock stuck ~3 GHz after 2005; memory latency flat ~100 ns — i.e. later-year values are extrapolations, not measurements — [Colin Scott page](https://colin-scott.github.io/personal_website/research/interactive_latency.html). (I did not extract the table values; see Gaps.)
- gRPC team Android benchmark (2016, client-side, random protos from few bytes to >100 KB): protobuf ~3x faster to serialise than JSON; deserialise: JSON ~1.5x faster for messages <1 KB, protobuf ~2x faster >15 KB; vs gzipped JSON protobuf >5x faster serialising. RPC: gRPC 5x-10x lower latency up to p95 (avg ~2 ms end to end); bandwidth ~3x smaller for 100-1000 B payloads, ~2x for 10-100 KB — [gRPC blog](https://grpc.io/blog/mobile-benchmarks/). Vendor-authored, mobile client, old runtimes; treat as upper-bound optimism.
- Other studies: protobuf payload ~1/3 of JSON size; gRPC 15-40% higher throughput as client load (100 to 500 threads) and payload grow — [Gorton](https://medium.com/@i.gorton/scaling-up-rest-versus-grpc-benchmark-tests-551f73ed88d4) (blog, secondary). A thesis found gRPC advantage most pronounced for small messages — [DiVA thesis](https://www.diva-portal.org/smash/get/diva2:1887929/FULLTEXT01.pdf). Studies conflict on whether the gap widens or narrows with payload size ([Vercel summary](https://vercel.com/i/grpc-vs-rest)). Result depends on REST baseline serializer (reflection JSON vs source-gen) ([.NET write-up](https://levelup.gitconnected.com/10-million-requests-through-grpc-rest-and-graphql-in-net-6d1cc53cc5ed)). Several dev.to posts give suspiciously precise gains ("3.1x") with unverifiable citations; excluded.
- TLS: 1.3 full handshake = 1 RTT (TLS 1.2 = 2); resumption/0-RTT shave more; HTTP/2+ lets requests reuse one TCP/TLS connection — [Cloudflare TLS 1.3 overview](https://blog.cloudflare.com/tls-1-3-overview-and-q-and-a); [0-RTT](https://blog.cloudflare.com/introducing-0-rtt/); [coalescing](https://blog.cloudflare.com/connection-coalescing-experiments). Model cost as RTT multiples, not constants.
- Redis: `redis-benchmark` doc examples ~70k-140k req/s single connection non-pipelined on example hardware; pipelining of 16 commands reaches ~1.5M-1.8M req/s on a laptop (mirror of older docs); 200M ops/s figures are vendor cluster claims — [redis.io benchmark](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/benchmarks/); [redis.io JSON perf](https://redis.io/docs/latest/develop/data-types/json/performance/)
- LLM APIs: Artificial Analysis reports TTFT and output speed (tokens/s, in OpenAI o200k tokens), workloads ~1k-10k input tokens; its pages disagree whether output speed includes TTFT; TTFT includes network latency from a us-central1 test server; total time for 100 tokens is synthetic = TTFT + 100/speed — [AA methodology](https://artificialanalysis.ai/methodology/performance-benchmarking)

### Inferences
- A defensible HTTP/1.1+JSON vs gRPC model decomposes cost: (a) serialise/deserialise CPU per byte, (b) bytes on wire (header compression, binary), (c) connection setup RTTs amortised by reuse/multiplexing, (d) head-of-line blocking/connection-pool limits in HTTP/1.1, (e) server CPU. Each gets a low/mode/high range; the "5-10x" headline is mostly small-payload, warm-connection, client-side and should sit at the optimistic end of the range. For network-dominated or DB-dominated calls, the end-to-end gain is small (Amdahl-like): the model should show this.
- Show the benchmark provenance (source, year, hardware, payload) next to every parameter.

### Gaps
- Not retrieved: canonical latency table values (L1/RAM/SSD/datacenter RTT), Postgres per-op latency/throughput, Kafka throughput/latency, HTTP/2 vs HTTP/1.1 peer-reviewed study, gRPC official server-side benchmark dashboard, JSON parse GB/s (simdjson). Need a follow-up pass.

## 3. Calibration and validation in research simulators

### Takeaway
Credible simulators calibrate component models from measurements, validate end-to-end against real runs, and state the error and its domain; errors of single-digit % are claimed for narrow, well-profiled domains, while generic compositional models report ~20% and degrade on new software versions or short runs.

### Cited Findings
- Vidur (LLM inference): profiles operators + predictive modelling; claims <9% error on request-level latency across several LLMs; p95 normalised E2E latency validated on 4 models x 3 traces — [arXiv:2405.05465](https://arxiv.org/abs/2405.05465); [GitHub](https://github.com/microsoft/vidur). A later paper (arXiv 2610.14255, only seen via search snippet) reports high TTFT error against modern vLLM and argues Vidur's fixed-batch scheduling abstraction is structurally outdated — [paper](https://arxiv.org/pdf/2610.14255). Lesson: fidelity claims expire with the target system.
- SimGrid/SMPI emulation of HPL predicts within "a few percent"; main pitfalls are spatial and temporal node variability and network heterogeneity, which must be modelled as statistical distributions — [Cornebize & Legrand, arXiv:2102.07674](https://arxiv.org/abs/2102.07674). Counter-points from search snippets: other MPI simulators 20-40% error on NPB LU at 128 ranks; SimGrid/Batsim energy model MAPE ~23% on short runs ([arXiv:2508.13693](https://arxiv.org/pdf/2508.13693)); GPU-cluster study <~15% error on controlled messages but gap with multi-node ([SBC paper](https://sol.sbc.org.br/index.php/sscad/article/download/46691/46449/)). SimGrid flow-level TCP model comparable to packet-level in some regimes ([Velho & Legrand](https://hal.archives-ouvertes.fr/inria-00361031)).
- Palladio (component-based software performance): in case studies prediction error vs measurements <20% in most cases; with 10% deviation in each component's resource-demand spec, the 90% quantile of the prediction was ~17% off (error propagates from component parameters); fast solvers trade accuracy; comparable accuracy to SPE at ~1.25x effort. Sources 2007-2014 — [KIT accuracy dissertation](https://publikationen.bibliothek.kit.edu/1000036063/2859682); [Accuracy Influence Analysis wiki](https://sdq.kastel.kit.edu/wiki/Accuracy_Influence_Analysis)

### Inferences
- Realistic target for an educational tool: "right ranking and right order of magnitude", ~20-50% on absolute numbers, never claim <10%. Say so in the UI.
- Self-consistency validation is cheap and feasible in-repo: cross-check the DES against closed-form results (M/M/1, M/M/c, MVA) in unit tests; JMT uses the same analytical-vs-simulation cross-check pattern.

### Gaps
- No info retrieved on DeathStarBench-based simulators, ns-3 validation, or microservice-specific simulators (e.g. error of queueing-network microservice models).

## 4. Presenting uncertainty to learners

### Takeaway
Palladio's finding that input uncertainty propagates (10% in, ~17% out at p90) and SimGrid's "variability matters" result both support showing outputs as ranges from Monte Carlo over parameter ranges.

### Cited Findings
- Cornebize & Legrand explicitly use a surrogate "while accounting for uncertainty on the platform" and sensitivity analysis — [arXiv:2102.07674](https://arxiv.org/abs/2102.07674)
- Palladio Accuracy Influence Analysis is built into simulation-based prediction — [wiki](https://sdq.kastel.kit.edu/wiki/Accuracy_Influence_Analysis)

### Inferences (design proposals, not sourced)
- Each parameter = {low, mode, high, source, confidence}; sample triangular/lognormal; run 200-1000 cheap analytic evaluations (ms each) in a Web Worker; plot p10-p90 band plus median.
- One-at-a-time tornado chart ("which parameter dominates") via the same sampler; rank-correlation for Monte Carlo.
- Show "verdict robustness": fraction of samples where option B beats A (e.g. "gRPC wins in 93% of samples; difference vs. DB time is dominated by payload size").
- Label every number: measured-source / extrapolated / assumed.

### Gaps
- No source found on pedagogy research for uncertainty display.

## 5. Bottleneck identification

### Takeaway
JMT's JABA tool implements asymptotic bounds and bottleneck identification, confirming this is a standard analytical use case.

### Cited Findings
- JMT JABA: asymptotic bounds and bottleneck identification; JMVA: MVA — [JMT paper](https://www.doc.ic.ac.uk/~gcasale/content/pdfs/simutools09jmt.pdf)

### Inferences
- Compute per-resource demand D_k = visits x service time; bottleneck = argmax D_k; max throughput = 1/D_max; utilisation U_k = X*D_k. Visualise as bar of utilisation per node with colour thresholds (e.g. >70% amber), queue length as stack height, and a throughput-vs-load curve that flattens at the bottleneck. Fan-out: latency of a join = max of N draws, so p99 of parent ~ p(1-0.01/N) of child (Tail at Scale effect) — directly teaches DDIA ch.1.

### Gaps
- No cited source for specific visual conventions.

## 6. JS/TS libraries for browser DES / queueing

### Takeaway
No mature, popular JS/TS DES library exists; everything found is tiny. Writing a ~100-line event loop with a binary heap is cheaper and safer than adopting one.

### Cited Findings
- imartinezl/simjs: SimPy-style generator-based DES, 0 stars, MIT, last push 2021-09 — [GitHub](https://github.com/imartinezl/simjs)
- simjs (SIM.JS, npm, "simjs-updated" fork v2.0.3), MIT, history since ~2013 — [npm](https://npmjs.com/package/simjs); [Wikipedia](https://en.wikipedia.org/wiki/SIM.JS)
- SimScript (TypeScript, async/await, 2D/3D animation), v1.0.37, ISC — [npm](https://npmjs.com/package/simscript) (GitHub: Bernardo-Castilho/SimScript; stars not checked)
- ndebuhr/sim: 55 stars, Apache-2.0, last push 2026-05 (appears Rust/WASM-based; not verified) — [GitHub](https://github.com/ndebuhr/sim)
- mourner/flatqueue: 144 stars, ISC, pushed 2026-11; tiny binary-heap priority queue suitable as the event queue — [GitHub](https://github.com/mourner/flatqueue)
- GitHub search of TS "discrete event simulation" returned only repos with 0-3 stars; JS "queueing theory" top results <=9 stars (e.g. modal-labs/serverless-queuing-theory-model, 9) — gh search, 9 Dec 2026.

### Inferences
- For ms-scale runs, a custom DES (heap + exponential/lognormal samplers via a seeded PRNG) with flatqueue-style heap is simplest; keep seeded RNG for reproducibility.

### Gaps
- Stars for SimScript and SIM.JS not checked; no browser-compatible port of JMT found.

## 7. Recommendation for MVP (DDIA ch.1: load parameters, percentiles, fan-out, scale up vs out)

### Takeaway
Hybrid: analytical model drives live sliders; a small seeded open-loop DES (run in a Web Worker) draws latency distributions for percentiles/fan-out; Monte Carlo over parameter ranges gives bands. Everything labelled with source and confidence.

### Inferences (design proposal built on the findings above)
1. Model: service graph of stations (c servers, service-time distribution lognormal/gamma with explicit CV), edges with fan-out and per-hop network RTT. Analytical pass: demands, utilisation, bottleneck, M/M/c or Kingman-style mean wait approximations; USL curve only for scale-up/out contention demo (fit sigma, kappa from given ranges, flagged as illustrative).
2. DES pass: open-loop Poisson (optionally bursty/MMPP) arrivals, finite queue + timeout + optional retry (to show retry amplification), fan-out joins as max of children; ~1e5 requests simulate in tens of ms; report p50/p95/p99/p99.9 with HdrHistogram-like buckets.
3. HTTP/1.1+JSON vs gRPC as parameter deltas, not separate models: serialisation CPU/byte, wire bytes, handshake RTTs amortised by connection reuse, pool-limit head-of-line blocking. Ranges from section 2; headline gain shown as a distribution that shrinks when the call is DB/network dominated.
4. Uncertainty: Monte Carlo + tornado + "B wins in X% of samples".
5. Honesty banner: "Illustrative model; ranges from public benchmarks (year, hardware); expect +/-20-50% absolute, rankings more reliable than absolutes."
6. Test: unit-check DES against closed-form M/M/1 and M/M/c.

### Gaps
- Nothing here has been tested; accuracy claims for the proposed design are unverified.
