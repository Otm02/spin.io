// Message type constants
export const MSG = {
    Join: 'Join',
    Input: 'Input',
    Respawn: 'Respawn',
    Ping: 'Ping',
    Accept: 'Accept',
    State: 'State',
    Kill: 'Kill',
    Pong: 'Pong',
}

// New consolidated constants (keep legacy aliases below for compatibility)
export const ARENA = { W: 3000, H: 1800 }
export const TICK_HZ = 30
export const BROADCAST_HZ = 15
export const INPUT_RATE_HZ = 20
export const MAX_INPUTS_PER_SEC = 60

// Compact shape definition as per protocol (angles in radians)
export const SHAPES = {
    tri: { baseSpeed: 320, baseRpm: 2.6, weakpoints: [0, 2.094, 4.188], rwFactor: 0.22 },
    sq: { baseSpeed: 300, baseRpm: 2.2, weakpoints: [0.785, 2.356, 3.927, 5.498], rwFactor: 0.20 },
    cir: { baseSpeed: 280, baseRpm: 3.0, weakpoints: [0, Math.PI], rwFactor: 0.24 },
}

// Expanded shape model for internal math and rendering
function expandShapes() {
    const out = {}
    for (const [id, s] of Object.entries(SHAPES)) {
        out[id] = {
            id,
            baseSpeed: s.baseSpeed,
            baseRpm: s.baseRpm,
            weakpoints: s.weakpoints.map(a => ({ angleRad: a, rOffset: 0.6, rw: s.rwFactor })),
        }
    }
    return out
}
export const SHAPES_EXPANDED = expandShapes()

export const BASE_RADIUS = 28
export const BLADE_FACTOR = 1.12
export const BLADE_THICKNESS_FACTOR = 0.06
export const GROWTH_PER_DOT = 0.6
export const RPM_SLOW_FACTOR = 0.06
export const MIN_RPM = 1.2
export const DOT_VALUE = 1

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }
export function round2(x) { return Math.round(x * 100) / 100 }
export function round3(x) { return Math.round(x * 1000) / 1000 }
export const now = () => Date.now()

export function rpmForRadius(baseRpm, r, r0) {
    const rpm = baseRpm / (1 + (r - r0) * RPM_SLOW_FACTOR)
    return Math.max(MIN_RPM, rpm)
}

export const MAX_PLAYERS = 8

export function shapeById(id) {
    return SHAPES_EXPANDED[id] || SHAPES_EXPANDED.cir
}

export function bladeGeometry(r) {
    return { rBlade: r * BLADE_FACTOR, t: r * BLADE_THICKNESS_FACTOR }
}

// Compute world positions of weakpoints given player pose
export function weakpointWorldPositions(shapeId, angle, r, cx, cy) {
    const s = shapeById(shapeId)
    const pts = []
    for (const wp of s.weakpoints) {
        const a = angle + wp.angleRad
        const rr = r * (wp.rOffset || 0)
        const x = cx + Math.cos(a) * rr
        const y = cy + Math.sin(a) * rr
        pts.push({ x, y, rw: wp.rw * r })
    }
    return pts
}

// Legacy aliases for compatibility with existing imports
export const ARENA_W = ARENA.W
export const ARENA_H = ARENA.H
export const TICK_RATE = TICK_HZ
export const BROADCAST_RATE = BROADCAST_HZ
export const PLAYER_BASE_RADIUS = BASE_RADIUS
export const BLADE_THINNESS_FACTOR = BLADE_THICKNESS_FACTOR
