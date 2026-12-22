// The cycle of states. Each step is an arrival (a morph into the state) followed by a hold.
// Step boundaries are fixed points on the animation clock, so the sequence is deterministic
// and the last step (the UAV) flows into the first (the binary field) like any other:
// the loop has no reset, only one more morph.

export class AnimationTimeline {
  constructor(steps) {
    this.steps = steps;
    this.reset(0);
  }

  reset(t) {
    this.index = -1;
    this.next = t;
    this.start = t;
    this.cycle = 0;
    this.entered = 0;
  }

  // Makes step `index` the next to start, at time t.
  jump(index, t) {
    this.index = index - 1;
    this.next = t;
  }

  get step() {
    return this.steps[Math.max(0, this.index)];
  }

  // Calls onEnter(step, index, startTime, isReturn) for every boundary crossed up to t.
  tick(t, onEnter) {
    while (t >= this.next) {
      this.index = (this.index + 1) % this.steps.length;
      if (this.index === 0 && this.entered > 0) this.cycle++;
      const st = this.steps[this.index];
      this.start = this.next;
      onEnter(st, this.index, this.next, this.index === 0 && this.entered > 0);
      this.entered++;
      this.next += st.arrive.duration + st.hold;
    }
  }

  // Arriving or holding, and how far into the step (0..1).
  phase(t) {
    const st = this.step;
    const d = st.arrive.duration;
    return { arriving: t - this.start < d, progress: Math.min(1, (t - this.start) / (d + st.hold)) };
  }

  get cycleLength() {
    return this.steps.reduce((a, s) => a + s.arrive.duration + s.hold, 0);
  }
}
