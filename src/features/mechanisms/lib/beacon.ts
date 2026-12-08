import type { Actor, Outcome, Point, World } from '../../../shared/document';
import { withinReach } from '../../../shared/grid';

export function interactWithBeacon(
  world: World,
  actor: Actor,
  boundaryBox: Point,
): { world: World; outcome: Outcome } {
  const beacon = world.beacon;

  if ('box' in beacon) {
    if (!withinReach(actor.position, beacon.box)) {
      return { world, outcome: { kind: 'miss' } };
    }
    const placedBy = beacon.placedBy;
    const handoff = placedBy && placedBy !== actor.id
      ? [...world.handoffs, { from: placedBy, to: actor.id, tick: world.tick }]
      : world.handoffs;
    return {
      world: { ...world, beacon: { holder: actor.id }, handoffs: handoff },
      outcome: placedBy && placedBy !== actor.id
        ? { kind: 'take', from: placedBy }
        : { kind: 'box-pick' },
    };
  }

  if ('position' in beacon) {
    if (!withinReach(actor.position, beacon.position)) {
      return { world, outcome: { kind: 'miss' } };
    }
    return { world: { ...world, beacon: { holder: actor.id } }, outcome: { kind: 'pick' } };
  }

  if (beacon.holder === actor.id) {
    // A carrier adjacent to the boundary box deposits the beacon into the
    // shared box instead of dropping it on the ordinary floor.
    if (withinReach(actor.position, boundaryBox)) {
      return {
        world: { ...world, beacon: { box: boundaryBox, placedBy: actor.id } },
        outcome: { kind: 'box-place' },
      };
    }
    return { world: { ...world, beacon: { position: actor.position } }, outcome: { kind: 'drop' } };
  }

  const giver = world.actors.find(other => other.id === beacon.holder);
  if (!giver || giver.id > actor.id || !withinReach(actor.position, giver.position)) {
    return { world, outcome: { kind: 'miss' } };
  }
  return {
    world: {
      ...world,
      beacon: { holder: actor.id },
      handoffs: [...world.handoffs, { from: giver.id, to: actor.id, tick: world.tick }],
    },
    outcome: { kind: 'take', from: giver.id },
  };
}
