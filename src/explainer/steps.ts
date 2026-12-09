// The steps of the chapter 1 explainer. Each one picks a section of the prose, a diagram view and the
// key idea for the side panel. Wording is ours; page numbers are in the prose and the term cards.
export type View = "load" | "fanout" | "hybrid" | "sorted" | "histogram" | "slow" | "amplification" | "growth";
export type Step = { id: View; section: number; title: string; text: string; keyIdea: string };

export const STEPS: Step[] = [
  { id: "load", section: 0, title: "Choose the load parameters", text: "Say what the system carries before asking whether it can grow. Move the sliders and watch which part reaches 100% first.", keyIdea: "The right load parameter depends on where your bottleneck is." },
  { id: "fanout", section: 0, title: "Count the fan-out", text: "One post reaches every follower. Do that work when the post is written, or when each timeline is read.", keyIdea: "Reads outnumber posts, so doing more work at write time pays off." },
  { id: "hybrid", section: 0, title: "Treat very large accounts differently", text: "Slide the celebrity audience up. Fan-out on write now carries a huge burst of writes for each of their posts.", keyIdea: "Followers per account is a load parameter. Merge the largest accounts at read time." },
  { id: "sorted", section: 1, title: "Sort the response times", text: "The same request gives a different time on every try. Sort one hundred of them and the shape appears.", keyIdea: "Response time is a distribution, not a single number." },
  { id: "histogram", section: 1, title: "Read p50, p95 and p99", text: "A finished simulator run fills the histogram. The markers show where half, 95% and 99% of requests finish.", keyIdea: "The median is the typical wait; the high percentiles tell you how bad the slow ones are." },
  { id: "slow", section: 1, title: "One slow call drags the tail", text: "Switch on a short slowdown of the backend. A few requests suffer, the mean moves a little and p99 moves a lot.", keyIdea: "Tail latency is where queueing and head-of-line blocking do the most damage." },
  { id: "amplification", section: 2, title: "Many calls make the tail likely", text: "A request that needs several backend calls waits for the slowest of them. Raise the number of calls.", keyIdea: "Budget for the slowest call, not the average one." },
  { id: "growth", section: 3, title: "Scale up or scale out", text: "The database is over 100% busy. Try a faster machine, then a second one.", keyIdea: "An architecture that suits one load seldom suits ten times that." },
];
