import * as THREE from 'three';
import { EntityKind, LIVERIES, LiveryId, TRACK_WIDTH } from './rules';
import { ProceduralTextureSet } from './textures';

export interface SkimmerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftFlame: THREE.Mesh;
  rightFlame: THREE.Mesh;
  auraMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  hullMaterial: THREE.MeshPhysicalMaterial;
  trimMaterial: THREE.MeshStandardMaterial;
  accentMaterial: THREE.MeshStandardMaterial;
  applyLivery: (liveryId: LiveryId) => void;
}

export interface SharedAssetPalette {
  limestone: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  obsidian: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  amberGlow: THREE.MeshStandardMaterial;
  crimsonGlow: THREE.MeshStandardMaterial;
  tealGlow: THREE.MeshStandardMaterial;
  gateRibbon: THREE.MeshBasicMaterial;
  contactShadowMat: THREE.MeshBasicMaterial;
  shadowGeo: THREE.PlaneGeometry;
  dispose: () => void;
}

export function createSharedPalette(textures: ProceduralTextureSet): SharedAssetPalette {
  const limestone = new THREE.MeshStandardMaterial({
    color: 0xe9dfd0,
    roughness: 0.78,
    metalness: 0.05,
    bumpMap: textures.deckBump,
    bumpScale: 0.04,
  });

  const terracotta = new THREE.MeshStandardMaterial({
    color: 0xc95f36,
    roughness: 0.68,
    metalness: 0.08,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: 0xdca54b,
    roughness: 0.24,
    metalness: 0.88,
  });

  const obsidian = new THREE.MeshStandardMaterial({
    color: 0x262c36,
    roughness: 0.36,
    metalness: 0.62,
  });

  const timber = new THREE.MeshStandardMaterial({
    color: 0x8f5d38,
    roughness: 0.82,
    metalness: 0.04,
  });

  const amberGlow = new THREE.MeshStandardMaterial({
    color: 0xffc857,
    emissive: 0xffa62b,
    emissiveIntensity: 0.85,
    roughness: 0.18,
    metalness: 0.25,
  });

  const crimsonGlow = new THREE.MeshStandardMaterial({
    color: 0xff5a3c,
    emissive: 0xff3b1f,
    emissiveIntensity: 1.15,
    roughness: 0.2,
    metalness: 0.2,
  });

  const tealGlow = new THREE.MeshStandardMaterial({
    color: 0x3ee8d2,
    emissive: 0x16bfa8,
    emissiveIntensity: 0.95,
    roughness: 0.16,
    metalness: 0.2,
  });

  const gateRibbon = new THREE.MeshBasicMaterial({
    color: 0xffd36e,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);

  return {
    limestone,
    terracotta,
    brass,
    obsidian,
    timber,
    amberGlow,
    crimsonGlow,
    tealGlow,
    gateRibbon,
    contactShadowMat,
    shadowGeo,
    dispose: () => {
      limestone.dispose();
      terracotta.dispose();
      brass.dispose();
      obsidian.dispose();
      timber.dispose();
      amberGlow.dispose();
      crimsonGlow.dispose();
      tealGlow.dispose();
      gateRibbon.dispose();
      contactShadowMat.dispose();
      shadowGeo.dispose();
    },
  };
}

/**
 * Composite 11-part Solar Skimmer hero vehicle with bottom-center grounding,
 * beveled extruded fuselage, smoked canopy, brushed brass intakes, and twin plasma thrusters.
 */
export function createSkimmerRig(
  palette: SharedAssetPalette,
  initialLivery: LiveryId,
  isSoftwareGl: boolean
): SkimmerRig {
  const spec = LIVERIES.find((l) => l.id === initialLivery) ?? LIVERIES[0];

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.56; // Hover clearance above deck
  root.add(bodyGroup);

  const hullMaterial = new THREE.MeshPhysicalMaterial({
    color: spec.hullColor,
    roughness: 0.34,
    metalness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const trimMaterial = new THREE.MeshStandardMaterial({
    color: spec.trimColor,
    roughness: 0.48,
    metalness: 0.18,
  });

  const accentMaterial = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.22,
    metalness: 0.88,
  });

  const canopyMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x16293a,
    roughness: 0.1,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: isSoftwareGl ? 0.82 : 0.88,
  });

  // 1. Primary sculpted beveled fuselage (ExtrudeGeometry)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 1.45);
  hullShape.lineTo(0.56, 0.35);
  hullShape.lineTo(0.68, -1.05);
  hullShape.lineTo(0.42, -1.38);
  hullShape.lineTo(-0.42, -1.38);
  hullShape.lineTo(-0.68, -1.05);
  hullShape.lineTo(-0.56, 0.35);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.translate(0, -0.14, 0);
  const hullMesh = new THREE.Mesh(hullGeo, hullMaterial);
  hullMesh.castShadow = !isSoftwareGl;
  hullMesh.receiveShadow = !isSoftwareGl;
  bodyGroup.add(hullMesh);

  // 2. Fore nose splitter & racing stripe
  const noseGeo = new THREE.BoxGeometry(0.46, 0.14, 1.05);
  const noseMesh = new THREE.Mesh(noseGeo, trimMaterial);
  noseMesh.position.set(0, 0.18, -0.62);
  noseMesh.rotation.x = 0.09;
  bodyGroup.add(noseMesh);

  // 3. Smoked glass aerodynamic cockpit canopy
  const canopyGeo = new THREE.CapsuleGeometry(0.32, 0.72, 6, 12);
  canopyGeo.rotateX(Math.PI / 2);
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMaterial);
  canopyMesh.scale.set(1.05, 0.65, 1.15);
  canopyMesh.position.set(0, 0.38, -0.05);
  bodyGroup.add(canopyMesh);

  // 4 & 5. Swept left & right wing pods + brass leading-edge rails
  const wingGeo = new THREE.BoxGeometry(0.74, 0.12, 1.18);
  const railGeo = new THREE.BoxGeometry(0.12, 0.16, 1.24);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, trimMaterial);
    wing.position.set(side * 0.88, 0.04, 0.22);
    wing.rotation.z = side * -0.14;
    wing.rotation.y = side * 0.18;
    wing.castShadow = !isSoftwareGl;
    bodyGroup.add(wing);

    const rail = new THREE.Mesh(railGeo, accentMaterial);
    rail.position.set(side * 1.22, 0.02, 0.28);
    rail.rotation.y = side * 0.18;
    bodyGroup.add(rail);
  }

  // 6. Rear dorsal stabilizer fin
  const finGeo = new THREE.BoxGeometry(0.08, 0.56, 0.78);
  const finMesh = new THREE.Mesh(finGeo, trimMaterial);
  finMesh.position.set(0, 0.44, 0.88);
  finMesh.rotation.x = -0.35;
  bodyGroup.add(finMesh);

  // 7 & 8. Twin lathe-profiled thruster cowlings + dynamic plasma flame cones
  const nozzlePoints = [
    new THREE.Vector2(0.18, 0),
    new THREE.Vector2(0.24, 0.15),
    new THREE.Vector2(0.2, 0.38),
    new THREE.Vector2(0.15, 0.42),
  ];
  const nozzleGeo = new THREE.LatheGeometry(nozzlePoints, 12);
  nozzleGeo.rotateX(Math.PI / 2);

  const flameGeo = new THREE.ConeGeometry(0.15, 0.95, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.48);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x3ef0dc,
    transparent: true,
    opacity: 0.9,
  });

  let leftFlame!: THREE.Mesh;
  let rightFlame!: THREE.Mesh;
  for (const side of [-1, 1]) {
    const nozzle = new THREE.Mesh(nozzleGeo, palette.obsidian);
    nozzle.position.set(side * 0.34, 0.08, 1.18);
    bodyGroup.add(nozzle);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(side * 0.34, 0.08, 1.38);
    bodyGroup.add(flame);
    if (side === -1) leftFlame = flame;
    else rightFlame = flame;
  }

  // 9. Undercarriage hover repulsor pads
  const repulsorGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.1, 10);
  for (const pz of [-0.75, 0.65]) {
    const pad = new THREE.Mesh(repulsorGeo, palette.tealGlow);
    pad.position.set(0, -0.18, pz);
    bodyGroup.add(pad);
  }

  // 10. Overdrive golden energy shield aura
  const auraGeo = new THREE.SphereGeometry(1.55, 16, 12);
  auraGeo.scale(0.92, 0.52, 1.25);
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xffc44d,
    transparent: true,
    opacity: 0.24,
    wireframe: false,
    depthWrite: false,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.set(0, 0.22, 0);
  auraMesh.visible = false;
  bodyGroup.add(auraMesh);

  // 11. Grounded contact shadow disc (always pinned at y = 0.025)
  const shadowMesh = new THREE.Mesh(palette.shadowGeo, palette.contactShadowMat);
  shadowMesh.scale.set(2.9, 1, 3.6);
  shadowMesh.position.y = 0.025;
  root.add(shadowMesh);

  const applyLivery = (liveryId: LiveryId) => {
    const next = LIVERIES.find((l) => l.id === liveryId) ?? LIVERIES[0];
    hullMaterial.color.setHex(next.hullColor);
    trimMaterial.color.setHex(next.trimColor);
    accentMaterial.color.setHex(next.accentColor);
  };

  return {
    root,
    bodyGroup,
    leftFlame,
    rightFlame,
    auraMesh,
    shadowMesh,
    hullMaterial,
    trimMaterial,
    accentMaterial,
    applyLivery,
  };
}

