import * as T from 'three'
import { sequence } from './field'

// Approximate metropolitan centres, in degrees east and north. These are
// hand-placed anchors for imagined future settlements. Their density and
// individual streets are procedural, not a satellite radiance measurement.
const cities: [number, number][] = [
  // Europe, Mediterranean and the Middle East
  [-6.3,53.3],[-4.3,55.9],[-3.2,56],[-2.2,53.5],[-1.9,52.5],[-.1,51.5],[-2.6,51.5],
  [2.4,48.9],[3.1,50.6],[-.6,44.8],[1.4,43.6],[4.8,45.8],[5.4,43.3],[7.3,43.7],
  [4.4,50.8],[4.9,52.4],[5.3,52],[6.9,51.1],[8.7,50.1],[9.2,48.8],[10,53.6],[13.4,52.5],
  [11.6,48.1],[8.5,47.4],[12.6,55.7],[10.8,59.9],[18.1,59.3],[24.9,60.2],[30.3,59.9],
  [21,52.2],[19.9,50.1],[14.4,50.1],[16.4,48.2],[19,47.5],[16,45.8],[20.5,44.8],
  [-9.1,38.7],[-8.6,41.2],[-3.7,40.4],[-6,37.4],[-.4,39.5],[2.1,41.4],[-2.9,43.3],
  [7.7,45],[9.2,45.5],[11,45.4],[12.3,45.4],[8.9,44.4],[11.3,44.5],[11.3,43.8],[12.5,41.9],
  [14.3,40.9],[16.9,41.1],[13.4,38.1],[15.1,37.5],[9.1,39.2],[15.5,46.6],[18,43.9],
  [23.7,38],[23,40.6],[23.3,42.7],[26.1,44.4],[29,41],[27.1,38.4],[32.9,39.9],[30.5,50.5],
  [37.6,55.8],[27.6,53.9],[30.7,46.5],[44,56.3],[49.1,55.8],[60.6,56.8],[82.9,55],
  [34.8,32.1],[35.5,33.9],[36.3,33.5],[35.9,31.9],[44.4,33.3],[51.4,35.7],[46.7,24.7],
  [39.2,21.5],[47.9,29.4],[51.5,25.3],[55.3,25.2],[54.4,24.5],[58.5,23.6],
  // Africa, including the Nile and coastal corridors
  [-7.6,33.6],[-5.8,35.8],[-8,31.6],[-.6,35.7],[3.1,36.8],[10.2,36.8],[10.8,34.7],[13.2,32.9],
  [20.1,32.1],[29.9,31.2],[31,30.8],[31.2,30.1],[31.5,31.1],[32.3,31.3],[32.5,29.9],
  [30.8,28.1],[31.2,27.2],[32.6,25.7],[32.9,24.1],[32.6,15.6],[38.8,9],[36.8,-1.3],
  [39.3,-6.8],[32.6,.3],[28, -26.2],[31,-29.9],[18.4,-33.9],[15.3,-4.3],[13.2,-8.8],
  [3.4,6.5],[7.5,9.1],[8.5,12],[-.2,5.6],[-4,5.3],[-17.4,14.7],
  // Asia and Oceania
  [67,24.9],[74.3,31.5],[73,33.7],[77.2,28.6],[75.8,26.9],[72.6,23],[72.9,19.1],[73.9,18.5],
  [77.6,13],[78.5,17.4],[80.3,13.1],[76.3,10],[80,26.4],[83,25.3],[85.1,25.6],[88.4,22.6],
  [90.4,23.8],[91.8,22.4],[85.3,27.7],[79.9,6.9],[96.2,16.8],[100.5,13.8],[105.8,21],
  [106.7,10.8],[104.9,11.6],[101.7,3.1],[103.8,1.3],[106.8,-6.2],[112.8,-7.3],[121,14.6],
  [120.3,22.6],[121.6,25],[114.2,22.3],[114.1,22.5],[113.3,23.1],[121.5,31.2],[120.2,30.3],
  [118.8,32.1],[120.6,31.3],[114.3,30.6],[104.1,30.7],[106.6,29.6],[108.9,34.3],[113.6,34.8],
  [116.4,39.9],[117.2,39.1],[120.4,36.1],[123.4,41.8],[127,37.6],[129.1,35.2],[130.4,33.6],
  [132.5,34.4],[135.5,34.7],[136.9,35.2],[139.7,35.7],[141.4,43.1],[151.2,-33.9],[153,-27.5],
  [144.9,-37.8],[115.9,-32],[138.6,-34.9],[174.8,-36.9],
  // Americas
  [-123.1,49.3],[-122.3,47.6],[-122.4,37.8],[-118.2,34.1],[-117.2,32.7],[-112.1,33.4],
  [-115.1,36.2],[-105,39.7],[-96.8,32.8],[-95.4,29.8],[-93.3,45],[-90.2,38.6],[-87.6,41.9],
  [-83,42.3],[-81.7,41.5],[-79.4,43.7],[-73.6,45.5],[-71.1,42.4],[-74,40.7],[-75.2,40],
  [-77,38.9],[-80.8,35.2],[-84.4,33.8],[-81.4,28.5],[-80.2,25.8],[-90,30],[-82.4,23.1],
  [-99.1,19.4],[-103.3,20.7],[-100.3,25.7],[-90.5,14.6],[-79.5,9],[-66.9,10.5],[-74.1,4.7],
  [-77,-12],[-70.7,-33.5],[-58.4,-34.6],[-56.2,-34.9],[-46.6,-23.6],[-43.2,-22.9],
  [-43.9,-19.9],[-47.9,-15.8],[-38.5,-13],[-35,-8],
]

const width = 4096
const height = width / 2
let cached: Uint8Array<ArrayBuffer> | undefined
function chart() {
  const random = sequence(448917)
  const data = new Uint8Array(width * height)
  // RedFormat DataTexture has its first row at v=0 (the south pole).
  for (const [longitude, latitude] of cities) {
    const cx = (longitude + 180) * width / 360
    const cy = (latitude + 90) * height / 180
    const stretch = 1 / Math.cos(latitude * Math.PI / 180)
    const size = .58 + random() * .61
    const emit = (x: number, y: number, brightness: number) => {
      const row = Math.floor(cy + y)
      if (row < 0 || row >= height) return
      const i = row * width + (Math.floor(cx + x * stretch) & (width - 1))
      data[i] = Math.min(255, data[i] + brightness)
    }
    // A diffuse inner district with interrupted, curving ribbons leading to
    // outlying satellite towns. The Earth albedo mask clips them at coasts.
    for (let i = 0; i < 710; i++) {
      const a = random() * Math.PI * 2
      const r = size * 23 * random() ** 1.51
      emit(Math.cos(a) * r, Math.sin(a) * r, 5 + 45 * random())
    }
    for (let i = 0; i < 12; i++) {
      let x = 0, y = 0, angle = random() * Math.PI * 2
      const reach = size * (8 + 19 * random())
      for (let j = 0; j < reach; j++) {
        x += Math.cos(angle)
        y += Math.sin(angle)
        angle += .76 * (random() - .5)
        if (random() > .32) emit(x, y, 36 + random() * 93)
        if (random() > .67) emit(x + 5 * (random() - .5), y + 5 * (random() - .5), 88)
      }
    }
  }
  return data
}

/** Keep the raster for later deployments. Scene-owned GPU resources remain disposable. */
export function cityLights() {
  const texture = new T.DataTexture(cached ??= chart(), width, height, T.RedFormat)
  texture.wrapS = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}
