// What is shown on top of the picture while playing: the ring around the target.
export function createHud() {
  const ring = document.getElementById('target');
  const place = { x: 0, y: 0, size: 0, seen: false };
  let shown = false;
  return {
    update(state, view) {
      const player = state.players[0];
      const enemy = player.driving ? null : state.drones[player.target];
      const seen = Boolean(enemy) && view.locate(enemy, 1.25, place) && place.seen;
      if (seen !== shown) { shown = seen; ring.classList.toggle('on', seen); }
      if (!seen) return;
      const size = Math.max(44, place.size);
      ring.style.transform = `translate(${(place.x - size / 2).toFixed(1)}px, ${(place.y - size / 2).toFixed(1)}px)`;
      ring.style.width = ring.style.height = `${size.toFixed(1)}px`;
      ring.classList.toggle('hot', player.aiming > 0);
    },
  };
}
