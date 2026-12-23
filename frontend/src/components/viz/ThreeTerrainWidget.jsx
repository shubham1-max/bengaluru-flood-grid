import { useRef } from "react";
import { useThreeScene } from "../../hooks/useThreeScene";

const VERTEX_SHADER = `
  varying float vElevation;
  varying vec2 vUv;
  uniform float uTime;

  void main() {
    vUv = uv;
    float basin = sin(position.x * 0.9) * cos(position.y * 0.85) * 0.45
                + sin((position.x + position.y) * 1.45) * 0.16;
    float rim = (position.x * position.x + position.y * position.y) * 0.032;
    float zDisp = basin + rim;
    vElevation = zDisp;
    vec3 displaced = vec3(position.x, position.y, zDisp);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  varying float vElevation;
  varying vec2 vUv;
  uniform float uWaterLevel;
  uniform float uTime;

  void main() {
    float contour = abs(fract(vElevation * 6.0) - 0.5);
    float lineMask = 1.0 - smoothstep(0.02, 0.08, contour);
    vec3 chalk = vec3(0.98, 0.973, 0.949);
    vec3 ink = vec3(0.035, 0.035, 0.043);
    vec3 marigold = vec3(0.98, 0.8, 0.082);
    vec3 rosewood = vec3(0.624, 0.071, 0.224);

    float submerged = step(vElevation, uWaterLevel + sin(vUv.x * 12.0 + uTime * 1.6) * 0.03);
    vec3 fillCol = mix(chalk, uWaterLevel > 0.28 ? rosewood : marigold, submerged * 0.55);
    vec3 finalCol = mix(fillCol, ink, lineMask * 0.88);
    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export default function ThreeTerrainWidget({ rainNorm = 0.42 }) {
  const containerRef = useRef(null);
  const rainTargetRef = useRef(rainNorm);
  rainTargetRef.current = Number.isFinite(Number(rainNorm)) ? Number(rainNorm) : 0.42;

  const pointerRef = useRef({ x: 0, y: 0, curX: 0, curY: 0 });

  const webglReady = useThreeScene(
    containerRef,
    ({ scene, camera, THREE }) => {
      camera.position.set(0, -4.6, 3.6);
      camera.lookAt(0, 0, 0);

      const terrainGeo = new THREE.PlaneGeometry(5.8, 4.2, 42, 42);
      const terrainMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uWaterLevel: { value: -0.25 + rainTargetRef.current * 0.65 },
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        side: THREE.DoubleSide,
      });
      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      scene.add(terrainMesh);

      const wireGeo = new THREE.WireframeGeometry(new THREE.PlaneGeometry(5.8, 4.2, 10, 8));
      const wireMat = new THREE.LineBasicMaterial({ color: 0x09090b, transparent: true, opacity: 0.28 });
      const wireMesh = new THREE.LineSegments(wireGeo, wireMat);
      wireMesh.position.z = 0.02;
      scene.add(wireMesh);

      return {
        onFrame: ({ delta, elapsed, reduced }) => {
          terrainMat.uniforms.uTime.value = reduced ? 0 : elapsed;
          const targetLevel = -0.25 + Math.min(1, Math.max(0, rainTargetRef.current)) * 0.68;
          terrainMat.uniforms.uWaterLevel.value +=
            (targetLevel - terrainMat.uniforms.uWaterLevel.value) * (reduced ? 1 : Math.min(1, delta * 5));

          const p = pointerRef.current;
          p.curX += (p.x - p.curX) * Math.min(1, delta * 6);
          p.curY += (p.y - p.curY) * Math.min(1, delta * 6);
          scene.rotation.z = reduced ? 0.14 : p.curX * 0.16 + Math.sin(elapsed * 0.35) * 0.06;
          scene.rotation.x = reduced ? 0 : p.curY * 0.12;
        },
      };
    },
    []
  );

  return (
    <div
      className="brutal-card overflow-hidden p-0"
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current.x = (e.clientX - rect.left) / rect.width - 0.5;
        pointerRef.current.y = (e.clientY - rect.top) / rect.height - 0.5;
      }}
      onPointerLeave={() => {
        pointerRef.current.x = 0;
        pointerRef.current.y = 0;
      }}
    >
      <div className="flex items-center justify-between border-b-2 border-[#09090B] bg-[#FAF8F2] px-3.5 py-2.5">
        <div>
          <span className="font-mono-num text-[11px] font-bold uppercase text-[#9F1239]">
            3D-A · GLSL DEM CONTOUR TWIN
          </span>
          <h3 className="font-display m-0 text-sm font-extrabold text-[#09090B]">
            Elevation &amp; Runoff Submergence
          </h3>
        </div>
        <span className="border-[1.5px] border-[#09090B] bg-[#FACC15] px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#09090B]">
          NORM {(rainTargetRef.current * 100).toFixed(0)}%
        </span>
      </div>

      <div
        ref={containerRef}
        data-testid="three-terrain-canvas-wrap"
        className="relative h-[220px] w-full bg-[#FAF8F2]"
      >
        {!webglReady ? (
          <div className="flex h-full flex-col items-center justify-center p-4 text-center font-mono-num text-xs text-[#47474E]">
            <p className="m-0 font-bold text-[#09090B]">GLSL Topographic Contour Twin</p>
            <p className="mt-1">TWI 0.38 · Rain 0.32 · Elev 0.18 · Flow 0.12</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
