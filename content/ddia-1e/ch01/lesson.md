# DDIA 1e, chapter 1: Reliable, Scalable, Maintainable Applications

Lesson script for review. Each step has a **Scene** (what the diagram shows and how it changes), **Text**
(2 to 4 short sentences), a **Key idea**, the **Book example** retold in our words, and a **Ref**.
Terms in bold are the entries in `terms.json`. Facts and numbers come from the book; the wording is ours.

---

## Section 1: Thinking about data systems

### Step 1.1: Many tools, one service

**Scene.** A box labelled "API" in the middle. Four small boxes sit around it: database, cache, search index, message queue. Arrows run from the API to each. A user icon on the left sends one request and a single arrow goes in. Then the four inner boxes light up one by one, to show that one request touches them all.

**Text.** Databases, caches, search servers and queues used to be separate kinds of tool. Today the lines blur, and one application usually needs several of them stitched together. Whoever does the stitching has built a new data system.

**Key idea.** Combine tools behind an API and you become a data system designer.

**Book example.** For many applications today the limit is not processor speed but the data: how much of it there is, how complex it is and how quickly it changes. The book's standard building blocks are five: databases, caches, search indexes, stream processing and batch processing. Products blur the categories: a key-value store can double as a queue (Redis does), and a queue can promise database-like durability (Kafka does). A typical app keeps a cache such as Memcached and a search index such as Elasticsearch beside its main database, and its own code keeps both in step. Behind one API, the combination makes promises of its own, for example that the cache is updated or cleared on every write, which makes you a data system designer.

**Ref.** DDIA 1e, ch. 1, Thinking About Data Systems.

### Step 1.2: Three questions we keep asking

**Scene.** Three tiles appear side by side under the diagram, each with a dial: "Reliability" (a shield), "Scalability" (a rising bar), "Maintainability" (a spanner). The dials start at zero. Each fills as the learner taps it, and the diagram above reacts: a server greys out, traffic doubles, a new box is added.

**Text.** Three worries run through the whole book. Does it keep working when things go wrong? Does it cope when it grows? Can many people change it over the years?

**Key idea.** Reliability, scalability and maintainability are the three lenses for judging a data system.

**Book example.** A designer faces hard questions: does the data stay correct when parts fail inside, does performance hold up when parts are degraded, how does it take more load, and what should its API look like? People and circumstances shape the answer too: the team's skills, older systems it must live with, the deadline, how much risk the organisation accepts, and regulation. The chapter warns that these words get used loosely. It spends its time pinning each one down so that later chapters can say which technique buys which.

**Ref.** DDIA 1e, ch. 1, Thinking About Data Systems.

---

## Section 2: Reliability

### Step 2.1: What "working correctly" means

**Scene.** A checklist panel with four rows: "does the right thing", "survives user slips", "fast enough", "keeps strangers out". All four ticks are green. Then a red spark hits the system box and the ticks start to flicker, one at a time, while the system box stays standing.

**Text.** A reliable system keeps doing its job when something goes wrong. Doing its job means four things at once: correct behaviour, tolerance of odd use, enough speed, and security. **Reliability** is keeping all four through trouble.

**Key idea.** **Reliability** means staying correct while parts of the system misbehave.

**Book example.** The book lists exactly those four expectations: the app does what the user meant, copes with mistakes and unusual use, performs well enough at the expected load, and blocks unauthorised access.

**Ref.** DDIA 1e, ch. 1, Reliability.

### Step 2.2: Fault versus failure

**Scene.** Three server boxes behind a load balancer. One box turns red (a **fault**). Requests re-route to the other two and the user-facing "service" tile stays green. Rewind, then repeat with all three boxes red: now the service tile turns red (a **failure**).

**Text.** A **fault** is one part straying from its spec. A **failure** is the whole service letting users down. You cannot drive faults to zero, so the aim is to stop faults turning into failures.

**Key idea.** Expect faults; design so they do not become failures.

**Book example.** A system that copes with some kinds of fault is **fault-tolerant**. No system copes with every fault. The book jokes that surviving the Earth being swallowed by a black hole would need hosting in space, so we only talk about tolerating certain faults.

