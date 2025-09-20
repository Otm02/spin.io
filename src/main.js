import * as PIXI from 'pixi.js'
import { setupNet } from './net.js'
import { ARENA_W, ARENA_H, weakpointWorldPositions } from './shared/protocol.js'
import { ClientSim } from './game/clientSim.js'
import { makeHud } from './ui/hud.js'

const appDiv = document.getElementById('app')

const app = new PIXI.Application()
await app.init({ background: '#0b0f14', resizeTo: window, antialias: true })
appDiv.appendChild(app.canvas)

const world = new PIXI.Container()
app.stage.addChild(world)

const gfx = new PIXI.Graphics()
    .rect(0, 0, ARENA_W, ARENA_H)
    .stroke({ width: 4, color: 0x253346 })
world.addChild(gfx)

// Fit world to window (no camera follow)
function fit() {
    const sx = app.renderer.width / ARENA_W
    const sy = app.renderer.height / ARENA_H
    const s = Math.min(sx, sy)
    world.scale.set(s)
    world.position.set((app.renderer.width - ARENA_W * s) / 2, (app.renderer.height - ARENA_H * s) / 2)
}
window.addEventListener('resize', fit)
fit()

const hud = makeHud()

const dotsLayer = new PIXI.Container()
const playersLayer = new PIXI.Container()
world.addChild(dotsLayer)
world.addChild(playersLayer)

let latest = { players: [], dots: [], tick: 0 }
let myId = null
const bufferDelayMs = 1000 / 15 // one broadcast interval
const sim = new ClientSim()
const playerGfx = new Map()
const dotGfx = new Map()

function render() {
    const state = sim.getInterpolated(bufferDelayMs) || latest
    // dots
    const seenDots = new Set()
    for (const d of state.dots) {
        seenDots.add(d.id)
        let g = dotGfx.get(d.id)
        if (!g) {
            g = new PIXI.Graphics()
            dotGfx.set(d.id, g)
            dotsLayer.addChild(g)
        }
        g.clear()
        g.circle(0, 0, 4).fill({ color: 0x5ee0a1 })
        g.position.set(d.x, d.y)
    }
    for (const [id, g] of dotGfx) {
        if (!seenDots.has(id)) { g.removeFromParent(); dotGfx.delete(id) }
    }

    // players
    const seenPlayers = new Set()
    for (const p of state.players) {
        seenPlayers.add(p.id)
        let g = playerGfx.get(p.id)
        if (!g) {
            g = new PIXI.Graphics()
            playerGfx.set(p.id, g)
            playersLayer.addChild(g)
        }
        g.clear()
        // body
        g.circle(0, 0, p.radius).fill({ color: 0x90a4b8 })
        // blade ring
        g.circle(0, 0, p.radius * 1.12).stroke({ width: Math.max(1, p.radius * 0.06), color: 0x78c0ff })
        // weakpoints (small contrasting dots)
        const wps = weakpointWorldPositions(p.shapeId, p.angle, p.radius, p.x, p.y)
        for (const wp of wps) {
            g.circle(wp.x - p.x, wp.y - p.y, Math.max(2, wp.rw * 0.6)).fill({ color: 0xff6b6b })
        }
        g.position.set(p.x, p.y)
        g.rotation = p.angle
        g.alpha = p.alive ? 1 : 0.35
    }
    for (const [id, g] of playerGfx) {
        if (!seenPlayers.has(id)) { g.removeFromParent(); playerGfx.delete(id) }
    }
}

const net = setupNet({
    onPong: (rtt) => hud.setPing(rtt),
    onAccept: (acc) => { myId = acc.id },
    onState: (s) => {
        latest = s
        sim.push(s)
        const items = [...s.players].sort((a, b) => b.score - a.score)
        hud.setScoreboard(items)
    },
    onKill: (k) => { hud.showBanner(`Kill: ${k.killerId} → ${k.victimId}`) },
})

hud.onJoin(({ name, shapeId }) => net.join(name, shapeId))
hud.onRespawn(() => net.respawn())

app.ticker.add(() => { render() })
