// Gaussian blur of one plane of numbers, used for pictures and for selection
// edges. `sigma` is the strength in pixels. Edges repeat their last value, so a
// flat picture stays flat all the way to its border.
const KERNEL_LIMIT = 3;

function clampIndex(index, last) {
  return index < 0 ? 0 : index > last ? last : index;
}

function makeKernel(sigma) {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel = Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((sum, value) => sum + value, 0);
  return { radius, weights: kernel.map(value => value / total) };
}

function weighLine(source, target, start, step, length, { radius, weights }) {
  for (let i = 0; i < length; i += 1) {
    let sum = 0;
    for (let k = -radius; k <= radius; k += 1) {
      sum += source[start + clampIndex(i + k, length - 1) * step] * weights[k + radius];
    }
    target[start + i * step] = sum;
  }
}

// Three running averages in a row come out as a Gaussian, at the same cost for
// any strength.
function boxRadii(sigma) {
  const ideal = Math.sqrt(4 * sigma * sigma + 1);
  let low = Math.floor(ideal);
  if (low % 2 === 0) low -= 1;
  const lowCount = Math.round((12 * sigma * sigma - 3 * low * low - 12 * low - 9) / (-4 * low - 4));
  return [0, 1, 2].map(i => ((i < lowCount ? low : low + 2) - 1) / 2);
}

function averageLine(source, target, start, step, length, radius) {
  const last = length - 1;
  const size = radius * 2 + 1;
  let sum = 0;
  for (let k = -radius; k <= radius; k += 1) sum += source[start + clampIndex(k, last) * step];
  for (let i = 0; i < length; i += 1) {
    target[start + i * step] = sum / size;
    sum += source[start + clampIndex(i + radius + 1, last) * step] - source[start + clampIndex(i - radius, last) * step];
  }
}

export function gaussianBlurPlane(plane, width, height, sigma) {
  let source = Float32Array.from(plane);
  if (!(sigma > 0)) return source;
  let target = new Float32Array(source.length);
  const run = (filterLine) => {
    for (let y = 0; y < height; y += 1) filterLine(source, target, y * width, 1, width);
    [source, target] = [target, source];
    for (let x = 0; x < width; x += 1) filterLine(source, target, x, width, height);
    [source, target] = [target, source];
  };
  if (sigma < KERNEL_LIMIT) {
    const kernel = makeKernel(sigma);
    run((from, to, start, step, length) => weighLine(from, to, start, step, length, kernel));
  } else {
    for (const radius of boxRadii(sigma)) {
      run((from, to, start, step, length) => averageLine(from, to, start, step, length, radius));
    }
  }
  return source;
}
