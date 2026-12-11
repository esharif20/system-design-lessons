# DDIA 1e, chapter 1: Reliable, Scalable, Maintainable Applications

Lesson script for review. Each step has a **Scene** (what the diagram shows and how it changes), **Text**
(2 to 4 short sentences), a **Key idea**, the **Book example** retold in our words, and a **Ref**.
Terms in bold are the entries in `terms.json`. Facts and numbers come from the book; the wording is ours.

---

## Section 1: Thinking about data systems

### Step 1.1: Many tools, one service

**Scene.** A box labelled "API" in the middle. Four small boxes sit around it: database, cache, search index, message queue. Arrows run from the API to each. A user icon on the left sends one request and a single arrow goes in. Then the four inner boxes light up one by one, to show that one request touches them all.

**Text.** You're building the backend for a new app, and one request arrives at your API. No single tool can keep, cache, search and queue the work, so you stitch a database, a cache, a search index and a message queue together behind it. Your own code keeps them in step, and the API makes promises none of them makes alone.

**Key idea.** Combine tools behind an API and you have designed a new data system.

**Book example.** For many applications today the hard part is the data itself, its amount, complexity and rate of change, rather than processor power. The categories blur: Redis is a key-value store that can serve as a queue, and Kafka is a queue with database-like durability. The book's example pairs the main database with Memcached as the cache and Elasticsearch as the search index.

**Ref.** DDIA 1e, ch. 1, Thinking About Data Systems.

### Step 1.2: Three questions we keep asking

**Scene.** Three tiles appear side by side under the diagram, each with a dial: "Reliability" (a shield), "Scalability" (a rising bar), "Maintainability" (a spanner). The dials start at zero. Each fills as the learner taps it, and the diagram above reacts: a server greys out, traffic doubles, a new box is added.

**Text.** Three questions follow your app from here on. Does it keep working when a part breaks? Does it cope as it grows? Can your team keep changing it for years?

**Key idea.** Reliability, scalability and maintainability are the three lenses for judging a data system.

**Book example.** The design also depends on people and circumstances: the team's skills and experience, older systems it must work with, the time to deliver, how much risk the organisation accepts, and regulation. The book notes that the three words are often used loosely, so the chapter pins each one down before later chapters rely on them.

**Ref.** DDIA 1e, ch. 1, Thinking About Data Systems.

---

## Section 2: Reliability

### Step 2.1: What "working correctly" means

**Scene.** A checklist panel with four rows: "does the right thing", "survives user slips", "fast enough", "keeps strangers out". All four ticks are green. Then a red spark hits the system box and the ticks start to flicker, one at a time, while the system box stays standing.

**Text.** Your app has real users now, and one of its parts has started to misbehave. Users still get the right result, survive their own slips, get enough speed and are kept safe from strangers. Keeping all four while a part fails is **reliability**.

**Key idea.** Reliable means still correct while things go wrong.

**Book example.** The book's list adds conditions the tiles leave out: speed is judged for the use case at the expected load and data volume, and security means stopping abuse as well as access by people who should not have it.

**Ref.** DDIA 1e, ch. 1, Reliability.

### Step 2.2: Fault versus failure

**Scene.** Three server boxes behind a load balancer. One box turns red (a **fault**). Requests re-route to the other two and the user-facing "service" tile stays green. Rewind, then repeat with all three boxes red: now the service tile turns red (a **failure**).

**Text.** Your app runs on three servers behind a load balancer. One dying server is a **fault**, and users never notice it. When all three die, users see errors: a **failure** of the whole service. A system that survives some kinds of fault is **fault-tolerant**, and none survives every kind.

**Key idea.** Expect faults, and design so they do not turn into failures.

**Book example.** The book's limit case: tolerating the Earth and every server on it being swallowed by a black hole would take web hosting in space.

**Ref.** DDIA 1e, ch. 1, Reliability.

### Step 2.3: Break things on purpose

**Scene.** A fleet of eight small process icons. A cartoon monkey drops in, taps one at random, and it crashes. The orchestrator restarts it in a second. A counter on a metric tile, "unplanned crashes survived", ticks upwards.

