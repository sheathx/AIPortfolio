import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const MODEL_URL = "./assets/portfoliomemoji.glb";
const instances = new Set();
const pointer = new THREE.Vector2();
let modelPromise = null;
let activeDrag = null;

function loadModel() {
  if (!modelPromise) {
    modelPromise = new Promise((resolve, reject) => {
      new GLTFLoader().load(MODEL_URL, resolve, undefined, reject);
    });
  }
  return modelPromise;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function updatePointer(clientX, clientY) {
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = (clientY / window.innerHeight) * 2 - 1;
}

function getModelScale(kind) {
  if (kind === "profile") return 1.78;
  if (kind === "fun") return 1.86;
  if (kind === "chat") return 1.92;
  return 2.02;
}

function frameAvatar(scene, kind) {
  const root = scene.clone(true);
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxAxis = Math.max(size.x, size.y, size.z) || 1;
  const frame = new THREE.Group();

  root.position.sub(center);
  root.scale.setScalar(getModelScale(kind) / maxAxis);
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) {
        child.material = child.material.clone();
        child.material.roughness = Math.min(child.material.roughness ?? 0.8, 0.72);
      }
    }
  });
  frame.add(root);
  return frame;
}

class Avatar3D {
  constructor(element) {
    this.element = element;
    this.kind = element.dataset.avatarKind || "default";
    this.draggable = element.dataset.avatarDraggable === "true";
    this.drag = { x: 0, y: 0 };
    this.targetDrag = { x: 0, y: 0 };
    this.velocity = { x: 0, y: 0 };
    this.clickPulse = 0;
    this.hover = false;
    this.ready = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.camera.position.set(0, 0.02, this.kind === "hero" ? 4.3 : 4.8);

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.element.appendChild(this.renderer.domElement);

    this.group = new THREE.Group();
    this.group.position.y = this.kind === "chat" ? -0.06 : -0.1;
    this.scene.add(this.group);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb7c7d6, 2.7));
    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(2.4, 3.2, 3.5);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xb6fff2, 1.1);
    fill.position.set(-3, 1, 2);
    this.scene.add(fill);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.element);
    this.bind();
    this.resize();
    this.init();
  }

  async init() {
    try {
      const gltf = await loadModel();
      this.model = frameAvatar(gltf.scene, this.kind);
      this.model.rotation.y = this.kind === "hero" ? -0.16 : 0;
      this.group.add(this.model);
      this.ready = true;
      this.element.classList.add("is-ready");
    } catch (error) {
      console.error("Could not load 3D avatar:", error);
      this.element.classList.add("is-failed");
    }
  }

  bind() {
    this.element.addEventListener("pointerenter", () => {
      this.hover = true;
    });
    this.element.addEventListener("pointerleave", () => {
      this.hover = false;
    });
    this.element.addEventListener("click", () => {
      this.clickPulse = 1;
    });

    if (!this.draggable) return;

    this.element.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      this.element.setPointerCapture(event.pointerId);
      activeDrag = {
        instance: this,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        baseX: this.targetDrag.x,
        baseY: this.targetDrag.y
      };
      this.element.classList.add("is-dragging");
      this.clickPulse = 1;
    });

    this.element.addEventListener("pointermove", (event) => {
      if (!activeDrag || activeDrag.instance !== this || activeDrag.pointerId !== event.pointerId) return;
      const rect = this.element.getBoundingClientRect();
      const maxX = Math.max(70, window.innerWidth / 2 - rect.width / 2 - 12);
      const maxY = Math.max(70, window.innerHeight / 2 - rect.height / 2 - 12);
      this.targetDrag.x = clamp(activeDrag.baseX + event.clientX - activeDrag.startX, -maxX, maxX);
      this.targetDrag.y = clamp(activeDrag.baseY + event.clientY - activeDrag.startY, -maxY, maxY);
    });

    this.element.addEventListener("pointerup", (event) => this.endDrag(event));
    this.element.addEventListener("pointercancel", (event) => this.endDrag(event));
  }

  endDrag(event) {
    if (!activeDrag || activeDrag.instance !== this || activeDrag.pointerId !== event.pointerId) return;
    activeDrag = null;
    this.element.classList.remove("is-dragging");
  }

  resize() {
    const rect = this.element.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  update(time) {
    this.drag.x += (this.targetDrag.x - this.drag.x) * 0.34;
    this.drag.y += (this.targetDrag.y - this.drag.y) * 0.34;
    this.velocity.x += (this.targetDrag.x - this.drag.x - this.velocity.x) * 0.22;
    this.velocity.y += (this.targetDrag.y - this.drag.y - this.velocity.y) * 0.22;

    if (this.draggable) {
      this.element.style.setProperty("--avatar-x", `${this.drag.x}px`);
      this.element.style.setProperty("--avatar-y", `${this.drag.y}px`);
    }

    if (this.ready) {
      const intensity = this.hover || this.draggable ? 1 : 0.58;
      const targetY = pointer.x * (this.kind === "hero" ? 0.46 : 0.26) * intensity;
      const targetX = pointer.y * (this.kind === "hero" ? 0.18 : 0.1) * intensity;
      const dragLean = clamp(this.velocity.x / 380, -0.26, 0.26);
      const bounce = Math.sin(time * 0.0016) * (this.kind === "chat" ? 0.018 : 0.035);

      this.group.rotation.y += (targetY + dragLean - this.group.rotation.y) * 0.16;
      this.group.rotation.x += (targetX - this.group.rotation.x) * 0.16;
      this.group.rotation.z += ((this.draggable ? -this.velocity.x / 650 : 0) - this.group.rotation.z) * 0.18;
      this.group.position.y = (this.kind === "hero" ? -0.1 : -0.05) + bounce;

      this.clickPulse *= 0.82;
      const pulseScale = 1 + Math.sin(this.clickPulse * Math.PI) * 0.1;
      this.group.scale.setScalar(pulseScale);
    }

    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.resizeObserver.disconnect();
    this.renderer.dispose();
    this.element.textContent = "";
    instances.delete(this);
  }
}

function mountAvatars(root = document) {
  root.querySelectorAll("[data-avatar-3d]").forEach((element) => {
    if (element.avatar3d) return;
    const instance = new Avatar3D(element);
    element.avatar3d = instance;
    instances.add(instance);
  });
}

function animate(time) {
  instances.forEach((instance) => instance.update(time));
  requestAnimationFrame(animate);
}

window.addEventListener("pointermove", (event) => updatePointer(event.clientX, event.clientY), { passive: true });
window.addEventListener("pointerdown", (event) => updatePointer(event.clientX, event.clientY), { passive: true });
window.addEventListener("resize", () => instances.forEach((instance) => instance.resize()));

mountAvatars();
new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    mutation.addedNodes.forEach((node) => {
      if (node.nodeType === Node.ELEMENT_NODE) mountAvatars(node);
    });
  });
}).observe(document.body, { childList: true, subtree: true });
requestAnimationFrame(animate);
