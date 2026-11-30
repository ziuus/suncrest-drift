import * as THREE from 'three';

export interface ProceduralTextureSet {
  deckColor: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  rockColor: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  waterColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Sunlit Limestone Viaduct Deck with inlaid brass lane markers
  const [deckCanvas, dCtx] = makeCanvas(512, 512);
  dCtx.fillStyle = '#B8A082';
  dCtx.fillRect(0, 0, 512, 512);

  // Warm sun-baked travertine stone pavers with rich tonal variety
  const rows = 8;
  const cols = 6;
  const cellW = 512 / cols;
  const cellH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const shade = 178 + ((r * 13 + c * 29) % 20) - 10;
      dCtx.fillStyle = `rgb(${shade}, ${shade - 16}, ${shade - 36})`;
      dCtx.fillRect(c * cellW + offset + 2, r * cellH + 2, cellW - 4, cellH - 4);
    }
  }

  // Sun-baked masonry mortar lines
  dCtx.strokeStyle = 'rgba(72, 54, 38, 0.42)';
  dCtx.lineWidth = 2.5;
  for (let r = 0; r <= rows; r++) {
    dCtx.beginPath();
    dCtx.moveTo(0, r * cellH);
    dCtx.lineTo(512, r * cellH);
    dCtx.stroke();
  }

  // Sidewalk curb shoulders (left & right outer strips)
  dCtx.fillStyle = '#927B60';
  dCtx.fillRect(0, 0, 48, 512);
  dCtx.fillRect(464, 0, 48, 512);
  dCtx.fillStyle = '#B84D28';
  dCtx.fillRect(44, 0, 10, 512);
  dCtx.fillRect(458, 0, 10, 512);

  // Two inlaid brass lane divider strips separating the 3 broad racing lanes
  const laneDivider1 = 512 * (1 / 3);
  const laneDivider2 = 512 * (2 / 3);
  for (const lx of [laneDivider1, laneDivider2]) {
    dCtx.fillStyle = '#5C4321';
    dCtx.fillRect(lx - 8, 0, 16, 512);
    dCtx.fillStyle = '#ECC064';
    for (let y = 12; y < 512; y += 64) {
      dCtx.fillRect(lx - 4, y, 8, 38);
    }
  }

  // Subtle center chevron guide marks
  dCtx.fillStyle = 'rgba(244, 198, 106, 0.32)';
  for (const laneCenter of [512 * (1 / 6), 512 * 0.5, 512 * (5 / 6)]) {
    for (let y = 32; y < 512; y += 128) {
      dCtx.beginPath();
      dCtx.moveTo(laneCenter, y);
      dCtx.lineTo(laneCenter - 16, y + 20);
      dCtx.lineTo(laneCenter - 10, y + 26);
      dCtx.lineTo(laneCenter, y + 12);
      dCtx.lineTo(laneCenter + 10, y + 26);
      dCtx.lineTo(laneCenter + 16, y + 20);
      dCtx.closePath();
      dCtx.fill();
    }
  }

  const deckColor = new THREE.CanvasTexture(deckCanvas);
  deckColor.colorSpace = THREE.SRGBColorSpace;
  deckColor.wrapS = THREE.RepeatWrapping;
  deckColor.wrapT = THREE.RepeatWrapping;
  deckColor.repeat.set(1, 3);
  deckColor.anisotropy = maxAnisotropy;

  // Deck Bump Map (Linear NoColorSpace)
  const [deckBumpCanvas, dbCtx] = makeCanvas(256, 256);
  dbCtx.fillStyle = '#909090';
  dbCtx.fillRect(0, 0, 256, 256);
  dbCtx.strokeStyle = '#383838';
  dbCtx.lineWidth = 2;
  for (let r = 0; r <= 8; r++) {
    dbCtx.beginPath();
    dbCtx.moveTo(0, r * 32);
    dbCtx.lineTo(256, r * 32);
    dbCtx.stroke();
  }
  for (let i = 0; i < 600; i++) {
    const px = (i * 73) % 256;
    const py = (i * 139) % 256;
    const g = 110 + ((i * 29) % 60);
    dbCtx.fillStyle = `rgb(${g},${g},${g})`;
    dbCtx.fillRect(px, py, 3, 3);
  }
  const deckBump = new THREE.CanvasTexture(deckBumpCanvas);
  deckBump.wrapS = THREE.RepeatWrapping;
  deckBump.wrapT = THREE.RepeatWrapping;
  deckBump.repeat.set(1, 3);

  // 2. Stratified Terracotta Sandstone Canyon Cliff Texture
  const [rockCanvas, rCtx] = makeCanvas(256, 256);
  const rockGrad = rCtx.createLinearGradient(0, 0, 0, 256);
  rockGrad.addColorStop(0, '#D48C5E');
  rockGrad.addColorStop(0.28, '#BC6D45');
  rockGrad.addColorStop(0.55, '#D09464');
  rockGrad.addColorStop(0.8, '#A95C3A');
  rockGrad.addColorStop(1, '#8C4B32');
  rCtx.fillStyle = rockGrad;
  rCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 7) {
    rCtx.fillStyle = y % 14 === 0 ? 'rgba(255, 224, 186, 0.16)' : 'rgba(72, 34, 22, 0.16)';
    rCtx.fillRect(0, y, 256, 3);
  }
  const rockColor = new THREE.CanvasTexture(rockCanvas);
  rockColor.colorSpace = THREE.SRGBColorSpace;
  rockColor.wrapS = THREE.RepeatWrapping;
  rockColor.wrapT = THREE.RepeatWrapping;
  rockColor.anisotropy = maxAnisotropy;

  const [rockBumpCanvas, rbCtx] = makeCanvas(256, 256);
  rbCtx.fillStyle = '#808080';
  rbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 6) {
    const v = 90 + ((y * 19) % 90);
    rbCtx.fillStyle = `rgb(${v},${v},${v})`;
    rbCtx.fillRect(0, y, 256, 4);
  }
  const rockBump = new THREE.CanvasTexture(rockBumpCanvas);
  rockBump.wrapS = THREE.RepeatWrapping;
  rockBump.wrapT = THREE.RepeatWrapping;

  // 3. Coastal Aegean Sea Surface Texture
  const [waterCanvas, wCtx] = makeCanvas(256, 256);
  wCtx.fillStyle = '#1E7E9C';
  wCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const x = (i * 47) % 256;
    const y = (i * 83) % 256;
    const w = 18 + (i % 24);
    wCtx.fillStyle = i % 3 === 0 ? 'rgba(173, 238, 250, 0.24)' : 'rgba(18, 92, 120, 0.25)';
    wCtx.fillRect(x, y, w, 3);
  }
  const waterColor = new THREE.CanvasTexture(waterCanvas);
  waterColor.colorSpace = THREE.SRGBColorSpace;
  waterColor.wrapS = THREE.RepeatWrapping;
  waterColor.wrapT = THREE.RepeatWrapping;
  waterColor.repeat.set(14, 20);

  // 4. Soft Radial Contact Shadow Disc
  const [shadowCanvas, sCtx] = makeCanvas(128, 128);
  const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(18, 22, 28, 0.65)');
  sGrad.addColorStop(0.55, 'rgba(18, 22, 28, 0.30)');
  sGrad.addColorStop(1, 'rgba(18, 22, 28, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  return {
    deckColor,
    deckBump,
    rockColor,
    rockBump,
    waterColor,
    contactShadow,
    dispose: () => {
      deckColor.dispose();
      deckBump.dispose();
      rockColor.dispose();
      rockBump.dispose();
      waterColor.dispose();
      contactShadow.dispose();
    },
  };
}
