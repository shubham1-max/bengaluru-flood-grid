import { useRef, useState } from "react";
import { useThreeScene } from "../../hooks/useThreeScene";

const TIERS = [
  { id: "L0", label: "L0 · Dry", depth: 0.02, color: 0xf1efe6, note: "Dry carriageway — no standing water" },
  { id: "L1", label: "L1 <15 cm", depth: 0.34, color: 0xfacc15, note: "Ankle-deep curb ponding (~10 cm)" },
  { id: "L2", label: "L2 15–30 cm", depth: 0.68, color: 0xb45309, note: "Rocker-panel flooding — risky for hatchbacks" },
  { id: "L3", label: "L3 >30 cm", depth: 1.05, color: 0x9f1239, note: "Deep underpass surge (>35 cm) — impassable" },
];

export default function ThreeRoadCutaway() {
  const [tierIdx, setTierIdx] = useState(2);
  const containerRef = useRef(null);
  const targetRef = useRef(TIERS[2]);
  targetRef.current = TIERS[tierIdx];

  const webglReady = useThreeScene(
    containerRef,
    ({ scene, camera, THREE }) => {
      camera.position.set(2.8, 2.3, 4.1);
      camera.lookAt(0, 0.25, 0);

      const amb = new THREE.AmbientLight(0xffffff, 0.85);
      const dir = new THREE.DirectionalLight(0xffffff, 0.9);
      dir.position.set(4, 6, 3);
      scene.add(amb, dir);

      // Asphalt carriageway bed
      const roadGeo = new THREE.BoxGeometry(3.2, 0.26, 2.2);
      const roadMat = new THREE.MeshToonMaterial({ color: 0x27272a });
      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.position.y = -0.13;
      roadMesh.add(
        new THREE.LineSegments(new THREE.EdgesGeometry(roadGeo), new THREE.LineBasicMaterial({ color: 0x09090b }))
      );
      scene.add(roadMesh);

      // Left & right brutalist kerbs
      [-1.35, 1.35].forEach((x) => {
        const kerbGeo = new THREE.BoxGeometry(0.5, 0.38, 2.2);
        const kerbMat = new THREE.MeshToonMaterial({ color: 0xfaf8f2 });
        const kerb = new THREE.Mesh(kerbGeo, kerbMat);
        kerb.position.set(x, 0.19, 0);
        kerb.add(
          new THREE.LineSegments(new THREE.EdgesGeometry(kerbGeo), new THREE.LineBasicMaterial({ color: 0x09090b }))
        );
        scene.add(kerb);
      });

      // Volumetric floodwater block (pivots from road surface)
      const waterGeo = new THREE.BoxGeometry(2.16, 1.0, 2.16);
      waterGeo.translate(0, 0.5, 0);
      const waterMat = new THREE.MeshToonMaterial({
        color: targetRef.current.color,
        transparent: true,
        opacity: 0.78,
      });
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.scale.y = targetRef.current.depth;
      scene.add(waterMesh);

      let curScale = targetRef.current.depth;

      return {
        onFrame: ({ delta, elapsed, reduced }) => {
          const target = targetRef.current;
          waterMat.color.setHex(target.color);
          curScale += (target.depth - curScale) * (reduced ? 1 : Math.min(1, delta * 8));
          waterMesh.scale.y = Math.max(0.01, curScale);
          scene.rotation.y = reduced ? -0.18 : -0.18 + Math.sin(elapsed * 0.6) * 0.08;
        },
      };
    },
    []
  );

  const active = TIERS[tierIdx];

  return (
    <div className="brutal-card overflow-hidden p-0">
      <div className="flex items-center justify-between border-b-2 border-[#09090B] bg-[#FAF8F2] px-3.5 py-2.5">
        <div>
          <span className="font-mono-num text-[11px] font-bold uppercase text-[#9F1239]">
            3D-C · ROAD &amp; KERB FLOOD GAUGE
          </span>
          <h3 className="font-display m-0 text-sm font-extrabold text-[#09090B]">
            Visual Depth Reference (L0–L3)
          </h3>
        </div>
        <span className="border-[1.5px] border-[#09090B] bg-[#FFFFFF] px-2 py-0.5 font-mono-num text-[11px] font-bold">
          {active.label}
        </span>
      </div>

      <div ref={containerRef} className="h-[185px] w-full bg-[#F1EFE6]">
        {!webglReady ? (
          <div className="flex h-full items-center justify-center p-4 font-mono-num text-xs text-[#09090B]">
            {active.label}: {active.note}
          </div>
        ) : null}
      </div>

      <div className="space-y-2 border-t-2 border-[#09090B] bg-[#FFFFFF] p-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Flood severity depth presets">
          {TIERS.map((t, i) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTierIdx(i)}
              className={`min-h-8 border-2 border-[#09090B] px-2.5 py-1 font-mono text-[11px] font-bold uppercase ${
                i === tierIdx ? "bg-[#09090B] text-[#FACC15]" : "bg-[#FAF8F2] text-[#09090B] hover:bg-[#FACC15]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="m-0 font-mono-num text-[11px] text-[#47474E]">{active.note}</p>
      </div>
    </div>
  );
}
