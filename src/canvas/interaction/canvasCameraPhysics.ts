import type { CanvasPoint, CanvasViewport } from '../../types';

export interface VelocitySample {
  time: number;
  x: number;
  y: number;
}

export interface MomentumPanOptions {
  viewport: CanvasViewport;
  applyViewportDom: (viewport: CanvasViewport, options?: { syncGrid?: boolean; syncRaster?: boolean }) => void;
  commitViewport: (viewport: CanvasViewport) => void;
  onGlideEnd?: () => void;
}

export class CanvasCameraPhysicsEngine {
  private samples: VelocitySample[] = [];
  private rafId: number | null = null;
  private currentViewport: CanvasViewport | null = null;
  private isGliding = false;

  public resetSamples(): void {
    this.samples = [];
  }

  public recordSample(screenPoint: CanvasPoint): void {
    const now = performance.now();
    this.samples.push({ time: now, x: screenPoint.x, y: screenPoint.y });
    if (this.samples.length > 8) {
      this.samples.shift();
    }
  }

  /**
   * Computes velocity in pixels per millisecond over recent samples.
   */
  public computeVelocity(): { vx: number; vy: number } {
    if (this.samples.length < 2) {
      return { vx: 0, vy: 0 };
    }
    const now = performance.now();
    // Use samples within last 120ms
    const recent = this.samples.filter((s) => now - s.time <= 120);
    if (recent.length < 2) {
      return { vx: 0, vy: 0 };
    }

    const first = recent[0];
    const last = recent[recent.length - 1];
    const dt = Math.max(1, last.time - first.time);

    return {
      vx: (last.x - first.x) / dt,
      vy: (last.y - first.y) / dt,
    };
  }

  public stopGlide(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.isGliding = false;
  }

  public isCurrentlyGliding(): boolean {
    return this.isGliding;
  }

  /**
   * Starts smooth momentum scrolling deceleration curve.
   */
  public startMomentumPan(
    initialVelocity: { vx: number; vy: number },
    options: MomentumPanOptions,
  ): void {
    this.stopGlide();

    const speed = Math.hypot(initialVelocity.vx, initialVelocity.vy);
    const minSpeedThreshold = 0.08; // px/ms
    if (speed < minSpeedThreshold) {
      options.commitViewport(options.viewport);
      options.onGlideEnd?.();
      return;
    }

    // Clamp maximum velocity to avoid dizzying jumps
    const maxSpeed = 3.5; // px/ms
    const scale = speed > maxSpeed ? maxSpeed / speed : 1;
    let vx = initialVelocity.vx * scale;
    let vy = initialVelocity.vy * scale;

    let activeViewport = { ...options.viewport };
    this.currentViewport = activeViewport;
    this.isGliding = true;

    let lastTime = performance.now();
    const friction = 0.94; // Deceleration factor per 16ms frame

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(now - lastTime, 48); // Cap dt
      lastTime = now;

      // Integrate position
      activeViewport = {
        ...activeViewport,
        x: Math.round(activeViewport.x + vx * dt),
        y: Math.round(activeViewport.y + vy * dt),
      };
      this.currentViewport = activeViewport;

      options.applyViewportDom(activeViewport, { syncGrid: false, syncRaster: true });

      // Apply exponential decay: v(t) = v0 * friction^(dt/16)
      const decayFactor = Math.pow(friction, dt / 16.67);
      vx *= decayFactor;
      vy *= decayFactor;

      const currentSpeed = Math.hypot(vx, vy);
      if (currentSpeed < 0.02) {
        this.stopGlide();
        options.commitViewport(activeViewport);
        options.applyViewportDom(activeViewport, { syncGrid: true, syncRaster: true });
        options.onGlideEnd?.();
        return;
      }

      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }
}

export const globalCameraPhysics = new CanvasCameraPhysicsEngine();
