/** Background, fog and the classroom's lights: shared by every game on the desk. */
export function RoomLights() {
  return (
    <>
      <color attach="background" args={['#eadfc4']} />
      <fog attach="fog" args={['#eadfc4', 30, 70]} />
      {/* warm afternoon light through the classroom window */}
      <hemisphereLight args={['#fff3dd', '#8a7a60', 0.9]} />
      {/* ceiling lights fill the room so the walls don't fall into shadow */}
      <ambientLight color="#fff6e6" intensity={0.55} />
      <pointLight position={[0, 10.5, 2]} color="#fffaf0" intensity={60} distance={40} decay={1.6} />
      <directionalLight
        position={[-6, 11, 5]}
        color="#ffe2b0"
        intensity={2.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0005}
      />
    </>
  )
}
