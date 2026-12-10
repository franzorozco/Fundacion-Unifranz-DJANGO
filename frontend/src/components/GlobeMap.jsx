import { Canvas, useLoader } from "@react-three/fiber";
import { OrbitControls, Sphere, Html } from "@react-three/drei";
import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import * as THREE from "three";
import { MapPin, ArrowRight } from "lucide-react";
import { getActivitiesMap } from "../services/campaignService";

function Globe() {
  const texture = useLoader(THREE.TextureLoader, "/textures/earth.jpg");

  return (
    <Sphere args={[2.05, 64, 64]} rotation={[0, Math.PI, 0]}>
      <meshStandardMaterial map={texture} />
    </Sphere>
  );
}

function latLngToVec3(lat, lng, radius) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (-lng + 180) * (Math.PI / 180);
  return [
    radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  ];
}

function ActivityPoints({ grouped, selectedIdx, hoveredIdx, onHover, onSelect }) {
  return grouped.map((group, i) => {
    const isSelected = selectedIdx === i;
    const isHovered = hoveredIdx === i;
    const active = isSelected || isHovered;

    return (
      <group key={group.key}>
        {/* Pin dot on surface */}
        <mesh
          position={group.surfacePos}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(i);
          }}
          onPointerOver={() => onHover(i)}
          onPointerOut={() => onHover(null)}
        >
          <sphereGeometry args={[active ? 0.065 : 0.045, 16, 16]} />
          <meshStandardMaterial
            color={active ? "#f43f5e" : "#14b8a6"}
            emissive={active ? "#f43f5e" : "#0d9488"}
            emissiveIntensity={0.6}
          />
        </mesh>

        {/* Connector line */}
        <line>
          <bufferGeometry
            attach="geometry"
            onUpdate={(self) => {
              self.setFromPoints([
                new THREE.Vector3(...group.surfacePos),
                new THREE.Vector3(...group.labelPos),
              ]);
            }}
          />
          <lineBasicMaterial
            attach="material"
            color={active ? "#f43f5e" : "#fbbf24"}
            transparent
            opacity={active ? 1 : 0.55}
          />
        </line>

        {/* Compact pill label */}
        <Html position={group.labelPos} center zIndexRange={[20, 0]}>
          <button
            type="button"
            onMouseEnter={() => onHover(i)}
            onMouseLeave={() => onHover(null)}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(i);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "3px 8px",
              borderRadius: "999px",
              border: active ? "1px solid #0d9488" : "1px solid rgba(226,232,240,0.95)",
              background: active ? "#0d9488" : "rgba(255,255,255,0.94)",
              color: active ? "#ffffff" : "#0f172a",
              fontSize: "11px",
              fontWeight: 700,
              whiteSpace: "nowrap",
              cursor: "pointer",
              boxShadow: "0 2px 8px rgba(15,23,42,0.18)",
              transform: active ? "scale(1.06)" : "scale(1)",
              transition: "all 0.18s ease",
            }}
          >
            <span>📍 {group.city}</span>
            <span
              style={{
                background: active ? "rgba(255,255,255,0.22)" : "#e2e8f0",
                color: active ? "#ffffff" : "#334155",
                borderRadius: "999px",
                padding: "0 5px",
                fontSize: "10px",
              }}
            >
              {group.items.length}
            </span>
          </button>
        </Html>
      </group>
    );
  });
}

