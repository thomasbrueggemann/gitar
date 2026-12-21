// Streaming low-pass + decimate-by-N (Blackman-windowed sinc FIR).

export class Decimator {
  readonly factor: number;
  private taps: Float32Array;
  private carry: Float32Array;

  constructor(factor: number) {
    this.factor = factor;
    const L = 16 * factor + 1;
    this.taps = new Float32Array(L);
    const fc = factor > 1 ? 0.45 / factor : 0.5; // cycles per input sample
    const m = (L - 1) / 2;
    let sum = 0;
    for (let i = 0; i < L; i++) {
      const x = i - m;
      const s = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
      const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (L - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (L - 1));
      this.taps[i] = s * w;
      sum += s * w;
    }
    for (let i = 0; i < L; i++) this.taps[i] /= sum;
    this.carry = new Float32Array(0);
  }

  reset(): void {
    this.carry = new Float32Array(0);
  }

  process(input: Float32Array, emit: (y: number) => void): void {
    const taps = this.taps;
    const L = taps.length;
    const f = this.factor;
    if (f === 1) {
      for (let i = 0; i < input.length; i++) emit(input[i]);
      return;
    }
    const buf = new Float32Array(this.carry.length + input.length);
    buf.set(this.carry, 0);
    buf.set(input, this.carry.length);
    let pos = 0;
    const len = buf.length;
    while (pos + L <= len) {
      let acc = 0;
      for (let k = 0; k < L; k++) acc += taps[k] * buf[pos + k];
      emit(acc);
      pos += f;
    }
    this.carry = buf.slice(Math.min(pos, len));
  }
}