**Text.** You can't wait for a real fault to find out whether failover works. So a tool kills processes at random, with no warning, and the rest of the system has to carry on. Error handling that runs every day is error handling you can trust.

**Key idea.** Deliberate faults keep fault-tolerance machinery honest.

**Book example.** Many critical bugs come from poor error handling, which is why the book favours triggering faults on purpose; Netflix's Chaos Monkey is its example. Prevention still beats tolerance when there is no cure, as with a security breach: once an attacker has seen sensitive data, that cannot be undone.

**Ref.** DDIA 1e, ch. 1, Reliability.

### Step 2.4: Hardware faults happen constantly

**Scene.** A grid of 10,000 small disk icons. A tile reads "mean time to failure: 10 to 50 years". Time speeds up and one disk flashes red each day. A second tile counts "disks lost per day: about 1". Then a "dual power supply / RAID" overlay appears on one machine to show component redundancy, and a whole-machine swap shows the software approach.

**Text.** Your fleet grows, and a disk that lasts decades still dies every day once you own enough of them. Spare parts inside each machine make faults rarer. Software that carries on without a whole machine makes them survivable, and lets you patch servers one at a time with no downtime.

**Key idea.** At scale, hardware faults stop being rare and become routine.

**Book example.** Disks crash, memory goes bad, the power fails and someone unplugs the wrong cable. The book's count: across a storage cluster of 10,000 disks, expect about one to die a day, since the mean time to failure is a fleet average and not one disk's lifespan. Cloud virtual machines can also vanish without warning, because those platforms put flexibility ahead of single-machine reliability.

**Ref.** DDIA 1e, ch. 1, Hardware Faults.

### Step 2.5: Software errors travel together

**Scene.** Two rows of five servers. Top row, hardware: one server goes red, the others unaffected. Bottom row, software: a single bad input arrives and all five go red at once. A thin chain of arrows then shows one slow service dragging down the next, then the next (a cascade).

**Text.** You ship the same code to every server, so they share every bug, and one bad input can fail them all together. A slow service does the same more quietly, handing its delay back to every caller in turn. Testing, isolating processes, letting them crash and restart, and monitoring are what help.

**Key idea.** Software faults are correlated, so they cause more failures than random hardware faults.

**Book example.** A leap second on 30 June 2012 tripped a Linux kernel bug, and many applications hung at the same moment. Such bugs can sleep for a long time until an assumption about the environment stops holding. A system can also check itself, for example raising an alert when the messages a queue lets out don't match those going in.

**Ref.** DDIA 1e, ch. 1, Software Errors.

### Step 2.6: Humans are the leading cause

**Scene.** A bar chart of outage causes. A tall bar is labelled "operator configuration errors". A short bar beside it is "hardware: 10 to 25%". A person icon pushes a config change; a "rollback" button underneath is highlighted and the system recovers in one click.

**Text.** An operator pushes one configuration change to every server, and it has a mistake in it. In a study of large internet services, mistakes like this were the leading cause of outages. Rollback, gradual rollout, sandboxes with real data, thorough tests, monitoring and well-shaped interfaces make a slip cheap.

**Key idea.** You can't stop people slipping, but you can make a slip cheap.

**Book example.** Among the book's remedies is one the stage doesn't show: tools that recompute data when an old calculation turns out to be wrong. Good management and training matter as well, though the book leaves them out of scope.

**Ref.** DDIA 1e, ch. 1, Human Errors.

### Step 2.7: Why reliability matters

**Scene.** A photo-app screen with a family album. A corruption wave sweeps across and thumbnails turn into grey boxes. A "last backup" tile is blank. A cost slider labelled "prototype" sits at one end and "photo archive" at the other.

**Text.** Suppose your app stores photos, and a parent keeps every picture of their children in it. The database is corrupted and there is no backup. That is a real harm to a real person, not a bug report.

**Key idea.** Even a dull app owes its users reliability.

**Book example.** Outages in business apps cost lost productivity, and legal risk when figures are reported wrong; outages in online shops cost revenue and reputation. The book allows cutting corners on a prototype, or on a service with a very thin profit margin, as long as you know you are doing it.

**Ref.** DDIA 1e, ch. 1, How Important Is Reliability?

---

## Section 3: Scalability

