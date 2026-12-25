import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, Layers, RotateCcw } from 'lucide-react';
import { useSimulation } from '../../context/SimulationContext';

export const Engine3DCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const {
    currentFrame,
    controls: simControls,
    isPlaying,
    playbackRate,
    faultInjection,
  } = useSimulation();

  // Telemetry references for the animation loop
  const raw = currentFrame?.raw_measurements;
  const targetRpmRef = useRef<number>(raw?.rpm || 2400);
  const targetThrRef = useRef<number>((simControls?.throttle_pct || 70) / 100);
  const targetChtRef = useRef<number>(raw?.cht || 140);
  const targetEgtRef = useRef<number>(raw?.egt || 750);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const playbackRateRef = useRef<number>(playbackRate);
  const faultRef = useRef<{ type: string; cyl: number }>({ type: 'normal', cyl: 2 });

  useEffect(() => {
    targetRpmRef.current = raw?.rpm || 2400;
    targetThrRef.current = (simControls?.throttle_pct || 70) / 100;
    targetChtRef.current = raw?.cht || 140;
    targetEgtRef.current = raw?.egt || 750;
    isPlayingRef.current = isPlaying;
    playbackRateRef.current = playbackRate;

    if (faultInjection.is_active) {
      const ft = faultInjection.fault_type;
      let mapped = 'normal';
      if (ft === 'combustion_irregularity') mapped = 'misfire';
      else if (ft === 'thermal_abnormality') mapped = 'overheat';
      else if (ft === 'efficiency_degradation') mapped = 'knock';
      else if (ft === 'sensor_bias' || ft === 'sensor_drift') mapped = 'lowOil';
      else mapped = 'misfire';
      faultRef.current = { type: mapped, cyl: 2 };
    } else {
      faultRef.current = { type: 'normal', cyl: 2 };
    }
  }, [raw, simControls, isPlaying, playbackRate, faultInjection]);

  const [activePreset, setActivePreset] = useState<'3/4' | 'prop' | 'top' | 'turbo'>('3/4');
  const [isXRay, setIsXRay] = useState<boolean>(false);
  const [isExploded, setIsExploded] = useState<boolean>(false);
  const [modelLoaded, setModelLoaded] = useState<boolean>(false);

  const setPresetRef = useRef<(preset: '3/4' | 'prop' | 'top' | 'turbo') => void>(() => {});
  const toggleXRayRef = useRef<() => void>(() => {});
  const toggleExplodeRef = useRef<() => void>(() => {});
  const resetCameraRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 380;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070c18);

    // Studio IBL environment for realistic CAD PBR metals
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 50);
    const ENGINE_TARGET = new THREE.Vector3(0, 0.02, 0.02);
    camera.position.set(1.15, 0.55, 1.25);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.07;
    orbit.enablePan = false;
    orbit.minDistance = 0.75;
    orbit.maxDistance = 3.2;
    orbit.target.copy(ENGINE_TARGET);
    orbit.update();

    // Studio 3-point lighting
    const hemiLight = new THREE.HemisphereLight(0xd8ecff, 0x182030, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(2.5, 4.0, 3.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const cyanFill = new THREE.DirectionalLight(0x00d2ff, 0.7);
    cyanFill.position.set(-3.0, 1.2, -1.5);
    scene.add(cyanFill);

    const rimLight = new THREE.DirectionalLight(0xffaa55, 0.85);
    rimLight.position.set(0.4, 2.0, -3.5);
    scene.add(rimLight);

    // Root Engine Group (native GLB meter scale: ~0.76m W x 0.52m H x 0.78m L, +Z front)
    const root = new THREE.Group();
    scene.add(root);

    // Materials for internal kinematic parts & propeller
    const M = (color: number, metalness = 0.8, roughness = 0.25) =>
      new THREE.MeshStandardMaterial({ color, metalness, roughness });

    const aluminumM = M(0xc8d5e5, 0.88, 0.2);
    const darkAlloyM = M(0x384456, 0.75, 0.35);
    const steelM = M(0xdfe7f2, 0.92, 0.16);
    const chromeM = M(0xf0f5ff, 0.96, 0.1);
    const carbonBladeM = M(0x181f29, 0.35, 0.36);
    const goldBoltM = M(0xd8a84e, 0.88, 0.22);

    // 1. 3-BLADE AERODYNAMIC PROPELLER & SPINNER (Mounted on +Z Gearbox Flange at [0, 0.012, 0.312])
    const propAssembly = new THREE.Group();
    propAssembly.position.set(0, 0.012, 0.312);
    root.add(propAssembly);

    // Parabolic Ogive Spinner Cone pointing along +Z
    const spinnerPoints: THREE.Vector2[] = [];
    const spinnerSegments = 28;
    const spinnerLength = 0.155;
    const spinnerRadius = 0.078;
    for (let i = 0; i <= spinnerSegments; i++) {
      const t = i / spinnerSegments;
      const z = (1 - t) * spinnerLength;
      const r = spinnerRadius * Math.pow(t, 0.62);
      spinnerPoints.push(new THREE.Vector2(r, z));
    }
    const spinnerGeo = new THREE.LatheGeometry(spinnerPoints, 40);
    const spinner = new THREE.Mesh(spinnerGeo, chromeM);
    spinner.rotation.x = Math.PI / 2;
    spinner.position.z = 0.042;
    spinner.castShadow = true;
    propAssembly.add(spinner);

    // Spinner Backplate & Hub Body
    const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.079, 0.079, 0.014, 40), darkAlloyM);
    backplate.rotation.x = Math.PI / 2;
    backplate.position.z = 0.036;
    propAssembly.add(backplate);

    const hubBody = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.042, 32), aluminumM);
    hubBody.rotation.x = Math.PI / 2;
    hubBody.position.z = 0.018;
    propAssembly.add(hubBody);

    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI * 2) / 6;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.01, 10), goldBoltM);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(Math.cos(ang) * 0.044, Math.sin(ang) * 0.044, 0.042);
      propAssembly.add(bolt);
    }

    // 3-Blade Swept Airfoil Blades
    function createAirfoilBlade() {
      const bladeGroup = new THREE.Group();
      const airfoil = new THREE.Shape();
      airfoil.moveTo(0, 0);
      airfoil.bezierCurveTo(0.04, 0.08, 0.25, 0.12, 0.6, 0.06);
      airfoil.bezierCurveTo(0.8, 0.03, 0.95, 0.01, 1.0, 0.0);
      airfoil.bezierCurveTo(0.85, -0.015, 0.4, -0.035, 0.15, -0.03);
      airfoil.bezierCurveTo(0.05, -0.025, 0.0, -0.01, 0, 0);

      const span = 0.34;
      const stations = 16;
      const geom = new THREE.BufferGeometry();
      const vertices: number[] = [];
      const indices: number[] = [];
      const shapePoints = airfoil.getPoints(20);
      const numPts = shapePoints.length;

      for (let s = 0; s <= stations; s++) {
        const t = s / stations;
        const y = 0.046 + t * span;
        const chordScale = t < 0.2
          ? THREE.MathUtils.lerp(0.022, 0.048, t / 0.2)
          : THREE.MathUtils.lerp(0.048, 0.016, (t - 0.2) / 0.8);
        const thickScale = THREE.MathUtils.lerp(0.85, 0.25, t);
        const twistRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(32, 12, t));
        const cosTw = Math.cos(twistRad);
        const sinTw = Math.sin(twistRad);
        const sweepX = Math.pow(t, 2.2) * -0.018;

        for (let p = 0; p < numPts; p++) {
          const pt = shapePoints[p];
          const lz = (pt.x - 0.25) * chordScale;
          const lx = pt.y * chordScale * thickScale;
          const rx = lx * cosTw - lz * sinTw + sweepX;
          const rz = lx * sinTw + lz * cosTw;
          vertices.push(rx, y, rz);
        }
      }

      for (let s = 0; s < stations; s++) {
        for (let p = 0; p < numPts - 1; p++) {
          const a = s * numPts + p;
          const b = (s + 1) * numPts + p;
          const c = (s + 1) * numPts + (p + 1);
          const d = s * numPts + (p + 1);
          indices.push(a, b, d, b, c, d);
        }
      }

      geom.setIndex(indices);
      geom.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geom.computeVertexNormals();

      const bladeMesh = new THREE.Mesh(geom, carbonBladeM);
      bladeMesh.castShadow = true;
      bladeMesh.receiveShadow = true;
      bladeGroup.add(bladeMesh);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.032, 20), aluminumM);
      cuff.position.y = 0.038;
      bladeGroup.add(cuff);

      const tip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.004, 0.011, 0.032, 14),
        new THREE.MeshStandardMaterial({ color: 0xffcc00, roughness: 0.38 })
      );
      tip.position.set(-0.016, 0.046 + span - 0.016, 0);
      bladeGroup.add(tip);

      return bladeGroup;
    }

    for (let i = 0; i < 3; i++) {
      const bladeHolder = new THREE.Group();
      bladeHolder.position.z = 0.022;
      bladeHolder.rotation.z = (i * Math.PI * 2) / 3;
      bladeHolder.add(createAirfoilBlade());
      propAssembly.add(bladeHolder);
    }

    // 2. INTERNAL CRANKSHAFT & 4-STROKE KINEMATICS (Aligned to GLB cylinder bores)
    // Exact GLB cylinder coordinates from build_male_uav_engine_glb.py:
    // Z = [+0.092, -0.068, +0.064, -0.096], Side X = [+1, +1, -1, -1]
    const Z_CYL = [0.092, -0.068, 0.064, -0.096];
    const SIDE = [1, 1, -1, -1];
    const FIRE = [0, 360, 540, 180];
    const CR = 0.032; // Crank throw (m)
    const L_ROD = 0.155; // Connecting rod length (m)
    const HEAD_X = 0.234; // Cylinder head inner face (m)
    const BORE_R = 0.044;

    const crankGroup = new THREE.Group();
    crankGroup.position.set(0, 0, -0.01);
    root.add(crankGroup);

    const mainShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 24), chromeM);
    mainShaft.rotation.x = Math.PI / 2;
    crankGroup.add(mainShaft);

    for (let i = 0; i < 4; i++) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.032, 16), steelM);
      pin.rotation.x = Math.PI / 2;
      pin.position.set(SIDE[i] * CR, 0, Z_CYL[i] + 0.01);
      crankGroup.add(pin);

      const cw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.042, 0.012, 20, 1, false, 0, Math.PI),
        darkAlloyM
      );
      cw.rotation.x = Math.PI / 2;
      cw.position.set(-SIDE[i] * 0.016, 0, Z_CYL[i] - 0.012);
      crankGroup.add(cw);
    }

    interface CylinderObj {
      n: number;
      zc: number;
      pistonGroup: THREE.Group;
      rod: THREE.Mesh;
      gas: THREE.Mesh;
      gasMat: THREE.MeshBasicMaterial;
      valves: THREE.Mesh[];
      sparkPlugMat: THREE.MeshBasicMaterial;
      cht: number;
      stroke: string;
    }
    const cylinderObjs: CylinderObj[] = [];

    for (let i = 0; i < 4; i++) {
      const n = SIDE[i];
      const zc = Z_CYL[i];
      const cylGroup = new THREE.Group();
      cylGroup.position.set(0, 0, zc);
      root.add(cylGroup);

      // Piston + Rings + Gudgeon Pin
      const pistonGroup = new THREE.Group();
      cylGroup.add(pistonGroup);

      const pistonCrown = new THREE.Mesh(new THREE.CylinderGeometry(BORE_R, BORE_R, 0.044, 28), aluminumM);
      pistonCrown.rotation.z = Math.PI / 2;
      pistonGroup.add(pistonCrown);

      for (let ring = 0; ring < 3; ring++) {
        const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(BORE_R + 0.001, 0.0015, 8, 28), darkAlloyM);
        ringMesh.rotation.y = Math.PI / 2;
        ringMesh.position.x = (ring - 1) * 0.01;
        pistonGroup.add(ringMesh);
      }

      const gudgeonPin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.082, 14), chromeM);
      pistonGroup.add(gudgeonPin);

      // Connecting Rod (aligned along X)
      const rod = new THREE.Mesh(new THREE.BoxGeometry(L_ROD, 0.012, 0.012), steelM);
      cylGroup.add(rod);

      // Transparent 4-Stroke Combustion Gas Chamber
      const gasMat = new THREE.MeshBasicMaterial({
        color: 0x00d2ff,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const gas = new THREE.Mesh(new THREE.CylinderGeometry(BORE_R - 0.002, BORE_R - 0.002, 1, 28), gasMat);
      gas.rotation.z = Math.PI / 2;
      cylGroup.add(gas);

      // Intake & Exhaust Valves
      const valves = [-0.018, 0.018].map((vy) => {
        const v = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 16), steelM);
        v.rotation.z = Math.PI / 2;
        v.position.set(n * HEAD_X, vy, 0);
        cylGroup.add(v);
        return v;
      });

      // Spark Plug Tip Flash
      const sparkPlugMat = new THREE.MeshBasicMaterial({ color: 0x444444 });
      const sparkPlug = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 12), sparkPlugMat);
      sparkPlug.position.set(n * (HEAD_X - 0.004), 0.014, 0);
      cylGroup.add(sparkPlug);

      cylinderObjs.push({
        n,
        zc,
        pistonGroup,
        rod,
        gas,
        gasMat,
        valves,
        sparkPlugMat,
        cht: 140,
        stroke: 'INT',
      });
    }

    // 3. LOAD THE MALE UAV 4-STROKE BOXER GLB SHELL
    interface AssemblyNode {
      obj: THREE.Object3D;
      basePos: THREE.Vector3;
      explodeDir: THREE.Vector3;
    }
    const glbAssemblies: AssemblyNode[] = [];
    const translucentMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseOpacity: number }> = [];
    const rightBankMaterials: THREE.MeshStandardMaterial[] = [];
    const leftBankMaterials: THREE.MeshStandardMaterial[] = [];
    const exhaustMaterials: THREE.MeshStandardMaterial[] = [];

    const EXPLODE_DIRS: Record<string, THREE.Vector3> = {
      Crankcase_Assembly: new THREE.Vector3(0, 0, 0),
      Reduction_Gearbox: new THREE.Vector3(0, 0, 0.14),
      Cylinder_Bank_Right: new THREE.Vector3(0.16, 0, 0),
      Cylinder_Bank_Left: new THREE.Vector3(-0.16, 0, 0),
      Intake_System: new THREE.Vector3(0, 0.14, 0),
      Fuel_Ignition_System: new THREE.Vector3(0, 0.2, 0),
      Turbocharger_System: new THREE.Vector3(-0.08, 0.08, -0.14),
      Intercooler_Assembly: new THREE.Vector3(0.08, 0.14, -0.1),
      Exhaust_Headers: new THREE.Vector3(0, -0.14, -0.06),
      Oil_System: new THREE.Vector3(0, -0.14, 0.08),
      Engine_Mount_Truss: new THREE.Vector3(0, 0, -0.18),
    };

    let glbRoot: THREE.Object3D | null = null;
    let isDisposed = false;

    const loader = new GLTFLoader();
    loader.load('/models/male_uav_4stroke_engine.glb', (gltf) => {
      if (isDisposed) return;

      glbRoot = gltf.scene;
      glbRoot.traverse((obj) => {
        if (obj.parent && obj.parent.name === 'MALE_UAV_4Stroke_Boxer_Engine') {
          glbAssemblies.push({
            obj,
            basePos: obj.position.clone(),
            explodeDir: EXPLODE_DIRS[obj.name] || new THREE.Vector3(),
          });
        }

        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;

          // Clone materials per assembly so thermal glow & transparency are independent
          const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = origMats.map((m) => m.clone());
          mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];

          const isCutawayShell =
            mesh.name.includes('Crankcase_Assembly') ||
            mesh.name.includes('Cylinder_Bank_Right') ||
            mesh.name.includes('Cylinder_Bank_Left');

          clonedMats.forEach((m) => {
            if (!(m instanceof THREE.MeshStandardMaterial)) return;

            if (isCutawayShell) {
              m.transparent = true;
              m.opacity = isXRayLocal ? 0.12 : 0.36;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
              translucentMaterials.push({ mat: m, baseOpacity: 0.36 });
            }

            if (mesh.name.includes('Cylinder_Bank_Right')) {
              rightBankMaterials.push(m);
            } else if (mesh.name.includes('Cylinder_Bank_Left')) {
              leftBankMaterials.push(m);
            } else if (mesh.name.includes('Exhaust_Headers') || mesh.name.includes('Turbocharger_System')) {
              exhaustMaterials.push(m);
            }
          });
        }
      });

      root.add(glbRoot);
      setModelLoaded(true);
    });

    // 4. FLOOR GRID & SHADOW RECEIVER
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshBasicMaterial({ color: 0x070c18 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.34;
    scene.add(floor);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.45 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.338;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const gridHelper = new THREE.GridHelper(6, 30, 0x1b2d48, 0x0c1626);
    gridHelper.position.y = -0.336;
    scene.add(gridHelper);

    // 5. ANIMATION LOOP & INTERACTIVE CONTROLS
    const colIntake = new THREE.Color(0x00d2ff);
    const colCompress = new THREE.Color(0xf5d76e);
    const colFlame = new THREE.Color(0xff8800);
    const colCombust = new THREE.Color(0xd23c10);
    const colExhaust = new THREE.Color(0x7a8698);
    const colKnock = new THREE.Color(0xff1133);
    const workingColor = new THREE.Color();

    let crankAngle = 0;
    let lastTime = performance.now();
    let currentRpm = 2400;
    let currentThr = 0.7;
    let animId = 0;

    const REDUCTION_RATIO = 2.43;

    let explodeOffset = 0;
    let isExplodedLocal = false;
    let isXRayLocal = false;

    toggleExplodeRef.current = () => {
      isExplodedLocal = !isExplodedLocal;
      setIsExploded(isExplodedLocal);
    };

    toggleXRayRef.current = () => {
      isXRayLocal = !isXRayLocal;
      setIsXRay(isXRayLocal);
      translucentMaterials.forEach(({ mat, baseOpacity }) => {
        mat.opacity = isXRayLocal ? 0.12 : baseOpacity;
      });
    };

    const targetCamPos = camera.position.clone();
    let lerpingCam = false;

    setPresetRef.current = (preset) => {
      setActivePreset(preset);
      lerpingCam = true;
      if (preset === '3/4') {
        targetCamPos.set(1.15, 0.55, 1.25);
      } else if (preset === 'prop') {
        targetCamPos.set(0.35, 0.22, 1.45);
      } else if (preset === 'top') {
        targetCamPos.set(0.0, 1.65, 0.12);
      } else if (preset === 'turbo') {
        targetCamPos.set(-1.1, 0.45, -1.15);
      }
    };

    resetCameraRef.current = () => {
      setPresetRef.current('3/4');
    };

    const stopCamLerp = () => {
      lerpingCam = false;
    };
    orbit.addEventListener('start', stopCamLerp);

    function animate(now: number) {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const k = Math.min(1, dt * 3.5);
      currentRpm += (targetRpmRef.current - currentRpm) * k;
      currentThr += (targetThrRef.current - currentThr) * k;

      if (isPlayingRef.current && currentRpm > 50) {
        const visualSpeed = currentRpm * 0.35 * playbackRateRef.current;
        const crankStep = visualSpeed * 6 * dt;
        crankAngle = (crankAngle + crankStep) % 720;
      }
      const thetaRad = (crankAngle * Math.PI) / 180;

      // Explode assemblies & propeller
      explodeOffset += ((isExplodedLocal ? 1.0 : 0.0) - explodeOffset) * Math.min(1, dt * 4);
      glbAssemblies.forEach(({ obj, basePos, explodeDir }) => {
        obj.position.copy(basePos).addScaledVector(explodeDir, explodeOffset);
      });
      propAssembly.position.z = 0.312 + explodeOffset * 0.22;

      // Rotate Crankshaft & Reduction Propeller around Z
      crankGroup.rotation.z = -thetaRad;
      propAssembly.rotation.z = -thetaRad / REDUCTION_RATIO;

      if (lerpingCam) {
        camera.position.lerp(targetCamPos, dt * 5);
        if (camera.position.distanceTo(targetCamPos) < 0.01) {
          lerpingCam = false;
        }
      }
      orbit.update();

      const fault = faultRef.current;
      let rightBankMaxCht = 140;
      let leftBankMaxCht = 140;

      // Update 4 Opposed Cylinders (Transparent Strokes + Pistons + Valves + Spark)
      cylinderObjs.forEach((cyl, i) => {
        const cycAngle = (((crankAngle - FIRE[i] + 360) % 720) + 720) % 720;
        const crankRad = ((cycAngle % 360) + (cyl.n < 0 ? 180 : 0)) * (Math.PI / 180);

        const s = CR * Math.cos(crankRad) + Math.sqrt(L_ROD * L_ROD - Math.pow(CR * Math.sin(crankRad), 2));
        const xPos = cyl.n * (s + explodeOffset * 0.08);
        cyl.pistonGroup.position.x = xPos;

        const px = cyl.n * CR * Math.cos(crankRad);
        const py = CR * Math.sin(crankRad);
        cyl.rod.position.set((px + cyl.n * s) / 2, py / 2, 0);
        cyl.rod.rotation.z = Math.atan2(-py, cyl.n * s - px);

        const topOfPiston = s + 0.022;
        const gasLen = Math.max(HEAD_X - topOfPiston, 0.005);
        cyl.gas.scale.y = gasLen;
        cyl.gas.position.x = cyl.n * ((HEAD_X + topOfPiston) / 2 + explodeOffset * 0.04);

        // Valves
        cyl.valves[0].position.x =
          cyl.n * (HEAD_X - (cycAngle < 180 ? Math.sin((cycAngle * Math.PI) / 180) * 0.012 : 0));
        cyl.valves[1].position.x =
          cyl.n * (HEAD_X - (cycAngle >= 540 ? Math.sin(((cycAngle - 540) * Math.PI) / 180) * 0.012 : 0));

        // 4-Stroke Transparent Gas Color
        let stroke = 'INT';
        let opacity = 0.32;

        if (cycAngle < 180) {
          stroke = 'INT';
          workingColor.copy(colIntake);
          opacity = 0.35;
        } else if (cycAngle < 360) {
          stroke = 'CMP';
          workingColor.copy(colIntake).lerp(colCompress, (cycAngle - 180) / 180);
          opacity = 0.42 + 0.25 * ((cycAngle - 180) / 180);
        } else if (cycAngle < 540) {
          stroke = 'PWR';
          const f = (cycAngle - 360) / 180;
          if (fault.type === 'misfire' && i === fault.cyl) {
            workingColor.copy(colCompress).lerp(colExhaust, f);
            opacity = 0.22;
          } else {
            workingColor.copy(colFlame).lerp(colCombust, f);
            opacity = (0.92 - 0.45 * f) * (0.5 + 0.5 * currentThr);
            if (fault.type === 'knock' && i === fault.cyl && cycAngle < 430) {
              workingColor.lerp(colKnock, 0.9);
            }
          }
        } else {
          stroke = 'EXH';
          workingColor.copy(colExhaust);
          opacity = 0.35;
        }

        cyl.gasMat.color.copy(workingColor);
        cyl.gasMat.opacity = opacity;
        cyl.stroke = stroke;

        cyl.sparkPlugMat.color.set(cycAngle > 346 && cycAngle < 364 ? 0xffffff : 0x333333);

        // CHT Tracking per cylinder
        let targetCht = targetChtRef.current + currentThr * 14;
        if (fault.type === 'overheat' && i === fault.cyl) targetCht += 75;
        if (fault.type === 'misfire' && i === fault.cyl) targetCht -= 38;
        cyl.cht += (targetCht - cyl.cht) * Math.min(1, dt * 0.9);

        if (cyl.n > 0) rightBankMaxCht = Math.max(rightBankMaxCht, cyl.cht);
        else leftBankMaxCht = Math.max(leftBankMaxCht, cyl.cht);
      });

      // Apply Thermal Heating Glow to Cylinder Banks
      const rightStress = Math.min(1, Math.max(0, (rightBankMaxCht - 155) / 140));
      rightBankMaterials.forEach((m) => {
        m.emissive.setRGB(rightStress * 0.85, rightStress * 0.18, 0);
      });

      const leftStress = Math.min(1, Math.max(0, (leftBankMaxCht - 155) / 140));
      leftBankMaterials.forEach((m) => {
        m.emissive.setRGB(leftStress * 0.85, leftStress * 0.18, 0);
      });

      // Detonation Shake
      const isKnocking = fault.type === 'knock' && cylinderObjs[fault.cyl]?.stroke === 'PWR';
      root.position.x = isKnocking ? (Math.random() - 0.5) * 0.014 : 0;
      root.position.y = isKnocking ? (Math.random() - 0.5) * 0.009 : 0;

      // Exhaust & Turbo Thermal Heating Glow
      const pipeHeat = Math.max(0, Math.min(0.42, (targetEgtRef.current - 700) / 420));
      exhaustMaterials.forEach((m) => {
        m.emissive.setRGB(pipeHeat, pipeHeat * 0.22, 0);
      });

      renderer.render(scene, camera);
      animId = requestAnimationFrame(animate);
    }

    animId = requestAnimationFrame(animate);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animId);
      orbit.removeEventListener('start', stopCamLerp);
      orbit.dispose();
      resizeObserver.disconnect();

      if (glbRoot) {
        glbRoot.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.geometry?.dispose();
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m) => m?.dispose());
          }
        });
      }

      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative w-full h-[380px] sm:h-[400px] bg-[#070c18] rounded-xl overflow-hidden border border-slate-800/80 shadow-inner group">
      {/* Three.js canvas container */}
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {!modelLoaded && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="text-xs font-mono text-cyan-300 bg-[#0a1222]/85 px-3 py-1.5 rounded-lg border border-cyan-500/30">
            Loading 3D Engine CAD & Kinematics...
          </span>
        </div>
      )}

      {/* Floating View Presets Bar (Top Left) */}
      <div className="absolute top-2.5 left-2.5 flex items-center gap-1 bg-[#0a1222]/90 backdrop-blur-md p-1 rounded-xl border border-slate-700/60 shadow-lg text-xs z-10">
        <button
          onClick={() => setPresetRef.current('3/4')}
          className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition ${
            activePreset === '3/4'
              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 shadow-[0_0_8px_rgba(6,182,212,0.3)]'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          3/4 View
        </button>
        <button
          onClick={() => setPresetRef.current('prop')}
          className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition ${
            activePreset === 'prop'
              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 shadow-[0_0_8px_rgba(6,182,212,0.3)]'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          Propeller
        </button>
        <button
          onClick={() => setPresetRef.current('top')}
          className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition ${
            activePreset === 'top'
              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 shadow-[0_0_8px_rgba(6,182,212,0.3)]'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          Top View
        </button>
        <button
          onClick={() => setPresetRef.current('turbo')}
          className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition ${
            activePreset === 'turbo'
              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 shadow-[0_0_8px_rgba(6,182,212,0.3)]'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          Turbo
        </button>
      </div>

      {/* Floating Inspection Controls (Top Right) */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-[#0a1222]/90 backdrop-blur-md p-1 rounded-xl border border-slate-700/60 shadow-lg text-xs z-10">
        <button
          onClick={() => toggleXRayRef.current()}
          className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 ${
            isXRay
              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40'
              : 'text-slate-400 hover:text-white'
          }`}
          title="Toggle Deep X-Ray Transparency"
        >
          <Eye className="w-3 h-3" /> X-Ray
        </button>
        <button
          onClick={() => toggleExplodeRef.current()}
          className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 ${
            isExploded
              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40'
              : 'text-slate-400 hover:text-white'
          }`}
          title="Explode Engine Assemblies"
        >
          <Layers className="w-3 h-3" /> Explode
        </button>
        <button
          onClick={() => resetCameraRef.current()}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 transition"
          title="Reset Camera Center"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Interaction Hint (Bottom Left) */}
      <div className="absolute bottom-2 left-3 pointer-events-none text-[10px] text-slate-400/80 font-mono flex items-center gap-2 z-10">
        <span>Drag to rotate</span>
        <span>•</span>
        <span>Scroll to zoom</span>
        <span>•</span>
        <span className="text-cyan-400 font-semibold">MALE UAV 4-Stroke Boxer + Live Strokes</span>
      </div>
    </div>
  );
};
