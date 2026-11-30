import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDifficulty,
  createEntity,
  createInitialPlayer,
  createInitialRunStats,
  DEFAULT_SAVE_DATA,
  evaluateCollisions,
  generateWavePattern,
  isLiveryUnlocked,
  LANE_X,
  MAX_SHIELD_PIPS,
  mergeRunIntoSave,
  parseSaveData,
  stepEntities,
  stepPlayerPhysics,
} from './rules';

test('difficulty ramps smoothly across speed, interval, and enemy archetypes', () => {
  const start = computeDifficulty(0);
  const mid = computeDifficulty(500);
  const late = computeDifficulty(2400);

  assert.equal(start.allowPatrolDrone, false);
  assert.equal(start.allowRollerCharger, false);
  assert.ok(mid.baseSpeed > start.baseSpeed);
  assert.ok(mid.spawnInterval < start.spawnInterval);
  assert.equal(mid.allowPatrolDrone, true);
  assert.equal(mid.allowRollerCharger, true);
  assert.ok(late.baseSpeed > mid.baseSpeed);
  assert.ok(late.spawnInterval >= 0.54);
});

test('wave generator never blocks all three lanes with full monoliths', () => {
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let idCounter = 1;
  const nextId = () => idCounter++;

  for (let i = 0; i < 120; i++) {
    const wave = generateWavePattern(rng, i * 30, -90, nextId, 2);
    const blockingMonolithLanes = new Set(
      wave.filter((e) => e.kind === 'monolith' || e.kind === 'roller_charger').map((e) => e.lane)
    );
    assert.ok(
      blockingMonolithLanes.size < 3,
      `Wave ${i} illegally blocked all 3 lanes`
    );
  }
});

test('player physics supports lane clamping, jump buffering, variable jump, and slam', () => {
  const player = createInitialPlayer();
  assert.equal(player.lane, 1);

  // Move left twice -> clamps at 0
  stepPlayerPhysics(player, { laneDelta: -1, jumpPressed: false, jumpHeld: false, slamPressed: false, boostPressed: false }, 0.016);
  assert.equal(player.lane, 0);
  stepPlayerPhysics(player, { laneDelta: -1, jumpPressed: false, jumpHeld: false, slamPressed: false, boostPressed: false }, 0.016);
  assert.equal(player.lane, 0);

  // Jump takes off
  const jumpRes = stepPlayerPhysics(
    player,
    { laneDelta: 0, jumpPressed: true, jumpHeld: true, slamPressed: false, boostPressed: false },
    0.016
  );
  assert.equal(jumpRes.jumped, true);
  assert.equal(player.grounded, false);
  assert.ok(player.vy > 10);

  // Ascend into mid-air (~1.5m+) before testing slam dive
  for (let i = 0; i < 10; i++) {
    stepPlayerPhysics(
      player,
      { laneDelta: 0, jumpPressed: false, jumpHeld: true, slamPressed: false, boostPressed: false },
      0.016
    );
  }
  assert.ok(player.y > 1.2);

  // Slam dives downward rapidly
  const slamRes = stepPlayerPhysics(
    player,
    { laneDelta: 0, jumpPressed: false, jumpHeld: false, slamPressed: true, boostPressed: false },
    0.016
  );
  assert.equal(slamRes.slammed, true);
  assert.ok(player.vy <= -20);
});

test('collision evaluation handles shards, overdrive smashes, near-misses, damage, and defeat', () => {
  const player = createInitialPlayer();
  const stats = createInitialRunStats();

  // Shard pickup
  const shard = createEntity(1, 'shard', 1, 0);
  const shardEv = evaluateCollisions(player, [shard], stats);
  assert.equal(shardEv.shardsCollected, 1);
  assert.equal(stats.shards, 1);
  assert.equal(stats.combo, 2);
  assert.ok(shardEv.bonusPoints > 0);

  // Overdrive smash destroys monolith without taking damage
  player.overdriveActive = true;
  const mono = createEntity(2, 'monolith', 1, 0);
  const smashEv = evaluateCollisions(player, [mono], stats);
  assert.equal(smashEv.smashes, 1);
  assert.equal(smashEv.damageTaken, 0);
  assert.equal(mono.smashed, true);
  assert.equal(player.hp, MAX_SHIELD_PIPS);

  // Without overdrive, monolith deals 1 hull damage and grants brief invulnerability
  player.overdriveActive = false;
  const mono2 = createEntity(3, 'monolith', 1, 0);
  const dmgEv = evaluateCollisions(player, [mono2], stats);
  assert.equal(dmgEv.damageTaken, 1);
  assert.equal(player.hp, MAX_SHIELD_PIPS - 1);
  assert.equal(stats.combo, 1);

  // Repair orb restores 1 hull pip
  const orb = createEntity(4, 'repair_orb', 1, 0);
  const repEv = evaluateCollisions(player, [orb], stats);
  assert.equal(repEv.repairsCollected, 1);
  assert.equal(player.hp, MAX_SHIELD_PIPS);

  // Reaching 0 HP is cleanly possible (no hidden floor)
  for (let i = 0; i < MAX_SHIELD_PIPS; i++) {
    player.invulnTimer = 0;
    const h = createEntity(10 + i, 'monolith', 1, 0);
    evaluateCollisions(player, [h], stats);
  }
  assert.equal(player.hp, 0);

  // Near miss beside a monolith just past player
  const nearMono = createEntity(99, 'monolith', 0, 1.5);
  player.x = LANE_X[1] - 0.9; // Close lateral shave without hitting
  nearMono.x = LANE_X[0];
  const nmEv = evaluateCollisions(player, [nearMono], stats);
  assert.equal(nmEv.nearMisses, 1);
  assert.equal(nearMono.nearMissed, true);
});

test('patrol drone telegraphs then strafes toward its target lane', () => {
  const drone = createEntity(1, 'patrol_drone', 0, -40);
  drone.targetLane = 1;
  const step1 = stepEntities([drone], 25, 0.05);
  assert.equal(step1.droneTelegraphs, 1);
  assert.equal(drone.telegraphTriggered, true);
  assert.equal(drone.hasStrafed, false);

  // Advance past telegraph duration (0.55s)
  for (let i = 0; i < 20; i++) {
    stepEntities([drone], 25, 0.05);
  }
  assert.equal(drone.hasStrafed, true);
  assert.ok(drone.x > LANE_X[0] + 1.0, 'Drone should strafe toward lane 1');
});

test('save data merges runs, parses safely, and validates livery unlocks', () => {
  assert.equal(isLiveryUnlocked('ivory', 0), true);
  assert.equal(isLiveryUnlocked('cobalt', 50), false);
  assert.equal(isLiveryUnlocked('cobalt', 80), true);

  const merged = mergeRunIntoSave(DEFAULT_SAVE_DATA, {
    score: 5420,
    distance: 410,
    shards: 95,
    combo: 4,
    maxCombo: 6,
    smashes: 3,
    nearMisses: 4,
    revivedThisRun: false,
  });

  assert.equal(merged.bestScore, 5420);
  assert.equal(merged.totalShards, 95);
  assert.equal(merged.runsPlayed, 1);

  const parsed = parseSaveData(JSON.stringify({ ...merged, selectedLivery: 'cobalt' }));
  assert.equal(parsed.selectedLivery, 'cobalt');
  assert.equal(parsed.bestScore, 5420);

  // Corrupted save falls back safely
  const corrupted = parseSaveData('{not-valid-json');
  assert.deepEqual(corrupted, DEFAULT_SAVE_DATA);
});
