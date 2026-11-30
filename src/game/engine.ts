import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ProceduralAudio } from './audio';
import {
  createCoastalCanyonProps,
  createEntityMesh,
  createSharedPalette,
  createSkimmerRig,
  createViaductSegment,
  SharedAssetPalette,
  SkimmerRig,
} from './models';
import {
  computeDifficulty,
  createEntity,
  createInitialPlayer,
  createInitialRunStats,
  evaluateCollisions,
  GamePhase,
  generateWavePattern,
  LiveryId,
  MAX_SHIELD_PIPS,
  OVERDRIVE_MIN_CHARGE,
  PlayerState,
  RunStats,
  stepEntities,
  stepPlayerPhysics,
  WorldEntity,
} from './rules';
import { createProceduralTextures, ProceduralTextureSet } from './textures';

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  distance: number;
  shards: number;
  combo: number;
  maxCombo: number;
  smashes: number;
  nearMisses: number;
  hp: number;
  maxHp: number;
  boostCharge: number;
  overdriveActive: boolean;
  speedKmh: number;
  revivedThisRun: boolean;
  muted: boolean;
  damageFlash: number;
  calloutText: string | null;
  calloutTone: 'gold' | 'teal' | 'coral' | null;
  calloutSeq: number;
}

export interface EngineCallbacks {
  onFirstFrame: () => void;
  onHudUpdate: (snap: HudSnapshot) => void;
  onGameOver: (frozenStats: RunStats) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onWebGlError?: (message: string) => void;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  colorHex: number;
}

const SEGMENT_LENGTH = 36;
const SEGMENT_COUNT = 7;
const PARTICLE_POOL_SIZE = 180;

// Pre-allocated zero-GC math scratch objects
const _vec3 = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _camLookCurrent = new THREE.Vector3(0, 1.5, -18);
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

