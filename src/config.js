// All tuning numbers. Units: meters, seconds, radians.
export const config = {
  step: 1 / 60,
  maxStepsPerFrame: 5,

  car: {
    topSpeed: 30,
    reverseSpeed: 10,
    acceleration: 12.5,
    brake: 26,
    reverseAcceleration: 9,
    coast: 3.2,
    wheelbase: 2.8,
    steerSlow: 0.6,         // front wheel angle when slow
    steerFast: 0.075,       // front wheel angle at top speed
    steerRate: 7,           // how fast the wheels follow the thumb
    grip: 9,                // how fast sideways sliding stops
    gripFast: 3.6,          // the same in a fast turn: light drift
    wallFriction: 0.6,
    wallTurn: 2.2,
    heightRate: 14,
    gravity: 15,
    maxLift: 7,             // fastest climb when leaving a ramp
    leaveGround: 0.3,       // a drop deeper than this lifts the wheels off
    airSteer: 0.25,
    waterSpeed: 5,          // faster than this, water brakes the car
    waterDrag: 2.6,
    stuckTime: 3,
    stuckSpeed: 0.5,
    bounce: 0.25,           // how much two cars bounce off each other
    spin: 0.16,             // how much a hit at the end of a car turns it
    camera: { distance: 0, height: 0 },     // added to the numbers of the camera below
    pitch: 1,               // sound of the engine
  },

  // What is different for each type. Everything else comes from config.car.
  // half: half of the width. middle: center of the car, measured from its origin. axles: front and rear.
  // track: from the middle to a wheel. wheel: its radius. mass: in tons.
  carTypes: {
    sports: { length: 4.34, half: 1.02, middle: 0.25, height: 1.15, axles: [1.49, -1.315], track: 0.985, wheel: 0.385, mass: 1.3 },
    sedan: { topSpeed: 27, acceleration: 10, grip: 9.5, gripFast: 5, length: 4.36, half: 0.85, height: 1.48, axles: [1.42, -1.28], track: 0.7, wheel: 0.298, mass: 1.3, pitch: 0.94 },
    limo: { topSpeed: 28, acceleration: 9.5, grip: 8.5, gripFast: 4, steerSlow: 0.54, length: 5.02, half: 0.96, height: 1.42, axles: [1.39, -1.41], track: 0.78, wheel: 0.334, mass: 1.8, pitch: 0.8, camera: { distance: 0.3, height: 0.1 } },
    classic: { topSpeed: 26, acceleration: 9, grip: 7.5, gripFast: 3, length: 4.31, half: 0.84, height: 1.32, axles: [1.32, -1.14], track: 0.71, wheel: 0.286, mass: 1.1, pitch: 1.05 },
    hatch: { topSpeed: 25, acceleration: 11, grip: 10.5, gripFast: 5.5, steerSlow: 0.66, steerFast: 0.085, length: 3.85, half: 0.86, height: 1.44, axles: [1.15, -1.28], track: 0.71, wheel: 0.277, mass: 1, pitch: 1.12, camera: { distance: -0.3, height: 0 } },
    wagon: { topSpeed: 25, acceleration: 8.5, grip: 7.5, gripFast: 3.2, steerSlow: 0.54, length: 5.03, half: 0.9, height: 1.4, axles: [1.44, -1.21], track: 0.73, wheel: 0.303, mass: 1.7, pitch: 0.82, camera: { distance: 0.4, height: 0.15 } },
    suv: { topSpeed: 26, acceleration: 9.5, grip: 9, gripFast: 4.6, length: 4.29, half: 0.9, height: 1.52, axles: [1.36, -1.31], track: 0.72, wheel: 0.326, mass: 1.7, pitch: 0.88, camera: { distance: 0.2, height: 0.15 } },
    pickup: { topSpeed: 26, acceleration: 9.5, grip: 7, gripFast: 2.8, length: 5.22, half: 0.94, height: 1.85, axles: [1.74, -1.27], track: 0.71, wheel: 0.351, mass: 1.9, pitch: 0.78, camera: { distance: 0.8, height: 0.35 } },
    van: { topSpeed: 23, acceleration: 7.5, brake: 22, grip: 8, gripFast: 4, steerSlow: 0.54, length: 4.9, half: 1.02, height: 1.93, axles: [1.78, -1.36], track: 0.84, wheel: 0.351, mass: 2.2, pitch: 0.74, camera: { distance: 1.1, height: 0.6 } },
    truck: { topSpeed: 20, acceleration: 6, brake: 18, grip: 9, gripFast: 6, steerSlow: 0.52, steerRate: 5, length: 5.86, half: 1.1, height: 2.84, axles: [1.87, -1.47], track: 0.9, wheel: 0.356, mass: 4.5, pitch: 0.58, camera: { distance: 3.2, height: 1.9 } },
  },

  traffic: {
    speed: 10,              // each car drives a little faster or slower
    vary: 0.15,
    turnSpeed: 5,
    slowdown: 4.5,          // braking before turns and stop lines
    gap: 2.2,               // free room to the car in front
    standoff: 6.5,          // more in front of the player, so there is room to drive around him
    sight: 34,
    look: [4, 0.55],        // looks this far ahead: meters, and seconds
    shock: 1.1,             // seconds without steering after a hit
    patience: 1.6,          // then it passes on the other lane
    passing: 5,
    stuck: 2.2,             // then it drives back a little
    back: 1.3,
    giveUp: 14,             // then it disappears, as soon as nobody looks
    appear: [45, 150],      // distance from the player
    far: 165,               // here it can appear and disappear in plain view
    leave: 105,              // farther than this it may disappear when nobody looks
    every: 0.25,
    parked: 2,              // cars that the player left stay, at most this many
    newType: 18,            // seconds until another type of car can come
  },

  walker: {
    walk: 2,
    run: 6,
    runFrom: 0.72,          // how far the joystick must be pushed to run
    response: 11,           // how fast the speed follows the thumb
    airResponse: 2.5,
    turnRate: 12,
    wade: 0.55,             // speed in the water
    radius: 0.3,
    jump: 6,                // speed upwards: 1.2 m high with this gravity
    height: 1.85,           // his head, for the roof of the tunnel
    gravity: 15,
    step: 0.42,             // higher edges stop the player
    enterReach: 2.4,        // from the outline of a car
    exitSpeed: 1.5,         // the car brakes to this before the player gets out
  },

  people: {
    pace: [0.3, 0.5],       // strolling: strength of the joystick
    fast: 2.5,              // only cars faster than this are dangerous
    warning: 0.85,          // seconds before the car arrives
    space: 0.9,             // free room next to a car
    leap: 5.4,              // speed sideways and up
    up: 4,
    flee: 2.4,              // running away and looking, in seconds
    look: 1.3,              // the last part of it: standing and looking
    again: 0.9,
    every: 0.3,
    appear: 24,             // not closer to the player than this
    far: 72,                // here they can appear in plain view
    leave: 62,
  },

  look: {
    perPixel: 0.0065,
    returnTime: 2,          // seconds until the camera moves back
    returnRate: 3.2,
    followRate: 1.5,        // how fast it follows a walking player
  },

  world: { curb: 0.14, gridCell: 10, lookupCell: 40 },

  blocks: {
    uploads: 3,             // finished meshes per picture that go to the graphics chip
    ahead: 60,              // blocks in the driving direction count as this much closer
  },

  smash: {
    minSpeed: 2.5,
    returnTime: 60,
    hiddenDistance: 55,     // far enough away to count as out of view
    gravity: 14,
    // r: size for hits. mass: speed the car loses. lift: how high it flies.
    // For somebody on foot: tall: height to jump over. solid: size of things that stand in the way.
    kinds: {
      cone: { r: 0.3, half: 0.16, mass: 0.004, lift: 4.2, tall: 0.7 },
      box: { r: 0.36, half: 0.2, mass: 0.006, lift: 3.6, tall: 0.5 },
      crate: { r: 0.45, half: 0.2, mass: 0.018, lift: 3, tall: 0.5 },
      fruit: { r: 0.42, half: 0.15, mass: 0.012, lift: 4, tall: 0.3 },
      can: { r: 0.4, half: 0.28, mass: 0.02, lift: 3.2, tall: 0.9 },
      barrel: { r: 0.42, half: 0.28, mass: 0.026, lift: 3, tall: 0.95 },
      fence: { r: 0.85, half: 0.08, mass: 0.022, lift: 2.6, tall: 1.08, solid: [2.02, 0.1] },
      table: { r: 0.9, half: 0.2, mass: 0.03, lift: 2.4, tall: 0.95, solid: [2, 0.9] },
      cafe: { r: 0.8, half: 0.3, mass: 0.03, lift: 2.8, tall: 0.9, solid: [0.8, 0.8] },
      canopy: { r: 1.2, half: 0.3, mass: 0.02, lift: 3.4, tall: 2, passable: true },
    },
  },

  // The mark on the target, see ui/hud.js. Its shapes and colors: data/aim.js.
  aim: {
    least: 44,              // pixels: it is never smaller, however far the target is
    wide: 1.25,             // meters of a drone or a robot that it goes around
    police: 2.4,            // and of a police car
  },

  // Weapons and shots. How many hits an enemy takes is in drones and police.
  combat: {
    // every: seconds between shots. strength: hits for a drone. police: hits for a police car.
    // gun: marks and sparks in place of paint, people hear it. blast: how far things fly away around the place that was hit, in meters.
    weapons: {
      paint: { every: 0.2, speed: 42, range: 25, strength: 1, police: 1 },
      zapper: { every: 1 / 3, speed: 75, range: 25, strength: 2, police: 2, gun: true },
      thumper: { every: 1, speed: 34, range: 25, strength: 2, police: 3, gun: true, blast: 3 },
    },
    cone: Math.PI / 3,      // to each side of where the player looks
    keep: 4,                // another target must be this much nearer
    swapTime: 0.25,         // no shot right after another weapon was taken
    aimTime: 0.7,           // keeps aiming this long after the last shot
    turnRate: 18,
    ready: 0.3,             // shoots when he is turned to the target this well
    muzzle: { up: 1.52, right: 0.2 },
    scatter: 0.035,         // shots without a target do not all hit the same spot
    gravity: 7,             // for shots without a target
    follow: 16,             // how well a shot follows its target
    life: 1.8,
    highest: 9,             // paint stays on walls up to here
    shots: 16,
    splats: 100,
    colors: 6,
    // The paint on a police car that is shut down: along and aside as shares of half its size, up as a share of its
    // height, and the way out of the body (along, aside, up).
    shut: [[0.55, 0, 0.55, 0, 0, 1], [0.05, 0, 1, 0, 0, 1], [-0.6, 0, 0.65, 0, 0, 1], [0.35, 1, 0.45, 0, 1, 0], [-0.4, 1, 0.45, 0, 1, 0], [0.35, -1, 0.45, 0, -1, 0], [-0.4, -1, 0.45, 0, -1, 0], [1, 0, 0.35, 1, 0, 0]],
  },

  // What people do about paint and guns, see sim/react.js.
  react: {
    dance: 4.5,             // seconds after the paint
    duck: 2,                // seconds after the last shot of a gun
    hear: 12,               // a gun is loud up to here, in meters
    tall: 1.7,
    wide: 0.4,
  },
  drones: {
    hits: 4,
    radius: 0.62,
    height: 4.4,
    speed: 4.5,
    response: 1.8,
    sink: 9,                // fastest way up and down
    from: 24,               // comes down from this high
    near: 8,                // distance from the player
    far: 15,
    spread: 0.75,           // stays about this far to each side of the view
    change: [1.6, 3.4],     // seconds until it flies somewhere else
    room: 1,
    lose: 60,
    gravity: 11,
    lying: 0.4,
    stays: 5,               // seconds from the last hit until it is gone
    back: 3,                // then the next one comes
    leave: 8,               // up this fast when it flies away
    gone: 30,               // and gone this high above the ground
    // Police drones
    chase: 5,               // they fly this high
    share: 0.7,             // of the top speed of the player's car
    foot: 5,                // while he walks. Running is faster
    see: 45,                // closer than this they fly straight at him, when no house is between
    ring: 8,                // and stay this far from him
    turn: 2.5,
  },

  // Loading the files, see download.js, in seconds. stall: when nothing at all has arrived for this long, the requests
  // that wait are stopped and made once more. refused: when the server says no (429 or 5xx), nobody asks again before
  // this; the wait doubles each time it says no again, up to most.
  load: { stall: 20, refused: 10, most: 60 },

  // The garage, see sim/garage.js. The car must stand in front of the door, this far out and to the side at most,
  // slower than slow. It drives at speed (and no shorter than least seconds) to inside meters behind the door;
  // turn: how far it goes straight before it turns. open: seconds for the door. prices: see data/tuning.js. A new
  // color is free the first time. Engine and tires have one price per level. room: the bay behind the door.
  garage: {
    reach: { out: 8, along: 4 }, slow: 2, speed: 4, least: 1.6, turn: 3, inside: 4.3, open: 1.1, fov: 64,
    prices: { color: 50, paint: 100, stripes: 75, tint: 50, wheels: 150, wing: 150, horn: 50, engine: [200, 400, 800], tires: [150, 300, 600] },
    // While he chooses wheels or a wing the camera looks at them from near. from, to: places measured on the car
    // (towards the camera's side of the room, up, forward). deepest: meters behind the door, not farther, so that
    // neither the back wall nor its shelves come in front of it.
    views: {
      wheels: { from: [2.25, 0.95, -2.4], to: [0.9, 0.42, -1.15], fov: 52 },
      wing: { from: [1.35, 1.9, -3.7], to: [0, 0.95, -1.5], fov: 55 },
    },
    deepest: 7.25,
    room: { width: 5, depth: 8, height: 2.8 },
  },

  // His own car with a better engine or better tires: each number of its type times these, for level 0 (as it
  // comes) to 3. The brakes grow with the speed, so he stops in about the same distance. police: how much of a
  // faster engine the police and the drones count. away: his car comes back beside the garage when it is farther
  // from him than this and he does not see it; moved: closer to its spot than this it stays.
  tune: {
    engine: { topSpeed: [1, 1.067, 1.133, 1.2], acceleration: [1, 1.08, 1.16, 1.24], brake: [1, 1.12, 1.24, 1.36] },
    tires: { grip: [1, 1.11, 1.22, 1.33], gripFast: [1, 1.17, 1.33, 1.5] },
    police: 0.75,
    away: 120,
    moved: 2,
  },

  // The codes of the phone, see sim/cheats.js. jump: speed upwards with the code, on foot (6 m high) and in the car
  // (4 m). moving: in the car the get-out button is jump above the first speed, until it is slower than the second.
  // penned: when the code goes off, whoever cannot walk this far is put on a road. giant: times the size, but not
  // higher than tall meters, so it fits under the stadium gate. seconds: to grow. weight: times the mass.
  cheats: {
    jump: { foot: 13.4, car: 11, moving: [2, 1.5], penned: 70 },
    giant: { size: 2, tall: 4.6, seconds: 0.5, weight: 3, camera: { distance: 3.5, height: 2.4, rise: 0.45 }, pitch: 0.65 },
  },

  // A home, see sim/home.js. reach: the action button shows within this far out from the door and to its side.
  // step: how far out he stands when he leaves. spot: how near to the door, bed or wardrobe inside. fade: seconds
  // of the dark when he goes in or out; sleep: of a night. load: the rooms load this near to the door and are
  // freed from far on. camera: inside, distance behind him, height, and how it behaves in a corner.
  home: {
    price: { beach: 300, villa: 1000, tower: 2500 },
    // His cars: they gather at a home of his when he is nearer than near to its door, and the ones that came with a
    // home are put away when he is farther than gone from them. One comes in sight only farther off than seen.
    cars: { near: 150, gone: 250, seen: 60 },
    reach: { out: 3.4, along: 1.6 }, step: 3, spot: 0.7, fade: 0.4, sleep: 2.4, load: 60, after: 5, slow: 3, far: 150,
    camera: { distance: 2.2, height: 2.3, look: 1.15, ahead: 0.9, space: 0.2, close: 1.2, high: 2.55, fov: 70, ease: 6 },
  },

  // The pizza, see sim/mission.js. time: seconds to deliver, the last tick seconds are counted aloud. shop: where
  // he gets one: along the house front to both sides, and out from it; a car must be slower than slow. arrive: how
  // near to the person, by car (slower than slow) or on foot. look: the arrow shows where the way is this far ahead;
  // nearer than direct it shows the person. show: seconds of the text at the start and the end. cheer: how long the
  // person is glad. near: from this far the picture over the person's head is shown.
  mission: {
    time: 90, tick: 10, coins: 50,
    shop: { along: 9, out: 16, slow: 2 },
    arrive: { car: 11, foot: 3.5, slow: 6 },
    look: 22, direct: 25, show: 2.6, cheer: 3.5, near: 120,
  },

  // The secrets, see sim/secrets.js and data/secrets.js. coins: for each one, once. middle: in the tunnel he must
  // come this near to its middle. golden: it goes back to its alley when it is farther than moved from there, he is
  // farther than away from it and from the alley, and he sees neither. show: seconds of the text. refuse: seconds
  // that the garage shows that it cannot paint the golden car.
  secrets: { coins: 100, middle: 4, golden: { moved: 2, away: 20 }, show: 3, refuse: 2.5 },

  // Coins, see sim/coins.js. A won fight gives thief.coins, a lost one takes thief.fine, being caught police.caught.fine.
  // smash: for each thing he knocks over or shoots. escape: for each star, when he gets away. most: the counter stops
  // here. saveAfter: seconds until a change is written. red: how long the number is red after a loss. fly: how long a
  // "+1" flies to the number; what is earned in that time joins it.
  coins: { smash: 1, escape: 10, most: 99999, saveAfter: 2, red: 3, fly: 0.7 },

  // Chaos points and stars, see sim/chaos.js. Only what the player does counts.
  // The thief and the fist fight, see sim/thief.js. Times in seconds, distances in meters.
  thief: {
    load: 2,                // his files load when the player walks, after this many seconds of play at the earliest
    first: 120,             // never before this much of the game has passed
    wait: [10, 30],         // then he comes after so long on foot
    rest: 90,               // no other one for this long after a fight, also when he gave up
    pair: 0.33,             // with High: how often a second one comes too, after the first fight that was won or lost
    edge: 5,                // only in the city: not farther than this beyond its outer streets
    appear: [24, 40],       // he comes from this far away, where nobody sees it
    walk: 0.6,              // how far the joystick is pushed: he walks 2 m a second
    taunt: [8, 1.4],        // at this distance he stops and shakes his fist this long
    close: 2.2,             // here he puts up his fists
    gap: 0.95,              // he stands this far from the player
    room: 0.75,             // never closer
    step: 1.6,              // how fast he steps in a fight
    fist: [2, 2.4],         // the shoot button is a fist within the first, and stays one up to the second
    punch: { time: 0.48, impact: 0.18, reach: 1.5, angle: 1.2, again: 1 },    // again: a counted hit, then none for so long
    hits: 5,                // he gives up after so many
    push: 0.4,              // a hit throws him back this far
    reel: 0.62,
    windup: 0.8,            // he lifts his arm so long before he hits
    swing: { time: 0.62, impact: 0.17, reach: 1.45, angle: 1.1 },
    attack: [1.8, 3.2, 4.6],  // his first attack after so long, then between these two
    hearts: 5,
    heal: 8,                // the hearts come back after so long without a hit, longer than between two of his hits
    down: 1.75,             // the player sits and stands up again after a lost fight
    sit: 1.5, dizzy: 2, getup: 1.35,
    away: 8,                // no weapon in the player's hands while somebody he has beaten, or lost to, is nearer
    cheer: 1.5,             // how long the player is glad after a win
    coins: 20,              // for a won fight
    fine: 0.1,              // share of the coins for a lost one
    far: [12, 10],          // farther than this for so long, and he gives up
    lost: 45,               // farther than this he gives up at once
    patience: 40,           // and after so long without reaching the player
    gone: 25,               // running away, he disappears beyond this, when nobody looks
    // The camera moves to the side of a fight: this far round, this fast. back: how far behind the player it stands.
    camera: { side: 1.15, turn: 2.4, ease: 3, blocked: 0.4 },
  },

  chaos: {
    smash: 1,
    car: 3,                 // bumping or shooting a car
    again: 5,               // the same car counts once in this many seconds
    bump: 2.5,              // the player drives into a car at least this fast
    stars: [10, 25, 50, 90, 150],
    near: 60,               // police closer than this keeps the stars
    escape: 10,             // seconds without police nearby, then all stars are gone
    wait: 20,               // the escape can start after police were near once, or after this many seconds
    banner: 2.5,            // seconds the text is shown after an escape
  },

  // Police robot cars, see sim/police.js. Lists: for 1 to 5 stars.
  police: {
    // Caught: a police car this close (between the two bodies) while he is slower than this, for this many seconds.
    // The ring that shows it empties this many times faster than it fills. hold: seconds from there to the garage,
    // so the screen can get dark first. room: what stands this close to the garage goes. fine: share of the coins.
    caught: { gap: 3, slow: 1.95, time: 3, drain: 6, hold: 0.45, room: 9, fine: 0.1 },
    // The car itself, like the ones in carTypes. It is not there, so it is never traffic.
    // It holds the road and pulls away better than the player's cars, or it would lose him at every corner.
    car: { acceleration: 15, grip: 15, gripFast: 11, steerSlow: 0.64, length: 4.56, half: 1.02, height: 1.5, axles: [1.25, -1.49], track: 0.77, wheel: 0.325, mass: 1.7 },
    cars: [1, 2, 2, 3, 4],  // at the same time
    drones: [0, 0, 1, 2, 3],
    hits: 12,               // hits of the paint blaster that shut a car down, and that give points
    bonus: 3,               // points for shutting one down
    replace: 20,            // seconds until another one may come instead
    wreck: 8,               // seconds before a shut down car may go, when nobody looks
    wreckPaint: 3,          // dark grey, see data/cars.js. Its lamps are off
    lead: [30, 90, 3],      // a car that cuts him off aims this far ahead: least, most, and seconds of his drive
    beside: 55,             // and this far to the side
    cutFrom: 45,            // nearer than this it drives at him like the others
    settle: 6,              // seconds it tries to find a place around a standing player
    queue: 16,              // this near to him it waits behind another police car
    // Of the top speed of the player's car. Set so that a driver who is as slow and clumsy as a child gets away less
    // often with every star: about 99, 94, 79, 56 and 33 times in 100.
    share: [0.65, 0.72, 0.74, 0.77, 0.79],
    // own: of that, while he drives a car of his that came with a home and is harder to get away in.
    own: { limo: 0.95 },
    look: [1.2, 0.9, 0.7, 0.5, 0.4],        // seconds between looks for the player
    delay: [2.5, 2, 1.5, 1, 1],             // seconds before the first car comes
    foot: 20,               // fastest while the player walks
    paint: 4,               // black, see data/cars.js
    appear: [65, 130],      // distance from the player, never closer
    // With many stars it is harder to shake them. radio: a police car or drone this close tells all the others
    // where he is, also around a corner. stray: a car farther than this comes again, ahead of him or behind,
    // where nobody sees it (never while he is escaping). reach: how far away new cars start, at most.
    radio: [0, 0, 70, 110, 400],
    fresh: 1.5,             // seconds after that in which they expect him to drive on as before
    stray: [200, 200, 170, 140, 105],
    reach: [130, 130, 120, 110, 95],
    tries: 60,              // places that are tried at once
    every: 0.25,
    plan: 0.5,              // seconds between looks at the road map
    sight: 90,              // sees the player up to here, when no building is between
    close: 30,              // closer than this it drives straight at him
    gap: 1.6,               // free room it leaves in front of the player
    turnSpeed: [9, 9, 10, 12, 17],   // with more stars they drive the corners harder
    slowdown: [8, 8, 9, 11, 15],     // and brake later, before turns and stops
    stuck: 1.5,             // seconds with gas but without moving, then it drives back. Less than car.stuckTime
    back: 1.2,
    patience: 1,            // waits this long behind something, then drives around it
    check: 5,               // seconds: moved less than `moved` in this time, it comes again where nobody sees it
    moved: 4,
    far: 200,
    leave: 10,              // speed when the player has escaped
    gone: 45,               // then it disappears beyond this distance, when nobody looks
    // Flashes a second of all police lamps together, red and blue in turn. Never more than 3: the player is a child.
    flashes: 2.4,
    glow: 5,
  },

  effects: {
    marks: 700, markLength: 0.3, markWidth: 0.23, slipForMarks: 2.4,
    dust: 72,
  },

  sound: { volume: 0.5, idle: 46, top: 210 },

  // The sounds of weapons, drones, police, thieves and people, see render/actionSound.js. All are made in code.
  // Levels are before the volume above; tones are in Hz, times in seconds, distances in meters.
  sfx: {
    voices: 8,               // at most this many short sounds at once
    near: 6,                 // full level up to here, seen from the camera
    far: 70,                 // nothing beyond this
    pan: 0.8,                // how far to the left or right a sound goes
    attack: [0.008, 0.03],   // how fast a tone comes: most sounds, and the important ones, so none makes him jump
    warn: 25,                // the warning when a thief is this near
    starStep: 0.07,          // each star sounds this much higher
    duck: { siren: 0.65, important: 0.4, loops: 0.35 }, // engine under the siren, engine and loops under an important sound
    // A song of its own: one tone that slides slowly. full: seconds at full level, then down to after over fade.
    siren: { level: 0.2, low: 520, high: 720, rate: 0.55, deep: 0.5, bright: 1500, full: 5, fade: 4, after: 0.5, near: 10, far: 130 },
    hum: { count: 2, level: 0.13, tone: 172, beat: 21, shake: 0.7, bright: 1100, near: 3, far: 45 },
    // The plain horn while it is held: two tones, below the important sounds. least: seconds of a short touch.
    horn: { level: 0.3, high: 494, low: 392, deep: 0.35, bright: 2200, least: 0.25 },
    catch: { level: 0.26, low: 330, high: 740, beat: [5, 11] },
    // priority: 2 is always heard, 0 gives way. gap: no second one sooner. most: at once. vary: how much the tone changes.
    // tones: [wave, start, length, from Hz, to Hz, level]. noise: [start, length, from Hz, to Hz, sharpness, level].
    // hold: share of its length for which a tone stays full before it fades.
    sounds: {
      paint: { priority: 1, level: 0.85, gap: 0.06, most: 3, vary: 0.14, tones: [['sine', 0, 0.13, 560, 170, 0.9]], noise: [[0, 0.05, 900, 500, 1, 0.3]] },
      splat: { priority: 0, level: 0.85, gap: 0.05, most: 3, vary: 0.2, tones: [['sine', 0, 0.09, 210, 90, 0.5]], noise: [[0, 0.17, 800, 240, 0.9, 0.9]] },
      zapper: { priority: 1, level: 0.7, gap: 0.06, most: 3, vary: 0.1, tones: [['square', 0, 0.12, 900, 260, 0.35], ['triangle', 0, 0.09, 520, 1250, 0.6]] },
      zapHit: { priority: 0, level: 0.75, gap: 0.06, most: 2, vary: 0.2, tones: [['triangle', 0, 0.09, 1300, 600, 0.6]], noise: [[0, 0.09, 2400, 1500, 2.5, 0.5]] },
      thumper: { priority: 1, level: 1, gap: 0.15, most: 2, vary: 0.08, tones: [['sine', 0, 0.3, 150, 52, 0.8], ['triangle', 0, 0.22, 330, 115, 0.8], ['square', 0, 0.1, 230, 110, 0.2]], noise: [[0, 0.2, 1100, 350, 0.6, 1]] },
      blast: { priority: 1, level: 0.95, gap: 0.15, most: 2, vary: 0.12, tones: [['sine', 0, 0.48, 95, 34, 0.9], ['triangle', 0, 0.34, 220, 75, 0.55]], noise: [[0, 0.6, 1600, 220, 0.4, 1]] },
      swap: { priority: 1, level: 0.65, gap: 0.08, most: 1, vary: 0, tones: [['triangle', 0, 0.045, 880, 880, 0.7], ['triangle', 0.055, 0.05, 1320, 1320, 0.6]] },
      droneDown: { priority: 1, level: 0.85, gap: 0.2, most: 2, vary: 0.1, tones: [['square', 0, 0.65, 640, 110, 0.18], ['triangle', 0, 0.65, 330, 60, 0.6]], noise: [[0, 0.3, 1100, 300, 1, 0.35]] },
      policeDown: { priority: 1, level: 0.95, gap: 0.3, most: 2, vary: 0.08, floor: 0.3, tones: [['square', 0, 0.3, 420, 210, 0.2], ['triangle', 0.3, 0.45, 260, 70, 0.8]], noise: [[0, 0.45, 800, 180, 0.7, 0.6]] },
      star: { priority: 2, level: 1.1, hold: 0.6, gap: 0.2, most: 1, vary: 0, tones: [['triangle', 0, 0.14, 523, 523, 0.8], ['triangle', 0.13, 0.32, 784, 784, 0.8]] },
      caught: { priority: 2, level: 1.15, hold: 0.65, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.2, 494, 494, 0.8], ['triangle', 0.2, 0.2, 392, 392, 0.8], ['triangle', 0.4, 0.45, 330, 311, 0.8]] },
      escape: { priority: 2, level: 1.15, hold: 0.6, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.12, 523, 523, 0.7], ['triangle', 0.11, 0.12, 659, 659, 0.7], ['triangle', 0.22, 0.14, 784, 784, 0.7], ['triangle', 0.35, 0.45, 1047, 1047, 0.75]] },
      warn: { priority: 2, level: 1.1, hold: 0.65, gap: 0.5, most: 1, vary: 0, floor: 0.6, tones: [['triangle', 0, 0.18, 466, 466, 0.8], ['triangle', 0.22, 0.34, 349, 330, 0.8], ['sine', 0, 0.56, 233, 165, 0.4]] },
      swish: { priority: 0, level: 1.4, gap: 0.1, most: 2, vary: 0.2, tones: [], noise: [[0, 0.13, 900, 2600, 1.6, 0.8]] },
      punch: { priority: 1, level: 0.95, gap: 0.1, most: 2, vary: 0.14, tones: [['sine', 0, 0.13, 190, 65, 0.9], ['triangle', 0, 0.09, 380, 150, 0.55]], noise: [[0, 0.08, 1800, 800, 0.7, 1]] },
      hurt: { priority: 1, level: 0.85, gap: 0.2, most: 1, vary: 0.08, tones: [['sine', 0, 0.18, 135, 58, 0.9], ['triangle', 0, 0.14, 290, 120, 0.5]], noise: [[0, 0.11, 1200, 500, 0.7, 1]] },
      heart: { priority: 1, level: 0.6, gap: 0.2, most: 1, vary: 0, tones: [['triangle', 0.14, 0.2, 660, 420, 0.8]] },
      hearts: { priority: 1, level: 0.6, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.1, 523, 523, 0.6], ['triangle', 0.09, 0.1, 659, 659, 0.6], ['triangle', 0.18, 0.22, 784, 784, 0.6]] },
      win: { priority: 2, level: 1.1, hold: 0.55, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.11, 659, 659, 0.7], ['triangle', 0.1, 0.11, 784, 784, 0.7], ['triangle', 0.2, 0.26, 1047, 1047, 0.7], ['square', 0.5, 0.08, 1319, 1319, 0.14], ['square', 0.58, 0.3, 1760, 1760, 0.14]] },
      loss: { priority: 2, level: 1, hold: 0.45, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0.12, 0.26, 330, 247, 0.7], ['triangle', 0.42, 0.55, 277, 147, 0.7], ['sine', 0.42, 0.55, 139, 74, 0.5]] },
      yay: { priority: 0, level: 0.45, gap: 2, most: 1, vary: 0.15, tones: [['triangle', 0, 0.13, 620, 830, 0.7], ['triangle', 0.15, 0.16, 830, 1100, 0.6]] },
      // The horns. 0: the plain one as it is heard in the garage, on the road it is config.sfx.horn. The others
      // are of our own: a goose, a slide whistle, a ship, a robot, bubbles.
      horn0: { priority: 1, level: 0.5, hold: 0.8, gap: 0.3, most: 1, vary: 0, tones: [['triangle', 0, 0.45, 494, 494, 0.7], ['square', 0, 0.45, 392, 392, 0.22]] },
      horn1: { priority: 1, level: 0.55, hold: 0.55, gap: 0.6, most: 1, vary: 0.04, tones: [['triangle', 0, 0.17, 660, 560, 0.6], ['square', 0, 0.17, 332, 282, 0.25], ['triangle', 0.22, 0.32, 600, 430, 0.6], ['square', 0.22, 0.32, 302, 216, 0.25]], noise: [[0, 0.12, 1300, 900, 3, 0.25], [0.22, 0.2, 1200, 700, 3, 0.25]] },
      horn2: { priority: 1, level: 0.5, hold: 0.7, gap: 0.6, most: 1, vary: 0.03, tones: [['sine', 0, 0.42, 520, 1500, 0.8], ['sine', 0.44, 0.46, 1500, 470, 0.8]], noise: [[0, 0.9, 2600, 2400, 1.2, 0.07]] },
      horn3: { priority: 1, level: 0.6, hold: 0.7, gap: 0.8, most: 1, vary: 0, tones: [['triangle', 0, 0.4, 175, 175, 0.8], ['square', 0, 0.4, 116, 116, 0.2], ['triangle', 0.48, 0.8, 139, 134, 0.85], ['square', 0.48, 0.8, 92, 89, 0.2]] },
      horn4: { priority: 1, level: 0.4, hold: 0.6, gap: 0.5, most: 1, vary: 0, tones: [['square', 0, 0.07, 920, 920, 0.3], ['square', 0.09, 0.07, 410, 410, 0.3], ['square', 0.18, 0.07, 1270, 1270, 0.3], ['square', 0.27, 0.07, 610, 610, 0.3], ['square', 0.36, 0.2, 760, 1620, 0.3], ['triangle', 0, 0.07, 460, 460, 0.6], ['triangle', 0.18, 0.07, 635, 635, 0.6], ['triangle', 0.36, 0.2, 380, 810, 0.6]] },
      horn5: { priority: 1, level: 0.6, gap: 0.5, most: 1, vary: 0.05, tones: [['sine', 0, 0.08, 300, 720, 0.8], ['sine', 0.11, 0.08, 430, 1010, 0.8], ['sine', 0.22, 0.08, 350, 830, 0.8], ['sine', 0.33, 0.08, 520, 1230, 0.8], ['sine', 0.44, 0.16, 610, 1560, 0.8]] },
      // A small soft bell, a moment after the crash. gap: smashing many things rings at most five times a second.
      coin: { priority: 0, level: 0.5, gap: 0.2, most: 2, vary: 0.02, tones: [['sine', 0.04, 0.09, 1175, 1175, 0.55], ['triangle', 0.1, 0.2, 1568, 1568, 0.3]] },
      // The garage. The roller door rattles up or down, the spray hisses, two bright notes when a color is bought,
      // two low buzzes when the coins are not enough.
      door: { priority: 1, level: 0.7, gap: 0.5, most: 1, vary: 0, tones: [['square', 0, 0.05, 92, 80, 0.25], ['square', 0.18, 0.05, 96, 84, 0.25], ['square', 0.36, 0.05, 90, 78, 0.25], ['square', 0.54, 0.05, 98, 86, 0.25], ['square', 0.72, 0.05, 92, 80, 0.25], ['square', 0.92, 0.12, 70, 55, 0.4]], noise: [[0, 1.05, 420, 620, 1.1, 0.5]] },
      spray: { priority: 1, level: 0.5, gap: 0.15, most: 2, vary: 0.08, tones: [], noise: [[0, 0.32, 5200, 4300, 0.7, 0.8]] },
      bought: { priority: 2, level: 0.9, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.1, 1319, 1319, 0.7], ['triangle', 0.1, 0.35, 1976, 1976, 0.6], ['sine', 0.1, 0.35, 988, 988, 0.4]] },
      nope: { priority: 1, level: 0.65, gap: 0.3, most: 1, vary: 0, tones: [['square', 0, 0.1, 185, 175, 0.35], ['square', 0.15, 0.18, 150, 140, 0.35]] },
      // A home: the latch and the door when he goes in or out, and a few soft notes for the night.
      latch: { priority: 1, level: 0.75, gap: 0.3, most: 1, vary: 0.05, tones: [['square', 0, 0.04, 620, 420, 0.25], ['sine', 0.12, 0.2, 130, 70, 0.8]], noise: [[0.1, 0.16, 500, 250, 0.8, 0.5]] },
      lullaby: { priority: 2, level: 0.8, hold: 0.5, gap: 1, most: 1, vary: 0, tones: [['sine', 0, 0.45, 784, 784, 0.6], ['sine', 0.45, 0.45, 659, 659, 0.6], ['sine', 0.9, 0.9, 523, 523, 0.6], ['triangle', 0.9, 0.9, 262, 262, 0.25]] },
      // The codes of the phone: a key, the happy sound of a right code, the super jump, the car that grows or shrinks.
      key: { priority: 1, level: 0.5, gap: 0.02, most: 2, vary: 0.02, tones: [['sine', 0, 0.07, 880, 880, 0.7]] },
      magic: { priority: 2, level: 1.15, hold: 0.55, gap: 0.3, most: 1, vary: 0, tones: [['triangle', 0, 0.12, 523, 523, 0.7], ['triangle', 0.09, 0.12, 659, 659, 0.7], ['triangle', 0.18, 0.12, 784, 784, 0.7], ['triangle', 0.27, 0.12, 1047, 1047, 0.7], ['triangle', 0.36, 0.55, 1319, 1319, 0.7], ['sine', 0.36, 0.55, 1568, 2093, 0.35]] },
      boing: { priority: 1, level: 0.75, gap: 0.2, most: 1, vary: 0.08, tones: [['sine', 0, 0.28, 180, 620, 0.85], ['triangle', 0, 0.16, 90, 310, 0.4]] },
      grow: { priority: 1, level: 0.85, gap: 0.3, most: 1, vary: 0, tones: [['triangle', 0, 0.55, 90, 360, 0.7], ['sine', 0, 0.55, 45, 180, 0.6]], noise: [[0, 0.5, 300, 1400, 0.8, 0.35]] },
      shrink: { priority: 1, level: 0.75, gap: 0.3, most: 1, vary: 0, tones: [['triangle', 0, 0.42, 420, 110, 0.7], ['sine', 0, 0.42, 210, 55, 0.5]], noise: [[0, 0.35, 1400, 300, 0.8, 0.3]] },
      // The pizza. A bright call to set off, a little song when it arrives, three falling notes when it is too cold, and
      // a short tick for each of the last seconds.
      pizzaGo: { priority: 2, level: 0.9, hold: 0.5, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.1, 587, 587, 0.7], ['triangle', 0.11, 0.1, 740, 740, 0.7], ['triangle', 0.22, 0.3, 880, 880, 0.75]] },
      delivered: { priority: 2, level: 1.1, hold: 0.55, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.11, 784, 784, 0.7], ['triangle', 0.11, 0.11, 988, 988, 0.7], ['triangle', 0.22, 0.11, 1175, 1175, 0.7], ['triangle', 0.33, 0.09, 988, 988, 0.6], ['triangle', 0.43, 0.5, 1568, 1568, 0.7], ['sine', 0.43, 0.5, 784, 784, 0.5]] },
      tooLate: { priority: 2, level: 1, hold: 0.55, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.28, 392, 370, 0.7], ['triangle', 0.3, 0.28, 330, 311, 0.7], ['triangle', 0.6, 0.7, 262, 196, 0.7]] },
      tick: { priority: 1, level: 0.55, gap: 0.4, most: 1, vary: 0, tones: [['triangle', 0, 0.05, 1500, 1500, 0.8], ['sine', 0, 0.09, 750, 750, 0.4]] },
      // A secret is found: bright notes that climb high and ring on.
      secret: { priority: 2, level: 1.15, hold: 0.6, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0, 0.14, 659, 659, 0.7], ['triangle', 0.12, 0.14, 988, 988, 0.7], ['triangle', 0.24, 0.14, 1319, 1319, 0.7], ['triangle', 0.36, 0.6, 1976, 1976, 0.65], ['sine', 0.36, 0.6, 988, 988, 0.45], ['sine', 0.52, 0.5, 2637, 2637, 0.25]] },
      // Two low notes down, after the sound of the catch or the lost fight.
      coinLost: { priority: 1, level: 0.6, gap: 0.5, most: 1, vary: 0, tones: [['triangle', 0.75, 0.14, 494, 466, 0.7], ['triangle', 0.9, 0.28, 370, 330, 0.7]] },
    },
  },

  // detail: pixels per meter of the drawn city. radius: meters from the middle to the edge.
  // below: where the player is, from top to bottom, so he sees more of what is ahead.
  map: { detail: 1.2, size: 108, radius: 95, below: 0.62, perSecond: 30 },

  controls: { steerPixels: 64, walkPixels: 50, deadZone: 0.06 },

  camera: {
    distance: 6.5,
    space: 0.55,            // free room around the camera
    height: 2.4,
    lookAhead: 5,
    lookHeight: 0.95,
    fov: 60,                // seen across a 16:9 picture height, see render/camera.js
    follow: 5.5,
    speedPull: 0.9,
    walk: { distance: 3.3, space: 0.28, height: 1.95, lookHeight: 1.3, lookAhead: 1.6 },
    // In a fist fight: a little farther back, and it looks between the two. ease: how fast it changes over.
    fight: { distance: 3.7, lookAhead: 0.5, ease: 3 },
  },

  quality: {
    // load, remove: distance to the edge of a block. near: the same for its close-up models,
    // which are shown closer than detail. From the middle of a street the next blocks begin at 60 m, so
    // detail with its margin of 6 m stays below that: then only two blocks need all details, not six.
    // ground: farther away the simple city draws the ground. palms, trees, lamps: how far they are drawn.
    // work: milliseconds per picture for building new blocks
    // traffic: number of cars. types: how many types are loaded. carDetail: here cars get the simple model.
    // people, personDetail: the same for people on the street
    // chase: cars, types and people while there are stars, so police and its lights fit in. cars: police and
    // traffic together, at most. The first police car always comes.
    standard: { fps: 30, shadowMap: 1024, shadowRange: 40, detail: 53, near: [160, 195], load: 180, remove: 240, ground: 110, palms: 200, trees: 240, lamps: 100, work: 6, bloom: false, dust: 0.6, traffic: 5, types: 4, carDetail: 22, thieves: 1, people: 6, personDetail: 14, chase: { traffic: 3, types: 3, people: 4, cars: 7 } },
    high: { fps: 60, shadowMap: 2048, shadowRange: 60, detail: 120, near: [220, 260], load: 280, remove: 350, ground: 180, palms: 330, trees: 330, lamps: 130, work: 4, bloom: true, dust: 1, traffic: 8, types: 6, carDetail: 45, thieves: 2, people: 12, personDetail: 30, chase: { traffic: 6, types: 5, people: 10, cars: 12 } },
    anisotropy: 4,
    pixelRatio: 2,
    lowestPixelRatio: 1.5,
    pixelRatioStep: 0.25,
    trialTime: 10,          // Auto: first seconds of driving, measured without the 30 FPS lock
    slowTime: 3,            // seconds below the target before quality goes down
  },
};
