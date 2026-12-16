// Distances are CSS pixels, independent of the canvas resolution.
export const AIM_JITTER_PX = 10;
const FULL_TRAVEL = 120;
const TURN_BAND = 20;
const EDGE_INSET = 12;

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function swipeGain(dx: number, elapsedMs: number) {
  if (elapsedMs <= 0) return 1;
  // Keep one-pixel corrections precise even with closely spaced samples.
  const speed = Math.abs(dx) / Math.max(4, elapsedMs);
  return 1 + 1.5 * smoothstep((speed - 0.45) / 0.7);
}

export class EdgeTurn {
  private origin: number;
  private offset = 0;

  constructor(
    startX: number,
    private readonly left: number,
    private readonly right: number,
  ) {
    this.origin = startX;
  }

  move(x: number, dx: number) {
    if (this.offset !== 0) {
      const next = this.offset + dx;
      // Spend the inward part of a drag braking, then re-center for fine aim.
      if (next * this.offset <= 0) {
        this.origin = x - next;
        this.offset = 0;
        dx = next;
      } else {
        if (dx * this.offset < 0) dx = 0;
        this.offset = next;
      }
    }
    if (this.offset === 0) {
      const previousX = x - dx;
      if ((previousX - this.origin) * dx < 0) this.origin = previousX;
      const travel = x - this.origin;
      const room = travel > 0 ? this.right - this.origin : this.origin - this.left;
      const start = Math.max(
        AIM_JITTER_PX,
        Math.min(FULL_TRAVEL, room - EDGE_INSET) - TURN_BAND,
      );
      this.offset = Math.sign(travel) * Math.max(0, Math.abs(travel) - start);
    }
    // Overtravel never increases the return stroke.
    this.offset = Math.max(-TURN_BAND, Math.min(TURN_BAND, this.offset));
    return { dx, turn: Math.sign(this.offset) * smoothstep(Math.abs(this.offset) / TURN_BAND) };
  }
}
