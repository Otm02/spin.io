/*
  Smoke test bots for spin.io
  - Spawns 2 ws clients
  - Runs for ~60s sending inputs
  - Asserts joins, states, kills or eats, rtt, bandwidth
*/
import WebSocket from 'ws'

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000
const WS_URL = process.env.WS_URL || `ws://localhost:${PORT}/ws`

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

function randName() { return 'bot' + Math.floor(Math.random() * 10000) }
function randShape() { return ['tri', 'sq', 'cir'][Math.floor(Math.random() * 3)] }

function makeBot(id) {
    const ws = new WebSocket(WS_URL)
    let seq = 0
    let joined = false
    let states = 0
    let kills = 0
    let dotsEaten = 0
    let lastRadius = null
    const rtts = []
    let bytesIn = 0
    let startTs = Date.now()

    ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'Join', name: randName(), shapeId: randShape() }))
    })

    ws.on('message', (data) => {
        bytesIn += data.length || 0
        try {
            const msg = JSON.parse(data)
            switch (msg.type) {
                case 'Accept': joined = true; break
                case 'State': {
                    states++
                    // track radius increases as eats
                    if (msg.players) {
                        const me = msg.players.find(p => p.id === id)
                        if (me) {
                            if (lastRadius != null && me.radius > lastRadius + 0.1) dotsEaten++
                            lastRadius = me.radius
                        }
                    }
                    break
                }
                case 'Kill': kills++; break
                case 'Pong': if (typeof msg.t === 'number') { rtts.push(Date.now() - msg.t) } break
            }
        } catch { }
    })

    let inputTimer
    function startInputs() {
        inputTimer = setInterval(() => {
            if (ws.readyState !== WebSocket.OPEN) return
            const ax = Math.max(-1, Math.min(1, (Math.random() * 2 - 1)))
            const ay = Math.max(-1, Math.min(1, (Math.random() * 2 - 1)))
            const spinDir = [-1, 0, 1][Math.floor(Math.random() * 3)]
            ws.send(JSON.stringify({ type: 'Input', seq: ++seq, ax, ay, spinDir, dt: 0.05 }))
        }, 50)
    }

    let pingTimer
    function startPings() {
        pingTimer = setInterval(() => {
            if (ws.readyState !== WebSocket.OPEN) return
            ws.send(JSON.stringify({ type: 'Ping', t: Date.now() }))
        }, 2000)
    }

    return {
        ws,
        start: () => { startInputs(); startPings() },
        stop: () => { clearInterval(inputTimer); clearInterval(pingTimer); try { ws.close() } catch { } },
        summary: () => {
            const durSec = (Date.now() - startTs) / 1000
            const medianRtt = rtts.length ? rtts.sort((a, b) => a - b)[Math.floor(rtts.length / 2)] : 0
            const bytesPerSec = bytesIn / durSec
            return { joined, states, kills, dotsEaten, medianRtt, bytesPerSec }
        }
    }
}

async function main() {
    const b1 = makeBot(1)
    const b2 = makeBot(2)
    b1.start(); b2.start()
    await sleep(60000)
    b1.stop(); b2.stop()
    const s1 = b1.summary(), s2 = b2.summary()
    console.log('summary', { s1, s2 })

    const ok = (
        s1.joined && s2.joined &&
        s1.states >= 30 && s2.states >= 30 &&
        (s1.kills + s2.kills >= 1 || s1.dotsEaten + s2.dotsEaten >= 10) &&
        (s1.medianRtt <= 200 && s2.medianRtt <= 200) &&
        (s1.bytesPerSec <= 30000 && s2.bytesPerSec <= 30000)
    )

    if (ok) { console.log('SMOKE PASS'); process.exit(0) }
    else {
        console.error('SMOKE FAIL', { s1, s2 })
        process.exit(1)
    }
}

main().catch(e => { console.error('SMOKE ERROR', e); process.exit(1) })