/**
 * Builds composite 3-7 part meshes for each gameplay entity kind, grounded at y = 0.
 */
export function createEntityMesh(
  kind: EntityKind,
  palette: SharedAssetPalette,
  isSoftwareGl: boolean
): THREE.Group {
  const group = new THREE.Group();

  switch (kind) {
    case 'low_barrier': {
      // Stepped limestone plinth + angled terracotta chevron slab + brass clamps + warning glow
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.34, 0.96), palette.limestone);
      base.position.y = 0.17;
      base.castShadow = !isSoftwareGl;
      group.add(base);

      const slab = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.88, 0.56), palette.terracotta);
      slab.position.y = 0.78;
      slab.castShadow = !isSoftwareGl;
      group.add(slab);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.16, 0.62), palette.amberGlow);
      strip.position.y = 1.06;
      group.add(strip);

      for (const sx of [-1.2, 1.2]) {
        const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.72), palette.brass);
        clamp.position.set(sx, 0.64, 0);
        group.add(clamp);
      }

      const sh = new THREE.Mesh(palette.shadowGeo, palette.contactShadowMat);
      sh.scale.set(3.2, 1, 1.6);
      sh.position.y = 0.02;
      group.add(sh);
      break;
    }

    case 'high_arch': {
      // Twin fluted limestone columns + high carved lintel + amber caution banner (duck/slam under!)
      for (const sx of [-1.42, 1.42]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 3.4, 8), palette.limestone);
        pillar.position.set(sx, 1.7, 0);
        pillar.castShadow = !isSoftwareGl;
        group.add(pillar);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.62), palette.brass);
        cap.position.set(sx, 3.35, 0);
        group.add(cap);
      }

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.15, 0.88), palette.terracotta);
      lintel.position.y = 2.68;
      lintel.castShadow = !isSoftwareGl;
      group.add(lintel);

      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 0.96), palette.amberGlow);
      bar.position.y = 1.98;
      group.add(bar);

      // Subtle downward chevron floor cue signaling "duck / stay low"
      const floorHint = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 1.2),
        new THREE.MeshBasicMaterial({
          color: 0xffc857,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        })
      );
      floorHint.rotation.x = -Math.PI / 2;
      floorHint.position.y = 0.025;
      group.add(floorHint);
      break;
    }

    case 'monolith': {
      // Stepped stone pedestal + tapered carved obelisk + brass inlay + crown crystal
      const ped = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.48, 1.8), palette.limestone);
      ped.position.y = 0.24;
      ped.castShadow = !isSoftwareGl;
      group.add(ped);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 1.02, 3.35, 6), palette.limestone);
      shaft.position.y = 2.12;
      shaft.castShadow = !isSoftwareGl;
      group.add(shaft);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.88, 0.36, 6), palette.terracotta);
      band.position.y = 2.4;
      group.add(band);

      const trimRing = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.08, 6, 12), palette.brass);
      trimRing.rotation.x = Math.PI / 2;
      trimRing.position.y = 3.6;
      group.add(trimRing);

      const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), palette.crimsonGlow);
      crown.position.y = 4.18;
      crown.name = 'spinPart';
      group.add(crown);

      const sh = new THREE.Mesh(palette.shadowGeo, palette.contactShadowMat);
      sh.scale.set(2.8, 1, 2.4);
      sh.position.y = 0.02;
      group.add(sh);
      break;
    }

    case 'patrol_drone': {
      // Hovering 5-part obsidian & brass sentinel with rotating gyro + telegraph scanner eye
      const bodyHolder = new THREE.Group();
      bodyHolder.position.y = 1.4;
      bodyHolder.name = 'hoverBody';
      group.add(bodyHolder);

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.76, 1), palette.obsidian);
      core.scale.set(1.15, 0.72, 1.15);
      core.castShadow = !isSoftwareGl;
      bodyHolder.add(core);

      const gyro = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.09, 6, 16), palette.brass);
      gyro.rotation.x = Math.PI / 2;
      gyro.name = 'spinPart';
      bodyHolder.add(gyro);

      const eyeMat = palette.crimsonGlow.clone();
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), eyeMat);
      eye.position.set(0, 0, 0.74);
      eye.name = 'telegraphEye';
      bodyHolder.add(eye);

      for (const sx of [-0.92, 0.92]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.56, 8), palette.terracotta);
        pod.position.set(sx, -0.05, 0);
        bodyHolder.add(pod);
      }

      // Telegraph ground ring
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.7, 1.18, 18),
        new THREE.MeshBasicMaterial({
          color: 0xff5a3c,
          transparent: true,
          opacity: 0.3,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      ring.name = 'telegraphRing';
      group.add(ring);
      break;
    }

    case 'roller_charger': {
      // Heavy bronze-banded stone drum that rolls toward the player + lane warning stripe
      const drumGroup = new THREE.Group();
      drumGroup.position.y = 1.02;
      drumGroup.name = 'rollDrum';
      group.add(drumGroup);

      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 2.25, 14), palette.terracotta);
      drum.rotation.z = Math.PI / 2;
      drum.castShadow = !isSoftwareGl;
      drumGroup.add(drum);

      for (const sx of [-0.82, 0, 0.82]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 1.04, 0.2, 14), palette.brass);
        band.rotation.z = Math.PI / 2;
        band.position.x = sx;
        drumGroup.add(band);
      }

      for (const sx of [-1.18, 1.18]) {
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 8), palette.obsidian);
        hub.rotation.z = Math.PI / 2;
        hub.position.x = sx;
        drumGroup.add(hub);
      }

      // Forward oncoming ground warning strip
      const stripe = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6, 11.5),
        new THREE.MeshBasicMaterial({
          color: 0xff5a3c,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, 0.028, 6.2);
      group.add(stripe);
      break;
    }

    case 'launch_ramp': {
      // Angled timber & limestone launch wedge + side brass trusses + glowing boost chevrons
      const rampShape = new THREE.Shape();
      rampShape.moveTo(0, 0);
      rampShape.lineTo(4.1, 0);
      rampShape.lineTo(4.1, 1.05);
      rampShape.closePath();

      const rampGeo = new THREE.ExtrudeGeometry(rampShape, {
        depth: 2.5,
        bevelEnabled: false,
      });
      rampGeo.translate(-2.05, 0, -1.25);
      rampGeo.rotateY(Math.PI / 2);

      const wedge = new THREE.Mesh(rampGeo, palette.timber);
      wedge.castShadow = !isSoftwareGl;
      wedge.receiveShadow = !isSoftwareGl;
      group.add(wedge);

      for (const sx of [-1.28, 1.28]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 4.2), palette.brass);
        rail.position.set(sx, 0.56, 0);
        rail.rotation.x = 0.245;
        group.add(rail);
      }

      for (let i = 0; i < 3; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.07, 0.32), palette.amberGlow);
        const zOff = 1.15 - i * 1.15;
        const yOff = 0.26 + i * 0.28;
        bar.position.set(0, yOff, zOff);
        bar.rotation.x = 0.245;
        group.add(bar);
      }
      break;
    }

    case 'boost_gate': {
      // Tall ceremonial brass & limestone solar archway with shimmering energy ribbon
      for (const sx of [-1.45, 1.45]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.1, 0.52), palette.limestone);
        pylon.position.set(sx, 2.05, 0);
        group.add(pylon);

        const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 0.58), palette.amberGlow);
        inlay.position.set(sx, 2.05, 0);
        group.add(inlay);
      }

      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.16, 8, 20, Math.PI), palette.brass);
      arch.position.set(0, 3.9, 0);
      group.add(arch);

      const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.9), palette.gateRibbon);
      ribbon.position.set(0, 2.05, 0);
      group.add(ribbon);
      break;
    }

    case 'repair_orb': {
      const holder = new THREE.Group();
      holder.name = 'spinPart';
      group.add(holder);

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), palette.tealGlow);
      holder.add(core);

      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.06, 6, 16), palette.limestone);
      ring1.rotation.x = Math.PI / 3;
      holder.add(ring1);

      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.06, 6, 16), palette.brass);
      ring2.rotation.y = Math.PI / 3;
      holder.add(ring2);
      break;
    }

    case 'shard':
    default: {
      const holder = new THREE.Group();
      holder.name = 'spinPart';
      group.add(holder);

      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), palette.amberGlow);
      gem.scale.set(0.82, 1.26, 0.82);
      holder.add(gem);

      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 6, 14), palette.brass);
      halo.rotation.x = Math.PI / 2;
      holder.add(halo);
      break;
    }
  }

  return group;
}

