import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { resolveModelUrl } from '../../lib/api.js';

function disposeObject(root) {
  root?.traverse((object) => {
    if (!object.isMesh) return;
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.filter(Boolean).forEach((material) => {
      Object.values(material).forEach((value) => {
        if (value?.isTexture) value.dispose();
      });
      material.dispose();
    });
  });
}

export default function Viewport3D({ product, loading = false }) {
  const mountRef = useRef(null);
  const stateRef = useRef({ renderer: null, scene: null, camera: null, controls: null, model: null, frame: 0, loader: null });
  const [modelError, setModelError] = useState('');
  const [modelLoading, setModelLoading] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch (error) {
      setModelError('WebGL is unavailable in this browser. Try enabling hardware acceleration.');
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eeece7');
    scene.add(new THREE.HemisphereLight('#fffdf8', '#77716a', 2.2));
    const keyLight = new THREE.DirectionalLight('#fffaf1', 3.2);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#ffffff', 1.3);
    fillLight.position.set(-4, 2, -3);
    scene.add(fillLight);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#eeece7', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.name = 'viewport-floor';
    scene.add(floor);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    camera.position.set(2.8, 2.15, 3.2);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.minDistance = 0.5;
    controls.maxDistance = 12;
    const state = stateRef.current;
    Object.assign(state, { renderer, scene, camera, controls, model: null, loader: new GLTFLoader() });

    const resize = () => {
      const width = Math.max(mount.clientWidth, 1);
      const height = Math.max(mount.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();
    const animate = () => {
      state.frame = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      observer.disconnect();
      cancelAnimationFrame(state.frame);
      controls.dispose();
      disposeObject(state.model);
      scene.remove(floor);
      floor.geometry.dispose();
      floor.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      stateRef.current = { renderer: null, scene: null, camera: null, controls: null, model: null, frame: 0, loader: null };
    };
  }, []);

  useEffect(() => {
    const state = stateRef.current;
    if (!state.scene) return undefined;
    if (!product?.modelUrl) {
      disposeObject(state.model);
      if (state.model) state.scene.remove(state.model);
      state.model = null;
      setModelLoading(false);
      setModelError(product ? 'No model preview was generated for this configuration.' : '');
      return undefined;
    }
    let disposed = false;
    setModelError('');
    setModelLoading(true);
    disposeObject(state.model);
    if (state.model) state.scene.remove(state.model);
    state.model = null;
    state.loader.load(resolveModelUrl(product.modelUrl), (gltf) => {
      if (disposed) {
        disposeObject(gltf.scene);
        return;
      }
      const model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      model.position.sub(center);
      model.position.y += size.y / 2;
      state.scene.add(model);
      state.model = model;
      state.controls.target.set(0, Math.max(size.y * 0.42, 0.1), 0);
      const largest = Math.max(size.x, size.y, size.z, 0.3);
      state.camera.position.set(largest * 2.6, largest * 1.85, largest * 2.8);
      state.camera.near = largest / 100;
      state.camera.far = largest * 30;
      state.camera.updateProjectionMatrix();
      state.controls.update();
      setModelLoading(false);
    }, undefined, (error) => {
      if (disposed) return;
      console.error('[kothar] Model load failed:', error);
      setModelError('This 3D preview could not be loaded. Try selecting it again.');
      setModelLoading(false);
    });
    return () => { disposed = true; };
  }, [product?.modelUrl]);

  const isLoading = loading || modelLoading;
  return (
    <div className="viewport-shell">
      <div className="viewport-canvas" ref={mountRef} aria-label="Interactive 3D product preview" />
      {!product && !loading && <div className="viewport-empty"><span className="empty-orbit"><span /></span><p>Your next object starts with a thought.</p><span>Describe it to see it take shape</span></div>}
      {isLoading && <div className="viewport-loader" role="status"><span className="loader-ring" /><span>{loading ? 'Crafting your object' : 'Loading 3D preview'}</span><small>Usually takes a few seconds</small></div>}
      {modelError && <div className="viewport-error" role="alert"><span>{modelError}</span></div>}
      <div className="viewport-caption"><span>INTERACTIVE VIEW</span><span>DRAG TO ROTATE · SCROLL TO ZOOM</span></div>
      {product && <div className="viewport-label"><span className="status-dot" /> {product.modelUrl ? 'LIVE PREVIEW' : 'PRINT CHECK'} <span className="label-divider" /> {product.category.toUpperCase()}</div>}
    </div>
  );
}