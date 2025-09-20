import express from 'express'
import http from 'http'
import { WebSocketServer } from 'ws'
import {
    ARENA_W, ARENA_H, TICK_RATE, BROADCAST_RATE,
    MSG, MAX_PLAYERS, PLAYER_BASE_RADIUS, SHAPES, shapeById,
} from '../src/shared/protocol.js'
import path from 'path'
import { fileURLToPath } from 'url'
import compression from 'compression'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000

const app = express()
app.use(compression())

// In dev, Vite serves assets; in prod, serve /dist
const distDir = path.join(__dirname, '..', 'dist')
app.use(express.static(distDir, { maxAge: '1y', immutable: true }))

app.get('/health', (req, res) => {
    const players = lobby.players.size
    res.json({ ok: true, players, tps: TICK_RATE, uptimeMs: Math.floor(process.uptime() * 1000) })
})

// SPA fallback
app.get('*', (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'))
})

const server = http.createServer(app)

const wss = new WebSocketServer({ server, path: '/ws' })

// Single lobby state (MVP)
const lobby = {
    players: new Map(), // id -> player
    dots: new Map(),    // id -> dot
    nextPlayerId: 1,
    tick: 0,
}

function send(ws, obj) { try { ws.send(JSON.stringify(obj)) } catch { } }

function onJoin(ws, name, shapeId) {
    if (lobby.players.size >= MAX_PLAYERS) {
        try { ws.close(1008, 'lobby full') } catch { }
        return
    }
    const id = lobby.nextPlayerId++
    const shape = shapeById(shapeId)
    const r = PLAYER_BASE_RADIUS
    const p = {
        id, name: String(name || 'player').slice(0, 12), shapeId: shape.id,
        x: Math.random() * (ARENA_W - 2 * r) + r,
        y: Math.random() * (ARENA_H - 2 * r) + r,
        vx: 0, vy: 0, angle: 0, rpm: shape.baseRpm, radius: r,
        score: 0, alive: true, lastAckSeq: 0,
        ws,
        _shape: shape,
        _ax: 0, _ay: 0, _spinDir: 0,
        _inputCountWindow: { t0: Date.now(), n: 0 },
    }
    lobby.players.set(id, p)
    ws._pid = id
    send(ws, { type: MSG.Accept, id, arenaW: ARENA_W, arenaH: ARENA_H, tickRate: TICK_RATE, broadcastRate: BROADCAST_RATE })
}

wss.on('connection', (ws) => {
    ws.on('message', (data) => {
        try {
            const msg = JSON.parse(data)
            switch (msg.type) {
                case MSG.Ping:
                    send(ws, { type: MSG.Pong, t: msg.t });
                    break
                case MSG.Join:
                    onJoin(ws, msg.name, msg.shapeId)
                    break
                case MSG.Input: {
                    const pid = ws._pid
                    if (!pid) break
                    const p = lobby.players.get(pid)
                    if (!p || !p.alive) break
                    let { seq, ax = 0, ay = 0, spinDir = 0, dt = 0 } = msg
                    ax = Math.max(-1, Math.min(1, Number(ax)))
                    ay = Math.max(-1, Math.min(1, Number(ay)))
                    spinDir = Math.max(-1, Math.min(1, Number(spinDir))) | 0
                    dt = Math.max(0, Math.min(0.2, Number(dt)))
                    const now = Date.now()
                    if (now - p._inputCountWindow.t0 >= 1000) { p._inputCountWindow.t0 = now; p._inputCountWindow.n = 0 }
                    p._inputCountWindow.n++
                    if (p._inputCountWindow.n > 60) break
                    p._ax = ax; p._ay = ay; p._spinDir = spinDir
                    p.lastAckSeq = (seq | 0)
                    break
                }
                case MSG.Respawn: {
                    const pid = ws._pid
                    if (!pid) break
                    const p = lobby.players.get(pid)
                    if (!p) break
                    if (p.alive) break
                    const r = PLAYER_BASE_RADIUS
                    p.radius = r
                    p.rpm = p._shape.baseRpm
                    p.x = Math.random() * (ARENA_W - 2 * r) + r
                    p.y = Math.random() * (ARENA_H - 2 * r) + r
                    p.vx = p.vy = 0
                    p.angle = 0
                    p.alive = true
                    break
                }
                default:
                    break
            }
        } catch { }
    })

    ws.on('close', () => {
        if (ws._pid) lobby.players.delete(ws._pid)
    })
})

// Server sim loop (30 TPS)
const dt = 1 / TICK_RATE
let last = Date.now() / 1000
let acc = 0
let lastBroadcast = 0
let nextDotId = 1
let lastMetricsAt = Date.now()
let bytesBroadcasted = 0
let broadcastCount = 0
let tickCount = 0

