// Event queue: a binary min-heap on (time, insertion order). The insertion order breaks ties, so
// events at the same instant run first in, first out and every run is repeatable.
export type Action = () => void;

export class EventHeap {
  private t: number[] = [];
  private s: number[] = [];
  private f: Action[] = [];
  private seq = 0;

  get size() {
    return this.t.length;
  }

  push(time: number, fn: Action) {
    const { t, s, f } = this;
    let i = t.length;
    t.push(time);
    s.push(this.seq++);
    f.push(fn);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (t[p] < t[i] || (t[p] === t[i] && s[p] < s[i])) break;
      this.swap(i, p);
      i = p;
    }
  }

  // Removes the earliest event and returns its time; its action is left in `nextAction`.
  nextAction: Action | undefined;
  pop(): number {
    const { t, s, f } = this;
    const time = t[0];
    this.nextAction = f[0];
    const lt = t.pop()!;
    const ls = s.pop()!;
    const lf = f.pop()!;
    const n = t.length;
    if (n > 0) {
      t[0] = lt;
      s[0] = ls;
      f[0] = lf;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < n && (t[l] < t[m] || (t[l] === t[m] && s[l] < s[m]))) m = l;
        if (r < n && (t[r] < t[m] || (t[r] === t[m] && s[r] < s[m]))) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return time;
  }

  private swap(i: number, j: number) {
    const { t, s, f } = this;
    [t[i], t[j]] = [t[j], t[i]];
    [s[i], s[j]] = [s[j], s[i]];
    [f[i], f[j]] = [f[j], f[i]];
  }
}
