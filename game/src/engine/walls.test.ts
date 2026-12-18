import { describe, expect, it } from 'vitest';
import { WALLS } from '../rules';
import { checkWall, fortificationAt } from './logic';
import { findPath } from './movement';
import type { GameState } from './state';
import { act, put, rich, roadOut, runFor, unit } from './testkit';
import { wolfCanEnter } from './wolves';

/** A road out of capital 0 (path[0] = capital), daylight-safe: no wolves. */
const road = () => {
  const { world, s, path } = roadOut();
  s.wolves = [];
  return { world, s: rich(s), path };
};

describe('walls', () => {
  it('need Wood fortification, then cost 3 wood and go up at once', () => {
    const { world, s, path } = road();
    expect(checkWall(world, s, 0, path[1])).toMatchObject({ reason: 'Needs Wood Fortification' });
    s.players[0].techs.push('woodFortification');
    const wood = s.players[0].resources.wood;
    const t = act(world, s, 0, { type: 'buildWall', tile: path[1] });
    expect(t.walls[path[1]]).toMatchObject({ owner: 0, material: 'wood' });
    expect(t.players[0].resources.wood).toBe(wood - WALLS.wood.cost.wood!);
  });

  it('upgrade to stone with Masonry', () => {
    const { world, s, path } = road();
    s.players[0].techs.push('woodFortification');
    const t = act(world, s, 0, { type: 'buildWall', tile: path[1] });
    expect(() => act(world, t, 0, { type: 'upgradeWall', tile: path[1] })).toThrow();
    t.players[0].techs.push('masonry');
    expect(act(world, t, 0, { type: 'upgradeWall', tile: path[1] }).walls[path[1]].material).toBe('stone');
  });

  it("can't go far from your roads and buildings", () => {
    const { world, s } = road();
    s.players[0].techs.push('woodFortification');
    const lonely = world.tiles.find((t) => t.terrain === 'plains' && t.neighbors.every((n) => !s.structures[n]) && !s.structures[t.id])!.id;
    expect(checkWall(world, s, 0, lonely)).not.toBeNull();
  });

  it('give their owner its defense, on top of a settlement', () => {
    const { world, s, path } = road();
    s.walls[path[2]] = { owner: 0, material: 'wood', damage: 0 };
    s.walls[path[0]] = { owner: 0, material: 'stone', damage: 0 };
    expect(fortificationAt(s, path[2], 0).defense).toBe(WALLS.wood.defense);
    expect(fortificationAt(s, path[2], 1).defense).toBe(0);
    expect(fortificationAt(s, path[0], 0).defense).toBe(1 + WALLS.stone.defense);
    void world;
  });

  it('keep wolves out', () => {
    const { world, s, path } = road();
    s.walls[path[3]] = { owner: 1, material: 'wood', damage: 0 };
    expect(wolfCanEnter(world, s, path[3])).toBe(false);
  });

  it('are never routed through by the enemy, but your own units pass', () => {
    const { world, s, path } = road();
    s.walls[path[3]] = { owner: 1, material: 'wood', damage: 0 };
    expect(findPath(world, s, path[2], path[4], 0) ?? []).not.toContain(path[3]);
    expect(findPath(world, s, path[2], path[4], 1)).toEqual([path[3], path[4]]);
  });

  it('stop attackers beside them until broken down (one unit: 15 s), then let them in', () => {
    const { world, s, path } = road();
    s.walls[path[3]] = { owner: 1, material: 'wood', damage: 0 };
    const id = put(s, 0, 'warrior', path[1]);
    const t = act(world, s, 0, { type: 'move', unitIds: [id], to: path[3] });
    const waiting = runFor(world, t, 14);
    expect(unit(waiting, id)!.tile).toBe(path[2]);
    expect(waiting.walls[path[3]]).toBeDefined();
    const after = runFor(world, waiting, WALLS.wood.breakSeconds + 12);
    expect(after.walls[path[3]]).toBeUndefined();
    expect(unit(after, id)!.tile).toBe(path[3]);
    expect(after.bubbles.some((b) => b.tile === path[3] && b.text === 'Breached!')).toBe(true);
  });

  it('break faster with more attackers', () => {
    const { world, s, path } = road();
    s.walls[path[2]] = { owner: 1, material: 'wood', damage: 0 };
    const ids = [put(s, 0, 'warrior', path[1]), put(s, 0, 'warrior', path[1]), put(s, 0, 'warrior', path[1])];
    const t = act(world, s, 0, { type: 'move', unitIds: ids, to: path[2] });
    expect(runFor(world, t, WALLS.wood.breakSeconds / 3 + 1).walls[path[2]]).toBeUndefined();
  });

  it('make attackers beat the troops on them first, who fight with the wall bonus', () => {
    const { world, s, path } = road();
    s.walls[path[2]] = { owner: 1, material: 'stone', damage: 0 };
    put(s, 1, 'warrior', path[2]);
    const id = put(s, 0, 'warrior', path[1]);
    const t = act(world, s, 0, { type: 'move', unitIds: [id], to: path[2] });
    const after: GameState = runFor(world, t, 3);
    const battle = after.battles.at(-1)!;
    expect(battle.tile).toBe(path[2]);
    expect(battle.fortification).toBe(WALLS.stone.defense);
  });
});