export default function GlobeMap() {
  const [activities, setActivities] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    getActivitiesMap()
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.results || [];
        setActivities(list);
      })
      .catch((err) => {
        console.error("Error cargando mapa:", err);
      });
  }, []);

  const grouped = useMemo(() => {
    const groups = {};
    activities.forEach((a) => {
      const lat = a?.location?.latitude;
      const lng = a?.location?.longitude;
      if (lat == null || lng == null) return;

      const key = `${Number(lat).toFixed(2)}-${Number(lng).toFixed(2)}`;
      if (!groups[key]) {
        groups[key] = {
          key,
          lat: Number(lat),
          lng: Number(lng),
          city: a.location?.city || "Bolivia",
          items: [],
        };
      }
      groups[key].items.push(a);
    });

    const list = Object.values(groups);
    return list.map((g, i) => {
      const angleOffset = (i - (list.length - 1) / 2) * 0.22;
      const labelLat = g.lat + (i % 2 === 0 ? 4 : -4);
      const labelLng = g.lng + angleOffset * 14;
      return {
        ...g,
        surfacePos: latLngToVec3(g.lat, g.lng, 2.06),
        labelPos: latLngToVec3(labelLat, labelLng, 2.55 + (i % 3) * 0.14),
      };
    });
  }, [activities]);

  const activeGroup = grouped[selectedIdx] || grouped[0] || null;

  const getCampaignId = (item) =>
    typeof item?.campaign === "object" ? item.campaign?.id : item?.campaign;

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "#0b1120", borderRadius: "16px", overflow: "hidden" }}>
      <Canvas camera={{ position: [-1.8, -0.9, -4.1], fov: 44 }}>
        <ambientLight intensity={0.95} />
        <directionalLight position={[5, 5, 5]} intensity={1.1} />

        <Globe />
        <ActivityPoints
          grouped={grouped}
          selectedIdx={selectedIdx}
          hoveredIdx={hoveredIdx}
          onHover={setHoveredIdx}
          onSelect={setSelectedIdx}
        />

        <OrbitControls enableZoom enablePan={false} minDistance={2.8} maxDistance={6.5} />
      </Canvas>

      {/* City quick-chips */}
      {grouped.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: "10px",
            left: "10px",
            right: "10px",
            display: "flex",
            gap: "6px",
            overflowX: "auto",
            scrollbarWidth: "none",
            zIndex: 10,
          }}
        >
          {grouped.map((g, idx) => (
            <button
              key={g.key}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "4px 10px",
                borderRadius: "999px",
                border: idx === selectedIdx ? "1px solid #2dd4bf" : "1px solid rgba(255,255,255,0.2)",
                background: idx === selectedIdx ? "#0d9488" : "rgba(15, 23, 42, 0.72)",
                color: "#ffffff",
                fontSize: "11px",
                fontWeight: 600,
                whiteSpace: "nowrap",
                cursor: "pointer",
                backdropFilter: "blur(6px)",
              }}
            >
              <MapPin size={11} />
              {g.city} ({g.items.length})
            </button>
          ))}
        </div>
      )}

      {/* Selected city detail card */}
      {activeGroup && (
        <div
          style={{
            position: "absolute",
            bottom: "12px",
            left: "12px",
            maxWidth: "270px",
            width: "calc(100% - 24px)",
            background: "rgba(255, 255, 255, 0.95)",
            backdropFilter: "blur(10px)",
            borderRadius: "12px",
            padding: "10px 12px",
            boxShadow: "0 8px 24px rgba(15, 23, 42, 0.25)",
            border: "1px solid #e2e8f0",
            zIndex: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
            <strong style={{ fontSize: "13px", color: "#0f172a" }}>📍 {activeGroup.city}</strong>
            <span style={{ fontSize: "11px", color: "#0d9488", fontWeight: 700 }}>
              {activeGroup.items.length} act.
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginBottom: "8px" }}>
            {activeGroup.items.slice(0, 3).map((act, idx) => (
              <div
                key={act.id || idx}
                style={{
                  fontSize: "11.5px",
                  color: "#334155",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                • {act.title}
              </div>
            ))}
          </div>
          {getCampaignId(activeGroup.items[0]) && (
            <button
              type="button"
              onClick={() => navigate(`/campaigns/${getCampaignId(activeGroup.items[0])}/participate`)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "5px 10px",
                borderRadius: "8px",
                border: "none",
                background: "#0d9488",
                color: "#ffffff",
                fontSize: "11.5px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Participar <ArrowRight size={12} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