function stepSim() {
    // Movement & rotation
    for (const p of lobby.players.values()) {
        if (!p.alive) continue
        const speed = p._shape.baseSpeed
        p.vx = p._ax * speed
        p.vy = p._ay * speed
        p.x += p.vx * dt
        p.y += p.vy * dt
        const angVel = (p.rpm * (Math.PI * 2) / 60) * (p._spinDir || 0)
        p.angle += angVel * dt
        const r = p.radius
        if (p.x < r) p.x = r; else if (p.x > ARENA_W - r) p.x = ARENA_W - r
        if (p.y < r) p.y = r; else if (p.y > ARENA_H - r) p.y = ARENA_H - r
    }

    // Collisions: blade vs weakpoints
    const ps = Array.from(lobby.players.values())
    for (let i = 0; i < ps.length; i++) {
        const a = ps[i]; if (!a.alive) continue
        const rBlade = a.radius * 1.12
        const tRing = a.radius * 0.06
        for (let j = 0; j < ps.length; j++) {
            if (i === j) continue
            const b = ps[j]; if (!b.alive) continue
            const shape = b._shape
            for (const wp of shape.weakpoints) {
                const ang = b.angle + wp.angleRad
                const rr = b.radius * (wp.rOffset || 0)
                const wx = b.x + Math.cos(ang) * rr
                const wy = b.y + Math.sin(ang) * rr
                const rw = wp.rw * b.radius
                const dx = wx - a.x, dy = wy - a.y
                const d = Math.hypot(dx, dy)
                if (d <= rBlade + rw && d >= rBlade - tRing) {
                    b.alive = false
                    a.score += 1
                    console.log('[KILL]', { killerId: a.id, victimId: b.id })
                    const N = Math.max(6, Math.min(14, Math.floor(b.radius / 3)))
                    for (let k = 0; k < N; k++) {
                        const theta = (k / N) * Math.PI * 2
                        const rr2 = b.radius * 0.6
                        const x = b.x + Math.cos(theta) * rr2
                        const y = b.y + Math.sin(theta) * rr2
                        const id = nextDotId++
                        lobby.dots.set(id, { id, x, y, value: 1 })
                    }
                    const killMsg = JSON.stringify({ type: MSG.Kill, killerId: a.id, victimId: b.id })
                    for (const p of lobby.players.values()) { try { p.ws.send(killMsg) } catch { } }
                    break
                }
            }
        }
    }

    // Eating dots
    for (const p of lobby.players.values()) {
        if (!p.alive) continue
        for (const [id, d] of lobby.dots) {
            const dist = Math.hypot(d.x - p.x, d.y - p.y)
            if (dist <= p.radius) {
                lobby.dots.delete(id)
                p.radius += 0.6
                p.rpm = Math.max(1.2, p._shape.baseRpm / (1 + (p.radius - PLAYER_BASE_RADIUS) * 0.06))
                p.score += d.value || 1
                console.log('[EAT]', { id: p.id, radius: p.radius.toFixed(2), score: p.score })
            }
        }
    }

    lobby.tick++
    tickCount++
}

function broadcastState() {
    const players = []
    for (const p of lobby.players.values()) {
        players.push({ id: p.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), angle: +p.angle.toFixed(3), radius: +p.radius.toFixed(2), score: p.score | 0, alive: !!p.alive, shapeId: p.shapeId, lastAckSeq: p.lastAckSeq | 0 })
    }
    const dots = []
    for (const d of lobby.dots.values()) {
        dots.push({ id: d.id, x: +d.x.toFixed(2), y: +d.y.toFixed(2) })
    }
    const full = (lobby.tick % TICK_RATE) === 0 // once per second
    const msgObj = { type: MSG.State, tick: lobby.tick, lastAckSeq: 0, full, players, dots }
    const msg = JSON.stringify(msgObj)
    for (const p of lobby.players.values()) {
        try { p.ws.send(msg); bytesBroadcasted += msg.length } catch { }
    }
    broadcastCount++
}

function loop() {
    const now = Date.now() / 1000
    acc += Math.min(0.25, now - last)
    last = now
    while (acc >= dt) {
        stepSim()
        acc -= dt
    }
    if (now - lastBroadcast >= 1 / BROADCAST_RATE) {
        lastBroadcast = now
        broadcastState()
    }
    // metrics every ~5s
    const ms = Date.now()
    if (ms - lastMetricsAt >= 5000) {
        const duration = (ms - lastMetricsAt) / 1000
        const avgTickMs = (duration ? (duration * 1000) / (tickCount || 1) : 0).toFixed(2)
        const avgBpsPerClient = (duration ? (bytesBroadcasted / duration) / Math.max(1, lobby.players.size) : 0).toFixed(0)
        const hz = (duration ? (broadcastCount / duration) : 0).toFixed(1)
        console.log(`[METRICS] players=${lobby.players.size} avgTickMs=${avgTickMs} avgBytesPerClient=${avgBpsPerClient}/s broadcastHz=${hz}`)
        lastMetricsAt = ms; bytesBroadcasted = 0; broadcastCount = 0; tickCount = 0
    }
    if (process.env.NODE_SOAK === '1') {
        const drift = Math.abs((acc / dt))
        if (drift > 0.1) {
            console.warn('[SOAK] tick drift >10%', { acc, dt })
        }
    }
    setImmediate(loop)
}
loop()

server.listen(PORT, () => {
    console.log(`spin.io server listening on http://localhost:${PORT}`)
    console.log(`ACCEPT: sim=${TICK_RATE}Hz, broadcast=${BROADCAST_RATE}Hz, arena=${ARENA_W}x${ARENA_H}`)
})

process.on('uncaughtException', (err) => {
    console.error('[uncaughtException]', err)
})
process.on('unhandledRejection', (reason) => {
    console.error('[unhandledRejection]', reason)
})