/**
 * Builds one repeating 36m sunlit coastal viaduct segment with deck, parapets,
 * brass lamp bollards, and deep stone support arches descending toward the sea.
 */
export function createViaductSegment(
  segmentLength: number,
  textures: ProceduralTextureSet,
  palette: SharedAssetPalette,
  isSoftwareGl: boolean
): THREE.Group {
  const seg = new THREE.Group();

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Never darken mapped albedo
    map: textures.deckColor,
    bumpMap: textures.deckBump,
    bumpScale: 0.05,
    roughness: 0.72,
    metalness: 0.06,
  });

  // Main deck slab (top surface at y = 0)
  const deckGeo = new THREE.BoxGeometry(TRACK_WIDTH, 1.1, segmentLength);
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.y = -0.55;
  deckMesh.receiveShadow = !isSoftwareGl;
  seg.add(deckMesh);

  // Left & right stone parapets + brass bollards
  const parapetGeo = new THREE.BoxGeometry(0.68, 0.85, segmentLength);
  const copingGeo = new THREE.BoxGeometry(0.84, 0.16, segmentLength);
  const bollardGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.1, 8);
  const lanternGeo = new THREE.OctahedronGeometry(0.18, 0);

  for (const side of [-1, 1]) {
    const px = side * (TRACK_WIDTH * 0.5 + 0.32);
    const parapet = new THREE.Mesh(parapetGeo, palette.limestone);
    parapet.position.set(px, 0.34, 0);
    parapet.receiveShadow = !isSoftwareGl;
    seg.add(parapet);

    const coping = new THREE.Mesh(copingGeo, palette.terracotta);
    coping.position.set(px, 0.82, 0);
    seg.add(coping);

    for (const bz of [-segmentLength * 0.25, segmentLength * 0.25]) {
      const bollard = new THREE.Mesh(bollardGeo, palette.limestone);
      bollard.position.set(px, 1.15, bz);
      seg.add(bollard);

      const lantern = new THREE.Mesh(lanternGeo, palette.amberGlow);
      lantern.position.set(px, 1.82, bz);
      seg.add(lantern);
    }
  }

  // Deep limestone support piers descending into the coastal waters below
  const pierGeo = new THREE.BoxGeometry(2.6, 26, 3.2);
  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(pierGeo, palette.limestone);
    pier.position.set(side * (TRACK_WIDTH * 0.36), -14.1, 0);
    seg.add(pier);
  }

  // Cross-arch beam under the viaduct
  const beam = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH + 0.6, 1.6, 2.8), palette.terracotta);
  beam.position.set(0, -1.9, 0);
  seg.add(beam);

  return seg;
}

