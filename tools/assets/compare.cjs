// compare.cjs <assetsDir> <framesDir> <cover.jpg> — composites the vinyl-deck layers with CSS exactly as manifest.json says (record: matrix(M) rotate(θ) …,
// cover.jpg as a test label, arm sprites at rest / ready / play) and pixel-compares them with the baked Quiet frames
// (d0000/d0216/d0420.png in <framesDir>, rendered by the Blender project).
// Prints the mean |Δ| (0–255, RGB) per state and density; writes diff heatmaps (heat-*.png, comp-*.png) next to this script, git-ignored. Closes its server and browser.
const fs = require("fs"), path = require("path"), { spawn } = require("child_process")
const { launch } = require("../../scripts/lib/browser.cjs")
if (process.argv.length < 5) { console.error("usage: node tools/assets/compare.cjs <assetsDir> <framesDir> <cover.jpg>"); process.exit(2) }
const ASSETS = path.resolve(process.argv[2]), FRAMES = path.resolve(process.argv[3]), COVER = path.resolve(process.argv[4]), S = __dirname, WWW = path.join(S, "www"), PORT = 8811
fs.rmSync(WWW, { recursive: true, force: true }); fs.mkdirSync(WWW)
fs.symlinkSync(ASSETS, path.join(WWW, "a"))
for (const f of ["d0000", "d0216", "d0420"]) fs.symlinkSync(path.join(FRAMES, f + ".png"), path.join(WWW, f + ".png"))
fs.symlinkSync(COVER, path.join(WWW, "cover.jpg"))
fs.writeFileSync(path.join(WWW, "index.html"), `<!doctype html><style>html,body{margin:0;background:#fff}#st{position:relative;overflow:hidden}#st>*{position:absolute;left:0;top:0}</style><div id="st"></div>`)
const RR = 0.1505, W = 2 * Math.PI * (100 / 3) / 60
const STATES = [
  { id: "rest", frame: "d0000", pose: "rest" },
  { id: "ready", frame: "d0216", pose: "ready" },
  { id: "play", frame: "d0420", pose: "playStart", rec: W * 0.5 + W * (7.0 - 6.2) - 0.785 },
]
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: WWW, stdio: "ignore" })
  await new Promise((r) => setTimeout(r, 700))
  const b = await launch()
  try {
    const man = JSON.parse(fs.readFileSync(path.join(ASSETS, "manifest.json"), "utf8"))
    const K = (process.env.KS || "1").split(",").map(Number)
    for (const dpr of [2, 1]) for (const s of STATES) for (const k of s.rec ? K : [1]) {
      const p = await b.newPage()
      await p.setViewport({ width: man.stage.w + 20, height: man.stage.h + 20, deviceScaleFactor: dpr })
      await p.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: "load" })
      await p.evaluate(async (man, s, dpr, k, RR) => {
        const f = (n) => "a/" + (dpr === 2 ? n.replace(".webp", "@2x.webp") : n), st = document.getElementById("st")
        st.style.width = man.stage.w + "px"; st.style.height = man.stage.h + "px"
        const img = (n, x = 0, y = 0, w, h, css = "") => `<img src="${f(n)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">`
        const pose = man.arm.poses[s.pose], fr = man.arm.frames.find((q) => (pose.liftMm != null ? Math.abs(q.liftMm - pose.liftMm) < 0.01 : q.lift === pose.lift) && Math.abs(q.angle - pose.angle) < 0.01)
        let h = img(man.deck.file, 0, 0, man.stage.w, man.stage.h)
        if (s.rec !== undefined) {
          const z = man.record.size, M = man.platter.matrix, LR = man.record.labelRadius, Wc = 1 / (6.5625 * RR)
          h += `<div style="width:${z}px;height:${z}px;transform-origin:0 0;transform:matrix(${M.join(",")}) rotate(${s.rec}rad) scale(${2 / z}) translate(${-z / 2}px,${-z / 2}px)">
            <div style="position:absolute;inset:0;clip-path:circle(${LR * z / 2}px at 50% 50%);filter:brightness(${k})"><img src="cover.jpg" style="position:absolute;left:${(1 - 0.546875 * Wc) * z / 2}px;top:${(1 - 0.421875 * Wc) * z / 2}px;width:${Wc * z / 2}px"></div>
            <img src="${f(man.record.file)}" style="position:absolute;left:0;top:0;width:${z}px;height:${z}px"></div>`
          h += img(man.sheen.file, 0, 0, man.stage.w, man.stage.h, "mix-blend-mode:screen")
          h += img(man.spindle.file, man.spindle.x, man.spindle.y, man.spindle.w, man.spindle.h)
        }
        h += img(fr.file, fr.x, fr.y, fr.w, fr.h)
        st.innerHTML = h
        await Promise.all([...st.querySelectorAll("img")].map((i) => i.decode()))
      }, man, s, dpr, k, RR)
      const shot = (await p.screenshot({ clip: { x: 0, y: 0, width: man.stage.w, height: man.stage.h }, encoding: "base64" }))
      const r = await p.evaluate(async (shot, man, s, dpr) => {
        const ld = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = src })
        const W = man.stage.w * dpr, H = man.stage.h * dpr, [X0, Y0] = man.render.artboardOrigin
        const cv = (draw) => { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = "high"; draw(g); return g.getImageData(0, 0, W, H).data }
        const si = await ld(shot), A = cv((g) => g.drawImage(si, 0, 0)), bk = await ld(`${s.frame}.png`)
        const B = cv((g) => g.drawImage(bk, -X0 * dpr / 2, -Y0 * dpr / 2, 1080 * dpr / 2, 1080 * dpr / 2))
        const AL = (() => { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(bk, -X0 * dpr / 2, -Y0 * dpr / 2, 1080 * dpr / 2, 1080 * dpr / 2); return g.getImageData(0, 0, W, H).data })()
        const M = man.platter.matrix, det = M[0] * M[3] - M[1] * M[2], LR = man.record.labelRadius
        let sum = 0, n = 0, big = 0, ls = 0, ln = 0; const hm = new ImageData(W, H)
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4; if (AL[i + 3] < 8 && A[i] > 250 && A[i + 1] > 250 && A[i + 2] > 250) continue
          const d = (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2])) / 3
          sum += d; n++; if (d > 24) big++
          hm.data[i] = Math.min(255, d * 4); hm.data[i + 1] = hm.data[i + 2] = 0; hm.data[i + 3] = 255
          const sx = (x + 0.5) / dpr - M[4], sy = (y + 0.5) / dpr - M[5], u = (M[3] * sx - M[2] * sy) / det, v = (-M[1] * sx + M[0] * sy) / det
          if (Math.hypot(u, v) < LR * 0.9 && Math.hypot(u, v) > 0.06) { ls += d; ln++ }
        }
        const c = document.createElement("canvas"); c.width = W; c.height = H; c.getContext("2d").putImageData(hm, 0, 0)
        return { mean: sum / n, n, over24: big / n, label: ln ? ls / ln : null, heat: c.toDataURL("image/png") }
      }, "data:image/png;base64," + shot, man, s, dpr)
      fs.writeFileSync(path.join(S, `heat-${s.id}-${dpr}x.png`), Buffer.from(r.heat.split(",")[1], "base64"))
      if (dpr === 2) fs.writeFileSync(path.join(S, `comp-${s.id}.png`), Buffer.from(shot, "base64"))
      console.log(`${s.id} ${dpr}x k=${k}: mean |Δ| ${r.mean.toFixed(2)} over ${r.n} px, >24: ${(r.over24 * 100).toFixed(2)}%` + (r.label != null ? `, label ${r.label.toFixed(2)}` : ""))
      await p.close()
    }
  } finally { await b.close(); srv.kill() }
})()
