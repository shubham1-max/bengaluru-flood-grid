import { useRef } from "react";
import { useThreeScene } from "../../hooks/useThreeScene";

export default function ThreeRadarDome({ alerts = [], activeAlertKey = null }) {
  const containerRef = useRef(null);
  const activeKeyRef = useRef(activeAlertKey);
  activeKeyRef.current = activeAlertKey;

  const webglReady = useThreeScene(
    containerRef,
    ({ scene, camera, THREE }) => {
      camera.position.set(0, 4.2, 5.2);
      camera.lookAt(0, 0.2, 0);

      // Base ring cylinder representing 500 m radius
      const ringGeo = new THREE.RingGeometry(2.35, 2.45, 48);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x09090b, side: THREE.DoubleSide });
      const ring500 = new THREE.Mesh(ringGeo, ringMat);
      ring500.rotation.x = -Math.PI / 2;
      scene.add(ring500);

      const midRing = new THREE.Mesh(
        new THREE.RingGeometry(1.18, 1.24, 36),
        new THREE.MeshBasicMaterial({ color: 0x47474e, side: THREE.DoubleSide })
      );
      midRing.rotation.x = -Math.PI / 2;
      scene.add(midRing);

      // Wireframe 500 m volumetric dome boundary
      const cylGeo = new THREE.CylinderGeometry(2.4, 2.4, 0.45, 28, 1, true);
      const cylEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(cylGeo),
        new THREE.LineBasicMaterial({ color: 0x09090b, transparent: true, opacity: 0.45 })
      );
      cylEdges.position.y = 0.22;
      scene.add(cylEdges);

      // Center commuter beacon (Marigold)
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      beacon.position.y = 0.36;
      beacon.add(
        new THREE.LineSegments(
          new THREE.EdgesGeometry(beacon.geometry),
          new THREE.LineBasicMaterial({ color: 0x09090b })
        )
      );
      scene.add(beacon);

      // Extruded hazard pillars for nearby L2/L3 alerts
      const pillars = alerts.slice(0, 8).map((alert, idx) => {
        const key = `${alert.type || "alert"}-${alert.id}-${alert.name}`;
        const dist = Math.min(480, Math.max(40, Number(alert.distance_m) || 200));
        const r = (dist / 500) * 2.25;
        const angle = idx * 2.39996; // Golden angle spread when bearing isn't present
        const isSevere = alert.risk_level === "Severe / High" || alert.severity_class === "L3";
        const h = isSevere ? 1.45 : 0.9;

        const geo = new THREE.BoxGeometry(0.26, h, 0.26);
        const mat = new THREE.MeshBasicMaterial({ color: isSevere ? 0x9f1239 : 0xb45309 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(Math.cos(angle) * r, h / 2, Math.sin(angle) * r);
        mesh.add(
          new THREE.LineSegments(
            new THREE.EdgesGeometry(geo),
            new THREE.LineBasicMaterial({ color: 0x09090b })
          )
        );
        scene.add(mesh);
        return { key, mesh, vel: 0, scaleY: 1 };
      });

      return {
        onFrame: ({ delta, elapsed, reduced }) => {
          beacon.rotation.y = reduced ? 0.5 : elapsed * 1.4;
          scene.rotation.y = reduced ? 0.3 : elapsed * 0.12;

          for (const p of pillars) {
            const target = p.key === activeKeyRef.current ? 1.45 : 1;
            const force = -180 * (p.scaleY - target) - 14 * p.vel;
            p.vel += force * delta;
            p.scaleY = Math.max(0.6, p.scaleY + p.vel * delta);
            p.mesh.scale.y = reduced ? target : p.scaleY;
          }
        },
      };
    },
    [alerts]
  );

  return (
    <div className="brutal-card overflow-hidden p-0">
      <div className="flex items-center justify-between border-b-2 border-[#09090B] bg-[#FAF8F2] px-3.5 py-2.5">
        <div>
          <span className="font-mono-num text-[11px] font-bold uppercase text-[#9F1239]">
            3D · THREE.JS 500M HAZARD DOME
          </span>
          <h3 className="font-display m-0 text-sm font-extrabold text-[#09090B]">
            Volumetric Proximity Pillars
          </h3>
        </div>
        <span className="border-[1.5px] border-[#09090B] bg-[#FACC15] px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#09090B]">
          {alerts.length} PINS
        </span>
      </div>
      <div
        ref={containerRef}
        data-testid="three-radar-dome"
        className="h-[220px] w-full bg-[#FAF8F2]"
      >
        {!webglReady ? (
          <div className="flex h-full items-center justify-center p-4 font-mono-num text-xs text-[#47474E]">
            3D Proximity Dome · {alerts.length} hazard pillars within 500 m
          </div>
        ) : null}
      </div>
    </div>
  );
}
