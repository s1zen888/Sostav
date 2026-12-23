// Looks for flicker and visible model swaps: a frame that differs from its neighbour far more than the frames around it.
// Usage: node scripts/check_video.mjs <video.mp4>
import { execFileSync } from 'node:child_process'

const log = execFileSync('ffmpeg', ['-v', 'error', '-i', process.argv[2], '-vf', 'scale=320:-1,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'], { maxBuffer: 1e8 }).toString()
const v = [...log.matchAll(/YAVG=([\d.eE+-]+)/g)].map((m) => Number(m[1]))
if (v.length < 100) throw new Error(`only ${v.length} frames read`)
let bad = 0
for (let k = 3; k < v.length - 3; k++) {
  const around = [...v.slice(k - 3, k), ...v.slice(k + 1, k + 4)].sort((a, b) => a - b)
  const middle = (around[2] + around[3]) / 2
  if (v[k] > 1.6 * middle + 0.25) {
    bad++
    console.log(`jump at ${(k / 60).toFixed(2)} s: ${v[k].toFixed(2)} against ${middle.toFixed(2)}`)
  }
}
console.log(`${v.length + 1} frames, ${bad} jumps`)
process.exit(bad ? 1 : 0)