### Step 3.1: Scalability is a question, not a label

**Scene.** A load meter reading "10,000 users". It animates to "100,000", then "10 million". The system box wobbles and then splits into more boxes. A stamp saying "SCALABLE" appears and is crossed out. Beneath it a question appears: "If load grows like this, what are our options?"

**Text.** Your app survives its faults, and users keep arriving. A system that copes today may not next year, so saying it "scales" tells you nothing. Ask what happens if one particular thing grows, and what you would add to cope.

**Key idea.** **Scalability** is how a system copes with one particular kind of growth.

**Book example.** Growth could mean 10,000 simultaneous users becoming 100,000, a million becoming ten million, or simply much more data to process.

**Ref.** DDIA 1e, ch. 1, Scalability.

### Step 3.2: Pick load parameters

**Scene.** A dashboard with four candidate tiles: "requests per second", "read:write ratio", "active users in a chat room", "cache hit rate". The learner drags the ones that matter to a "my system" slot. For a cache scene, "hit rate" glows. For a web server, "requests per second" glows.

**Text.** Before asking how your app grows, describe today's load in a few numbers. Which numbers depends on your bottleneck. Those are your **load parameters**.

**Key idea.** Which numbers matter depends on where your system strains.

**Book example.** Other examples the book gives: how reads compare with writes in a database, how many users are active at once in a chat room, and a cache's hit rate. Sometimes the average case matters most; sometimes a few extreme cases are the bottleneck.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.3: The Twitter load picture

**Scene.** Two operation lanes. Top lane "post tweet": a small stream of dots, tile "4.6k per second average, over 12k at peak". Bottom lane "read home timeline": a thick stream, tile "300k per second". The thick lane is about 65 times thicker, shown by a ratio tile "reads ≈ 65 × posts".

**Text.** Suppose your app lets people follow each other, as Twitter does. Reading a home timeline is far more common than posting. The hard part is getting each post to every follower.

**Key idea.** The hard part isn't raw volume. It is **fan-out**: one post reaching many followers.

**Book example.** These are Twitter's figures from November 2012: posting averaged 4.6k requests a second and peaked above 12k. Handling that many writes would be fairly easy on its own.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.4: Two ways to build a timeline

**Scene.** Split screen. Left, "merge at read": a tweet goes into one global table (one write). When a user opens their timeline, arrows fan in from every followed account to a merge box, then to the user. Right, "write into mailboxes": a tweet fans out to many per-follower timeline caches (many writes), and a read is a single arrow from the user's own cache. A tile under each counts "work at write" and "work at read".

**Text.** Merging posts when someone reads makes posting cheap and reading costly. Copying each post into every follower's timeline makes posting costly and reading cheap. Reads far outnumber posts, so the second design wins.

**Key idea.** Move work to the operation that happens less often.

**Book example.** Twitter's first version worked the first way; in SQL it is a join of tweets, users and follows, filtered to the people you follow. That version struggled as timeline queries piled up.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.5: The numbers behind the mailbox approach

**Scene.** A post arrives and fans out to 75 follower mailboxes. A multiplier tile ticks: "4.6k posts per second × 75 followers = 345k cache writes per second". Then one celebrity account posts and 30 million mailboxes light up, with a clock showing a five-second delivery target.

**Text.** Some accounts have over 30 million followers, and copying each of their posts to every follower is enormous work. The average post hides them. How followers are spread across accounts matters as much as the average.

**Key idea.** How followers are spread across accounts is a load parameter in its own right.

**Book example.** Averaged over all posts, each reaches about 75 followers, so 4.6k posts a second become about 345k writes a second to home timeline caches. Twitter aimed to deliver each post to followers within five seconds.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.6: The hybrid answer

**Scene.** The mailbox diagram again, with one celebrity account highlighted. Ordinary accounts still fan out into mailboxes. The celebrity's tweets skip fan-out and wait in a separate box. At read time, an arrow pulls the celebrity box into the reader's timeline merge. A latency tile stays flat.

**Text.** Ordinary posts are copied into timelines when written. A celebrity's posts are fetched and merged in when someone reads. The cost stays flat however large an audience grows.

**Key idea.** Mixing both designs beats either one alone.