**Ref.** DDIA 1e, ch. 1, Reliability.

### Step 2.3: Break things on purpose

**Scene.** A fleet of eight small process icons. A cartoon monkey drops in, taps one at random, and it crashes. The orchestrator restarts it in a second. A counter on a metric tile, "unplanned crashes survived", ticks upwards.

**Text.** Error-handling code that never runs is code nobody trusts. Triggering faults deliberately exercises it all the time. Then a real fault is just another Tuesday.

**Key idea.** Deliberate faults keep fault-tolerance machinery honest.

**Book example.** Killing processes at random, without warning, keeps the fault-handling code in use; Netflix's Chaos Monkey is one example of this approach. The book notes that many serious bugs come from poor error handling, which this practice flushes out. Security is the exception: a leaked secret cannot be undone, so prevention beats cure there.

**Ref.** DDIA 1e, ch. 1, Reliability.

### Step 2.4: Hardware faults happen constantly

**Scene.** A grid of 10,000 small disk icons. A tile reads "mean time to failure: 10 to 50 years". Time speeds up and one disk flashes red each day. A second tile counts "disks lost per day: about 1". Then a "dual power supply / RAID" overlay appears on one machine to show component redundancy, and a whole-machine swap shows the software approach.

**Text.** A disk that lasts decades still dies daily once you own enough of them. Redundancy inside a machine makes outages rarer. As fleets grow, you also want software that survives losing a whole machine.

**Key idea.** At scale, hardware faults are routine, so plan to lose machines.

**Book example.** Disks crash, memory goes bad, the power fails, someone pulls out the wrong cable. Disks have a reported mean time to failure of 10 to 50 years, an average over a fleet rather than how long one disk lasts; across 10,000 disks that comes to about one failure a day. For years, spare parts inside one machine plus a quick restore from backup were enough. With many more machines, and cloud virtual machines that can vanish without warning, systems now aim to survive losing a whole machine. A system that survives losing a node can also be patched one node at a time, with no downtime (a rolling upgrade).

**Ref.** DDIA 1e, ch. 1, Hardware Faults.

### Step 2.5: Software errors travel together

**Scene.** Two rows of five servers. Top row, hardware: one server goes red, the others unaffected. Bottom row, software: a single bad input arrives and all five go red at once. A thin chain of arrows then shows one slow service dragging down the next, then the next (a cascade).

**Text.** Disks fail independently. Software bugs do not: every copy has the same bug. So one bad input can take everything down together.

**Key idea.** Software faults are correlated, so they cause more failures than random hardware faults.

**Book example.** Software bugs can sleep for a long time until some assumption about the environment stops being true. On 30 June 2012 a leap second tripped a Linux kernel bug and many applications hung at the same moment. Other examples: a runaway process eating CPU, memory, disk or bandwidth; a dependency that slows or returns corrupt data; and cascading failures. Helpful habits are testing, process isolation, letting processes crash and restart, monitoring, and self-checks that raise an alert when, say, messages in and out do not match.

**Ref.** DDIA 1e, ch. 1, Software Errors.

### Step 2.6: Humans are the leading cause

**Scene.** A bar chart of outage causes. A tall bar is labelled "operator configuration errors". A short bar beside it is "hardware: 10 to 25%". A person icon pushes a config change; a "rollback" button underneath is highlighted and the system recovers in one click.

**Text.** People build and run systems, and people slip. So make the right action the easy one, and make mistakes cheap to undo. Give people a safe place to experiment, and watch the numbers.

**Key idea.** Design for human error with sandboxes, tests, quick rollback and monitoring.

**Book example.** Good management and training matter too, though the book leaves them aside. A study of big online services put operator configuration mistakes at the top of the outage causes. Hardware was involved in just 10 to 25% of outages. The book's remedies: well-shaped interfaces (not so strict that people work around them), non-production sandboxes with real data, thorough testing, fast rollback and gradual rollout, recomputing data when a calculation was wrong, and telemetry such as error rates.

**Ref.** DDIA 1e, ch. 1, Human Errors.