export class SuncrestEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTextureSet;
  private palette!: SharedAssetPalette;
  private skimmer!: SkimmerRig;
  private audio = new ProceduralAudio();

  private viaductSegments: THREE.Group[] = [];
  private cliffGroups: THREE.Group[] = [];
  private citadelLandmark!: THREE.Group;
  private cloudsGroup!: THREE.Group;
  private seaMesh!: THREE.Mesh;

  // Pooled particle ring buffer (InstancedMesh, zero per-frame allocations)
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Live gameplay state
  private phase: GamePhase = 'title';
  private player: PlayerState = createInitialPlayer();
  private stats: RunStats = createInitialRunStats();
  private entities: WorldEntity[] = [];
  private entityMeshes = new Map<number, THREE.Group>();
  private nextEntityId = 1;
  private spawnTimer = 0.8;

  // Timing, juice, hitstop & camera trauma
  private lastNow = 0;
  private elapsed = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private damageFlash = 0;
  private deathDelayTimer = 0;
  private pendingDefeat = false;
  private hudEmitAccum = 0;
  private calloutText: string | null = null;
  private calloutTone: 'gold' | 'teal' | 'coral' | null = null;
  private calloutTimer = 0;
  private calloutSeq = 0;
  private firstFrameNotified = false;

  // Unified input hub (held + edge-triggered)
  private keysHeld = new Set<string>();
  private virtualJumpHeld = false;
  private pendingLaneDelta = 0;
  private pendingJump = false;
  private pendingSlam = false;
  private pendingBoost = false;
  private activePointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerSwiped = false;

  // Loop & lifecycle handles
  private frameId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private onContextLostHandler: ((e: Event) => void) | null = null;

  constructor(container: HTMLElement, initialLivery: LiveryId, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.initThree(initialLivery);
    this.initParticles();
    this.bindInputs();
    this.lastNow = performance.now();
    this.pushHudSnapshot(true);
    this.scheduleNextTick();
  }

  private initThree(initialLivery: LiveryId): void {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.callbacks.onWebGlError?.('WebGL could not be initialized on this device.');
      throw new Error('WebGLRenderer init failed');
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'suncrest-canvas');
    this.container.appendChild(this.renderer.domElement);

    this.onContextLostHandler = (e: Event) => {
      e.preventDefault();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostHandler);

    // Scene with warm sunlit coastal sky & horizon-matched atmospheric fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x88c7e4);
    this.scene.fog = new THREE.FogExp2(0xc4dfea, 0.0052);

    // Mandatory Studio PBR RoomEnvironment on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const initialAspect = width / height;
    const isPortraitInit = initialAspect < 0.95;
    const initialFov = isPortraitInit
      ? Math.min(78, 60 / Math.pow(Math.max(0.42, initialAspect), 0.36))
      : 58;
    this.camera = new THREE.PerspectiveCamera(initialFov, initialAspect, 0.25, 340);
    if (isPortraitInit) {
      this.camera.position.set(0, 5.4, 10.6);
      _camLookCurrent.set(0, 1.8, -14);
      this.camera.lookAt(_camLookCurrent);
    } else {
      this.camera.position.set(-4.2, 4.1, 7.6);
      _camLookCurrent.set(-1.3, 1.4, -14);
      this.camera.lookAt(_camLookCurrent);
    }

    // Warm/cool color-temperature lighting rig (<= 1 shadow caster)
    const hemiLight = new THREE.HemisphereLight(0x7ac9ef, 0x734a31, 0.72);
    this.scene.add(hemiLight);

    const sunKey = new THREE.DirectionalLight(0xffe4b5, 1.85);
    sunKey.position.set(28, 38, 16);
    sunKey.castShadow = !this.isSoftwareGl;
    sunKey.shadow.mapSize.width = 1024;
    sunKey.shadow.mapSize.height = 1024;
    sunKey.shadow.camera.near = 4;
    sunKey.shadow.camera.far = 110;
    const d = 24;
    sunKey.shadow.camera.left = -d;
    sunKey.shadow.camera.right = d;
    sunKey.shadow.camera.top = d;
    sunKey.shadow.camera.bottom = -d;
    sunKey.shadow.bias = -0.0005;
    sunKey.shadow.normalBias = 0.02;
    this.scene.add(sunKey);

    // Subtle cool coastal rim backlight
    const rimLight = new THREE.DirectionalLight(0x88d9ff, 0.55);
    rimLight.position.set(-22, 14, -26);
    this.scene.add(rimLight);

    // Procedural PBR textures & shared palette
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.palette = createSharedPalette(this.textures);

    // Build repeating Suncrest Coastal Viaduct
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const seg = createViaductSegment(SEGMENT_LENGTH, this.textures, this.palette, this.isSoftwareGl);
      seg.position.z = 24 - i * SEGMENT_LENGTH;
      this.scene.add(seg);
      this.viaductSegments.push(seg);
    }

    // Build coastal canyon cliffs, Mediterranean pines, Beacon Citadel landmark, clouds, sea
    const canyon = createCoastalCanyonProps(this.textures, this.palette);
    this.cliffGroups = canyon.cliffGroups;
    for (const c of this.cliffGroups) {
      this.scene.add(c);
    }
    this.citadelLandmark = canyon.citadelLandmark;
    this.scene.add(this.citadelLandmark);
    this.cloudsGroup = canyon.cloudsGroup;
    this.scene.add(this.cloudsGroup);
    this.seaMesh = canyon.seaMesh;
    this.scene.add(this.seaMesh);

    // Build Hero 11-part Solar Skimmer
    this.skimmer = createSkimmerRig(this.palette, initialLivery, this.isSoftwareGl);
    this.scene.add(this.skimmer.root);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Live ResizeObserver
    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    this.resizeObserver.observe(this.container);
  }

  private initParticles(): void {
    const geo = new THREE.OctahedronGeometry(0.18, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, PARTICLE_POOL_SIZE);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 0.001,
        colorHex: 0xffd060,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(0xffd060);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed: number,
    size = 1
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.65;
      const spd = speed * (0.45 + Math.random() * 0.75);
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.5;
      slot.y = y + (Math.random() - 0.5) * 0.4;
      slot.z = z + (Math.random() - 0.5) * 0.5;
      slot.vx = Math.cos(angle) * Math.cos(elev) * spd;
      slot.vy = Math.abs(Math.sin(elev)) * spd + 1.8;
      slot.vz = Math.sin(angle) * Math.cos(elev) * spd + 4;
      slot.life = 0;
      slot.maxLife = 0.28 + Math.random() * 0.34;
      slot.size = size * (0.65 + Math.random() * 0.65);
      slot.colorHex = colorHex;
    }
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 14 * dt;
      const remain = 1 - p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 7, p.life * 5, 0);
      _dummy.scale.setScalar(Math.max(0.01, p.size * remain));
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(p.colorHex);
      this.particleMesh.setColorAt(i, _color);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const key = e.key.toLowerCase();
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'Space' ||
      key === ' '
    ) {
      e.preventDefault();
    }

    // Audio mute hotkey [M]
    if ((code === 'KeyM' || key === 'm') && !e.repeat) {
      this.toggleMute();
      return;
    }

    // Title screen Enter/Space start handshake
    if (this.phase === 'title' && (code === 'Enter' || code === 'Space' || key === 'enter' || key === ' ') && !e.repeat) {
      this.startRun();
      return;
    }

    // Game over Enter/Space quick restart
    if (this.phase === 'gameover' && (code === 'Enter' || code === 'Space' || key === 'enter' || key === ' ') && !e.repeat) {
      this.startRun();
      return;
    }

    // Pause / Resume hotkey [Escape] or [P]
    if ((code === 'Escape' || code === 'KeyP' || key === 'escape' || key === 'p') && !e.repeat) {
      if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
      return;
    }

    // Quick restart [R]
    if ((code === 'KeyR' || key === 'r') && !e.repeat && (this.phase === 'playing' || this.phase === 'paused')) {
      this.startRun();
      return;
    }

    if (this.phase !== 'playing') return;

    this.keysHeld.add(code);

    if (!e.repeat) {
      if (code === 'ArrowLeft' || code === 'KeyA' || key === 'arrowleft' || key === 'a') {
        this.pendingLaneDelta -= 1;
      }
      if (code === 'ArrowRight' || code === 'KeyD' || key === 'arrowright' || key === 'd') {
        this.pendingLaneDelta += 1;
      }
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW' || key === ' ' || key === 'arrowup' || key === 'w') {
        this.pendingJump = true;
      }
      if (code === 'ArrowDown' || code === 'KeyS' || key === 'arrowdown' || key === 's') {
        this.pendingSlam = true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE' || key === 'shift' || key === 'e') {
        this.pendingBoost = true;
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.keysHeld.clear();
    this.virtualJumpHeld = false;
    this.activePointerId = null;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      this.virtualJumpHeld = false;
      this.activePointerId = null;
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.activePointerId !== null) return;
    this.audio.unlock();
    this.activePointerId = e.pointerId;
    this.pointerStartX = e.clientX;
    this.pointerStartY = e.clientY;
    this.pointerSwiped = false;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.activePointerId !== e.pointerId || this.pointerSwiped) return;

    const dx = e.clientX - this.pointerStartX;
    const dy = e.clientY - this.pointerStartY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // Fire swipe immediately on movement >= 24px (zero waiting for finger release!)
    if (Math.max(absX, absY) >= 24) {
      this.pointerSwiped = true;
      if (absX >= absY) {
        this.pendingLaneDelta += dx > 0 ? 1 : -1;
      } else if (dy < 0) {
        this.pendingJump = true;
      } else {
        this.pendingSlam = true;
      }
    }
  };

  private onPointerUpOrCancel = (e: PointerEvent): void => {
    if (this.activePointerId === e.pointerId) {
      this.activePointerId = null;
      this.pointerSwiped = false;
    }
  };

  private bindInputs(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUpOrCancel);
    window.addEventListener('pointercancel', this.onPointerUpOrCancel);
  }

  // Public API for React Game Shell, Mobile Touch Controls & YouTube Playables SDK
  public steerLeft(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.pendingLaneDelta -= 1;
  }

  public steerRight(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.pendingLaneDelta += 1;
  }

  public triggerJump(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.pendingJump = true;
    this.virtualJumpHeld = true;
  }

  public releaseJump(): void {
    this.virtualJumpHeld = false;
  }

  public triggerSlam(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.pendingSlam = true;
  }

  public setLivery(liveryId: LiveryId): void {
    this.skimmer.applyLivery(liveryId);
  }

  public setYouTubeAudioEnabled(enabled: boolean): void {
    this.audio.setYouTubeAudioEnabled(enabled);
    this.pushHudSnapshot(true);
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setUserMuted(!this.audio.isEffectivelyMuted);
    this.pushHudSnapshot(true);
  }

  public triggerBoost(): void {
    if (this.phase === 'playing' && this.player.boostCharge >= OVERDRIVE_MIN_CHARGE && !this.player.overdriveActive) {
      this.pendingBoost = true;
    }
  }

  public startRun(): void {
    this.audio.unlock();
    this.audio.setPaused(false);
    this.audio.playStart();

    this.clearEntities();
    this.player = createInitialPlayer();
    this.stats = createInitialRunStats();
    this.spawnTimer = 1.1; // Safe opening ~4 seconds before first obstacle arrives
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.damageFlash = 0;
    this.pendingDefeat = false;
    this.deathDelayTimer = 0;
    this.calloutText = null;
    this.calloutTone = null;
    this.calloutTimer = 0;
    this.keysHeld.clear();
    this.pendingLaneDelta = 0;
    this.pendingJump = false;
    this.pendingSlam = false;
    this.pendingBoost = false;

    // Seed an inviting opening vista: Sun Shards + Solar Boost Gate in safe center lane,
    // flanked by terracotta barriers & monoliths so the course looks thrilling from second 0
    // while remaining 100% survivable with zero input for the opening seconds.
    for (let i = 0; i < 4; i++) {
      this.addEntity(createEntity(this.nextEntityId++, 'shard', 1, -24 - i * 4.5));
    }
    this.addEntity(createEntity(this.nextEntityId++, 'low_barrier', 0, -48));
    this.addEntity(createEntity(this.nextEntityId++, 'monolith', 2, -48));
    this.addEntity(createEntity(this.nextEntityId++, 'boost_gate', 1, -68));
    this.addEntity(createEntity(this.nextEntityId++, 'monolith', 0, -68));
    this.addEntity(createEntity(this.nextEntityId++, 'low_barrier', 2, -68));
    this.addEntity(createEntity(this.nextEntityId++, 'launch_ramp', 1, -92));
    for (let i = 0; i < 4; i++) {
      const arcY = 2.0 + Math.sin((i / 3) * Math.PI) * 3.4;
      this.addEntity(createEntity(this.nextEntityId++, 'shard', 1, -98 - i * 4.0, arcY - 1.1));
    }

    this.setPhase('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.focus();
    this.pushHudSnapshot(true);
  }

  public reviveRun(): void {
    if (this.phase !== 'gameover' || this.stats.revivedThisRun) return;
    this.audio.unlock();
    this.audio.setPaused(false);
    this.audio.playRepair();

    this.stats.revivedThisRun = true;
    this.player.hp = 2;
    this.player.invulnTimer = 2.6;
    this.player.y = 0;
    this.player.vy = 0;
    this.player.grounded = true;
    this.pendingDefeat = false;
    this.deathDelayTimer = 0;
    this.trauma = 0;
    this.damageFlash = 0;
    this.keysHeld.clear();

    // Clear any hazards immediately ahead so the player gets a clean runway
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      if (e.kind !== 'shard' && e.kind !== 'repair_orb' && e.z > -45 && e.z < 10) {
        this.removeEntityAt(i);
      }
    }

    this.showCallout('SECOND WIND · +2 SHIELDS', 'teal');
    this.setPhase('playing');
    this.pushHudSnapshot(true);
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.keysHeld.clear();
    this.audio.setPaused(true);
    this.setPhase('paused');
    this.pushHudSnapshot(true);
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.keysHeld.clear();
    this.lastNow = performance.now();
    this.audio.setPaused(false);
    this.setPhase('playing');
    this.pushHudSnapshot(true);
  }

  public returnToTitle(): void {
    this.clearEntities();
    this.player = createInitialPlayer();
    this.pendingDefeat = false;
    this.deathDelayTimer = 0;
    this.keysHeld.clear();
    this.audio.setPaused(true);
    this.setPhase('title');
    this.pushHudSnapshot(true);
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    this.callbacks.onPhaseChange(next);
  }

  private showCallout(text: string, tone: 'gold' | 'teal' | 'coral'): void {
    this.calloutText = text;
    this.calloutTone = tone;
    this.calloutTimer = 1.25;
    this.calloutSeq++;
  }

  private addEntity(entity: WorldEntity): void {
    this.entities.push(entity);
    const mesh = createEntityMesh(entity.kind, this.palette, this.isSoftwareGl);
    mesh.position.set(entity.x, entity.kind === 'shard' || entity.kind === 'repair_orb' ? entity.y : 0, entity.z);
    this.scene.add(mesh);
    this.entityMeshes.set(entity.id, mesh);
  }

  private removeEntityAt(index: number): void {
    const e = this.entities[index];
    const mesh = this.entityMeshes.get(e.id);
    if (mesh) {
      this.scene.remove(mesh);
      this.entityMeshes.delete(e.id);
    }
    this.entities.splice(index, 1);
  }

  private clearEntities(): void {
    for (const mesh of this.entityMeshes.values()) {
      this.scene.remove(mesh);
    }
    this.entityMeshes.clear();
    this.entities = [];
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) return;
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(this.tick, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
        return;
      }
      this.frameId = window.setTimeout(this.tick, 90);
      return;
    }

    this.frameId = window.requestAnimationFrame(this.tick);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05); // Clamped dt <= 0.05s

    this.updateFrame(dt);
    this.renderer.render(this.scene, this.camera);

    if (!this.firstFrameNotified) {
      this.firstFrameNotified = true;
      this.callbacks.onFirstFrame();
    }

    this.scheduleNextTick();
  };

  private updateFrame(dt: number): void {
    this.elapsed += dt;

    // Decay screen trauma, flash, and callout in real dt even during hitstop
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.6);
    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        this.calloutText = null;
        this.calloutTone = null;
      }
    }

    // Horizon citadel beacon & clouds ambient motion
    const hRing = this.citadelLandmark.getObjectByName('horizonRing');
    const hCore = this.citadelLandmark.getObjectByName('horizonBeacon');
    if (hRing) hRing.rotation.z += dt * 0.35;
    if (hCore) hCore.rotation.y += dt * 0.8;

    for (let i = 0; i < this.cloudsGroup.children.length; i++) {
      const c = this.cloudsGroup.children[i];
      c.position.x += dt * (0.9 + (i % 3) * 0.35);
      if (c.position.x > 110) c.position.x = -110;
    }

    // Title screen live world camera tour
    if (this.phase === 'title') {
      const tourSpeed = 16;
      this.scrollWorld(tourSpeed, dt);
      const swayX = Math.sin(this.elapsed * 0.75) * 1.1;
      const hoverY = Math.sin(this.elapsed * 2.8) * 0.11;
      this.skimmer.root.position.set(swayX, 0, 0);
      this.skimmer.bodyGroup.position.y = 0.58 + hoverY;
      this.skimmer.bodyGroup.rotation.set(0, 0, -Math.cos(this.elapsed * 0.75) * 0.18);
      this.skimmer.bodyGroup.scale.set(1, 1, 1);
      this.skimmer.auraMesh.visible = false;
      this.skimmer.root.visible = true;
      this.animateThrusters(0.45, false);

      // Portrait mobile vs landscape desktop Title Screen framing so the Solar Skimmer never crops
      const isPortrait = this.camera.aspect < 0.95;
      if (isPortrait) {
        _targetPos.set(Math.sin(this.elapsed * 0.35) * 1.4, 5.4, 10.6);
        _targetLook.set(0, 1.8, -14);
      } else {
        _targetPos.set(-4.4 + Math.sin(this.elapsed * 0.28) * 0.9, 4.1 + Math.cos(this.elapsed * 0.35) * 0.35, 7.6);
        _targetLook.set(-1.3, 1.4, -14);
      }
      const camDamp = 1 - Math.exp(-3.5 * dt);
      this.camera.position.lerp(_targetPos, camDamp);
      _camLookCurrent.lerp(_targetLook, camDamp);
      this.camera.lookAt(_camLookCurrent);
      const titleFov = isPortrait ? Math.min(78, 60 / Math.pow(Math.max(0.42, this.camera.aspect), 0.36)) : 58;
      this.camera.fov += (titleFov - this.camera.fov) * camDamp;
      this.camera.updateProjectionMatrix();

      this.audio.updateEngine(0.2, false, false);
      this.updateParticles(dt);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'gameover') {
      this.audio.updateEngine(0, false, false);
      this.updateParticles(dt * 0.3);
      return;
    }

    // Real hitstop freeze on heavy hits/smashes (physics pause, visual shake continues)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt, 0.5);
      this.updateParticles(dt);
      return;
    }

    // Brief cinematic beat after losing last shield pip before Game Over modal
    if (this.pendingDefeat) {
      this.deathDelayTimer -= dt;
      this.scrollWorld(8, dt);
      this.updateParticles(dt);
      this.updateCamera(dt, 0.2);
      if (this.deathDelayTimer <= 0) {
        this.pendingDefeat = false;
        const frozen: RunStats = { ...this.stats };
        this.audio.playGameOver();
        this.setPhase('gameover');
        this.callbacks.onGameOver(frozen);
        this.pushHudSnapshot(true);
      }
      return;
    }

    // Active Playing Simulation Step
    const diff = computeDifficulty(this.stats.distance);
    const speedMultiplier = this.player.overdriveActive ? 1.42 : 1.0;
    const worldSpeed = diff.baseSpeed * speedMultiplier;

    const jumpHeld =
      this.virtualJumpHeld ||
      this.keysHeld.has('Space') ||
      this.keysHeld.has('ArrowUp') ||
      this.keysHeld.has('KeyW');

    const physEvents = stepPlayerPhysics(
      this.player,
      {
        laneDelta: this.pendingLaneDelta,
        jumpPressed: this.pendingJump,
        jumpHeld,
        slamPressed: this.pendingSlam,
        boostPressed: this.pendingBoost,
      },
      dt
    );

    // Consume edge triggers
    this.pendingLaneDelta = 0;
    this.pendingJump = false;
    this.pendingSlam = false;
    this.pendingBoost = false;

    if (physEvents.laneChanged) {
      this.audio.playLaneShift();
      this.spawnBurst(this.player.x, this.player.y + 0.45, 1.1, 4, 0xe8c474, 4.5, 0.7);
    }
    if (physEvents.jumped) {
      this.audio.playJump(false);
      this.spawnBurst(this.player.x, 0.2, 0.5, 8, 0x3ef0dc, 6.2, 0.85);
    }
    if (physEvents.slammed) {
      this.audio.playSlam();
    }
    if (physEvents.landed) {
      this.spawnBurst(this.player.x, 0.15, 0.4, 7, 0xe9dfd0, 5.5, 0.8);
    }
    if (physEvents.overdriveStarted) {
      this.audio.playOverdriveStart();
      this.trauma = Math.min(1, this.trauma + 0.45);
      this.showCallout('SOLAR OVERDRIVE!', 'gold');
      this.spawnBurst(this.player.x, this.player.y + 0.6, 0.8, 18, 0xffc857, 10, 1.2);
    }

    // Advance distance & score
    const distDelta = worldSpeed * dt;
    this.stats.distance += distDelta;
    this.stats.score += distDelta * (1.2 + this.stats.combo * 0.25);

    // Scroll world geometry
    this.scrollWorld(worldSpeed, dt);

    // Spawn procedural fair waves ahead at z = -112
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = diff.spawnInterval * (this.player.overdriveActive ? 0.78 : 1);
      const wave = generateWavePattern(
        Math.random,
        this.stats.distance,
        -112,
        () => this.nextEntityId++,
        this.player.hp
      );
      for (const ent of wave) {
        this.addEntity(ent);
      }
    }

    // Step entities & drone telegraphs
    const stepRes = stepEntities(this.entities, worldSpeed, dt);
    if (stepRes.droneTelegraphs > 0) {
      this.audio.playDroneTelegraph();
    }

    // Evaluate collisions, shards, boost gates, launch ramps, near misses & smashes
    const col = evaluateCollisions(this.player, this.entities, this.stats);
    this.stats.score += col.bonusPoints;

    if (col.shardsCollected > 0) {
      this.audio.playShard(this.stats.combo);
      this.spawnBurst(this.player.x, this.player.y + 0.9, -0.4, 6, 0xffd057, 7, 0.85);
    }
    if (col.repairsCollected > 0) {
      this.audio.playRepair();
      this.spawnBurst(this.player.x, this.player.y + 0.9, -0.4, 14, 0x3ee8d2, 9, 1.1);
    }
    if (col.boostGatesPassed > 0) {
      this.audio.playBoostGate();
      this.trauma = Math.min(1, this.trauma + 0.25);
      this.spawnBurst(this.player.x, this.player.y + 1.0, 0, 16, 0xffd36e, 11, 1.1);
    }
    if (col.rampsLaunched > 0) {
      this.audio.playJump(true);
      this.spawnBurst(this.player.x, 0.5, 0.4, 12, 0xffc857, 8.5, 1.0);
    }
    if (col.smashes > 0) {
      this.audio.playSmash();
      this.hitstopTimer = 0.048;
      this.trauma = Math.min(1, this.trauma + 0.55);
      this.spawnBurst(this.player.x, this.player.y + 1.1, -1.0, 24, 0xd96b38, 15, 1.35);
    }
    if (col.nearMisses > 0) {
      this.audio.playNearMiss();
      this.spawnBurst(this.player.x, this.player.y + 0.6, 0.2, 6, 0x3ee8d2, 6.5, 0.75);
    }
    if (col.damageTaken > 0) {
      this.audio.playDamage();
      this.hitstopTimer = 0.06;
      this.trauma = Math.min(1, this.trauma + 0.85);
      this.damageFlash = 1.0;
      this.spawnBurst(this.player.x, this.player.y + 0.8, 0, 22, 0xff5a3c, 13, 1.25);

      if (this.player.hp <= 0) {
        this.pendingDefeat = true;
        this.deathDelayTimer = 0.55;
      }
    }

    if (col.calloutText && col.calloutTone) {
      this.showCallout(col.calloutText, col.calloutTone);
    }

    // Sync entity 3D transforms & recycle entities past the camera
    this.syncEntityMeshes(dt, worldSpeed);

    // Sync Solar Skimmer visuals
    this.syncSkimmerVisuals(worldSpeed);

    // Thruster exhaust particles
    if (Math.random() < (this.player.overdriveActive ? 0.85 : 0.35)) {
      this.spawnBurst(
        this.player.x + (Math.random() > 0.5 ? 0.34 : -0.34),
        this.player.y + 0.56,
        1.55,
        1,
        this.player.overdriveActive ? 0xffc857 : 0x3ef0dc,
        3.5,
        this.player.overdriveActive ? 0.95 : 0.6
      );
    }

    this.updateParticles(dt);

    const speedRatio = Math.min(1, (worldSpeed - 26) / 48);
    this.audio.updateEngine(speedRatio, this.player.overdriveActive, true);
    this.updateCamera(dt, speedRatio);

    // Throttle HUD state pushes to <= 10Hz (or immediately on discrete events)
    this.hudEmitAccum += dt;
    const importantEvent =
      col.shardsCollected > 0 ||
      col.damageTaken > 0 ||
      col.smashes > 0 ||
      col.nearMisses > 0 ||
      col.repairsCollected > 0 ||
      col.boostGatesPassed > 0 ||
      physEvents.overdriveStarted;

    if (importantEvent || this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.pushHudSnapshot(false);
    }
  }

  private scrollWorld(worldSpeed: number, dt: number): void {
    const dz = worldSpeed * dt;
    const totalLen = SEGMENT_COUNT * SEGMENT_LENGTH;
    for (const seg of this.viaductSegments) {
      seg.position.z += dz;
      if (seg.position.z > SEGMENT_LENGTH) {
        seg.position.z -= totalLen;
      }
    }

    // Scroll canyon cliffs smoothly at parallax speed
    for (const cliff of this.cliffGroups) {
      cliff.position.z += dz * 0.85;
      if (cliff.position.z > 42) {
        cliff.position.z -= 232;
      }
    }

    // Gently scroll coastal sea texture
    this.textures.waterColor.offset.y -= dt * (worldSpeed * 0.015);
  }

  private syncEntityMeshes(dt: number, worldSpeed: number): void {
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      const mesh = this.entityMeshes.get(e.id);
      if (!mesh) continue;

      if (e.collected || e.z > 16 || (e.smashed && e.smashTimer > 0.75)) {
        this.removeEntityAt(i);
        continue;
      }

      if (e.smashed) {
        mesh.position.set(e.x, Math.max(0, e.y), e.z);
        mesh.rotation.x += dt * 9;
        mesh.rotation.z += dt * 11;
        const shrink = Math.max(0.05, 1 - e.smashTimer * 1.3);
        mesh.scale.setScalar(shrink);
        continue;
      }

      const baseY = e.kind === 'shard' || e.kind === 'repair_orb' ? e.y + Math.sin(this.elapsed * 4.2 + e.id) * 0.18 : 0;
      mesh.position.set(e.x, baseY, e.z);

      const spinPart = mesh.getObjectByName('spinPart');
      if (spinPart) {
        spinPart.rotation.y += dt * 2.8;
      }

      if (e.kind === 'roller_charger') {
        const drum = mesh.getObjectByName('rollDrum');
        if (drum) {
          drum.rotation.x += dt * (worldSpeed + e.speedBonus) * 0.9;
        }
      }

      if (e.kind === 'patrol_drone') {
        const hover = mesh.getObjectByName('hoverBody');
        if (hover) {
          hover.position.y = 1.4 + Math.sin(this.elapsed * 5 + e.id) * 0.14;
        }
        const ring = mesh.getObjectByName('telegraphRing') as THREE.Mesh | undefined;
        if (ring && e.telegraphTriggered && !e.hasStrafed) {
          const pulse = 1 + Math.sin(this.elapsed * 28) * 0.22;
          ring.scale.set(pulse, pulse, 1);
          const mat = ring.material as THREE.MeshBasicMaterial;
          mat.opacity = 0.78;
        }
      }
    }
  }

  private syncSkimmerVisuals(worldSpeed: number): void {
    const hoverBob = this.player.grounded ? Math.sin(this.elapsed * 7.5) * 0.06 : 0;
    this.skimmer.root.position.set(this.player.x, 0, 0);
    this.skimmer.bodyGroup.position.y = 0.56 + this.player.y + hoverBob;
    this.skimmer.bodyGroup.rotation.set(this.player.pitch, -this.player.roll * 0.25, this.player.roll);
    this.skimmer.bodyGroup.scale.set(this.player.scaleX, this.player.scaleY, 1);

    // Invulnerability blink after impact
    if (this.player.invulnTimer > 0 && !this.player.overdriveActive) {
      this.skimmer.root.visible = Math.floor(this.elapsed * 22) % 2 === 0;
    } else {
      this.skimmer.root.visible = true;
    }

    // Grounded shadow scales down subtly when jumping high
    const shadowScale = Math.max(0.45, 1 - this.player.y * 0.09);
    this.skimmer.shadowMesh.scale.set(2.9 * shadowScale, 1, 3.6 * shadowScale);

    // Overdrive golden aura
    this.skimmer.auraMesh.visible = this.player.overdriveActive;
    if (this.player.overdriveActive) {
      const s = 1 + Math.sin(this.elapsed * 18) * 0.05;
      this.skimmer.auraMesh.scale.set(s, s, s);
    }

    const speedRatio = Math.min(1, (worldSpeed - 24) / 45);
    this.animateThrusters(speedRatio, this.player.overdriveActive);
  }

  private animateThrusters(speedRatio: number, overdrive: boolean): void {
    const flicker = 0.88 + Math.sin(this.elapsed * 42) * 0.16;
    const zScale = (0.8 + speedRatio * 0.85 + (overdrive ? 0.65 : 0)) * flicker;
    this.skimmer.leftFlame.scale.set(overdrive ? 1.3 : 1, overdrive ? 1.3 : 1, zScale);
    this.skimmer.rightFlame.scale.set(overdrive ? 1.3 : 1, overdrive ? 1.3 : 1, zScale);
    const mat = this.skimmer.leftFlame.material as THREE.MeshBasicMaterial;
    mat.color.setHex(overdrive ? 0xffc857 : 0x3ef0dc);
  }

  private updateCamera(dt: number, speedRatio: number): void {
    const isPortrait = this.camera.aspect < 0.95;
    const camDamp = 1 - Math.exp(-8.5 * dt);
    const camZ = (isPortrait ? 10.6 : 8.1) + (this.player.overdriveActive ? -0.6 : 0);
    const camY = (isPortrait ? 5.65 : 4.45) + this.player.y * 0.42;

    _targetPos.set(
      this.player.x * (isPortrait ? 0.72 : 0.62),
      camY,
      camZ
    );
    this.camera.position.lerp(_targetPos, camDamp);

    _targetLook.set(this.player.x * 0.38, 1.35 + this.player.y * 0.28, -19);
    _camLookCurrent.lerp(_targetLook, camDamp);

    // Trauma-squared rotational/offset shake on heavy impacts & overdrive
    const shake = this.trauma * this.trauma;
    if (shake > 0.001) {
      _vec3.set(
        (Math.random() * 2 - 1) * 0.55 * shake,
        (Math.random() * 2 - 1) * 0.42 * shake,
        0
      );
      this.camera.position.add(_vec3);
    }

    this.camera.lookAt(_camLookCurrent);

    // Subtle banking roll & FOV surge (automatically widened on narrow portrait phones so all 3 lanes stay visible)
    this.camera.rotation.z += -this.player.roll * 0.09;
    const baseFov = isPortrait
      ? Math.min(82, 60 / Math.pow(Math.max(0.42, this.camera.aspect), 0.38))
      : 60;
    const targetFov = baseFov + speedRatio * 7 + (this.player.overdriveActive ? 8 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private pushHudSnapshot(force: boolean): void {
    if (!force && this.disposed) return;
    const diff = computeDifficulty(this.stats.distance);
    const currentSpeed = diff.baseSpeed * (this.player.overdriveActive ? 1.42 : 1.0);
    this.callbacks.onHudUpdate({
      phase: this.phase,
      score: Math.floor(this.stats.score),
      distance: Math.floor(this.stats.distance),
      shards: this.stats.shards,
      combo: this.stats.combo,
      maxCombo: this.stats.maxCombo,
      smashes: this.stats.smashes,
      nearMisses: this.stats.nearMisses,
      hp: this.player.hp,
      maxHp: MAX_SHIELD_PIPS,
      boostCharge: Math.round(this.player.boostCharge),
      overdriveActive: this.player.overdriveActive,
      speedKmh: Math.round(currentSpeed * 3.6),
      revivedThisRun: this.stats.revivedThisRun,
      muted: this.audio.isEffectivelyMuted,
      damageFlash: this.damageFlash,
      calloutText: this.calloutText,
      calloutTone: this.calloutTone,
      calloutSeq: this.calloutSeq,
    });
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUpOrCancel);
    window.removeEventListener('pointercancel', this.onPointerUpOrCancel);
    this.resizeObserver?.disconnect();

    if (this.renderer) {
      this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
      if (this.onContextLostHandler) {
        this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostHandler);
      }
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
    }

    this.textures?.dispose();
    this.palette?.dispose();
    this.audio.dispose();
  }
}