**Book example.** Twitter moved to this hybrid once fan-out on write was robust: a small number of users with very many followers are exempt from fan-out. The result is consistently good performance.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 3.7: Throughput versus response time

**Scene.** Two meters. A batch job pushes records through a conveyor, with a tile "records per second" (**throughput**). Below it, a client sends a single request and a stopwatch runs until the reply: a tile "time until reply" (**response time**).

**Text.** With load described, ask what growth does to performance. A batch job is judged by **throughput**: records finished per second. Your app is judged by **response time**: how long a client waits for its reply.

**Key idea.** Pick the measure that matches the job.

**Book example.** The book's batch example is a Hadoop-style job, measured in records per second or the total time to run on a dataset of a given size. In theory its run time is the data size divided by throughput; in practice skew and waiting for the slowest task stretch it.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.8: Response time, service time, latency

**Scene.** One request drawn as a timeline bar split into three coloured segments: "network", "queue wait", "processing". Brackets show: the whole bar is **response time**; the middle segment alone is **latency**; the last is **service time**. The learner can stretch the queue segment and watch only response time and latency grow.

**Text.** Your wait includes the work itself, the network, and time spent in line. The work is the **service time**. Time spent waiting to be handled is, strictly, **latency**, so it is not another word for response time.

**Key idea.** Response time is service time plus queueing plus the network.

**Book example.** The book also names the waiting in line: **queueing delays**. It notes that people often use latency and response time as synonyms when they are not.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.9: Response time is a distribution

**Scene.** A strip of 100 grey bars, one per request, mostly short with a few tall outliers. The learner replays the same request: the bars change height each time. Cause chips pop up over the tall bars: "garbage collection pause", "packet loss and retransmit", "page fault", "context switch".

**Text.** The same request takes a different time on each try. Most are quick and a few are very slow, so response time is a spread, not a single value.

**Key idea.** Response time is a distribution, so measure it as one.

**Book example.** The book's random causes include a context switch to a background process, a dropped packet that TCP must resend, a pause for garbage collection, a page fault that needs a disk read, and mechanical vibration in the server rack.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.10: Median and percentiles beat the mean

**Scene.** The 100 bars sort themselves from fastest to slowest. A line drops at the middle: **median** (p50). Further lines drop at 95, 99 and 99.9. Dragging a slow bar (not the slowest) past the tallest moves p99 a lot and the mean by only a hundredth of the change; the takeaway is the book's point that the mean hides how many users waited that long.

**Text.** Sort the times. The **median** shows a typical wait, and the high **percentiles** show how slow the slow ones are. The mean cannot tell you how many users waited that long.

**Key idea.** Report the median and high **percentiles**, not the mean.

**Book example.** If p95 is 1.5 seconds, 95 of every 100 requests take under 1.5 seconds. The median describes a single request: a user who makes several requests is far more likely than 50% to meet a slower one at least once.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.11: Why the tail matters

**Scene.** A slider chooses the percentile to optimise: p50, p99, p999, p9999. At p999 a shopping basket icon appears with a heavy cart ("most valuable customers"). At p9999 a cost tile spikes and a benefit tile flattens. Beside it, a tile reads "+100 ms response time = −1% sales".

**Text.** Your slowest requests often belong to your most valuable users, whose accounts hold the most data. Shrinking the tail pays up to a point. Past it, each further gain costs more than it returns.

**Key idea.** **Tail latencies** shape the experience of the users who matter most.

**Book example.** Amazon describes internal targets at the 99.9th percentile, though that affects 1 request in 1,000, because the slowest requests often come from customers with the most purchases. It has seen a 100 ms slowdown cut sales by 1%, and others report a 1-second slowdown cutting a satisfaction measure by 16%. Amazon judged the 99.99th percentile too costly to optimise.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.12: Promises in numbers: SLOs and SLAs

**Scene.** A contract card with two lines: "median under 200 ms" and "p99 under 1 s", plus "up 99.9% of the time". A live response-time chart runs beneath. When p99 crosses 1 s, the status badge flips from "up" to "down" and a refund stamp appears.

**Text.** Percentile targets turn performance into a promise. The target is a **service level objective**. Written into a contract with refunds, it is a **service level agreement**.

