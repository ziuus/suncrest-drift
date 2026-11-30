/**
 * Pure simulation rules, physics math, procedural wave generation, collision resolution,
 * and persistent save-state logic for Suncrest Drift.
 * Zero DOM or Three.js dependencies so unit tests run instantaneously via node:test.
 */

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type LiveryId = 'ivory' | 'cobalt' | 'obsidian';

export interface LiverySpec {
  id: LiveryId;
  name: string;
  unlockShards: number;
  hullColor: number;
  trimColor: number;
  accentColor: number;
  swatchHex: string;
  trimHex: string;
}

export const LIVERIES: readonly LiverySpec[] = [
  {
    id: 'ivory',
    name: 'Suncrest Ivory',
    unlockShards: 0,
    hullColor: 0xf4ede1,
    trimColor: 0xd96b38,
    accentColor: 0xd9a14a,
    swatchHex: '#F4EDE1',
    trimHex: '#D96B38',
  },
  {
    id: 'cobalt',
    name: 'Aegean Cobalt',
    unlockShards: 80,
    hullColor: 0x1c5d8a,
    trimColor: 0xf2b94b,
    accentColor: 0x5be2e2,
    swatchHex: '#1C5D8A',
    trimHex: '#F2B94B',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Gold',
    unlockShards: 220,
    hullColor: 0x22262e,
    trimColor: 0xe6a83a,
    accentColor: 0xff6e3b,
    swatchHex: '#22262E',
    trimHex: '#E6A83A',
  },
] as const;

export const LANE_WIDTH = 3.6;
export const LANE_X: readonly [number, number, number] = [-LANE_WIDTH, 0, LANE_WIDTH];
export const TRACK_WIDTH = 13.6;
export const MAX_SHIELD_PIPS = 3;

export const GRAVITY = 38;
export const JUMP_VELOCITY = 14.8;
export const RAMP_LAUNCH_VELOCITY = 21.5;
export const SLAM_VELOCITY = -28;
export const COYOTE_TIME = 0.11;
export const JUMP_BUFFER_TIME = 0.13;
export const SLAM_DUCK_DURATION = 0.52;

export const OVERDRIVE_MIN_CHARGE = 40;
export const OVERDRIVE_DRAIN_PER_SEC = 21;

export type EntityKind =
  | 'low_barrier'
  | 'high_arch'
  | 'monolith'
  | 'patrol_drone'
  | 'roller_charger'
  | 'launch_ramp'
  | 'boost_gate'
  | 'shard'
  | 'repair_orb';

export interface WorldEntity {
  id: number;
  kind: EntityKind;
  lane: number; // 0, 1, 2
  targetLane: number; // Used by patrol_drone
  x: number;
  y: number;
  z: number; // Spawns at negative Z (ahead), moves toward +Z (past player at z=0)
  halfW: number;
  halfH: number;
  halfD: number;
  speedBonus: number; // Extra oncoming speed (roller_charger)
  telegraphTimer: number; // Countdown before drone shifts
  telegraphTriggered: boolean;
  hasStrafed: boolean;
  collected: boolean;
  hit: boolean;
  nearMissed: boolean;
  smashed: boolean;
  smashTimer: number;
  smashVx: number;
  smashVy: number;
  smashVz: number;
}

export interface PlayerState {
  lane: number;
  x: number;
  y: number;
  vy: number;
  roll: number;
  pitch: number;
  scaleX: number;
  scaleY: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  duckTimer: number;
  hp: number;
  invulnTimer: number;
  boostCharge: number; // 0..100
  overdriveActive: boolean;
}

export interface RunStats {
  score: number;
  distance: number;
  shards: number;
  combo: number;
  maxCombo: number;
  smashes: number;
  nearMisses: number;
  revivedThisRun: boolean;
}

export interface SaveData {
  bestScore: number;
  bestDistance: number;
  totalShards: number;
  runsPlayed: number;
  selectedLivery: LiveryId;
}

export interface DifficultyProfile {
  baseSpeed: number;
  spawnInterval: number;
  allowHighArch: boolean;
  allowPatrolDrone: boolean;
  allowRollerCharger: boolean;
  doubleHazardChance: number;
}

