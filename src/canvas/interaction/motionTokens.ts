/**
 * Spring physics configuration and numerical integrator for 60fps canvas micro-interactions.
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
  precision?: number;
}

export interface SpringState {
  current: number;
  target: number;
  velocity: number;
}

export const SPRING_CONFIGS = {
  /** Snappy follow for active pointer dragging with subtle organic weight */
  snappyFollow: {
    stiffness: 420,
    damping: 32,
    mass: 1,
    precision: 0.1,
  },
  /** Bouncy settle on drop: gentle overshoot, bounce, and settle */
  dropSettle: {
    stiffness: 280,
    damping: 19,
    mass: 1,
    precision: 0.25,
  },
  /** Camera viewport momentum glide */
  cameraGlide: {
    stiffness: 180,
    damping: 24,
    mass: 1,
    precision: 0.5,
  },
  /** Quick port magnetic snap */
  magneticSnap: {
    stiffness: 500,
    damping: 35,
    mass: 0.8,
    precision: 0.1,
  },
} as const satisfies Record<string, SpringConfig>;

/**
 * Solves a single step of a 1D damped spring using semi-implicit Euler integration.
 * @param state Current position, target position, and current velocity
 * @param config Stiffness, damping, and mass
 * @param dt Delta time in seconds (capped to prevent instability if a frame drops)
 */
export function stepSpring(
  state: SpringState,
  config: SpringConfig,
  dt: number,
): { current: number; velocity: number; settled: boolean } {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.034); // clamp between 1ms and 34ms (approx 30fps lower bound)
  const displacement = state.current - state.target;
  const springForce = -config.stiffness * displacement;
  const dampingForce = -config.damping * state.velocity;
  const acceleration = (springForce + dampingForce) / config.mass;

  const nextVelocity = state.velocity + acceleration * safeDt;
  const nextCurrent = state.current + nextVelocity * safeDt;

  const precision = config.precision ?? 0.1;
  const isPositionClose = Math.abs(nextCurrent - state.target) < precision;
  const isVelocityZero = Math.abs(nextVelocity) < precision * 2;

  if (isPositionClose && isVelocityZero) {
    return {
      current: state.target,
      velocity: 0,
      settled: true,
    };
  }

  return {
    current: nextCurrent,
    velocity: nextVelocity,
    settled: false,
  };
}

export interface SpringState2D {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
}

export function stepSpring2D(
  state: SpringState2D,
  config: SpringConfig,
  dt: number,
): { x: number; y: number; vx: number; vy: number; settled: boolean } {
  const stepX = stepSpring({ current: state.x, target: state.targetX, velocity: state.vx }, config, dt);
  const stepY = stepSpring({ current: state.y, target: state.targetY, velocity: state.vy }, config, dt);

  return {
    x: stepX.current,
    y: stepY.current,
    vx: stepX.velocity,
    vy: stepY.velocity,
    settled: stepX.settled && stepY.settled,
  };
}