**Key idea.** A percentile target defines when a service counts as working.

**Book example.** The book's example agreement asks for a median under 200 ms, a 99th percentile under 1 second, and the service up 99.9% of the time.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.13: Queues create the tail

**Scene.** A single-lane checkout. One slow request (a big red block) sits at the front of the queue. Behind it, five tiny fast requests wait. Their own processing bars are short, but their client-side stopwatches run long. A toggle switches the view from "server side" (all short) to "client side" (all long).

**Text.** A brief slow spell makes quick requests wait behind slow ones, so p99 rises while the median barely moves. The server's own timer calls those requests quick. Only the client sees the wait.

**Key idea.** **Head-of-line blocking**: a few slow requests hold up everything queued behind them.

**Book example.** A server works on only a handful of requests at once, bounded for instance by how many CPU cores it has. The book notes that at high percentiles, much of the response time is often time spent queueing.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.14: Testing without flattering the queue

**Scene.** Two load generators. A "wait for reply" client sends one request, waits, sends the next: the queue on the server stays empty and a rosy p99 tile shows. An "independent" client fires on a clock regardless of replies: the queue builds and p99 climbs. The learner flips between them.

**Text.** A test client that waits for each reply slows down when the server does, so the queue never builds. Send on a schedule, whatever the replies are doing.

**Key idea.** Real users don't wait for each other, so neither should your test.

**Book example.** The book's point is about generating load artificially for a test: the client must keep sending regardless of response time, or the measurements are skewed.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.15: Many calls make a slow one likely

**Scene.** One user request fans out to seven parallel backend calls, as in the book's Figure 1-5: six finish between 76 and 143 ms, one takes 487 ms, and the user's reply waits for it. A probability tile reads "1 in 100 calls slow → about 1 in 10 user requests slow". The learner raises the call count to 100 and the tile climbs to about 63%.

**Text.** A request that calls several backends in parallel waits for the slowest call. So a rare slow call becomes a common slow request as the number of calls grows. This is **tail latency amplification**.

**Key idea.** The more backend calls a request makes, the more of your users meet the tail.

**Book example.** To watch percentiles on a dashboard, keep a rolling window, say the last ten minutes recomputed every minute, and use approximations such as forward decay, t-digest or HdrHistogram if sorting is too costly. Never average percentiles across machines; add their histograms instead.

**Ref.** DDIA 1e, ch. 1, Describing Performance.

### Step 3.16: Scale up, scale out, elastic

**Scene.** Left, one machine grows taller (**scaling up**). Right, load spreads across several small machines (**scaling out**), with a label "shared-nothing". A third panel shows machine count rising and falling by itself as a traffic wave passes (**elastic**), versus a person adding boxes by hand (manual).

**Text.** When your database outgrows its machine, you can move to a more powerful one or spread the work across several. Scaling up is simpler; scaling out goes further. Most real systems mix the two.

**Key idea.** Scaling up is simpler, scaling out goes further, and most designs blend them.

**Book example.** Spreading load across machines is also called a **shared-nothing architecture**, and the usual advice was to keep a stateful database on one node until cost or availability forced otherwise. **Elastic** systems add machines by themselves as load rises, which helps when load is unpredictable; manually scaled ones are simpler and spring fewer surprises. An architecture built for one level of load rarely copes with ten times that.

**Ref.** DDIA 1e, ch. 1, Approaches for Coping with Load.

### Step 3.17: No magic scaling sauce

**Scene.** Two systems side by side with identical "100 MB per second" throughput tiles. System A: a swarm of tiny 1 kB requests, 100,000 per second. System B: a single huge 2 GB request, 3 per minute. Their architecture diagrams look completely different.

**Text.** The same data rate can need completely different designs. No architecture scales in general. Yours should rest on what is common and what is rare in your own load.

**Key idea.** Scale for the load you have, described by your own load parameters.

**Book example.** What dominates differs from system to system: reads, writes, the volume or complexity of the data, response-time targets, access patterns, and usually several at once. An early startup is usually better off iterating quickly on features than scaling for a hypothetical future load. Even so, scalable designs reuse common building blocks in well-known patterns.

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