### Step 2.7: Why reliability matters

**Scene.** A photo-app screen with a family album. A corruption wave sweeps across and thumbnails turn into grey boxes. A "last backup" tile is blank. A cost slider labelled "prototype" sits at one end and "photo archive" at the other.

**Text.** Even boring apps owe users reliability. Losing someone's family photos is a real harm, not a bug report. You may trade reliability for cost on a prototype, but do it on purpose.

**Key idea.** Cut reliability corners only knowingly.

**Book example.** The book pictures a parent who keeps every photo and video of their children in your app, then asks how they would feel if the database were corrupted and whether they could restore it. It also names lost revenue and reputation for shops, and legal risk when business figures are wrong. Cutting reliability on purpose can be fine, for a prototype or a service with thin margins, as long as you know you are doing it.

**Ref.** DDIA 1e, ch. 1, How Important Is Reliability?

---

## Section 3: Scalability

### Step 3.1: Scalability is a question, not a label

**Scene.** A load meter reading "10,000 users". It animates to "100,000", then "10 million". The system box wobbles and then splits into more boxes. A stamp saying "SCALABLE" appears and is crossed out. Beneath it a question appears: "If load grows like this, what are our options?"

**Text.** A system that works today may not next year, because load grows. Saying "X scales" tells you nothing. Ask what happens if a particular thing grows, and how you would add capacity.

**Key idea.** **Scalability** is how a system copes with a specific kind of growth.

**Book example.** Growth could mean 10,000 simultaneous users becoming 100,000, a million becoming ten million, or simply much more data to process.

**Ref.** DDIA 1e, ch. 1, Scalability.

### Step 3.2: Pick load parameters

**Scene.** A dashboard with four candidate tiles: "requests per second", "read:write ratio", "active users in a chat room", "cache hit rate". The learner drags the ones that matter to a "my system" slot. For a cache scene, "hit rate" glows. For a web server, "requests per second" glows.

**Text.** Before talking about growth, describe today's load in a few numbers. Which numbers depends on your bottleneck. Those are the **load parameters**.

**Key idea.** Choose the few numbers that actually drive your bottleneck.

**Book example.** The book offers requests per second on a web server, read to write ratio in a database, simultaneous users in a chat room and cache hit rate as examples. Sometimes the average matters; sometimes a handful of extreme cases dominate.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.3: The Twitter load picture

**Scene.** Two operation lanes. Top lane "post tweet": a small stream of dots, tile "4.6k per second average, over 12k at peak". Bottom lane "read home timeline": a thick stream, tile "300k per second". The thick lane is about 65 times thicker, shown by a ratio tile "reads ≈ 65 × posts".

**Text.** Twitter in 2012 had two main operations. Reading a timeline was far more common than posting. Yet 12,000 posts per second is not the hard part.

**Key idea.** The hard part is not raw volume. It is how one post fans out.

**Book example.** Twitter's figures from November 2012: posting averaged 4.6k requests per second, peaking above 12k. Home timeline reads ran at 300k per second. The scaling pain came from **fan-out**: each user follows many accounts and is followed by many.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.4: Two ways to build a timeline

**Scene.** Split screen. Left, "merge at read": a tweet goes into one global table (one write). When a user opens their timeline, arrows fan in from every followed account to a merge box, then to the user. Right, "write into mailboxes": a tweet fans out to many per-follower timeline caches (many writes), and a read is a single arrow from the user's own cache. A tile under each counts "work at write" and "work at read".

**Text.** Option one is cheap to post and costly to read. Option two is costly to post and cheap to read. Reads outnumber posts by nearly two orders of magnitude, so shifting work to write time wins.

**Key idea.** Move work to the less frequent operation.

**Book example.** Twitter's first version merged at read time, which in SQL is a join of tweets, users and follows filtered to the people you follow, and it struggled to keep up with timeline queries. It switched to per-user timeline caches, one inbox per reader, filled in advance.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.5: The numbers behind the mailbox approach

**Scene.** A post arrives and fans out to 75 follower mailboxes. A multiplier tile ticks: "4.6k posts per second × 75 followers = 345k cache writes per second". Then one celebrity account posts and 30 million mailboxes light up, with a clock showing a five-second delivery target.

