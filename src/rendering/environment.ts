import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { MapDef } from '@/maps/types';
import type { QualityProfile } from '@/core/settings';

export interface EnvironmentRefs {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fog: THREE.FogExp2;
  applyQuality: (profile: QualityProfile) => void;
  dispose: () => void;
}

export function buildEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  map: MapDef,
  profile: QualityProfile,
): EnvironmentRefs {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.03);
  scene.environment = envRT.texture;
  pmrem.dispose();

  scene.background = new THREE.Color(map.sky.bottom);
  const fog = new THREE.FogExp2(map.fog.color, map.fog.density * profile.fogScale);
  scene.fog = fog;

  const hemi = new THREE.HemisphereLight(map.ambient.hemiSky, map.ambient.hemiGround, map.ambient.hemiIntensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(map.sky.sun, map.sky.sunIntensity);
  sun.position.set(-52, 78, 34);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = profile.shadows;
  sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
  sun.shadow.camera.left = -64;
  sun.shadow.camera.right = 64;
  sun.shadow.camera.top = 64;
  sun.shadow.camera.bottom = -64;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x9fb6cc, 0.25);
  fill.position.set(40, 30, -50);
  scene.add(fill);

  const skyGeo = new THREE.SphereGeometry(260, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(map.sky.top) },
      bottomColor: { value: new THREE.Color(map.sky.bottom) },
      sunColor: { value: new THREE.Color(map.sky.sun) },
      sunDir: { value: new THREE.Vector3(-0.45, 0.72, 0.35).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 1.6 + 0.18, 0.0, 1.0);
        vec3 col = mix(bottomColor, topColor, pow(h, 0.85));
        float sun = pow(max(dot(normalize(vDir), sunDir), 0.0), 180.0);
        float halo = pow(max(dot(normalize(vDir), sunDir), 0.0), 8.0) * 0.22;
        col += sunColor * (sun * 1.6 + halo);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  const applyQuality = (p: QualityProfile) => {
    sun.castShadow = p.shadows;
    sun.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    fog.density = map.fog.density * p.fogScale;
  };

  const dispose = () => {
    envRT.dispose();
    skyGeo.dispose();
    skyMat.dispose();
  };

  return { sun, hemi, fog, applyQuality, dispose };
}
