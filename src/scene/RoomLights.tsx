/** Background, fog and the classroom's lights: shared by every game on the desk. */
/** `span`: half-size of the area that gets sharp shadows (bigger desks need more). */
export function RoomLights({ span = 8 }: { span?: number } = {}) {
  const extra = Math.max(0, span - 8)
  return (
    <>
      <color attach="background" args={['#eadfc4']} />
      <fog attach="fog" args={['#eadfc4', 30 + extra * 3, 70 + extra * 4]} />
      {/* warm afternoon light through the classroom window */}
      <hemisphereLight args={['#fff3dd', '#8a7a60', 0.9]} />
      {/* ceiling lights fill the room so the walls don't fall into shadow */}
      <ambientLight color="#fff6e6" intensity={0.55} />
      <pointLight position={[0, 10.5, 2]} color="#fffaf0" intensity={60} distance={40 + extra * 3} decay={1.6} />
      <directionalLight
        position={[-6, 11, 5]}
        color="#ffe2b0"
        intensity={2.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-top={span}
        shadow-camera-bottom={-span}
        shadow-bias={-0.0005}
      />
    </>
  )
}