**Text.** On average a tweet reaches about 75 followers. So 4.6k posts a second become 345k mailbox writes a second. Averages hide the giant accounts.

**Key idea.** The followers-per-user distribution is itself a load parameter.

**Book example.** Some accounts have over 30 million followers, so a single tweet means over 30 million writes. Twitter aimed to deliver within five seconds. Hence the shape of the distribution, perhaps weighted by how often each user posts, drives the fan-out load.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.6: The hybrid answer

**Scene.** The mailbox diagram again, with one celebrity account highlighted. Ordinary accounts still fan out into mailboxes. The celebrity's tweets skip fan-out and wait in a separate box. At read time, an arrow pulls the celebrity box into the reader's timeline merge. A latency tile stays flat.

**Text.** Do the cheap thing for most people and the clever thing for the few outliers. Ordinary posts are pushed into mailboxes. A celebrity's posts are pulled in when someone reads.

**Key idea.** Mixing both approaches can beat either one alone.

**Book example.** Once fan-out on write was robust, Twitter moved to a hybrid: most users' tweets are fanned out as posted, while a small number of very-high-follower users are exempt and merged at read time. This held performance steady.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.7: Throughput versus response time

**Scene.** Two meters. A batch job pushes records through a conveyor, with a tile "records per second" (**throughput**). Below it, a client sends a single request and a stopwatch runs until the reply: a tile "time until reply" (**response time**).

**Text.** Batch jobs care about **throughput**: records finished per second. Online services care about **response time**: how long the client waits between asking and hearing back.

**Key idea.** Match the metric to the kind of system.

**Book example.** The book contrasts a Hadoop-style job, measured by records per second or total job time on a given dataset, with an online service, measured by time from request to response. A footnote adds that a batch job's run time is roughly the data size divided by throughput, stretched in practice by skew (work spread unevenly across workers) and by waiting for the slowest task. Both measures answer the two growth questions: keep the machines fixed and see what happens to performance, or keep performance fixed and ask how many more machines you need.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.8: Response time, service time, latency

**Scene.** One request drawn as a timeline bar split into three coloured segments: "network", "queue wait", "processing". Brackets show: the whole bar is **response time**; the middle segment alone is **latency**; the last is **service time**. The learner can stretch the queue segment and watch only response time and latency grow.

**Text.** What the client sees is response time. It includes processing, network delay and waiting in line. Latency, strictly, is the waiting part, so the two words are not synonyms.

**Key idea.** Response time = service time + waiting + network.

**Book example.** The book separates the **service time** (actual processing), the **queueing delays** (waiting behind others) and the **latency** (the time a request is waiting to be handled), and notes that people often use latency and response time interchangeably when they should not.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.9: Response time is a distribution

**Scene.** A strip of 100 grey bars, one per request, mostly short with a few tall outliers. The learner replays the same request: the bars change height each time. Cause chips pop up over the tall bars: "garbage collection pause", "packet loss and retransmit", "page fault", "context switch".

**Text.** Even the same request takes different times on each try. So think in terms of a spread, not a single value. Most are quick; a few are very slow.

**Key idea.** Treat response time as a distribution you measure.

**Book example.** The book plots 100 requests as bars. Some slow requests simply do more work; even identical ones vary. Reasons for that variation include a switch to a background process, a lost network packet and TCP resend, a garbage collection pause, a page fault that forces a disk read, and even vibration in the rack.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.10: Median and percentiles beat the mean

**Scene.** The 100 bars sort themselves from fastest to slowest. A line drops at the middle: **median** (p50). Further lines drop at 95, 99 and 99.9. Dragging a slow bar (not the slowest) past the tallest moves p99 a lot and the mean by only a hundredth of the change; the takeaway is the book's point that the mean hides how many users waited that long.

**Text.** The mean says nothing about how many users waited how long. Sort the times instead. The median shows a typical wait. The high **percentiles** show how bad the slow ones are.

**Key idea.** Use percentiles (p50, p95, p99, p999), not the mean.

