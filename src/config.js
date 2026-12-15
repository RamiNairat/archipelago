// Central tuning. Everything a designer is likely to tweak lives here.

export const FLIGHT = {
  // Speeds (m/s). Cruise at the default throttle; max at full throttle.
  cruiseSpeed: 34,
  defaultThrottle: 0.62,
  idleThrottle: 0,          // Q all the way down: engine at idle, no thrust (glide)
  holdThrottle: 0.08,
  throttleRate: 0.5,        // setting change per second while Shift / Q is held (never snaps)
  spool: 1.3,               // engine lag: how fast actual throttle follows the setting
  thrust: 14,               // m/s² at full throttle
  // Drag balances thrust at cruise: thrust * defaultThrottle = drag * cruise².
  drag: 14 * 0.62 / (34 * 34),
  bankDrag: 2.5,            // extra deceleration in a turn (m/s² at 90°)
  climbGravity: 0.8,        // share of gravity felt along the flight path (climbs bleed speed)
  gravity: 9.81,
  liftSpeed: 30,            // speed where lift equals weight; below it the aircraft sinks
  maxLift: 1,               // caps lift at weight so fast flight never balloons
  bankLiftLoss: 0.25,       // share of lift lost at 90° bank
  sinkDamping: 1.6,
  stallSpeed: 16,
  // Attitude response: spring stiffness while commanded vs. released (auto-stability).
  maxBank: 0.72,            // ~41°
  maxPitch: 0.42,           // ~24°
  bankStiffness: 13, bankReturn: 4.5,
  pitchStiffness: 10, pitchReturn: 2.6,
  damping: 0.95,            // share of critical damping for both axes
  turnGain: 2.2,            // coordinated turn rate multiplier on g·tan(bank)/v
  yawLag: 5,                // how quickly the turn rate follows the bank
  ceiling: 230,
  // Brakes (Space): airbrake in the air, wheel brakes on the ground.
  airbrake: 0.085,          // extra drag per m/s of airspeed (≈2.5 m/s² at 30 m/s)
  wheelBrake: 5.2,          // m/s² of braking on the wheels
  reverseMax: 0.3,          // Q past idle on the ground: the throttle can go to -30% (reverse)
  reverseThrust: 2.6,       // m/s² at full reverse
  reverseDrag: 0.45,        // extra drag per m/s going backwards: reversing tops out around 4 m/s
  rolling: 0.9,             // rolling resistance on tarmac, arcade-strong so a roll-out fits the runway (grass 2.5×)
  // Ground handling and takeoff.
  groundPitch: 0.02,        // attitude sitting on the gear
  rotateSpeed: 23,          // pull back (S) above this to rotate and lift off
  liftoffSpeed: 27,         // with no pull the aircraft flies itself off here (lift ≈ weight)
  // Touchdown tolerance (arcade-forgiving). Sink rate in m/s, bank and pitch in radians.
  touchSmooth: 1.4, touchRough: 4.2, touchCrash: 9,
  bankRough: 0.34, bankCrash: 0.62, touchFast: 40,
  approachSpeed: [19, 25],  // m/s: the "green" band on the approach guide (68-90 km/h)
};

export const WORLD = {
  radius: 800,              // soft boundary: autopilot-style turn-back beyond this
  plateau: 5.5,             // island build height
  destinationRing: 345,
  arrivalRadius: 105,
};

export const ENV = {
  dayNightRate: 2.2,        // damping rate: ~95% of transition in about 1.4 s
  fogNear: 260,
  fogFar: 1900,
  birdCount: 11,
  boatSpeed: 1,
  waveStrength: 1,
};

const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
/** ?debug exposes telemetry + a window hook; ?colliders also draws collision boxes. Off in normal URLs. */
export const DEBUG = params.has('debug');
export const SHOW_COLLIDERS = params.has('colliders');
/** ?debug&fixedstep: advance exactly 1/60 s per rendered frame (deterministic captures on slow GPUs). */
export const FIXED_STEP = DEBUG && params.has('fixedstep');
/** ?nopost: render straight to the screen (no bloom / grading), for comparison or very weak GPUs. */
export const POST = !params.has('nopost');
