export function makeHud() {
    const form = document.getElementById('join')
    const respawnBtn = document.getElementById('respawn')
    const pingEl = document.getElementById('ping')
    const scoreList = document.getElementById('scoreList')
    let bannerEl = document.getElementById('banner')
    if (!bannerEl) {
        bannerEl = document.createElement('div')
        bannerEl.id = 'banner'
        bannerEl.style.position = 'absolute'
        bannerEl.style.top = '50%'
        bannerEl.style.left = '50%'
        bannerEl.style.transform = 'translate(-50%, -50%)'
        bannerEl.style.padding = '8px 12px'
        bannerEl.style.background = 'rgba(0,0,0,0.5)'
        bannerEl.style.border = '1px solid #243040'
        bannerEl.style.borderRadius = '8px'
        bannerEl.style.display = 'none'
        bannerEl.style.color = '#e6edf3'
        bannerEl.style.fontWeight = 'bold'
        document.body.appendChild(bannerEl)
    }

    function onJoin(cb) {
        form.addEventListener('submit', (e) => {
            e.preventDefault()
            const fd = new FormData(form)
            const name = (fd.get('name') || 'player').toString().slice(0, 12)
            const shapeId = (fd.get('shapeId') || 'cir').toString()
            cb({ name, shapeId })
        })
    }

    function onRespawn(cb) {
        respawnBtn.addEventListener('click', () => cb())
    }

    function setPing(ms) {
        pingEl.textContent = `Ping: ${ms} ms`
    }

    function setScoreboard(items) {
        const sorted = [...items].sort((a, b) => b.score - a.score)
        scoreList.innerHTML = sorted
            .map((p, i) => `<div>${i + 1}. ${p.name || ('#' + p.id)} (${p.shapeId}) — ${p.score}</div>`)
            .join('')
    }

    function showBanner(text) {
        bannerEl.textContent = text
        bannerEl.style.display = 'block'
        setTimeout(() => { bannerEl.style.display = 'none' }, 1000)
    }

    return { onJoin, onRespawn, setPing, setScoreboard, showBanner }
}