**Book example.** If the median is 200 ms, half of requests finish faster and half slower. If p95 is 1.5 s, then 95 of 100 requests take under 1.5 s and 5 take 1.5 s or more. The median speaks about one request: a user who makes several requests is far more likely than 50% to hit a slower one at least once.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.11: Why the tail matters

**Scene.** A slider chooses the percentile to optimise: p50, p99, p999, p9999. At p999 a shopping basket icon appears with a heavy cart ("most valuable customers"). At p9999 a cost tile spikes and a benefit tile flattens. Beside it, a tile reads "+100 ms response time = −1% sales".

**Text.** **Tail latencies** hit your heaviest users. Those are often your best customers. Squeezing the extreme tail eventually costs more than it returns.

**Key idea.** Optimise the tail up to the point where the benefit runs out.

**Book example.** Amazon sets internal response-time targets at the 99.9th percentile, though that affects only 1 request in 1,000, because the slowest requests often come from customers with the most purchases. It has seen a 100 ms slowdown cut sales by 1%. Others report a 1 second slowdown cutting a satisfaction measure by 16%. Amazon judged the 99.99th percentile too costly to chase.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.12: Promises in numbers: SLOs and SLAs

**Scene.** A contract card with two lines: "median under 200 ms" and "p99 under 1 s", plus "up 99.9% of the time". A live response-time chart runs beneath. When p99 crosses 1 s, the status badge flips from "up" to "down" and a refund stamp appears.

**Text.** Percentiles turn performance into a promise. An **SLO** is the target. An **SLA** is the contract with consequences. A reply that is too slow counts as down.

**Key idea.** Percentile targets define when a service counts as working.

**Book example.** An example agreement in the book: median under 200 ms, 99th percentile under 1 second, and available for 99.9% of the time. If it is missed, customers can ask for a refund. These are **service level objectives** and **service level agreements**.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.13: Queues create the tail

**Scene.** A single-lane checkout. One slow request (a big red block) sits at the front of the queue. Behind it, five tiny fast requests wait. Their own processing bars are short, but their client-side stopwatches run long. A toggle switches the view from "server side" (all short) to "client side" (all long).

**Text.** A server only handles a few things at once. A couple of slow requests can hold up everything behind them. That is **head-of-line blocking**, and it is why you measure on the client.

**Key idea.** Queueing delay dominates high percentiles, so measure response time at the client.

**Book example.** The book says queueing often accounts for a large part of response time at high percentiles: a server handles only a few requests at once (limited by its CPU cores), so a few slow ones hold up the rest. Even fast requests behind a slow one look slow to the caller.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.14: Testing without flattering the queue

**Scene.** Two load generators. A "wait for reply" client sends one request, waits, sends the next: the queue on the server stays empty and a rosy p99 tile shows. An "independent" client fires on a clock regardless of replies: the queue builds and p99 climbs. The learner flips between them.

**Text.** If a test client waits for each reply, it slows down when the server slows down. That hides the queue. Send requests on a schedule instead.

**Key idea.** Load tests must send independently of responses.

**Book example.** The book warns that a client which waits for the previous request before sending the next keeps the queues artificially short and so skews the measurements.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.15: Many calls make a slow one likely

**Scene.** One user request fans out to seven parallel backend calls, as in the book's Figure 1-5: six finish between 76 and 143 ms, one takes 487 ms, and the user's reply waits for it. A probability tile reads "1 in 100 calls slow → about 1 in 10 user requests slow". The learner raises the call count to 100 and the tile climbs to about 63%.

**Text.** The user waits for the slowest call, even when calls run in parallel. So a rare slow call becomes a common slow request as the number of calls grows. This is **tail latency amplification**.

**Key idea.** The more backend calls per request, the more the tail shows up.

**Book example.** Even if only a small share of backend calls are slow, a request needing many of them is more likely to include a slow one. Percentile dashboards need care: keep a rolling window (say ten minutes, recomputed every minute), compute approximations such as t-digest or HdrHistogram if sorting is too costly, and never average percentiles across machines. Add the histograms instead.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.16: Scale up, scale out, elastic

