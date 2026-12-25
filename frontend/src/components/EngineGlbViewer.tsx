import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface EngineGlbViewerProps {
  modelUrl?: string;
  fallbackImageUrl?: string;
  className?: string;
  egtCelsius?: number;
}

/**
 * Interactive Three.js glTF/GLB viewer for the MALE UAV 4-stroke boxer engine.
 * Renders the CAD GLB with PBR environment lighting, damped orbit controls,
 * gentle auto-rotation, and subtle exhaust thermal glow driven by telemetry.
 */
export const EngineGlbViewer: React.FC<EngineGlbViewerProps> = ({
  modelUrl = '/models/male_uav_4stroke_engine.glb',
  fallbackImageUrl = '/home-engine-twin.jpg',
  className = '',
  egtCelsius = 720,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const egtRef = useRef<number>(egtCelsius);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    egtRef.current = egtCelsius;
  }, [egtCelsius]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 360;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setStatus('error');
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

    // Studio IBL environment so metallic PBR surfaces reflect cleanly
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 50);
    camera.position.set(1.55, 0.85, 1.85);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.85;
    controls.minDistance = 1.3;
    controls.maxDistance = 4.2;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.58;
    controls.target.set(0, 0.02, 0);
    controls.update();

    // Studio 3-point lighting matching Digital Twin dark-cyan aesthetic
    const hemiLight = new THREE.HemisphereLight(0xd8ecff, 0x101828, 0.6);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(3, 5, 4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const cyanFill = new THREE.DirectionalLight(0x22d3ee, 0.75);
    cyanFill.position.set(-4, 1.5, -2.5);
    scene.add(cyanFill);

    const warmRim = new THREE.DirectionalLight(0xffb066, 0.7);
    warmRim.position.set(0.5, 2.5, -4.5);
    scene.add(warmRim);

    // Subtle holographic ground grid & shadow receiver
    const grid = new THREE.GridHelper(4.5, 24, 0x164e63, 0x0f172a);
    grid.position.y = -0.52;
    scene.add(grid);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 5),
      new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.45 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.518;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    let exhaustMaterials: THREE.MeshStandardMaterial[] = [];
    let isDisposed = false;
    let loadedRoot: THREE.Object3D | null = null;

    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        if (isDisposed) return;

        const model = gltf.scene;

        // Normalize scale & center at origin
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const targetSize = 1.65;
        const scale = targetSize / maxDim;

        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

        // Place bottom just above the grid plane
        const scaledBox = new THREE.Box3().setFromObject(model);
        model.position.y += -0.5 - scaledBox.min.y;

        model.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            if (mesh.name.includes('Exhaust_Headers')) {
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              mats.forEach((m) => {
                if (m instanceof THREE.MeshStandardMaterial) {
                  exhaustMaterials.push(m);
                }
              });
            }
          }
        });

        loadedRoot = model;
        scene.add(model);
        setStatus('ready');
      },
      undefined,
      () => {
        if (!isDisposed) setStatus('error');
      }
    );

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);

      // Subtle telemetry-linked exhaust header thermal glow
      if (exhaustMaterials.length > 0) {
        const heat = Math.max(0, Math.min(0.32, (egtRef.current - 720) / 480));
        for (const mat of exhaustMaterials) {
          mat.emissive.setRGB(heat, heat * 0.22, 0);
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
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
      resizeObserver.disconnect();
      controls.dispose();

      if (loadedRoot) {
        loadedRoot.traverse((obj) => {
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
  }, [modelUrl]);

  if (status === 'error') {
    return (
      <img
        src={fallbackImageUrl}
        alt="Digital Twin Aero-Piston Engine"
        className={`w-full h-full object-contain object-center ${className}`}
      />
    );
  }

  return (
    <div className={`relative w-full h-full ${className}`}>
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#070c17]/80 pointer-events-none">
          <div className="flex items-center space-x-2 text-xs font-mono text-cyan-300">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            <span>Loading 3D Engine Model...</span>
          </div>
        </div>
      )}

      {status === 'ready' && (
        <div className="absolute bottom-2.5 left-3 pointer-events-none text-[10px] text-slate-400/90 font-mono flex items-center gap-2 z-10">
          <span>Drag to rotate</span>
          <span>•</span>
          <span>Scroll to zoom</span>
          <span>•</span>
          <span className="text-cyan-400 font-semibold">MALE UAV 4-Stroke Boxer</span>
        </div>
      )}
    </div>
  );
};
