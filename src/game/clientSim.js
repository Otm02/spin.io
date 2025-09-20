// Client-side interpolation buffer and snap helper
export class ClientSim {
    constructor() {
        this.buf = [] // [{t, state}]
    }

    push(state) {
        this.buf.push({ t: performance.now(), state })
        if (this.buf.length > 6) this.buf.shift()
    }

    getInterpolated(delayMs = 1000 / 15) {
        const now = performance.now()
        const target = now - delayMs
        while (this.buf.length > 2 && this.buf[1].t < target) this.buf.shift()
        const A = this.buf[0], B = this.buf[1]
        if (!A || !B) return this.buf[this.buf.length - 1]?.state
        const u = Math.max(0, Math.min(1, (target - A.t) / Math.max(1, B.t - A.t)))
        // id maps
        const mapA = new Map(A.state.players.map(p => [p.id, p]))
        const mapB = new Map(B.state.players.map(p => [p.id, p]))
        const players = []
        for (const [id, a] of mapA) {
            const b = mapB.get(id) || a
            const lerp = (x, y) => x + (y - x) * u
            let da = ((b.angle - a.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI
            const angle = a.angle + da * u
            const p = { id, shapeId: a.shapeId, x: lerp(a.x, b.x), y: lerp(a.y, b.y), angle, radius: lerp(a.radius, b.radius), score: b.score, alive: b.alive }
            // snap if error > 2r
            const err = Math.hypot((b.x - p.x), (b.y - p.y))
            if (err > 2 * (p.radius || 20)) {
                p.x = b.x; p.y = b.y; p.angle = b.angle
            }
            players.push(p)
        }
        return { ...B.state, players }
    }
}