**Scene.** Left, one machine grows taller (**scaling up**). Right, load spreads across several small machines (**scaling out**), with a label "shared-nothing". A third panel shows machine count rising and falling by itself as a traffic wave passes (**elastic**), versus a person adding boxes by hand (manual).

**Text.** You can buy a bigger machine or add more of them. Real systems usually mix both. Elastic systems add capacity automatically; manual ones are simpler and hold fewer surprises.

**Key idea.** Scaling up is simpler, scaling out goes further, and most designs blend them.

**Book example.** Spreading load over machines is called a **shared-nothing architecture**. Stateless services spread easily; stateful databases are much harder, so the usual advice was to keep the database on one node until cost or availability forced otherwise. A few powerful machines can be simpler and cheaper than lots of small virtual ones. An architecture that suits one load rarely copes with ten times that load, so expect to rethink it at each tenfold rise. Elastic systems add machines by themselves when load rises, which helps when load is hard to predict; manually scaled ones are simpler and spring fewer surprises. The book also expects distributed data systems may become the default as their tools improve.

**Ref.** DDIA 1e, ch. 1, Approaches for Coping with Load.

### Step 3.17: No magic scaling sauce

**Scene.** Two systems side by side with identical "100 MB per second" throughput tiles. System A: a swarm of tiny 1 kB requests, 100,000 per second. System B: a single huge 2 GB request, 3 per minute. Their architecture diagrams look completely different.

**Text.** The same data rate can need totally different designs. Scalable architecture comes from your assumptions about what is common and what is rare. If those are wrong, the effort is wasted.

**Key idea.** Design around your load parameters, and do not scale for a load you may never have.

**Book example.** 100,000 requests per second at 1 kB each versus 3 requests per minute at 2 GB each: same throughput, nothing alike. What dominates differs from system to system: reads, writes, the volume or complexity of the data, response-time targets, access patterns, and usually several at once. The book adds that an early startup is usually better off iterating on features than preparing for a hypothetical future load. Scalable designs still use common building blocks in familiar patterns.

**Ref.** DDIA 1e, ch. 1, Approaches for Coping with Load.

---

## Section 4: Maintainability

### Step 4.1: Most cost comes after launch

**Scene.** A stacked timeline bar for a software project. A thin "initial build" slice at the left; a long "maintenance" slab on the right, with icons: bug fixes, operations, failure investigation, new platforms, new features, repaying debt. A "legacy system" box with a grumpy face sits at the end.

**Text.** Most of the cost of software is in keeping it alive. Few people enjoy legacy systems. So build things that will not become legacy for the next person.

**Key idea.** Design now to cut the pain of maintenance later.

**Book example.** The book lists maintenance work as fixing bugs, keeping systems running, investigating failures, adapting to new platforms, adding use cases, repaying technical debt and adding features. It names three principles to guard against legacy pain: operability, simplicity and evolvability. Simplicity means a system that is easy to understand, not a simple user interface; evolvability also goes by extensibility, modifiability or plasticity.

**Ref.** DDIA 1e, ch. 1, Maintainability.

### Step 4.2: Operability

**Scene.** An operations console. Left, a list of duties (monitor, diagnose, patch, plan capacity, deploy). Right, a row of toggles that make duties easy: "dashboard visible", "automation hooks", "node can be drained", "sane defaults", "manual override". The learner turns each on and a "routine toil" tile falls.

**Text.** **Operability** means making the operations team's routine work easy. Good visibility, safe defaults and predictable behaviour let them spend time on harder problems. Automation helps, but humans still set it up.

**Key idea.** Make routine tasks easy so people can do the hard ones.

**Book example.** The book quotes the view that good operations can make up for weak software, but good software cannot survive bad operations; and automation still needs people to set it up and check it. It lists ten duties of an operations team, and says there are more: watch health and restore service, trace the causes of failures and slowdowns, keep software and platforms patched, track how systems affect each other, plan for problems such as capacity before they arrive, set up deployment and configuration practice, carry out big moves such as a platform migration, keep the system secure as its configuration changes, define processes that keep production predictable, and keep what the organisation knows as people come and go. Helpful system traits include monitoring, automation support, no dependence on single machines, clear documentation ("if I do X, Y happens"), good defaults with the freedom to override, self-healing with manual control, and no surprises.

