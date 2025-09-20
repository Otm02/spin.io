export function setupNet({ onPong, onState, onKill, onAccept }) {
    let ws
    let seq = 0
    let joined = false
    let myId = null
    let keys = new Set()
    let spinDir = 0
    let lastInputAt = performance.now()
    const pings = []
    const RECON_ENABLED = false
    const sentInputs = [] // {seq, ax, ay, spinDir, dt, t}

    function connect() {
        const proto = location.protocol === 'https:' ? 'wss' : 'ws'
        ws = new WebSocket(`${proto}://${location.host}/ws`)

        ws.onopen = () => {
            console.log('WS connected')
            // initial ping
            ping()
        }

        ws.onmessage = (ev) => {
            const msg = JSON.parse(ev.data)
            switch (msg.type) {
                case 'Pong': {
                    const rtt = performance.now() - msg.t
                    pings.push(rtt)
                    if (pings.length > 10) pings.shift()
                    const sorted = [...pings].sort((a, b) => a - b)
                    const med = sorted[Math.floor(sorted.length / 2)]
                    onPong?.(Math.round(med))
                    break
                }
                case 'Accept': {
                    myId = msg.id
                    joined = true
                    onAccept?.(msg)
                    break
                }
                case 'State': {
                    onState?.(msg)
                    if (RECON_ENABLED && msg.lastAckSeq) {
                        // prune acked
                        while (sentInputs.length && sentInputs[0].seq <= msg.lastAckSeq) sentInputs.shift()
                        // could reapply to local predicted state here
                    }
                    break
                }
                case 'Kill': {
                    onKill?.(msg)
                    break
                }
            }
        }

        ws.onclose = () => {
            console.log('WS closed; retrying in 1.5s')
            setTimeout(connect, 1500)
        }
    }

    function send(obj) {
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(obj))
        }
    }

    function join(name, shapeId) {
        send({ type: 'Join', name, shapeId })
    }

    function respawn() {
        send({ type: 'Respawn' })
    }

    function ping() { send({ type: 'Ping', t: performance.now() }) }

    function handleKeys() {
        window.addEventListener('keydown', (e) => {
            keys.add(e.key.toLowerCase())
            if (e.key === 'q') spinDir = -1
            if (e.key === 'e') spinDir = 1
        })
        window.addEventListener('keyup', (e) => {
            keys.delete(e.key.toLowerCase())
            if (e.key === 'q' && spinDir === -1) spinDir = 0
            if (e.key === 'e' && spinDir === 1) spinDir = 0
        })
    }

    function inputLoop() {
        const now = performance.now()
        const dt = Math.min(100, now - lastInputAt) / 1000
        lastInputAt = now
        if (joined) {
            let ax = 0, ay = 0
            if (keys.has('w') || keys.has('arrowup')) ay -= 1
            if (keys.has('s') || keys.has('arrowdown')) ay += 1
            if (keys.has('a') || keys.has('arrowleft')) ax -= 1
            if (keys.has('d') || keys.has('arrowright')) ax += 1
            const len = Math.hypot(ax, ay) || 1
            ax /= len; ay /= len
            const input = { type: 'Input', seq: ++seq, ax, ay, spinDir, dt }
            sentInputs.push({ seq, ax, ay, spinDir, dt, t: now })
            send(input)
        }
        setTimeout(inputLoop, 50) // 20 Hz input
    }

    handleKeys()
    inputLoop()

    connect()

    return { join, respawn, ping }
}
