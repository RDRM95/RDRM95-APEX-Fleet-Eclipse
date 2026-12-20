import * as T from 'three'

export function sequence(seed: number) {
  return () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 4294967296
  }
}

// The four channels are independently reusable periodic fields. Cache the
// octaves in a single mipmapped tile instead of running fBm at 4K per frame.
// Reuse the immutable CPU tile for subsequent battles. Each environment
// gets its own texture object so disposing one cannot invalidate another.
let tile: Uint8Array<ArrayBuffer> | undefined;
function fieldBytes() {
  const random = sequence(2098854)
  const size = 512
  const data = new Uint8Array(size * size * 4)
  const field = new Float32Array(size * size)
  const table = new Float32Array(size * size)
  const byte = (x: number) => Math.min(255, Math.max(0, x | 0))
  for (let channel = 0; channel < 3; ++channel) {
    field.fill(0)
    let amplitude = channel === 2 ? 0.55 : 0.76
    for (let cells = channel === 2 ? 16 : 4; cells <= size; cells *= 2) {
      for (let k = 0; k < cells * cells; ++k) table[k] = random() - 0.5
      const mask = cells - 1
      for (let y = 0; y < size; ++y) {
        const v = (y * cells) / size
        const row = Math.floor(v)
        const top = row * cells,
          bottom = ((row + 1) & mask) * cells
        const ty = v - row,
          b = ty * ty * (3 - 2 * ty)
        for (let x = 0; x < size; ++x) {
          const u = (x * cells) / size
          const left = Math.floor(u),
            right = (left + 1) & mask
          const tx = u - left,
            a = tx * tx * (3 - 2 * tx)
          const r = table[top + left] * (1 - a) + table[top + right] * a
          const s = table[bottom + left] * (1 - a) + table[bottom + right] * a
          field[y * size + x] += amplitude * (r * (1 - b) + s * b)
        }
      }
      amplitude *= channel === 2 ? 0.77 : 0.58
    }
    for (let k = 0; k < field.length; ++k) data[k * 4 + channel] = byte(128 + 236 * field[k])
  }
  for (let k = 3; k < data.length; k += 4) data[k] = random() * 256
  return data;
}

export function makeField() {
  const noise = new T.DataTexture(tile ??= fieldBytes(), 512, 512)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.generateMipmaps = true
  noise.minFilter = T.LinearMipmapLinearFilter
  noise.magFilter = T.LinearFilter
  noise.needsUpdate = true
  return noise
}
