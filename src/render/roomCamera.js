// Where the camera stands in the rooms of a home: behind him, and closer when a wall or something tall is there.
// In a corner it goes up and looks down over him. Plain numbers only, so that the tests can walk it everywhere.
import { config } from '../config.js';
import { roomWorld } from '../sim/home.js';

const STEP = 0.05;
export const HEAD = 1.5;

// How far the camera can go back from his head, looking the way view. It stays in the rooms and over the balcony.
export function freeBehind(room, x, z, view) {
  const { distance, space } = config.home.camera;
  const rooms = roomWorld(room);
  const sin = Math.sin(view);
  const cos = Math.cos(view);
  let free = 0;
  for (let d = STEP; d <= distance + 1e-9; d += STEP) {
    const px = x - sin * d;
    const pz = z - cos * d;
    if (px < space || px > room.width - space || pz > room.depth - space || pz < -room.balcony || rooms.hidesView(px, pz, space)) break;
    free = d;
  }
  return free;
}

// Writes the camera and the point that it looks at. distance: how far behind him it is now.
export function placeRoomCamera(x, y, z, view, distance, out) {
  const c = config.home.camera;
  const sin = Math.sin(view);
  const cos = Math.cos(view);
  const near = Math.max(0, 1 - distance / c.close);       // 0 with room, 1 with the back at a wall
  out.x = x - sin * distance;
  out.z = z - cos * distance;
  out.y = y + c.height + (c.high - c.height) * near;
  const ahead = c.ahead * (1 - near * 0.7);
  out.tx = x + sin * ahead;
  out.ty = y + c.look * (1 - near * 0.5);
  out.tz = z + cos * ahead;
  return out;
}
