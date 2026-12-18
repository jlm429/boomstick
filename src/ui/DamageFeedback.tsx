import { useEffect, useRef, useState } from 'react';
import { isCriticalPlayerHealth } from '../game/playerHealth';
import { useAppStore } from '../game/store';

export function DamageFeedback({
  health,
  inLevel = false,
}: {
  health: number;
  inLevel?: boolean;
}) {
  const [loss, setLoss] = useState(0);
  const overlay = useRef<HTMLDivElement>(null);
  const critical = isCriticalPlayerHealth(health, 'alive');

  useEffect(() => {
    const root = overlay.current;
    if (!root) return;
    let noticeTimer: number | undefined;
    const timers = new Map<HTMLElement, number>();
    const pulse = (side: string, strength: number) => {
      if (strength <= 0) return;
      const layer = root.querySelector<HTMLElement>(`[data-hit="${side}"]`)!;
      if (
        !layer.style.opacity &&
        strength < 1 &&
        Number(getComputedStyle(layer).opacity) > strength
      ) {
        return;
      }
      window.clearTimeout(timers.get(layer));
      layer.style.opacity = String(Math.max(Number(layer.style.opacity), strength));
      timers.set(
        layer,
        window.setTimeout(() => {
          layer.removeAttribute('style');
          timers.delete(layer);
        }, 150),
      );
    };
    // Observe every hit, including several bites in a single React update.
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (state.damageRevision <= previous.damageRevision) return;
      if (state.stage === 'room' && state.health < previous.health) {
        setLoss(previous.health - state.health);
        window.clearTimeout(noticeTimer);
        noticeTimer = window.setTimeout(() => setLoss(0), 850);
      }
      pulse('dim', 1);
      const direction = state.damageDirection;
      if (!direction) return;
      pulse('front', direction.front);
      pulse('rear', -direction.front);
      pulse('right', direction.right);
      pulse('left', -direction.right);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(noticeTimer);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  return (
    <>
      <div
        ref={overlay}
        className={inLevel ? 'damage-feedback room-damage' : 'damage-feedback'}
        aria-hidden
      >
        <div
          className="health-border"
          hidden={health === 0}
          data-testid={critical ? 'critical-health-effect' : undefined}
          style={{ opacity: critical ? 1 : Math.max(0, 1 - health / 50) }}
        />
        <div data-hit="dim" />
        <div data-hit="front" />
        <div data-hit="rear" />
        <div data-hit="left" />
        <div data-hit="right" />
      </div>
      {inLevel && loss > 0 && (
        <span
          className="player-impact"
          role="status"
          aria-label={`You lost ${loss} health. ${health} remaining.`}
        >
          −{loss} Health
        </span>
      )}
    </>
  );
}