export interface PhysicsInput {
  laneDelta: number; // -1, 0, +1 edge-triggered
  jumpPressed: boolean; // edge-triggered
  jumpHeld: boolean;
  slamPressed: boolean; // edge-triggered
  boostPressed: boolean; // edge-triggered
}

export interface CollisionEvents {
  shardsCollected: number;
  repairsCollected: number;
  boostGatesPassed: number;
  rampsLaunched: number;
  smashes: number;
  nearMisses: number;
  damageTaken: number;
  bonusPoints: number;
  calloutText: string | null;
  calloutTone: 'gold' | 'teal' | 'coral' | null;
}

export const DEFAULT_SAVE_DATA: SaveData = {
  bestScore: 0,
  bestDistance: 0,
  totalShards: 0,
  runsPlayed: 0,
  selectedLivery: 'ivory',
};

export function createInitialPlayer(): PlayerState {
  return {
    lane: 1,
    x: 0,
    y: 0,
    vy: 0,
    roll: 0,
    pitch: 0,
    scaleX: 1,
    scaleY: 1,
    grounded: true,
    coyoteTimer: COYOTE_TIME,
    jumpBufferTimer: 0,
    duckTimer: 0,
    hp: MAX_SHIELD_PIPS,
    invulnTimer: 0,
    boostCharge: 25,
    overdriveActive: false,
  };
}

export function createInitialRunStats(): RunStats {
  return {
    score: 0,
    distance: 0,
    shards: 0,
    combo: 1,
    maxCombo: 1,
    smashes: 0,
    nearMisses: 0,
    revivedThisRun: false,
  };
}

export function computeDifficulty(distanceMeters: number): DifficultyProfile {
  const d = Math.max(0, distanceMeters);
  const progress = Math.min(1, d / 2400);
  // Smooth ease-out ramp: opening 15 seconds (~380m) stays very readable & approachable
  const baseSpeed = 27 + progress * 29;
  const spawnInterval = 1.24 - progress * 0.66;
  return {
    baseSpeed,
    spawnInterval: Math.max(0.54, spawnInterval),
    allowHighArch: d >= 110,
    allowPatrolDrone: d >= 240,
    allowRollerCharger: d >= 380,
    doubleHazardChance: d < 160 ? 0 : Math.min(0.55, (d - 160) / 1400),
  };
}

export function clampLane(lane: number): number {
  return Math.max(0, Math.min(2, lane));
}