**Ref.** DDIA 1e, ch. 1, Operability: Making Life Easy for Operations.

### Step 4.3: Simplicity

**Scene.** A tangle of boxes joined by crossing arrows ("big ball of mud"). The learner taps "introduce abstraction" and a clean box with a small API swallows part of the tangle, and the arrow count falls. A tile labelled "arrows to understand" drops.

**Text.** Complexity slows everyone, raises costs and hides bugs. Making things simpler need not mean fewer features. It can mean removing complexity that comes from the implementation rather than the problem.

**Key idea.** **Simplicity** comes from removing accidental complexity, mainly through good abstractions.

**Book example.** Symptoms: an exploding state space, tightly coupled modules, tangled dependencies, inconsistent naming, performance hacks and special cases. A good abstraction can be reused, so each improvement to it helps everything built on top. A high-level language hides machine code and registers. SQL hides on-disk structures, other clients' concurrent requests and crash recovery. The book admits that finding good abstractions for distributed systems is hard.

**Ref.** DDIA 1e, ch. 1, Simplicity: Managing Complexity.

### Step 4.4: Evolvability

**Scene.** A system diagram with a "requirements" ticker running beside it: new law, new platform, new feature, new user type. Each item arrives and a change flows through the diagram. In a tangled version the change ripples everywhere; in a simple, well-abstracted version it touches one box.

**Text.** Requirements never stay still. **Evolvability** is how easily you can change a data system to fit. It follows from simplicity and good abstractions.

**Key idea.** Simple systems with clean abstractions are easier to change.

**Book example.** The book asks how you would "refactor" Twitter's home timeline from approach 1 (merge at read) to approach 2 (mailboxes). Requirements keep moving: you learn new facts, unexpected uses appear, priorities and regulations change, users ask for features, platforms are replaced and growth forces new architecture. It points to agile working, test-driven development and refactoring, usually applied to a few files, and looks for ways to get the same agility at the scale of a whole data system.

**Ref.** DDIA 1e, ch. 1, Evolvability: Making Change Easy.

---

## Section 5: Putting it together

### Step 5.1: The chapter on one page

**Scene.** The three lens tiles from Step 1.2 return, each now showing its sub-concepts as chips: reliability (hardware, software, human), scalability (load, performance, coping), maintainability (operability, simplicity, evolvability). Tapping a chip replays its key scene in miniature.

**Text.** Reliability copes with faults. Scalability copes with growth, once you can describe load and performance in numbers. Maintainability keeps people productive over the years.

**Key idea.** First name the numbers, then ask how the system copes.

**Book example.** The chapter closes by noting functional requirements versus non-functional ones (security, reliability, compliance, scalability, compatibility, maintainability). Hardware faults are typically random and uncorrelated, software bugs systematic, and humans inevitably err. Twitter's home timelines illustrate describing load; percentiles illustrate describing performance.

**Ref.** DDIA 1e, ch. 1, Summary.

---

## Coverage check

| Term | Step |
| --- | --- |
| reliability | 2.1 |
| fault | 2.2 |
| failure | 2.2 |
| fault-tolerant | 2.2 |
| scalability | 3.1 |
| load parameters | 3.2 |
| fan-out | 3.3 |
| throughput | 3.7 |
| response time | 3.7, 3.8 |
| service time | 3.8 |
| latency | 3.8 |
| queueing delays | 3.8, 3.13 |
| median | 3.10 |
| percentiles | 3.10 |
| p99 | 3.10, 3.11, 3.12 |
| tail latencies | 3.11 |
| head-of-line blocking | 3.13 |
| tail latency amplification | 3.15 |
| service level objectives | 3.12 |
| service level agreements | 3.12 |
| scaling up | 3.16 |
| scaling out | 3.16 |
| shared-nothing architecture | 3.16 |
| elastic | 3.16 |
| operability | 4.2 |
| simplicity | 4.3 |
| evolvability | 4.4 |
