import { useEffect, useRef } from "react";
import { NeighborhoodScene } from "../scene/NeighborhoodScene";

/** Monta la escena three.js y le pasa los cambios de estado de React. */
export default function SceneView({ hour, weather, simData, layers, view, focusReq, selectedId, onSelect, onStats }) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const cbRef = useRef({ onSelect, onStats });
  cbRef.current = { onSelect, onStats };

  useEffect(() => {
    const s = new NeighborhoodScene(mountRef.current, {
      onSelect: (id) => cbRef.current.onSelect?.(id),
      onStats: (st) => cbRef.current.onStats?.(st)
    });
    sceneRef.current = s;
    return () => {
      s.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setScenario(hour, weather);
  }, [hour, weather]);

  useEffect(() => {
    sceneRef.current?.setData(simData);
  }, [simData]);

  useEffect(() => {
    sceneRef.current?.setLayers(layers);
  }, [layers]);

  useEffect(() => {
    if (view.n) sceneRef.current?.setView(view.key);
  }, [view]);

  useEffect(() => {
    if (focusReq) sceneRef.current?.select(focusReq.id, true);
  }, [focusReq]);

  useEffect(() => {
    if (!selectedId && sceneRef.current?.selected) sceneRef.current.select(null);
  }, [selectedId]);

  return <div ref={mountRef} className="scene" />;
}