export function stepPlayerPhysics(
  player: PlayerState,
  input: PhysicsInput,
  dt: number
): { jumped: boolean; slammed: boolean; landed: boolean; laneChanged: boolean; overdriveStarted: boolean } {
  let jumped = false;
  let slammed = false;
  let landed = false;
  let laneChanged = false;
  let overdriveStarted = false;

  // Lane shift
  if (input.laneDelta !== 0) {
    const nextLane = clampLane(player.lane + input.laneDelta);
    if (nextLane !== player.lane) {
      player.lane = nextLane;
      laneChanged = true;
    }
  }

  // Overdrive activation & drain
  if (input.boostPressed && !player.overdriveActive && player.boostCharge >= OVERDRIVE_MIN_CHARGE) {
    player.overdriveActive = true;
    overdriveStarted = true;
  }

  if (player.overdriveActive) {
    player.boostCharge = Math.max(0, player.boostCharge - OVERDRIVE_DRAIN_PER_SEC * dt);
    if (player.boostCharge <= 0) {
      player.overdriveActive = false;
    }
  }

  // Invulnerability & duck timers
  if (player.invulnTimer > 0) {
    player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  }
  if (player.duckTimer > 0) {
    player.duckTimer = Math.max(0, player.duckTimer - dt);
  }

  // Jump buffering & coyote time
  if (input.jumpPressed) {
    player.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else if (player.jumpBufferTimer > 0) {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  }

  if (player.grounded) {
    player.coyoteTimer = COYOTE_TIME;
  } else if (player.coyoteTimer > 0) {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  // Execute buffered jump
  if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
    player.vy = JUMP_VELOCITY;
    player.grounded = false;
    player.coyoteTimer = 0;
    player.jumpBufferTimer = 0;
    player.duckTimer = 0;
    player.scaleX = 0.84;
    player.scaleY = 1.18;
    jumped = true;
  }

  // Variable jump height cut when releasing Jump while rising
  if (!input.jumpHeld && player.vy > 4.5 && player.y > 0.2) {
    player.vy *= Math.pow(0.46, dt * 12);
  }

  // Slam / duck action
  if (input.slamPressed) {
    player.duckTimer = SLAM_DUCK_DURATION;
    if (!player.grounded) {
      player.vy = Math.min(player.vy, SLAM_VELOCITY);
      player.scaleX = 0.82;
      player.scaleY = 1.2;
      slammed = true;
    } else {
      player.scaleX = 1.18;
      player.scaleY = 0.72;
      slammed = true;
    }
  }

  // Vertical integration
  if (!player.grounded || player.vy > 0) {
    player.y += player.vy * dt;
    player.vy -= GRAVITY * dt;
    if (player.y <= 0) {
      player.y = 0;
      player.vy = 0;
      player.grounded = true;
      player.scaleX = 1.22;
      player.scaleY = 0.78;
      landed = true;
    }
  }

  // Horizontal spring damping & banking roll
  const targetX = LANE_X[player.lane];
  const prevX = player.x;
  const dampFactor = 1 - Math.exp(-15 * dt);
  player.x += (targetX - player.x) * dampFactor;
  const vx = dt > 0.0001 ? (player.x - prevX) / dt : 0;

  const targetRoll = Math.max(-0.55, Math.min(0.55, -vx * 0.032));
  player.roll += (targetRoll - player.roll) * (1 - Math.exp(-14 * dt));

  const targetPitch = player.grounded
    ? player.duckTimer > 0
      ? -0.14
      : 0
    : Math.max(-0.35, Math.min(0.38, player.vy * 0.02));
  player.pitch += (targetPitch - player.pitch) * (1 - Math.exp(-12 * dt));

  // Squash-and-stretch recovery
  const targetScaleY = player.grounded && player.duckTimer > 0 ? 0.68 : 1;
  const targetScaleX = player.grounded && player.duckTimer > 0 ? 1.16 : 1;
  const scaleDamp = 1 - Math.exp(-14 * dt);
  player.scaleX += (targetScaleX - player.scaleX) * scaleDamp;
  player.scaleY += (targetScaleY - player.scaleY) * scaleDamp;

  return { jumped, slammed, landed, laneChanged, overdriveStarted };
}

export function createEntity(
  id: number,
  kind: EntityKind,
  lane: number,
  z: number,
  yOffset = 0
): WorldEntity {
  const safeLane = clampLane(lane);
  const x = LANE_X[safeLane];

  switch (kind) {
    case 'low_barrier':
      return {
        id,
        kind,
        lane: safeLane,
        targetLane: safeLane,
        x,
        y: 0.75 + yOffset,
        z,
        halfW: 1.38,
        halfH: 0.75,
        halfD: 0.65,
        speedBonus: 0,
        telegraphTimer: 0,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
    case 'high_arch':
      return {
        id,
        kind,
        lane: safeLane,
        targetLane: safeLane,
        x,
        y: 2.35 + yOffset,
        z,
        halfW: 1.5,
        halfH: 0.95,
        halfD: 0.75,
        speedBonus: 0,
        telegraphTimer: 0,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
    case 'monolith':
      return {
        id,
        kind,
        lane: safeLane,
        targetLane: safeLane,
        x,
        y: 2.1 + yOffset,
        z,
        halfW: 1.15,
        halfH: 2.1,
        halfD: 0.95,
        speedBonus: 0,
        telegraphTimer: 0,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
    case 'patrol_drone': {
      const targetLane = safeLane === 1 ? (id % 2 === 0 ? 0 : 2) : 1;
      return {
        id,
        kind,
        lane: safeLane,
        targetLane,
        x,
        y: 1.35 + yOffset,
        z,
        halfW: 1.05,
        halfH: 0.85,
        halfD: 0.95,
        speedBonus: 4,
        telegraphTimer: 0.55,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
    }
    case 'roller_charger':
      return {
        id,
        kind,
        lane: safeLane,
        targetLane: safeLane,
        x,
        y: 1.05 + yOffset,
        z,
        halfW: 1.25,
        halfH: 1.05,
        halfD: 1.05,
        speedBonus: 14,
        telegraphTimer: 0,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
    case 'launch_ramp':
      return {
        id,
        kind,
        lane: safeLane,
        targetLane: safeLane,
        x,
        y: 0.45 + yOffset,
        z,
        halfW: 1.35,
        halfH: 0.55,
        halfD: 2.1,
        speedBonus: 0,
        telegraphTimer: 0,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
    case 'boost_gate':
      return {
        id,
        kind,
        lane: safeLane,
        targetLane: safeLane,
        x,
        y: 1.8 + yOffset,
        z,
        halfW: 1.4,
        halfH: 2.2,
        halfD: 0.65,
        speedBonus: 0,
        telegraphTimer: 0,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
    case 'repair_orb':
      return {
        id,
        kind,
        lane: safeLane,
        targetLane: safeLane,
        x,
        y: 1.15 + yOffset,
        z,
        halfW: 0.85,
        halfH: 0.85,
        halfD: 0.85,
        speedBonus: 0,
        telegraphTimer: 0,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
    case 'shard':
    default:
      return {
        id,
        kind: 'shard',
        lane: safeLane,
        targetLane: safeLane,
        x,
        y: 1.1 + yOffset,
        z,
        halfW: 0.85,
        halfH: 0.85,
        halfD: 0.85,
        speedBonus: 0,
        telegraphTimer: 0,
        telegraphTriggered: false,
        hasStrafed: false,
        collected: false,
        hit: false,
        nearMissed: false,
        smashed: false,
        smashTimer: 0,
        smashVx: 0,
        smashVy: 0,
        smashVz: 0,
      };
  }
}

/**
 * Generates a fair, guaranteed-solvable wave of obstacles, ramps, boost gates, and Sun Shards.
 * Invariant: At least one lane is always passable (open, jumpable ramp/low_barrier, or duckable high_arch).
 */
export function generateWavePattern(
  rng: () => number,
  distanceMeters: number,
  zStart: number,
  nextId: () => number,
  playerHp: number
): WorldEntity[] {
  const diff = computeDifficulty(distanceMeters);
  const entities: WorldEntity[] = [];

  // Choose an always-safe lane first
  const safeLane = Math.floor(rng() * 3);
  const otherLanes = [0, 1, 2].filter((l) => l !== safeLane);

  const roll = rng();

  // Pattern 1: Launch Ramp + Sky Shard Arc (high engagement stunt moment!)
  if (roll < 0.16 && distanceMeters > 60) {
    entities.push(createEntity(nextId(), 'launch_ramp', safeLane, zStart));
    // Place a graceful parabolic arc of 5 Sun Shards above the ramp
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const arcY = 2.0 + Math.sin(t * Math.PI) * 3.8;
      entities.push(createEntity(nextId(), 'shard', safeLane, zStart - 6 - i * 4.2, arcY - 1.1));
    }
    // Optional monolith on one adjacent lane to create exhilarating contrast
    entities.push(createEntity(nextId(), 'monolith', otherLanes[0], zStart - 10));
    return entities;
  }

  // Pattern 2: Solar Boost Gate + flanking hazards
  if (roll < 0.28) {
    entities.push(createEntity(nextId(), 'boost_gate', safeLane, zStart));
    entities.push(createEntity(nextId(), 'shard', safeLane, zStart - 5));
    entities.push(createEntity(nextId(), 'shard', safeLane, zStart - 9));
    entities.push(createEntity(nextId(), 'monolith', otherLanes[0], zStart));
    if (rng() < diff.doubleHazardChance) {
      entities.push(createEntity(nextId(), 'low_barrier', otherLanes[1], zStart));
    }
    return entities;
  }

  // Pattern 3: Patrol Drone (strafing enemy archetype with clear telegraph)
  if (diff.allowPatrolDrone && roll < 0.44) {
    const droneLane = otherLanes[0];
    const drone = createEntity(nextId(), 'patrol_drone', droneLane, zStart);
    // Ensure drone strafes into an adjacent lane that leaves at least one lane free
    drone.targetLane = droneLane === 1 ? otherLanes[1] : 1;
    entities.push(drone);
    // Rewarding shard trail in the remaining lane
    const shardLane = [0, 1, 2].find((l) => l !== drone.lane && l !== drone.targetLane) ?? safeLane;
    for (let i = 0; i < 3; i++) {
      entities.push(createEntity(nextId(), 'shard', shardLane, zStart - i * 4.0));
    }
    return entities;
  }

  // Pattern 4: Charging Kinetic Roller (fast oncoming lane hazard)
  if (diff.allowRollerCharger && roll < 0.60) {
    entities.push(createEntity(nextId(), 'roller_charger', otherLanes[0], zStart - 16));
    if (rng() < diff.doubleHazardChance) {
      entities.push(createEntity(nextId(), 'low_barrier', otherLanes[1], zStart));
    }
    for (let i = 0; i < 3; i++) {
      entities.push(createEntity(nextId(), 'shard', safeLane, zStart - i * 4.0));
    }
    return entities;
  }

  // Pattern 5: High Aqueduct Arch (duck/slam under) + Low Barrier mix
  if (diff.allowHighArch && roll < 0.76) {
    entities.push(createEntity(nextId(), 'high_arch', safeLane, zStart));
    entities.push(createEntity(nextId(), 'shard', safeLane, zStart - 4.5, -0.35));
    entities.push(createEntity(nextId(), 'monolith', otherLanes[0], zStart));
    if (rng() < diff.doubleHazardChance) {
      entities.push(createEntity(nextId(), 'low_barrier', otherLanes[1], zStart));
    }
    return entities;
  }

  // Pattern 6: Classic rhythmic lane weave (Monoliths / Low Barriers + Shards)
  const primaryHazard: EntityKind = rng() < 0.55 ? 'low_barrier' : 'monolith';
  entities.push(createEntity(nextId(), primaryHazard, otherLanes[0], zStart));

  if (rng() < diff.doubleHazardChance) {
    const secondaryHazard: EntityKind = rng() < 0.5 ? 'monolith' : 'low_barrier';
    entities.push(createEntity(nextId(), secondaryHazard, otherLanes[1], zStart));
  }

  // Guiding line of 3 Sun Shards in the safe lane (or jump arc over a low barrier!)
  if (primaryHazard === 'low_barrier' && rng() < 0.4) {
    entities.push(createEntity(nextId(), 'shard', otherLanes[0], zStart + 4, 0.3));
    entities.push(createEntity(nextId(), 'shard', otherLanes[0], zStart, 2.2));
    entities.push(createEntity(nextId(), 'shard', otherLanes[0], zStart - 4, 0.3));
  } else {
    for (let i = 0; i < 3; i++) {
      entities.push(createEntity(nextId(), 'shard', safeLane, zStart - i * 4.0));
    }
  }

  // Occasional Repair Orb if player is damaged
  if (playerHp < MAX_SHIELD_PIPS && rng() < 0.14) {
    entities.push(createEntity(nextId(), 'repair_orb', safeLane, zStart - 13));
  }

  return entities;
}

export function stepEntities(
  entities: WorldEntity[],
  worldSpeed: number,
  dt: number
): { droneTelegraphs: number } {
  let droneTelegraphs = 0;

  for (const e of entities) {
    if (e.smashed) {
      e.smashTimer += dt;
      e.x += e.smashVx * dt;
      e.y += e.smashVy * dt;
      e.z += e.smashVz * dt;
      e.smashVy -= GRAVITY * 0.8 * dt;
      continue;
    }

    // Move toward player (+Z)
    e.z += (worldSpeed + e.speedBonus) * dt;

    // Patrol drone telegraph + strafe behavior
    if (e.kind === 'patrol_drone' && !e.hit) {
      if (!e.telegraphTriggered && e.z > -46) {
        e.telegraphTriggered = true;
        droneTelegraphs++;
      }
      if (e.telegraphTriggered && !e.hasStrafed) {
        e.telegraphTimer -= dt;
        if (e.telegraphTimer <= 0) {
          e.hasStrafed = true;
        }
      }
      if (e.hasStrafed) {
        const destX = LANE_X[e.targetLane];
        e.x += (destX - e.x) * (1 - Math.exp(-9 * dt));
      }
    }
  }

  return { droneTelegraphs };
}

export function evaluateCollisions(
  player: PlayerState,
  entities: WorldEntity[],
  stats: RunStats
): CollisionEvents {
  const result: CollisionEvents = {
    shardsCollected: 0,
    repairsCollected: 0,
    boostGatesPassed: 0,
    rampsLaunched: 0,
    smashes: 0,
    nearMisses: 0,
    damageTaken: 0,
    bonusPoints: 0,
    calloutText: null,
    calloutTone: null,
  };

  const playerHalfW = 0.72;
  const playerHalfD = 1.25;
  const isDucking = player.duckTimer > 0 && player.grounded;
  const playerBottom = player.y + 0.12;
  const playerTop = player.y + (isDucking ? 0.92 : 1.55);

  for (const e of entities) {
    if (e.collected || e.hit || e.smashed) continue;

    // Check Z overlap first (fast reject)
    const dz = Math.abs(e.z);
    const zOverlap = dz < e.halfD + playerHalfD;

    if (e.kind === 'shard') {
      if (zOverlap && Math.abs(player.x - e.x) < e.halfW + playerHalfW + 0.45) {
        const yOverlap = playerTop >= e.y - e.halfH - 0.3 && playerBottom <= e.y + e.halfH + 0.35;
        if (yOverlap) {
          e.collected = true;
          result.shardsCollected++;
          stats.shards++;
          stats.combo = Math.min(8, stats.combo + 1);
          stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
          const pts = 40 * stats.combo;
          result.bonusPoints += pts;
          if (!player.overdriveActive) {
            player.boostCharge = Math.min(100, player.boostCharge + 5.5);
          }
        }
      }
      continue;
    }

    if (e.kind === 'repair_orb') {
      if (zOverlap && Math.abs(player.x - e.x) < e.halfW + playerHalfW + 0.4) {
        const yOverlap = playerTop >= e.y - e.halfH - 0.3 && playerBottom <= e.y + e.halfH + 0.3;
        if (yOverlap) {
          e.collected = true;
          result.repairsCollected++;
          if (player.hp < MAX_SHIELD_PIPS) {
            player.hp = Math.min(MAX_SHIELD_PIPS, player.hp + 1);
            result.calloutText = 'SHIELD RESTORED';
            result.calloutTone = 'teal';
          } else {
            result.bonusPoints += 300;
            result.calloutText = 'FULL SHIELD +300';
            result.calloutTone = 'teal';
          }
        }
      }
      continue;
    }

    if (e.kind === 'boost_gate') {
      if (zOverlap && Math.abs(player.x - e.x) < e.halfW + playerHalfW * 0.6) {
        e.collected = true;
        result.boostGatesPassed++;
        stats.combo = Math.min(8, stats.combo + 1);
        stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
        player.boostCharge = Math.min(100, player.boostCharge + 24);
        const pts = 180 * stats.combo;
        result.bonusPoints += pts;
        result.calloutText = `BOOST GATE +${pts}`;
        result.calloutTone = 'gold';
      }
      continue;
    }

    if (e.kind === 'launch_ramp') {
      if (zOverlap && Math.abs(player.x - e.x) < e.halfW + playerHalfW * 0.5 && player.y < 1.2) {
        e.collected = true;
        result.rampsLaunched++;
        player.vy = RAMP_LAUNCH_VELOCITY;
        player.grounded = false;
        player.coyoteTimer = 0;
        player.scaleX = 0.82;
        player.scaleY = 1.24;
        const pts = 120 * stats.combo;
        result.bonusPoints += pts;
        result.calloutText = `AIR LAUNCH +${pts}`;
        result.calloutTone = 'gold';
      }
      continue;
    }

    // Hazard collision check: low_barrier, high_arch, monolith, patrol_drone, roller_charger
    const dx = Math.abs(player.x - e.x);
    const xOverlap = dx < e.halfW + playerHalfW - 0.18;

    let yOverlap = false;
    if (e.kind === 'low_barrier') {
      // Jumpable if playerBottom clears 1.35m
      yOverlap = playerBottom < e.y + e.halfH - 0.15;
    } else if (e.kind === 'high_arch') {
      // Safe if grounded and ducking (or low hover), hits if standing tall or jumping into lintel
      const archBottom = e.y - e.halfH; // 1.4m clearance
      yOverlap = playerTop > archBottom + 0.08 && playerBottom < e.y + e.halfH;
    } else {
      yOverlap = playerTop > e.y - e.halfH && playerBottom < e.y + e.halfH;
    }

    if (zOverlap && xOverlap && yOverlap) {
      // Overdrive or slam-on-low-barrier smashes right through!
      const slamSmash = e.kind === 'low_barrier' && player.duckTimer > 0 && player.vy < -6;
      if (player.overdriveActive || slamSmash) {
        e.smashed = true;
        e.smashVx = (e.x >= player.x ? 1 : -1) * (10 + (e.id % 5) * 1.4);
        e.smashVy = 12;
        e.smashVz = -26;
        result.smashes++;
        stats.smashes++;
        stats.combo = Math.min(8, stats.combo + 1);
        stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
        const pts = 250 * stats.combo;
        result.bonusPoints += pts;
        result.calloutText = `SMASH +${pts}`;
        result.calloutTone = 'gold';
      } else if (player.invulnTimer <= 0) {
        e.hit = true;
        player.hp = Math.max(0, player.hp - 1);
        player.invulnTimer = 1.35;
        stats.combo = 1;
        result.damageTaken++;
        result.calloutText = player.hp > 0 ? 'HULL IMPACT!' : 'SHIELD BREACHED';
        result.calloutTone = 'coral';
      }
      continue;
    }

    // Near-Miss detection: player just passed beside a serious hazard cleanly!
    if (
      !e.nearMissed &&
      e.z > 0.6 &&
      e.z < 3.6 &&
      (e.kind === 'monolith' || e.kind === 'roller_charger' || e.kind === 'patrol_drone')
    ) {
      const lateralGap = dx - (e.halfW + playerHalfW);
      if (lateralGap >= -0.15 && lateralGap < 1.35) {
        e.nearMissed = true;
        result.nearMisses++;
        stats.nearMisses++;
        stats.combo = Math.min(8, stats.combo + 1);
        stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
        const pts = 150 * stats.combo;
        result.bonusPoints += pts;
        if (!player.overdriveActive) {
          player.boostCharge = Math.min(100, player.boostCharge + 12);
        }
        if (!result.calloutText) {
          result.calloutText = `NEAR MISS +${pts}`;
          result.calloutTone = 'teal';
        }
      }
    }
  }

  return result;
}

export function isLiveryUnlocked(liveryId: LiveryId, totalShards: number): boolean {
  const spec = LIVERIES.find((l) => l.id === liveryId);
  if (!spec) return false;
  return totalShards >= spec.unlockShards;
}

export function mergeRunIntoSave(save: SaveData, stats: RunStats): SaveData {
  return {
    bestScore: Math.max(save.bestScore, Math.floor(stats.score)),
    bestDistance: Math.max(save.bestDistance, Math.floor(stats.distance)),
    totalShards: save.totalShards + Math.floor(stats.shards),
    runsPlayed: save.runsPlayed + 1,
    selectedLivery: save.selectedLivery,
  };
}

export function parseSaveData(raw: string): SaveData {
  if (!raw) return { ...DEFAULT_SAVE_DATA };
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const validLivery: LiveryId =
      parsed.selectedLivery === 'cobalt' || parsed.selectedLivery === 'obsidian'
        ? parsed.selectedLivery
        : 'ivory';
    const totalShards =
      typeof parsed.totalShards === 'number' && Number.isFinite(parsed.totalShards)
        ? Math.max(0, Math.floor(parsed.totalShards))
        : 0;
    return {
      bestScore:
        typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore)
          ? Math.max(0, Math.floor(parsed.bestScore))
          : 0,
      bestDistance:
        typeof parsed.bestDistance === 'number' && Number.isFinite(parsed.bestDistance)
          ? Math.max(0, Math.floor(parsed.bestDistance))
          : 0,
      totalShards,
      runsPlayed:
        typeof parsed.runsPlayed === 'number' && Number.isFinite(parsed.runsPlayed)
          ? Math.max(0, Math.floor(parsed.runsPlayed))
          : 0,
      selectedLivery: isLiveryUnlocked(validLivery, totalShards) ? validLivery : 'ivory',
    };
  } catch {
    return { ...DEFAULT_SAVE_DATA };
  }
}
