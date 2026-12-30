// The three secrets of the city: where they are and what is built for them. See sim/secrets.js.
// Meters. x points east, z south.

// 1. A golden car in a narrow alley of the old town. heading: the way it stands.
export const GOLDEN = { x: -56.5, z: 312, heading: Math.PI, paint: 18 };

// 2. A concrete ramp from the yard up to the flat roof of the brick house behind the port halls. floors: of the
// house. The ramp starts w wide at the yard and is d long.
export const ROOF = { piece: 'warehouses-1', house: { x: 267, z: 211 }, ramp: { w: 6, d: 22 } };

// 3. A tunnel of containers in the south-east yard. It runs from x = from to the east: walls of boxes of
// containers with containers across them as the roof. hide: a stack that half hides the west way in.
export const TUNNEL = { piece: 'containers-5', from: 406, z: 420, boxes: 5, width: 5, hide: { x: 399, z: 414 } };
