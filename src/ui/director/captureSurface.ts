/** Fit within the encoder's landscape or portrait bounds, preserving the
 * full field of view. Chroma-subsampled codecs need even dimensions. */
export function captureSize(width: number, height: number, fallback = false) {
  const landscape = width >= height;
  const long = fallback ? 1920 : 3840, short = fallback ? 1080 : 2160;
  const maxW = landscape ? long : short, maxH = landscape ? short : long;
  const scale = Math.min(1, maxW / width, maxH / height);
  const even = (n: number) => Math.max(2, Math.min(2 * Math.floor(n / 2), 2 * Math.round(n * scale / 2)));
  // A maximised monitor often differs from 16:9 by one CSS pixel. Keep
  // standard export dimensions and fit the picture inside in that case.
  if (scale < 1 && Math.abs(width * maxH / (height * maxW) - 1) < .0015) {
    return { width: maxW, height: maxH };
  }
  return { width: even(width), height: even(height) };
}

export interface CaptureSurface {
  canvas: HTMLCanvasElement;
  present?: () => void;
  release?: () => void;
}

/** WebGL may discard its back buffer as soon as the frame is presented.
 * Blit synchronously after the final matte, never in a timer or second RAF.
 * Even canvases within the profile go directly to MediaRecorder. */
export function captureSurface(source: HTMLCanvasElement, fps: number, fallback: boolean): CaptureSurface {
  const { width, height } = captureSize(source.width, source.height, fallback);
  if (width === source.width && height === source.height) return { canvas: source };

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw Error('Cannot create the film canvas');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const interval = 1000 / fps;
  let next = 0, lastWidth = 0, lastHeight = 0;
  let x = 0, y = 0, w = width, h = height;
  return {
    canvas,
    present() {
      const now = performance.now();
      if (now < next - .25 || !source.width || !source.height) return;
      next = Math.max(next + interval, now + interval * .5);
      if (source.width !== lastWidth || source.height !== lastHeight) {
        lastWidth = source.width;
        lastHeight = source.height;
        const scale = Math.min(width / lastWidth, height / lastHeight);
        w = Math.round(lastWidth * scale);
        h = Math.round(lastHeight * scale);
        x = Math.floor((width - w) / 2);
        y = Math.floor((height - h) / 2);
        // Retain the original capture format through fullscreen/resize.
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(source, x, y, w, h);
    },
    release() { canvas.width = canvas.height = 0; },
  };
}
