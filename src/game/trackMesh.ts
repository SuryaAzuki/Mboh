import * as THREE from 'three';
import {
  CircuitData,
  CURB_WIDTH,
  GRAVEL_WIDTH,
  isInsideCircuitLoop,
  projectToTrack,
  sampleTrackAtS,
  START_LINE_S,
  TRACK_HALF_WIDTH,
  WORLD_BOUNDARY_RADIUS,
} from './trackMath';
import type { ProceduralTextures } from './textures';
import { buildTracksideLayout, isInsideTireBarrierZone } from './tracksideLayout';
import type { RainPatch, SolidCollider } from './types';

export interface TrackWorld {
  group: THREE.Group;
  startLights: THREE.Mesh[];
  colliders: SolidCollider[];
  setStartLights: (litCount: number, allGreen?: boolean) => void;
  syncRainPatches: (patches: RainPatch[], rainIntensity: number) => void;
  updateCrowd: (timeSec: number, focusX: number, focusZ: number) => void;
  updateMarshals: (timeSec: number, preRaceActive: boolean) => void;
  updateAdboards: (timeSec: number) => void;
  dispose: () => void;
}

const _crowdDummy = new THREE.Object3D();

function buildRibbonGeometry(
  circuit: CircuitData,
  innerOffset: number,
  outerOffset: number,
  y: number,
  uTile: number,
  vRepeatPerMeter: number,
): THREE.BufferGeometry {
  const { samples, totalLength } = circuit;
  const count = samples.length;
  const positions = new Float32Array((count + 1) * 2 * 3);
  const normals = new Float32Array((count + 1) * 2 * 3);
  const uvs = new Float32Array((count + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= count; i++) {
    const smp = samples[i % count];
    const s = i === count ? totalLength : smp.s;

    const ix = smp.x + smp.nx * innerOffset;
    const iz = smp.z + smp.nz * innerOffset;
    const ox = smp.x + smp.nx * outerOffset;
    const oz = smp.z + smp.nz * outerOffset;

    const vBase = i * 2;
    positions[vBase * 3] = ix;
    positions[vBase * 3 + 1] = y;
    positions[vBase * 3 + 2] = iz;

    positions[(vBase + 1) * 3] = ox;
    positions[(vBase + 1) * 3 + 1] = y;
    positions[(vBase + 1) * 3 + 2] = oz;

    normals[vBase * 3] = 0;
    normals[vBase * 3 + 1] = 1;
    normals[vBase * 3 + 2] = 0;
    normals[(vBase + 1) * 3] = 0;
    normals[(vBase + 1) * 3 + 1] = 1;
    normals[(vBase + 1) * 3 + 2] = 0;

    const vCoord = s * vRepeatPerMeter;
    uvs[vBase * 2] = 0;
    uvs[vBase * 2 + 1] = vCoord;
    uvs[(vBase + 1) * 2] = uTile;
    uvs[(vBase + 1) * 2 + 1] = vCoord;

    if (i < count) {
      const a = vBase;
      const b = vBase + 1;
      const c = vBase + 2;
      const d = vBase + 3;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Helper to build a realistic tiered grandstand ("Tribun") facing the track.
// `trackDirectionSign`: +1 if track center is toward local +X, -1 if track center is toward local -X.
function buildGrandstand(
  lengthZ: number,
  trackDirectionSign: 1 | -1,
  seatColorHex: number,
  canopyColorHex: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const stand = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 });
  const seatMat = new THREE.MeshStandardMaterial({ color: seatColorHex, roughness: 0.52 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.8 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: canopyColorHex, roughness: 0.42, metalness: 0.15 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.6 });
  disposables.push(concreteMat, seatMat, steelMat, canopyMat, railMat);

  // Solid front concrete safety wall facing the track
  const frontWallGeo = new THREE.BoxGeometry(0.5, 1.5, lengthZ);
  const frontWall = new THREE.Mesh(frontWallGeo, railMat);
  frontWall.position.set(trackDirectionSign * 1.4, 0.75, 0);
  stand.add(frontWall);
  disposables.push(frontWallGeo);

  // Solid concrete side walls enclosing grandstand structure
  const sideWallGeo = new THREE.BoxGeometry(11.8, 5.4, 0.45);
  const leftEndWall = new THREE.Mesh(sideWallGeo, concreteMat);
  leftEndWall.position.set(-trackDirectionSign * 4.6, 2.7, -lengthZ * 0.5);
  const rightEndWall = new THREE.Mesh(sideWallGeo, concreteMat);
  rightEndWall.position.set(-trackDirectionSign * 4.6, 2.7, lengthZ * 0.5);
  stand.add(leftEndWall, rightEndWall);
  disposables.push(sideWallGeo);

  // 5 stepped seating tiers climbing AWAY from the track (-trackDirectionSign)
  const tierGeo = new THREE.BoxGeometry(2.6, 1.15, lengthZ);
  const seatRowGeo = new THREE.BoxGeometry(1.1, 0.32, lengthZ - 1.2);
  disposables.push(tierGeo, seatRowGeo);

  for (let t = 0; t < 5; t++) {
    const xPos = -trackDirectionSign * t * 2.3;
    const yBase = 0.6 + t * 1.15;

    const step = new THREE.Mesh(tierGeo, concreteMat);
    step.position.set(xPos, yBase, 0);
    step.castShadow = true;
    step.receiveShadow = true;
    stand.add(step);

    const seats = new THREE.Mesh(seatRowGeo, seatMat);
    seats.position.set(xPos + trackDirectionSign * 0.35, yBase + 0.72, 0);
    stand.add(seats);
  }

  // Rear structural wall & steel columns supporting cantilevered grandstand roof
  const backX = -trackDirectionSign * 10.6;
  const backWallGeo = new THREE.BoxGeometry(0.55, 8.8, lengthZ);
  const backWall = new THREE.Mesh(backWallGeo, concreteMat);
  backWall.position.set(backX, 4.4, 0);
  stand.add(backWall);
  disposables.push(backWallGeo);

  const colGeo = new THREE.CylinderGeometry(0.22, 0.26, 9.6, 8);
  disposables.push(colGeo);
  for (let c = -2; c <= 2; c++) {
    const col = new THREE.Mesh(colGeo, steelMat);
    col.position.set(backX + trackDirectionSign * 0.8, 4.8, (c / 2) * (lengthZ * 0.44));
    stand.add(col);
  }

  // Cantilevered canopy sloping cleanly over the spectators toward the track
  const canopyGeo = new THREE.BoxGeometry(13.5, 0.38, lengthZ + 2);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(-trackDirectionSign * 4.5, 9.3, 0);
  canopy.rotation.z = trackDirectionSign * 0.12;
  canopy.castShadow = true;
  stand.add(canopy);
  disposables.push(canopyGeo);

  return stand;
}

export function createTrackWorld(circuit: CircuitData, textures: ProceduralTextures): TrackWorld {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const isPhillips = circuit.id === 'phillips_island';

  // 1. Sunlit countryside grass terrain (clip eastern/southern ocean boundary on Phillips Island so Bass Strait water stays visible)
  const groundGeo = isPhillips ? new THREE.PlaneGeometry(2460, 2460) : new THREE.PlaneGeometry(3400, 3400);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.grassMap,
    roughness: 0.92,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  if (isPhillips) {
    // Peninsula covers x = [-1715 .. +745], z = [-1715 .. +745]; beyond x>745 and z>745 is Bass Strait ocean
    ground.position.set(-485, -0.18, -485);
  } else {
    ground.position.y = -0.18;
  }
  ground.receiveShadow = true;
  group.add(ground);
  disposables.push(groundGeo, groundMat);

  // 2. Gravel run-off apron around track perimeter
  const gravelMat = new THREE.MeshStandardMaterial({
    map: textures.gravelMap,
    roughness: 0.95,
    metalness: 0.0,
  });
  const gravelGeo = buildRibbonGeometry(
    circuit,
    -(TRACK_HALF_WIDTH + CURB_WIDTH + GRAVEL_WIDTH),
    TRACK_HALF_WIDTH + CURB_WIDTH + GRAVEL_WIDTH,
    -0.08,
    4,
    0.18,
  );
  const gravelMesh = new THREE.Mesh(gravelGeo, gravelMat);
  gravelMesh.receiveShadow = true;
  group.add(gravelMesh);
  disposables.push(gravelGeo, gravelMat);

  // 3. Main MotoGP Asphalt Surface
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.035,
    roughness: 0.72,
    metalness: 0.06,
  });
  const asphaltGeo = buildRibbonGeometry(circuit, -TRACK_HALF_WIDTH, TRACK_HALF_WIDTH, 0.0, 1, 0.08);
  const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);
  disposables.push(asphaltGeo, asphaltMat);

  // 4. Red & White FIA Curbing along both sides
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.curbMap,
    roughness: 0.58,
    metalness: 0.05,
  });
  const leftCurbGeo = buildRibbonGeometry(circuit, -(TRACK_HALF_WIDTH + CURB_WIDTH), -TRACK_HALF_WIDTH, 0.03, 1, 0.35);
  const rightCurbGeo = buildRibbonGeometry(circuit, TRACK_HALF_WIDTH, TRACK_HALF_WIDTH + CURB_WIDTH, 0.03, 1, 0.35);
  const leftCurb = new THREE.Mesh(leftCurbGeo, curbMat);
  const rightCurb = new THREE.Mesh(rightCurbGeo, curbMat);
  leftCurb.receiveShadow = true;
  rightCurb.receiveShadow = true;
  group.add(leftCurb, rightCurb);
  disposables.push(leftCurbGeo, rightCurbGeo, curbMat);

  // 4b. Colorful Painted FIA Corner Runoff Aprons on Sharp Turns
  {
    const apronPositions: number[] = [];
    const apronNormals: number[] = [];
    const apronUvs: number[] = [];
    const apronIndices: number[] = [];
    const apronInner = TRACK_HALF_WIDTH + CURB_WIDTH;
    const apronOuter = apronInner + 3.2;
    const samples = circuit.samples;
    const n = samples.length;

    let quadCount = 0;
    for (let i = 0; i < n; i++) {
      const a = samples[i];
      if (Math.abs(a.curvature) < 0.0041) continue;
      const b = samples[(i + 1) % n];
      const sideSign = a.curvature >= 0 ? -1 : 1; // outside of the bend
      const baseV = quadCount * 4;

      const axIn = a.x + a.nx * apronInner * sideSign;
      const azIn = a.z + a.nz * apronInner * sideSign;
      const axOut = a.x + a.nx * apronOuter * sideSign;
      const azOut = a.z + a.nz * apronOuter * sideSign;

      const bxIn = b.x + b.nx * apronInner * sideSign;
      const bzIn = b.z + b.nz * apronInner * sideSign;
      const bxOut = b.x + b.nx * apronOuter * sideSign;
      const bzOut = b.z + b.nz * apronOuter * sideSign;

      apronPositions.push(
        axIn, 0.022, azIn,
        axOut, 0.022, azOut,
        bxIn, 0.022, bzIn,
        bxOut, 0.022, bzOut,
      );
      for (let k = 0; k < 4; k++) apronNormals.push(0, 1, 0);
      const v0 = a.s * 0.24;
      const v1 = (a.s + circuit.totalLength / n) * 0.24;
      apronUvs.push(0, v0, 1, v0, 0, v1, 1, v1);
      apronIndices.push(baseV, baseV + 1, baseV + 2, baseV + 1, baseV + 3, baseV + 2);
      quadCount++;
    }

    if (quadCount > 0) {
      const apronGeo = new THREE.BufferGeometry();
      apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(apronPositions, 3));
      apronGeo.setAttribute('normal', new THREE.Float32BufferAttribute(apronNormals, 3));
      apronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(apronUvs, 2));
      apronGeo.setIndex(apronIndices);
      const apronMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.runoffApronMap,
        roughness: 0.62,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      const apronMesh = new THREE.Mesh(apronGeo, apronMat);
      apronMesh.receiveShadow = true;
      group.add(apronMesh);
      disposables.push(apronGeo, apronMat);
    }
  }

  // 5. Checkered Start/Finish Line Strip + Painted Starting Grid Boxes
  const startSample = sampleTrackAtS(circuit, START_LINE_S);
  const startHeading = Math.atan2(startSample.tx, startSample.tz);

  const finishLineGeo = new THREE.PlaneGeometry(TRACK_HALF_WIDTH * 2, 2.4);
  finishLineGeo.rotateX(-Math.PI / 2);
  const finishLineMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.checkeredMap,
    roughness: 0.55,
  });
  const finishLine = new THREE.Mesh(finishLineGeo, finishLineMat);
  finishLine.position.set(startSample.x, 0.04, startSample.z);
  finishLine.rotation.y = startHeading;
  finishLine.receiveShadow = true;
  group.add(finishLine);
  disposables.push(finishLineGeo, finishLineMat);

  // Starting grid white U-brackets for 22 3-wide MotoGP grid slots
  const gridLineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const gridFrontGeo = new THREE.PlaneGeometry(1.7, 0.16);
  gridFrontGeo.rotateX(-Math.PI / 2);
  const gridSideGeo = new THREE.PlaneGeometry(0.14, 1.8);
  gridSideGeo.rotateX(-Math.PI / 2);
  disposables.push(gridLineMat, gridFrontGeo, gridSideGeo);

  for (let slot = 0; slot < 22; slot++) {
    const row = Math.floor(slot / 3);
    const col = slot % 3;
    const sBack = START_LINE_S - 10 - row * 6.5 - col * 1.1 + 1.0;
    const lat = (col - 1) * 3.8;
    const smp = sampleTrackAtS(circuit, sBack);
    const box = new THREE.Group();
    box.position.set(smp.x + smp.nx * lat, 0.035, smp.z + smp.nz * lat);
    box.rotation.y = Math.atan2(smp.tx, smp.tz);
    const front = new THREE.Mesh(gridFrontGeo, gridLineMat);
    const leftSide = new THREE.Mesh(gridSideGeo, gridLineMat);
    leftSide.position.set(-0.78, 0, -0.85);
    const rightSide = new THREE.Mesh(gridSideGeo, gridLineMat);
    rightSide.position.set(0.78, 0, -0.85);
    box.add(front, leftSide, rightSide);
    group.add(box);
  }

  // 6. Start/Finish Steel Truss Gantry Arch + Branded Banner + 5 Start Lights
  const gantry = new THREE.Group();
  gantry.position.set(startSample.x, 0, startSample.z);
  gantry.rotation.y = startHeading;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.85 });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.gantryBannerMap,
    roughness: 0.42,
    metalness: 0.1,
  });
  const pillarGeo = new THREE.BoxGeometry(1.0, 9.6, 1.1);
  const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
  leftPillar.position.set(-(TRACK_HALF_WIDTH + 2.6), 4.8, 0);
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
  rightPillar.position.set(TRACK_HALF_WIDTH + 2.6, 4.8, 0);
  rightPillar.castShadow = true;

  const bridgeGeo = new THREE.BoxGeometry(TRACK_HALF_WIDTH * 2 + 6.2, 2.1, 1.3);
  const bridge = new THREE.Mesh(bridgeGeo, bannerMat);
  bridge.position.set(0, 8.7, 0);
  bridge.castShadow = true;

  const lightHousingGeo = new THREE.BoxGeometry(6.0, 0.95, 0.45);
  const lightHousingMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.45 });
  const lightHousing = new THREE.Mesh(lightHousingGeo, lightHousingMat);
  lightHousing.position.set(0, 7.2, -0.58);

  const startLights: THREE.Mesh[] = [];
  const podGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 16);
  podGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x000000,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    const pod = new THREE.Mesh(podGeo, podMat);
    pod.position.set(2.0 - i * 1.0, 7.2, -0.82);
    gantry.add(pod);
    startLights.push(pod);
    disposables.push(podMat);
  }

  gantry.add(leftPillar, rightPillar, bridge, lightHousing);
  group.add(gantry);
  disposables.push(pillarGeo, bridgeGeo, lightHousingGeo, podGeo, steelMat, bannerMat, lightHousingMat);

  // 7. Pit Lane Complex (Pit Apron + Pit Wall + Garage Bays + Race Control Tower + VIP Roof Fence)
  const pitSample = sampleTrackAtS(circuit, START_LINE_S - 18);
  const pitHeading = Math.atan2(pitSample.tx, pitSample.tz);
  const pitGroup = new THREE.Group();
  pitGroup.position.set(pitSample.x - pitSample.nx * 23, 0, pitSample.z - pitSample.nz * 23);
  pitGroup.rotation.y = pitHeading;

  const pitApronGeo = new THREE.PlaneGeometry(14, 92);
  pitApronGeo.rotateX(-Math.PI / 2);
  const pitApron = new THREE.Mesh(pitApronGeo, asphaltMat);
  pitApron.position.set(-2.5, 0.015, 0);
  pitGroup.add(pitApron);

  // Pit lane concrete divider wall separating track and pit apron
  const pitWallBarrierGeo = new THREE.BoxGeometry(0.7, 1.2, 62);
  const pitWallBarrierMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });
  const pitWallBarrier = new THREE.Mesh(pitWallBarrierGeo, pitWallBarrierMat);
  pitWallBarrier.position.set(-9.5, 0.6, 0);
  pitGroup.add(pitWallBarrier);

  const pitBuildingGeo = new THREE.BoxGeometry(10, 5.4, 78);
  const pitBuildingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.pitGarageMap,
    roughness: 0.6,
    metalness: 0.1,
  });
  const pitRoofGeo = new THREE.BoxGeometry(12.2, 0.65, 80);
  const pitRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 });
  const pitBuilding = new THREE.Mesh(pitBuildingGeo, pitBuildingMat);
  pitBuilding.position.set(3.5, 2.7, 0);
  pitBuilding.castShadow = true;
  pitBuilding.receiveShadow = true;
  const pitRoof = new THREE.Mesh(pitRoofGeo, pitRoofMat);
  pitRoof.position.set(3.0, 5.7, 0);

  // Race Control Timing Tower behind pit complex
  const towerGeo = new THREE.BoxGeometry(5.5, 14.5, 5.5);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.5 });
  const tower = new THREE.Mesh(towerGeo, towerMat);
  tower.position.set(6.5, 7.25, 28);
  tower.castShadow = true;
  const towerGlassGeo = new THREE.BoxGeometry(5.8, 2.4, 5.8);
  const towerGlassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.7 });
  const towerGlass = new THREE.Mesh(towerGlassGeo, towerGlassMat);
  towerGlass.position.set(6.5, 12.6, 28);

  pitGroup.add(pitBuilding, pitRoof, tower, towerGlass);
  group.add(pitGroup);
  disposables.push(
    pitApronGeo,
    pitWallBarrierGeo,
    pitWallBarrierMat,
    pitBuildingGeo,
    pitRoofGeo,
    pitBuildingMat,
    pitRoofMat,
    towerGeo,
    towerMat,
    towerGlassGeo,
    towerGlassMat,
  );

  const layout = buildTracksideLayout(circuit);

  // 7b. Paddock Hospitality Pavilion Building behind pit lane
  const pavGrp = new THREE.Group();
  pavGrp.position.set(layout.pavilion.x, 0, layout.pavilion.z);
  pavGrp.rotation.y = layout.pavilion.heading;
  const pavBodyGeo = new THREE.BoxGeometry(12.2, 6.2, 36);
  const pavBodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });
  const pavRoofGeo = new THREE.BoxGeometry(13.2, 0.7, 37.5);
  const pavRoofMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const pavBody = new THREE.Mesh(pavBodyGeo, pavBodyMat);
  pavBody.position.y = 3.1;
  pavBody.castShadow = true;
  pavBody.receiveShadow = true;
  const pavRoof = new THREE.Mesh(pavRoofGeo, pavRoofMat);
  pavRoof.position.y = 6.5;
  pavGrp.add(pavBody, pavRoof);
  group.add(pavGrp);
  disposables.push(pavBodyGeo, pavBodyMat, pavRoofGeo, pavRoofMat);

  // 7c. Factory Paddock Transporter Semi-Trucks & Team Canopies behind Pit Lane
  {
    const truckColors = [0xdc2626, 0x2563eb, 0xf97316, 0x0284c7];
    const trailerGeo = new THREE.BoxGeometry(2.8, 3.6, 12.2);
    const cabGeo = new THREE.BoxGeometry(2.6, 2.9, 3.1);
    const cabGlassGeo = new THREE.BoxGeometry(2.64, 1.0, 1.3);
    const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.36, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    const canopyTopGeo = new THREE.BoxGeometry(4.4, 0.25, 10.6);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.65 });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.2 });
    disposables.push(trailerGeo, cabGeo, cabGlassGeo, wheelGeo, canopyTopGeo, wheelMat, glassMat, cabMat);

    const pitCos = Math.cos(pitHeading);
    const pitSin = Math.sin(pitHeading);
    const pitBaseX = pitSample.x - pitSample.nx * 23;
    const pitBaseZ = pitSample.z - pitSample.nz * 23;

    truckColors.forEach((colorHex, idx) => {
      const lx = 26.5 + (idx % 2) * 5.2;
      const lz = -28 + idx * 17.5;
      const wx = pitBaseX + lx * pitCos + lz * pitSin;
      const wz = pitBaseZ - lx * pitSin + lz * pitCos;
      if (projectToTrack(circuit, wx, wz).absOffset < TRACK_HALF_WIDTH + CURB_WIDTH + GRAVEL_WIDTH + 4.5) {
        return;
      }

      const truck = new THREE.Group();
      truck.position.set(wx, 0, wz);
      truck.rotation.y = pitHeading + (idx % 2 === 0 ? 0.04 : -0.05);

      const tMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.36, metalness: 0.25 });
      disposables.push(tMat);

      const trailer = new THREE.Mesh(trailerGeo, tMat);
      trailer.position.set(0, 2.2, -1.6);
      trailer.castShadow = true;

      const cab = new THREE.Mesh(cabGeo, cabMat);
      cab.position.set(0, 1.85, 6.2);
      cab.castShadow = true;

      const cabGlass = new THREE.Mesh(cabGlassGeo, glassMat);
      cabGlass.position.set(0, 2.35, 7.15);

      const awning = new THREE.Mesh(canopyTopGeo, tMat);
      awning.position.set(-3.2, 3.65, -1.6);

      truck.add(trailer, cab, cabGlass, awning);

      for (const wzOff of [-5.8, -4.4, 1.8, 6.3]) {
        for (const side of [-1.25, 1.25]) {
          const w = new THREE.Mesh(wheelGeo, wheelMat);
          w.position.set(side, 0.46, wzOff);
          truck.add(w);
        }
      }
      group.add(truck);
    });
  }

  // 8. 4 Realistic Tiered Grandstands ("Tribun") around iconic circuit corners & straights
  for (const gs of layout.grandstands) {
    const stand = buildGrandstand(gs.lengthZ, gs.sideSign, gs.seatColorHex, gs.canopyColorHex, disposables);
    stand.position.set(gs.x, 0, gs.z);
    stand.rotation.y = gs.heading;
    group.add(stand);
  }
  const t1EntryS = layout.t1EntryS;
  const mainStandPos = layout.grandstands[0];

  // 8b. Upgraded Animated 3D Spectators (6-part InstancedMesh: Trousers + Jersey + Head + Team Cap + Left/Right Arms) + Waving Flags
  const specCount = layout.spectators.length;
  const legsGeo = new THREE.BoxGeometry(0.3, 0.34, 0.22);
  legsGeo.translate(0, 0.17, 0);
  const legsMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });

  const torsoGeo = new THREE.CapsuleGeometry(0.18, 0.32, 4, 6);
  torsoGeo.translate(0, 0.48, 0);
  const torsoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });

  const headGeo = new THREE.SphereGeometry(0.14, 8, 6);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });

  const capGeo = new THREE.CylinderGeometry(0.145, 0.15, 0.1, 8);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });

  const armGeo = new THREE.BoxGeometry(0.09, 0.38, 0.09);
  armGeo.translate(0, -0.16, 0);
  const armMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });

  const crowdLegs = new THREE.InstancedMesh(legsGeo, legsMat, specCount);
  const crowdTorsos = new THREE.InstancedMesh(torsoGeo, torsoMat, specCount);
  const crowdHeads = new THREE.InstancedMesh(headGeo, headMat, specCount);
  const crowdCaps = new THREE.InstancedMesh(capGeo, capMat, specCount);
  const crowdLeftArms = new THREE.InstancedMesh(armGeo, armMat, specCount);
  const crowdRightArms = new THREE.InstancedMesh(armGeo, armMat, specCount);

  crowdLegs.frustumCulled = false;
  crowdTorsos.frustumCulled = false;
  crowdHeads.frustumCulled = false;
  crowdCaps.frustumCulled = false;
  crowdLeftArms.frustumCulled = false;
  crowdRightArms.frustumCulled = false;

  const spColor = new THREE.Color();
  for (let i = 0; i < specCount; i++) {
    const sp = layout.spectators[i];
    crowdLegs.setColorAt(i, spColor.setHex(sp.pantsHex));
    crowdTorsos.setColorAt(i, spColor.setHex(sp.shirtHex));
    crowdHeads.setColorAt(i, spColor.setHex(sp.skinHex));
    crowdCaps.setColorAt(i, spColor.setHex(sp.capHex));
    crowdLeftArms.setColorAt(i, spColor.setHex(sp.shirtHex));
    crowdRightArms.setColorAt(i, spColor.setHex(sp.shirtHex));
  }
  if (crowdLegs.instanceColor) crowdLegs.instanceColor.needsUpdate = true;
  if (crowdTorsos.instanceColor) crowdTorsos.instanceColor.needsUpdate = true;
  if (crowdHeads.instanceColor) crowdHeads.instanceColor.needsUpdate = true;
  if (crowdCaps.instanceColor) crowdCaps.instanceColor.needsUpdate = true;
  if (crowdLeftArms.instanceColor) crowdLeftArms.instanceColor.needsUpdate = true;
  if (crowdRightArms.instanceColor) crowdRightArms.instanceColor.needsUpdate = true;

  group.add(crowdLegs, crowdTorsos, crowdHeads, crowdCaps, crowdLeftArms, crowdRightArms);
  disposables.push(legsGeo, legsMat, torsoGeo, torsoMat, headGeo, headMat, capGeo, capMat, armGeo, armMat);

  // Animated Supporter Flags waving in the stands & fan barriers
  const flagCount = layout.flags.length;
  const flagClothGeo = new THREE.BoxGeometry(0.05, 0.68, 1.05);
  flagClothGeo.translate(0, 0.72, 0.52);
  const flagClothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  const flagPoleGeo = new THREE.CylinderGeometry(0.025, 0.03, 1.4, 5);
  flagPoleGeo.translate(0, 0.45, 0);
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.4 });

  const crowdFlags = new THREE.InstancedMesh(flagClothGeo, flagClothMat, Math.max(1, flagCount));
  const crowdFlagPoles = new THREE.InstancedMesh(flagPoleGeo, flagPoleMat, Math.max(1, flagCount));
  crowdFlags.frustumCulled = false;
  crowdFlagPoles.frustumCulled = false;
  crowdFlags.count = flagCount;
  crowdFlagPoles.count = flagCount;

  for (let i = 0; i < flagCount; i++) {
    const fl = layout.flags[i];
    crowdFlags.setColorAt(i, spColor.setHex(fl.colorHex));
    _crowdDummy.position.set(fl.x, fl.y, fl.z);
    _crowdDummy.rotation.set(0, fl.yaw, 0);
    _crowdDummy.scale.setScalar(fl.scale);
    _crowdDummy.updateMatrix();
    crowdFlagPoles.setMatrixAt(i, _crowdDummy.matrix);
  }
  if (crowdFlags.instanceColor) crowdFlags.instanceColor.needsUpdate = true;
  crowdFlagPoles.instanceMatrix.needsUpdate = true;
  group.add(crowdFlags, crowdFlagPoles);
  disposables.push(flagClothGeo, flagClothMat, flagPoleGeo, flagPoleMat);

  // 8c. High-Altitude Drifting Cloud Layer for richer sky depth
  const cloudCount = 34;
  const cloudPuffGeo = new THREE.DodecahedronGeometry(14, 1);
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const cloudsMesh = new THREE.InstancedMesh(cloudPuffGeo, cloudMat, cloudCount);
  cloudsMesh.frustumCulled = false;
  const cloudSpecs: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    speed: number;
    yaw: number;
  }> = [];
  for (let i = 0; i < cloudCount; i++) {
    const ang = (i / cloudCount) * Math.PI * 2 + (i % 3) * 0.22;
    const dist = 360 + (i % 5) * 230;
    cloudSpecs.push({
      x: circuit.centroid.x + Math.cos(ang) * dist,
      y: 145 + (i % 4) * 14,
      z: circuit.centroid.z + Math.sin(ang) * dist,
      sx: 2.2 + (i % 3) * 0.9,
      sy: 0.52 + (i % 2) * 0.16,
      sz: 1.5 + ((i + 1) % 3) * 0.65,
      speed: 3.5 + (i % 4) * 1.4,
      yaw: ang * 0.5,
    });
  }
  group.add(cloudsMesh);
  disposables.push(cloudPuffGeo, cloudMat);

  const updateCrowd = (timeSec: number, focusX: number, focusZ: number) => {
    for (let i = 0; i < specCount; i++) {
      const sp = layout.spectators[i];
      const dx = sp.x - focusX;
      const dz = sp.z - focusZ;
      const distSq = dx * dx + dz * dz;
      const nearBoost = distSq < 8100 ? 1 + (1 - Math.sqrt(distSq) / 90) * 1.55 : 1.0;

      const wave = Math.sin(timeSec * sp.speed * nearBoost + sp.phase);
      const jump = Math.max(0, wave) * sp.jumpAmp * nearBoost;
      const lean = Math.cos(timeSec * sp.speed * 0.65 + sp.phase) * 0.09;
      const baseY = sp.y + jump;
      const sc = sp.scale;

      // Trousers / lower silhouette
      _crowdDummy.position.set(sp.x, baseY, sp.z);
      _crowdDummy.rotation.set(0, sp.yaw, 0);
      _crowdDummy.scale.set(sc, sp.seated ? sc * 0.72 : sc, sc);
      _crowdDummy.updateMatrix();
      crowdLegs.setMatrixAt(i, _crowdDummy.matrix);

      // Torso
      _crowdDummy.position.set(sp.x, baseY, sp.z);
      _crowdDummy.rotation.set(lean, sp.yaw, 0);
      _crowdDummy.scale.setScalar(sc);
      _crowdDummy.updateMatrix();
      crowdTorsos.setMatrixAt(i, _crowdDummy.matrix);

      // Head
      _crowdDummy.position.set(sp.x, baseY + 0.84 * sc, sp.z);
      _crowdDummy.rotation.set(lean * 1.2, sp.yaw + wave * 0.16, 0);
      _crowdDummy.scale.setScalar(sc);
      _crowdDummy.updateMatrix();
      crowdHeads.setMatrixAt(i, _crowdDummy.matrix);

      // Racing Cap
      if (sp.hasCap) {
        _crowdDummy.position.set(sp.x, baseY + 0.94 * sc, sp.z);
        _crowdDummy.rotation.set(lean * 1.2, sp.yaw + wave * 0.16, 0);
        _crowdDummy.scale.setScalar(sc);
      } else {
        _crowdDummy.position.set(0, -80, 0);
        _crowdDummy.scale.setScalar(0.001);
      }
      _crowdDummy.updateMatrix();
      crowdCaps.setMatrixAt(i, _crowdDummy.matrix);

      // Shoulder offsets in world space
      const cosY = Math.cos(sp.yaw);
      const sinY = Math.sin(sp.yaw);
      const shoulderY = baseY + 0.66 * sc;
      const shoulderOffset = 0.22 * sc;

      // Left arm raised & cheering
      const lCheer = 1.95 + wave * sp.armAmp * nearBoost;
      _crowdDummy.position.set(sp.x - cosY * shoulderOffset, shoulderY, sp.z + sinY * shoulderOffset);
      _crowdDummy.rotation.set(0, sp.yaw, lCheer);
      _crowdDummy.scale.setScalar(sc);
      _crowdDummy.updateMatrix();
      crowdLeftArms.setMatrixAt(i, _crowdDummy.matrix);

      // Right arm raised & cheering out of phase
      const rCheer = -1.95 - Math.sin(timeSec * sp.speed * nearBoost + sp.phase + 0.9) * sp.armAmp * nearBoost;
      _crowdDummy.position.set(sp.x + cosY * shoulderOffset, shoulderY, sp.z - sinY * shoulderOffset);
      _crowdDummy.rotation.set(0, sp.yaw, rCheer);
      _crowdDummy.scale.setScalar(sc);
      _crowdDummy.updateMatrix();
      crowdRightArms.setMatrixAt(i, _crowdDummy.matrix);
    }

    for (let i = 0; i < flagCount; i++) {
      const fl = layout.flags[i];
      const sway = Math.sin(timeSec * 5.2 + fl.phase) * 0.34;
      const tilt = Math.cos(timeSec * 3.1 + fl.phase) * 0.16;
      _crowdDummy.position.set(fl.x, fl.y, fl.z);
      _crowdDummy.rotation.set(tilt, fl.yaw + sway, sway * 0.45);
      _crowdDummy.scale.setScalar(fl.scale);
      _crowdDummy.updateMatrix();
      crowdFlags.setMatrixAt(i, _crowdDummy.matrix);
    }

    // Gently drift clouds across the sky horizon
    for (let i = 0; i < cloudCount; i++) {
      const cl = cloudSpecs[i];
      const wrappedX = ((((cl.x - circuit.centroid.x + timeSec * cl.speed + 1500) % 3000) + 3000) % 3000) - 1500;
      _crowdDummy.position.set(circuit.centroid.x + wrappedX, cl.y, cl.z);
      _crowdDummy.rotation.set(0, cl.yaw, 0);
      _crowdDummy.scale.set(cl.sx, cl.sy, cl.sz);
      _crowdDummy.updateMatrix();
      cloudsMesh.setMatrixAt(i, _crowdDummy.matrix);
    }

    crowdLegs.instanceMatrix.needsUpdate = true;
    crowdTorsos.instanceMatrix.needsUpdate = true;
    crowdHeads.instanceMatrix.needsUpdate = true;
    crowdCaps.instanceMatrix.needsUpdate = true;
    crowdLeftArms.instanceMatrix.needsUpdate = true;
    crowdRightArms.instanceMatrix.needsUpdate = true;
    cloudsMesh.instanceMatrix.needsUpdate = true;
    if (flagCount > 0) crowdFlags.instanceMatrix.needsUpdate = true;
  };
  updateCrowd(0, startSample.x, startSample.z);

  // 9. Continuous Steel Armco Guardrails (open along Pit Lane AND replaced by Piles of Tires on select circuit bends)
  const railDist = TRACK_HALF_WIDTH + CURB_WIDTH + GRAVEL_WIDTH + 0.6;
  const railCount = 460;
  const segLen = circuit.totalLength / railCount + 0.4;
  const beamGeo = new THREE.BoxGeometry(0.18, 0.56, segLen);
  const beamMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.35, metalness: 0.78 });
  const postGeo = new THREE.BoxGeometry(0.24, 1.15, 0.24);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.65 });

  const railBeams = new THREE.InstancedMesh(beamGeo, beamMat, railCount * 2);
  const railPosts = new THREE.InstancedMesh(postGeo, postMat, railCount * 2);
  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();

  for (let i = 0; i < railCount; i++) {
    const s = (i / railCount) * circuit.totalLength;
    const smp = sampleTrackAtS(circuit, s);
    const h = Math.atan2(smp.tx, smp.tz);

    // Outer rail (+nx): omit where a Pile of Tires barrier replaces Armco on this bend
    const outerIsTireZone = isInsideTireBarrierZone(layout.tireBarriers, s, 1);
    if (outerIsTireZone) {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      railBeams.setMatrixAt(i * 2, dummy.matrix);
      railPosts.setMatrixAt(i * 2, dummy.matrix);
    } else {
      dummy.position.set(smp.x + smp.nx * railDist, 0.72, smp.z + smp.nz * railDist);
      dummy.rotation.set(0, h, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      railBeams.setMatrixAt(i * 2, dummy.matrix);
      railBeams.setColorAt(i * 2, cColor.setHex(i % 6 === 0 ? 0xdc2626 : 0xe2e8f0));

      dummy.position.y = 0.55;
      dummy.updateMatrix();
      railPosts.setMatrixAt(i * 2, dummy.matrix);
    }

    // Inner rail (-nx): open along Pit Lane complex OR where a Pile of Tires replaces Armco on this bend
    const inPitOpening = s > START_LINE_S - 64 && s < START_LINE_S + 28;
    const innerIsTireZone = isInsideTireBarrierZone(layout.tireBarriers, s, -1);
    if (inPitOpening || innerIsTireZone) {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      railBeams.setMatrixAt(i * 2 + 1, dummy.matrix);
      railPosts.setMatrixAt(i * 2 + 1, dummy.matrix);
    } else {
      dummy.position.set(smp.x - smp.nx * railDist, 0.72, smp.z - smp.nz * railDist);
      dummy.rotation.set(0, h, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      railBeams.setMatrixAt(i * 2 + 1, dummy.matrix);
      railBeams.setColorAt(i * 2 + 1, cColor.setHex(i % 6 === 0 ? 0x2563eb : 0xe2e8f0));

      dummy.position.y = 0.55;
      dummy.updateMatrix();
      railPosts.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
  }
  railBeams.instanceMatrix.needsUpdate = true;
  if (railBeams.instanceColor) railBeams.instanceColor.needsUpdate = true;
  railBeams.computeBoundingSphere();
  railPosts.instanceMatrix.needsUpdate = true;
  railPosts.computeBoundingSphere();
  group.add(railBeams, railPosts);
  disposables.push(beamGeo, beamMat, postGeo, postMat);

  // 10. Multi-Tier 3D Piles of Tires Replacing Barriers ONLY on Certain Circuit Bends
  if (layout.tireBarriers.length > 0) {
    const tireTorusGeo = new THREE.TorusGeometry(0.46, 0.21, 8, 14);
    tireTorusGeo.rotateX(Math.PI / 2);
    const tirePileMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.08 });

    const colsPerZone = 34;
    const rowsDeep = 3;
    const tiersHigh = 4;
    const totalTires = layout.tireBarriers.length * colsPerZone * rowsDeep * tiersHigh;
    const tirePiles = new THREE.InstancedMesh(tireTorusGeo, tirePileMat, totalTires);
    tirePiles.castShadow = true;
    tirePiles.receiveShadow = true;

    let tIdx = 0;
    for (const zone of layout.tireBarriers) {
      const span = zone.endS - zone.startS;
      for (let c = 0; c < colsPerZone; c++) {
        const sPos = zone.startS + ((c + 0.5) / colsPerZone) * span;
        const smp = sampleTrackAtS(circuit, sPos);
        const h = Math.atan2(smp.tx, smp.tz);
        for (let r = 0; r < rowsDeep; r++) {
          const latDist = railDist + 0.32 + r * 0.9;
          const xBase = smp.x + smp.nx * latDist * zone.sideSign;
          const zBase = smp.z + smp.nz * latDist * zone.sideSign;
          for (let tier = 0; tier < tiersHigh; tier++) {
            const stagger = tier % 2 === 1 ? 0.16 : 0;
            dummy.position.set(
              xBase + smp.tx * stagger,
              0.21 + tier * 0.37,
              zBase + smp.tz * stagger,
            );
            dummy.rotation.set(0, h + tier * 0.35, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            tirePiles.setMatrixAt(tIdx, dummy.matrix);

            // Alternating MotoGP safety tire-wall blocks (Red / White / Charcoal Rubber)
            const stripeColor =
              Math.floor(c / 3) % 2 === 0
                ? tier === 1 || tier === 3
                  ? 0xf8fafc
                  : 0xdc2626
                : tier === 2
                ? 0xf8fafc
                : 0x1e293b;
            tirePiles.setColorAt(tIdx, cColor.setHex(stripeColor));
            tIdx++;
          }
        }
      }
    }

    tirePiles.count = tIdx;
    tirePiles.instanceMatrix.needsUpdate = true;
    if (tirePiles.instanceColor) tirePiles.instanceColor.needsUpdate = true;
    tirePiles.computeBoundingSphere();
    group.add(tirePiles);
    disposables.push(tireTorusGeo, tirePileMat);
  }

  // 11. Turn 1 Braking Distance Boards (150m, 100m, 50m) + Trackside Sponsor Boards
  const boardGeo = new THREE.BoxGeometry(0.15, 1.5, 1.6);
  const boardPostGeo = new THREE.BoxGeometry(0.12, 1.2, 0.12);
  disposables.push(boardGeo, boardPostGeo);

  const brakeMarkers: Array<{ s: number; map: THREE.Texture }> = [
    { s: t1EntryS - 95, map: textures.brakeBoard150Map },
    { s: t1EntryS - 60, map: textures.brakeBoard100Map },
    { s: t1EntryS - 25, map: textures.brakeBoard50Map },
  ];
  for (const bm of brakeMarkers) {
    const smp = sampleTrackAtS(circuit, bm.s);
    const mat = new THREE.MeshStandardMaterial({ map: bm.map, roughness: 0.45 });
    disposables.push(mat);
    const holder = new THREE.Group();
    holder.position.set(smp.x + smp.nx * (TRACK_HALF_WIDTH + 3.2), 0, smp.z + smp.nz * (TRACK_HALF_WIDTH + 3.2));
    holder.rotation.y = Math.atan2(smp.tx, smp.tz) + Math.PI * 0.5;
    const sign = new THREE.Mesh(boardGeo, mat);
    sign.position.y = 1.4;
    const post = new THREE.Mesh(boardPostGeo, postMat);
    post.position.y = 0.6;
    holder.add(sign, post);
    group.add(holder);
  }

  // Trackside Advertising Billboards (34 multi-part steel-framed sponsor signs around the circuit)
  const billboardFrameGeo = new THREE.BoxGeometry(0.28, 2.35, 11.6);
  const billboardFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.65 });
  const billboardPanelGeo = new THREE.PlaneGeometry(11.3, 2.1);
  const billboardLegGeo = new THREE.BoxGeometry(0.22, 1.35, 0.22);
  const billboardMats = textures.billboardMaps.map(
    (map) => new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.42, metalness: 0.05 }),
  );
  disposables.push(billboardFrameGeo, billboardFrameMat, billboardPanelGeo, billboardLegGeo, ...billboardMats);

  for (const bb of layout.billboards) {
    const holder = new THREE.Group();
    holder.position.set(bb.x, 0, bb.z);
    holder.rotation.y = bb.yaw;

    const frame = new THREE.Mesh(billboardFrameGeo, billboardFrameMat);
    frame.position.y = 1.65;
    frame.castShadow = true;

    const panelMat = billboardMats[bb.brandIndex % billboardMats.length];
    const frontFace = new THREE.Mesh(billboardPanelGeo, panelMat);
    frontFace.position.set(0.16, 1.65, 0);
    frontFace.rotation.y = Math.PI / 2;

    const backFace = new THREE.Mesh(billboardPanelGeo, panelMat);
    backFace.position.set(-0.16, 1.65, 0);
    backFace.rotation.y = -Math.PI / 2;

    const legA = new THREE.Mesh(billboardLegGeo, postMat);
    legA.position.set(0, 0.65, -4.2);
    const legB = new THREE.Mesh(billboardLegGeo, postMat);
    legB.position.set(0, 0.65, 4.2);

    holder.add(frame, frontFace, backFace, legA, legB);
    group.add(holder);
  }

  // Overhead Sponsor Bridges across Back Straight & Final Sector
  const spanPillarGeo = new THREE.BoxGeometry(0.85, 8.8, 0.95);
  const spanBridgeGeo = new THREE.BoxGeometry(TRACK_HALF_WIDTH * 2 + 6.0, 2.0, 1.1);
  const spanPanelGeo = new THREE.PlaneGeometry(TRACK_HALF_WIDTH * 2 + 4.8, 1.85);
  disposables.push(spanPillarGeo, spanBridgeGeo, spanPanelGeo);

  for (const br of layout.bridges) {
    const brGrp = new THREE.Group();
    brGrp.position.set(br.x, 0, br.z);
    brGrp.rotation.y = br.heading;

    const lp = new THREE.Mesh(spanPillarGeo, steelMat);
    lp.position.set(-(TRACK_HALF_WIDTH + 2.6), 4.4, 0);
    const rp = new THREE.Mesh(spanPillarGeo, steelMat);
    rp.position.set(TRACK_HALF_WIDTH + 2.6, 4.4, 0);

    const beam = new THREE.Mesh(spanBridgeGeo, billboardFrameMat);
    beam.position.set(0, 8.2, 0);

    const pMat = billboardMats[br.brandIndex % billboardMats.length];
    const frontSign = new THREE.Mesh(spanPanelGeo, pMat);
    frontSign.position.set(0, 8.2, -0.58);
    frontSign.rotation.y = Math.PI;
    const backSign = new THREE.Mesh(spanPanelGeo, pMat);
    backSign.position.set(0, 8.2, 0.58);

    brGrp.add(lp, rp, beam, frontSign, backSign);
    group.add(brGrp);
  }

  // 12. Stadium Floodlight Towers outside circuit perimeter
  const floodPoleGeo = new THREE.CylinderGeometry(0.28, 0.42, 22, 8);
  const floodHeadGeo = new THREE.BoxGeometry(3.8, 1.4, 0.6);
  const floodHeadMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xfef3c7, emissiveIntensity: 0.75 });
  disposables.push(floodPoleGeo, floodHeadGeo, floodHeadMat);

  for (let i = 0; i < 10; i++) {
    const sTower = (i / 10) * circuit.totalLength + 90;
    const smp = sampleTrackAtS(circuit, sTower);
    const candX = smp.x + smp.nx * 36;
    const candZ = smp.z + smp.nz * 36;
    const side: 1 | -1 = isInsideCircuitLoop(circuit, candX, candZ) ? -1 : 1;
    const tx = smp.x + smp.nx * 36 * side;
    const tz = smp.z + smp.nz * 36 * side;
    if (projectToTrack(circuit, tx, tz).absOffset < TRACK_HALF_WIDTH + CURB_WIDTH + GRAVEL_WIDTH + 3.0) {
      continue;
    }
    const towerGrp = new THREE.Group();
    towerGrp.position.set(tx, 0, tz);
    towerGrp.rotation.y = Math.atan2(smp.tx, smp.tz);
    const pole = new THREE.Mesh(floodPoleGeo, steelMat);
    pole.position.y = 11;
    const head = new THREE.Mesh(floodHeadGeo, floodHeadMat);
    head.position.set(0, 22, 0);
    head.rotation.y = Math.PI / 2;
    head.rotation.x = 0.35;
    towerGrp.add(pole, head);
    group.add(towerGrp);
  }

  // 12b. TV Broadcast Camera Towers overlooking iconic corners
  {
    const tvPoleGeo = new THREE.BoxGeometry(0.95, 9.2, 0.95);
    const tvPodGeo = new THREE.BoxGeometry(2.3, 1.55, 2.3);
    const tvCamGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.15, 8);
    tvCamGeo.rotateX(Math.PI / 2);
    const tvPodMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 });
    const tvCamMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 });
    disposables.push(tvPoleGeo, tvPodGeo, tvCamGeo, tvPodMat, tvCamMat);

    for (let i = 0; i < 5; i++) {
      const sTv = START_LINE_S + 160 + (i / 5) * (circuit.totalLength - 260);
      const smp = sampleTrackAtS(circuit, sTv);
      const candX = smp.x + smp.nx * 30;
      const candZ = smp.z + smp.nz * 30;
      const side: 1 | -1 = isInsideCircuitLoop(circuit, candX, candZ) ? -1 : 1;
      const wx = smp.x + smp.nx * 30 * side;
      const wz = smp.z + smp.nz * 30 * side;
      if (projectToTrack(circuit, wx, wz).absOffset < TRACK_HALF_WIDTH + CURB_WIDTH + GRAVEL_WIDTH + 3.0) {
        continue;
      }

      const tvGrp = new THREE.Group();
      tvGrp.position.set(wx, 0, wz);
      tvGrp.rotation.y = Math.atan2(-smp.nx * side, -smp.nz * side);

      const tvPole = new THREE.Mesh(tvPoleGeo, steelMat);
      tvPole.position.y = 4.6;
      const tvPod = new THREE.Mesh(tvPodGeo, tvPodMat);
      tvPod.position.y = 9.75;
      const tvCam = new THREE.Mesh(tvCamGeo, tvCamMat);
      tvCam.position.set(0, 9.8, 1.35);

      tvGrp.add(tvPole, tvPod, tvCam);
      group.add(tvGrp);
    }
  }

  // 13. Instanced Pine Groves + Broadleaf Eucalyptus Trees + Boulders (STRICTLY outside circuit loop)
  const treeCount = 260;
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.38, 2.4, 7);
  trunkGeo.translate(0, 1.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const crownGeo = new THREE.ConeGeometry(2.1, 6.4, 8);
  crownGeo.translate(0, 5.0, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x2e6f40, roughness: 0.85 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  crowns.castShadow = true;

  const broadCount = 150;
  const broadTrunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6);
  broadTrunkGeo.translate(0, 1.3, 0);
  const broadCrownGeo = new THREE.IcosahedronGeometry(2.45, 1);
  broadCrownGeo.translate(0, 4.6, 0);
  const broadCrownMat = new THREE.MeshStandardMaterial({ color: 0x4d8b31, roughness: 0.82 });
  const broadTrunks = new THREE.InstancedMesh(broadTrunkGeo, trunkMat, broadCount);
  const broadCrowns = new THREE.InstancedMesh(broadCrownGeo, broadCrownMat, broadCount);
  broadCrowns.castShadow = true;

  const rockCount = 90;
  const rockGeo = new THREE.DodecahedronGeometry(1.5, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.94 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const minTrackClearance = TRACK_HALF_WIDTH + CURB_WIDTH + GRAVEL_WIDTH + 20;
  let placedTrees = 0;
  let placedBroad = 0;
  let placedRocks = 0;

  for (let attempt = 0; attempt < 7200 && (placedTrees < treeCount || placedBroad < broadCount || placedRocks < rockCount); attempt++) {
    const angle = rand() * Math.PI * 2;
    const radius = 265 + rand() * (WORLD_BOUNDARY_RADIUS - 120);
    const tx = circuit.centroid.x + Math.cos(angle) * radius;
    const tz = circuit.centroid.z + Math.sin(angle) * radius;

    // On Phillips Island keep eastern & southern offshore Bass Strait ocean expanse clear of inland trees
    if (isPhillips && (tx > 710 || tz > 710)) continue;
    if (isInsideCircuitLoop(circuit, tx, tz)) continue;
    if (projectToTrack(circuit, tx, tz).absOffset < minTrackClearance) continue;
    if (Math.hypot(tx - mainStandPos.x, tz - mainStandPos.z) < 70) continue;

    if (placedTrees < treeCount && attempt % 3 !== 2) {
      const scale = 0.9 + rand() * 0.55;
      dummy.position.set(tx, 0, tz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(placedTrees, dummy.matrix);
      crowns.setMatrixAt(placedTrees, dummy.matrix);
      crowns.setColorAt(placedTrees, cColor.setHSL(0.32 + (rand() - 0.5) * 0.05, 0.48, 0.3 + rand() * 0.1));
      placedTrees++;
    } else if (placedBroad < broadCount) {
      const scale = 0.85 + rand() * 0.65;
      dummy.position.set(tx, 0, tz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(scale * 1.08, scale, scale * 1.05);
      dummy.updateMatrix();
      broadTrunks.setMatrixAt(placedBroad, dummy.matrix);
      broadCrowns.setMatrixAt(placedBroad, dummy.matrix);
      broadCrowns.setColorAt(placedBroad, cColor.setHSL(0.26 + (rand() - 0.5) * 0.06, 0.52, 0.33 + rand() * 0.12));
      placedBroad++;
    } else if (placedRocks < rockCount) {
      const scale = 0.65 + rand() * 1.1;
      dummy.position.set(tx, 0.3 * scale, tz);
      dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
      dummy.scale.set(scale * 1.3, scale * 0.72, scale);
      dummy.updateMatrix();
      rocks.setMatrixAt(placedRocks, dummy.matrix);
      rocks.setColorAt(placedRocks, cColor.setHSL(0.08, 0.08, 0.42 + rand() * 0.16));
      placedRocks++;
    }
  }
  trunks.count = placedTrees;
  crowns.count = placedTrees;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();

  broadTrunks.count = placedBroad;
  broadCrowns.count = placedBroad;
  broadTrunks.instanceMatrix.needsUpdate = true;
  broadCrowns.instanceMatrix.needsUpdate = true;
  if (broadCrowns.instanceColor) broadCrowns.instanceColor.needsUpdate = true;
  broadTrunks.computeBoundingSphere();
  broadCrowns.computeBoundingSphere();

  rocks.count = placedRocks;
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();

  group.add(trunks, crowns, broadTrunks, broadCrowns, rocks);
  disposables.push(
    trunkGeo,
    trunkMat,
    crownGeo,
    crownMat,
    broadTrunkGeo,
    broadCrownGeo,
    broadCrownMat,
    rockGeo,
    rockMat,
  );

  // 13b. Bass Strait Coastal Ocean, Headland Cliffs & Offshore Sailboats (Phillips Island signature vista)
  if (isPhillips) {
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.oceanMap,
      roughness: 0.24,
      metalness: 0.16,
    });
    const eastSeaGeo = new THREE.PlaneGeometry(1850, 3600);
    eastSeaGeo.rotateX(-Math.PI / 2);
    const eastSea = new THREE.Mesh(eastSeaGeo, seaMat);
    eastSea.position.set(1670, -1.8, 0);

    const southSeaGeo = new THREE.PlaneGeometry(2460, 1850);
    southSeaGeo.rotateX(-Math.PI / 2);
    const southSea = new THREE.Mesh(southSeaGeo, seaMat);
    southSea.position.set(-485, -1.8, 1670);

    const cliffGeo = new THREE.DodecahedronGeometry(34, 1);
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x8a6d4b, roughness: 0.92 });
    const cliffInst = new THREE.InstancedMesh(cliffGeo, cliffMat, 36);
    for (let c = 0; c < 18; c++) {
      const zPos = -720 + c * 85;
      dummy.position.set(745 + (c % 3) * 12, -0.9, zPos);
      dummy.rotation.set(0, c * 0.7, 0);
      dummy.scale.set(1.2, 0.22 + (c % 2) * 0.08, 1.9);
      dummy.updateMatrix();
      cliffInst.setMatrixAt(c, dummy.matrix);

      const xPos = -760 + c * 86;
      dummy.position.set(xPos, -0.9, 745 + (c % 3) * 12);
      dummy.rotation.set(0, c * 0.9, 0);
      dummy.scale.set(1.9, 0.22 + (c % 2) * 0.08, 1.2);
      dummy.updateMatrix();
      cliffInst.setMatrixAt(18 + c, dummy.matrix);
    }
    cliffInst.instanceMatrix.needsUpdate = true;

    // Offshore white sailboats dotted across Bass Strait
    const boatHullGeo = new THREE.BoxGeometry(2.6, 1.2, 7.2);
    const boatSailGeo = new THREE.ConeGeometry(2.8, 8.5, 3);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 0.18, roughness: 0.5 });
    const boatCoords: Array<[number, number, number]> = [
      [880, 120, 0.4],
      [960, -160, -0.3],
      [1040, 410, 0.8],
      [420, 890, 1.1],
      [-80, 920, -0.5],
      [780, 780, 0.2],
    ];
    boatCoords.forEach(([bx, bz, rot]) => {
      const bGrp = new THREE.Group();
      bGrp.position.set(bx, -1.65, bz);
      bGrp.rotation.y = rot;
      const hull = new THREE.Mesh(boatHullGeo, hullMat);
      hull.position.y = 0.4;
      const sail = new THREE.Mesh(boatSailGeo, sailMat);
      sail.position.set(0, 5.1, 0);
      bGrp.add(hull, sail);
      group.add(bGrp);
    });

    group.add(eastSea, southSea, cliffInst);
    disposables.push(eastSeaGeo, southSeaGeo, seaMat, cliffGeo, cliffMat, boatHullGeo, boatSailGeo, hullMat, sailMat);
  }

  // Rolling distant hills ring well outside track bounds
  const hillCount = 34;
  const hillGeo = new THREE.ConeGeometry(92, 54, 10);
  hillGeo.translate(0, 18, 0);
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x3b6e3c, roughness: 0.95, metalness: 0 });
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  let placedHills = 0;
  for (let i = 0; i < hillCount; i++) {
    const ang = (i / hillCount) * Math.PI * 2;
    const dist = WORLD_BOUNDARY_RADIUS + 40 + (i % 3) * 65;
    const hx = circuit.centroid.x + Math.cos(ang) * dist;
    const hz = circuit.centroid.z + Math.sin(ang) * dist;
    if (isPhillips && (hx > 690 || hz > 690)) continue;
    if (isInsideCircuitLoop(circuit, hx, hz)) continue;
    if (projectToTrack(circuit, hx, hz).absOffset < 110) continue;
    dummy.position.set(hx, -2, hz);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.set(1.3 + (i % 4) * 0.25, 0.75 + (i % 3) * 0.4, 1.35);
    dummy.updateMatrix();
    hills.setMatrixAt(placedHills, dummy.matrix);
    placedHills++;
  }
  hills.count = placedHills;
  hills.instanceMatrix.needsUpdate = true;
  hills.computeBoundingSphere();
  group.add(hills);
  disposables.push(hillGeo, hillMat);

  // 14. Animated 3D Track Marshals Waving Flags along Grid & Corner Posts
  interface MarshalRig {
    root: THREE.Group;
    torso: THREE.Group;
    flagArm: THREE.Group;
    flagCloth: THREE.Mesh;
    phase: number;
    isGridMarshal: boolean;
  }

  const marshals: MarshalRig[] = [];
  const mSuitMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.58 }); // Hi-vis FIA orange marshal suit
  const mStripeMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45 }); // Reflective yellow vest band
  const mHelmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
  const mBootMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
  const mPoleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.65, roughness: 0.35 });
  const mGreenFlagMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.48, side: THREE.DoubleSide });
  const mCheckFlagMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.checkeredMap,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });

  const mLegGeo = new THREE.CapsuleGeometry(0.085, 0.48, 4, 8);
  const mTorsoGeo = new THREE.CapsuleGeometry(0.17, 0.38, 6, 10);
  const mVestGeo = new THREE.BoxGeometry(0.36, 0.14, 0.26);
  const mHeadGeo = new THREE.SphereGeometry(0.145, 10, 8);
  const mArmGeo = new THREE.CapsuleGeometry(0.055, 0.34, 4, 8);
  const mPoleGeo = new THREE.CylinderGeometry(0.022, 0.024, 1.45, 6);
  const mClothGeo = new THREE.PlaneGeometry(0.86, 0.56, 4, 2);

  disposables.push(
    mSuitMat,
    mStripeMat,
    mHelmetMat,
    mBootMat,
    mPoleMat,
    mGreenFlagMat,
    mCheckFlagMat,
    mLegGeo,
    mTorsoGeo,
    mVestGeo,
    mHeadGeo,
    mArmGeo,
    mPoleGeo,
    mClothGeo,
  );

  const marshalPosts: Array<{ s: number; lat: number; grid: boolean; checkered: boolean }> = [
    { s: START_LINE_S - 6, lat: -(TRACK_HALF_WIDTH + 2.5), grid: true, checkered: false },
    { s: START_LINE_S - 18, lat: TRACK_HALF_WIDTH + 2.5, grid: true, checkered: false },
    { s: START_LINE_S + 8, lat: TRACK_HALF_WIDTH + 2.7, grid: true, checkered: true },
    { s: t1EntryS + 16, lat: TRACK_HALF_WIDTH + 2.9, grid: false, checkered: false },
    { s: circuit.totalLength * 0.42, lat: -(TRACK_HALF_WIDTH + 2.9), grid: false, checkered: false },
    { s: circuit.totalLength * 0.72, lat: TRACK_HALF_WIDTH + 2.9, grid: false, checkered: false },
  ];

  marshalPosts.forEach((post, idx) => {
    const smp = sampleTrackAtS(circuit, post.s);
    const root = new THREE.Group();
    root.position.set(smp.x + smp.nx * post.lat, 0, smp.z + smp.nz * post.lat);
    // Face track centerline
    const trackDirX = -smp.nx * Math.sign(post.lat);
    const trackDirZ = -smp.nz * Math.sign(post.lat);
    root.rotation.y = Math.atan2(trackDirX, trackDirZ);

    const legL = new THREE.Mesh(mLegGeo, mBootMat);
    legL.position.set(0.11, 0.36, 0);
    const legR = new THREE.Mesh(mLegGeo, mBootMat);
    legR.position.set(-0.11, 0.36, 0);
    root.add(legL, legR);

    const torso = new THREE.Group();
    torso.position.set(0, 0.68, 0);
    root.add(torso);

    const body = new THREE.Mesh(mTorsoGeo, mSuitMat);
    body.position.y = 0.28;
    body.scale.set(1.1, 1.0, 0.85);
    body.castShadow = true;
    torso.add(body);

    const vest = new THREE.Mesh(mVestGeo, mStripeMat);
    vest.position.y = 0.3;
    torso.add(vest);

    const helmet = new THREE.Mesh(mHeadGeo, mHelmetMat);
    helmet.position.set(0, 0.68, 0.02);
    torso.add(helmet);

    const restArm = new THREE.Mesh(mArmGeo, mSuitMat);
    restArm.position.set(-0.24, 0.26, 0.05);
    restArm.rotation.z = -0.2;
    torso.add(restArm);

    const flagArm = new THREE.Group();
    flagArm.position.set(0.24, 0.48, 0.02);
    torso.add(flagArm);

    const waveArm = new THREE.Mesh(mArmGeo, mSuitMat);
    waveArm.position.set(0.06, 0.2, 0.08);
    waveArm.rotation.x = -0.35;
    flagArm.add(waveArm);

    const pole = new THREE.Mesh(mPoleGeo, mPoleMat);
    pole.position.set(0.08, 0.82, 0.16);
    flagArm.add(pole);

    const flagCloth = new THREE.Mesh(mClothGeo, post.checkered ? mCheckFlagMat : mGreenFlagMat);
    flagCloth.position.set(0.08, 1.24, 0.58);
    flagCloth.rotation.y = Math.PI / 2;
    flagArm.add(flagCloth);

    // Corner marshal safety shade canopy beside non-grid corner posts
    if (!post.grid) {
      const canopyPoleGeo = new THREE.CylinderGeometry(0.04, 0.05, 2.3, 6);
      const canopyTopGeo = new THREE.ConeGeometry(1.15, 0.48, 6);
      const canopyPole = new THREE.Mesh(canopyPoleGeo, mPoleMat);
      canopyPole.position.set(-0.85, 1.15, -0.55);
      const canopyTop = new THREE.Mesh(canopyTopGeo, mSuitMat);
      canopyTop.position.set(-0.85, 2.35, -0.55);
      root.add(canopyPole, canopyTop);
      disposables.push(canopyPoleGeo, canopyTopGeo);
    }

    group.add(root);
    marshals.push({
      root,
      torso,
      flagArm,
      flagCloth,
      phase: idx * 1.15,
      isGridMarshal: post.grid,
    });
  });

  const updateMarshals = (timeSec: number, preRaceActive: boolean) => {
    const vigor = preRaceActive ? 1.35 : 0.85;
    const speed = preRaceActive ? 5.6 : 3.8;
    for (const m of marshals) {
      const wave = Math.sin(timeSec * speed + m.phase);
      const flutter = Math.cos(timeSec * (speed * 1.9) + m.phase);
      const amp = (m.isGridMarshal ? 0.55 : 0.38) * vigor;
      m.torso.rotation.z = wave * 0.07;
      m.flagArm.rotation.z = -0.25 + wave * amp;
      m.flagArm.rotation.x = Math.sin(timeSec * speed * 0.7 + m.phase) * 0.22;
      m.flagCloth.rotation.y = Math.PI / 2 + flutter * 0.28;
      m.flagCloth.rotation.z = wave * 0.14;
    }
  };
  updateMarshals(0, true);

  const setStartLights = (litCount: number, allGreen = false) => {
    for (let i = 0; i < startLights.length; i++) {
      const mat = startLights[i].material as THREE.MeshStandardMaterial;
      if (allGreen) {
        mat.color.setHex(0x22c55e);
        mat.emissive.setHex(0x22c55e);
        mat.emissiveIntensity = 2.0;
      } else if (i < litCount) {
        mat.color.setHex(0xef4444);
        mat.emissive.setHex(0xef4444);
        mat.emissiveIntensity = 2.2;
      } else {
        mat.color.setHex(0x1e293b);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }
  };

  // 15. Pooled 3D Wet Asphalt Rain Patch Decals (rendered dynamically when weather shifts to clouds/rain)
  const maxPuddleCount = 16;
  const puddleGeo = new THREE.PlaneGeometry(2, 2);
  puddleGeo.rotateX(-Math.PI / 2);
  const puddleMat = new THREE.MeshBasicMaterial({
    map: textures.wetPuddleMap,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  disposables.push(puddleGeo, puddleMat);

  const puddleMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < maxPuddleCount; i++) {
    const pm = new THREE.Mesh(puddleGeo, puddleMat);
    pm.visible = false;
    pm.position.set(0, 0.025, 0);
    group.add(pm);
    puddleMeshes.push(pm);
  }

  const syncRainPatches = (patches: RainPatch[], rainIntensity: number) => {
    puddleMat.opacity = Math.min(0.88, 0.42 + rainIntensity * 0.48);
    for (let i = 0; i < maxPuddleCount; i++) {
      const mesh = puddleMeshes[i];
      if (i < patches.length) {
        const p = patches[i];
        mesh.visible = true;
        mesh.position.set(p.x, 0.026, p.z);
        mesh.rotation.y = p.heading;
        mesh.scale.set(p.radiusLat, 1, p.radiusS);
      } else {
        mesh.visible = false;
      }
    }
  };

  return {
    group,
    startLights,
    colliders: layout.colliders,
    setStartLights,
    syncRainPatches,
    updateCrowd,
    updateMarshals,
    updateAdboards: (timeSec: number) => textures.updateAdboards(timeSec),
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