/**
 * Builds sculpted outdoor terracotta coastal mesa cliffs + InstancedMesh Mediterranean pines
 * so the outdoor world stretches naturally to the sunlit horizon fog (never a floating box!).
 */
export function createCoastalCanyonProps(
  textures: ProceduralTextureSet,
  palette: SharedAssetPalette
): {
  cliffGroups: THREE.Group[];
  citadelLandmark: THREE.Group;
  cloudsGroup: THREE.Group;
  seaMesh: THREE.Mesh;
} {
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rockColor,
    bumpMap: textures.rockBump,
    bumpScale: 0.25,
    roughness: 0.86,
    metalness: 0.04,
  });

  const cliffGroups: THREE.Group[] = [];
  const pineTrunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.4, 6);
  const pineCanopyGeo = new THREE.DodecahedronGeometry(1.35, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4730, roughness: 0.9 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });

  // Create 8 recycleable craggy coastal sea-cliff headlands (4 left, 4 right) with open ocean vistas
  const cragGeo = new THREE.DodecahedronGeometry(11, 1);
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const g = new THREE.Group();
    const zPos = -Math.floor(i / 2) * 58 + 6;
    const xDist = 31 + (i % 3) * 9;
    g.position.set(side * xDist, -26, zPos);

    // Sculpted layered headland: broad sea-carved crag base + terraced mesa cap + flanking outcrop
    const h1 = 27 + (i % 3) * 8;
    const baseCrag = new THREE.Mesh(cragGeo, rockMat);
    baseCrag.scale.set(1.45, h1 / 14, 1.85);
    baseCrag.position.set(side * 2, h1 * 0.44, 0);
    baseCrag.rotation.set(0.15, i * 0.9, side * 0.12);
    g.add(baseCrag);

    const plateau = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 12.6, h1 * 0.65, 7), rockMat);
    plateau.scale.set(1.15, 1, 1.35);
    plateau.position.set(side * 5.5, h1 * 0.62, 6);
    plateau.rotation.y = i * 1.15;
    g.add(plateau);

    const seaSpur = new THREE.Mesh(cragGeo, rockMat);
    seaSpur.scale.set(0.85, 0.95, 1.15);
    seaSpur.position.set(-side * 7.5, 9, -8);
    seaSpur.rotation.set(0.2, i * 1.6, 0.1);
    g.add(seaSpur);

    const topY = h1 * 0.94;

    // Coastal whitewashed Mediterranean watchtower perched on alternating headlands
    if (i % 2 === 0) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.3, 7.2, 8), palette.limestone);
      tower.position.set(side * 3.5, topY + 3.4, 4);
      g.add(tower);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 2.4, 8), palette.terracotta);
      roof.position.set(side * 3.5, topY + 8.0, 4);
      g.add(roof);
    }

    // Instanced Mediterranean stone pines along headland crest (subtle scale & tint variation)
    const treeCount = 7;
    const trunks = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, treeCount);
    const canopies = new THREE.InstancedMesh(pineCanopyGeo, canopyMat, treeCount);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    for (let t = 0; t < treeCount; t++) {
      const ang = (t / treeCount) * Math.PI * 2 + i;
      const rad = 2.8 + (t % 3) * 2.2;
      const tx = side * 5.2 + Math.cos(ang) * rad;
      const tz = 5.5 + Math.sin(ang) * rad;
      const sc = 0.85 + ((t * 17 + i * 7) % 30) / 100; // ±15% variation

      dummy.position.set(tx, topY + 0.9 * sc, tz);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set(0, ang, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(t, dummy.matrix);

      dummy.position.set(tx, topY + 2.65 * sc, tz);
      dummy.scale.set(sc * 1.35, sc * 0.68, sc * 1.35);
      dummy.updateMatrix();
      canopies.setMatrixAt(t, dummy.matrix);

      tint.setHSL(0.32 + (t % 3) * 0.025, 0.46, 0.25 + (t % 2) * 0.06);
      canopies.setColorAt(t, tint);
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    canopies.computeBoundingSphere();

    g.add(trunks);
    g.add(canopies);
    cliffGroups.push(g);
  }

  // Tall Horizon Landmark: Suncrest Beacon Citadel framed ahead with golden sun halo
  const citadelLandmark = new THREE.Group();
  citadelLandmark.position.set(0, -18, -195);

  const islandBase = new THREE.Mesh(cragGeo, rockMat);
  islandBase.scale.set(2.4, 1.35, 2.0);
  islandBase.position.y = 10;
  citadelLandmark.add(islandBase);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5.4, 46, 10), palette.limestone);
  spire.position.y = 40;
  citadelLandmark.add(spire);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(4.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), palette.terracotta);
  dome.position.y = 63;
  citadelLandmark.add(dome);

  const solarRing = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.72, 8, 24), palette.brass);
  solarRing.position.y = 63;
  solarRing.rotation.x = 0.22;
  solarRing.name = 'horizonRing';
  citadelLandmark.add(solarRing);

  const beaconCore = new THREE.Mesh(new THREE.OctahedronGeometry(3.4, 0), palette.amberGlow);
  beaconCore.position.y = 70;
  beaconCore.name = 'horizonBeacon';
  citadelLandmark.add(beaconCore);

  // Warm golden sun disc rising behind the coastal horizon
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(24, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe6a3, fog: false })
  );
  sunDisc.position.set(42, 78, -65);
  citadelLandmark.add(sunDisc);

  // Sculpted sunlit clouds drifting gently across the coastal sky
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xfff8ee,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.88,
  });
  const puffGeo = new THREE.DodecahedronGeometry(4.2, 1);

  for (let c = 0; c < 10; c++) {
    const cloud = new THREE.Group();
    const cx = -95 + (c * 23) % 190;
    const cy = 26 + (c % 4) * 7;
    const cz = -40 - c * 18;
    cloud.position.set(cx, cy, cz);

    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.position.set((p - 1) * 4.4, p === 1 ? 1.2 : 0, (p % 2) * 1.4);
      puff.scale.set(1.5, 0.55, 0.95);
      cloud.add(puff);
    }
    cloudsGroup.add(cloud);
  }

  // Expansive shimmering Aegean coastal sea below the viaduct
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.waterColor,
    roughness: 0.28,
    metalness: 0.18,
  });
  const seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), seaMat);
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(0, -25, -120);

  return { cliffGroups, citadelLandmark, cloudsGroup, seaMesh };
}
