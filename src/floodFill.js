function matches(data, index, target, tolerance) {
  return Math.abs(data[index] - target[0]) <= tolerance
    && Math.abs(data[index + 1] - target[1]) <= tolerance
    && Math.abs(data[index + 2] - target[2]) <= tolerance
    && Math.abs(data[index + 3] - target[3]) <= tolerance;
}

function sameColor(a, b) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

// `allows` keeps the fill from crossing pixels it says no to, like the edge of a
// selection.
export function floodFill(imageData, startX, startY, fillRgba, tolerance = 0, allows = () => true) {
  const { width, height } = imageData;
  const x0 = Math.floor(startX);
  const y0 = Math.floor(startY);
  if (x0 < 0 || y0 < 0 || x0 >= width || y0 >= height) return imageData;

  const next = new ImageData(new Uint8ClampedArray(imageData.data), width, height);
  const { data } = next;
  const startIndex = (y0 * width + x0) * 4;
  const target = [data[startIndex], data[startIndex + 1], data[startIndex + 2], data[startIndex + 3]];
  const fill = [
    Math.max(0, Math.min(255, fillRgba[0])),
    Math.max(0, Math.min(255, fillRgba[1])),
    Math.max(0, Math.min(255, fillRgba[2])),
    Math.max(0, Math.min(255, fillRgba[3] ?? 255)),
  ];
  const tol = Math.max(0, Math.min(255, tolerance));
  if (sameColor(target, fill)) return next;

  // The original pixels decide what matches, and each pixel is filled once. A
  // fill color inside the tolerance would otherwise keep matching itself forever.
  const source = imageData.data;
  const filled = new Uint8Array(width * height);
  const open = (x, y) => {
    const pixel = y * width + x;
    return !filled[pixel] && matches(source, pixel * 4, target, tol) && allows(x, y);
  };

  const stack = [[x0, y0]];
  while (stack.length) {
    const [seedX, seedY] = stack.pop();
    if (!open(seedX, seedY)) continue;
    let left = seedX;
    while (left > 0 && open(left - 1, seedY)) left -= 1;
    let right = seedX;
    while (right < width - 1 && open(right + 1, seedY)) right += 1;

    for (let x = left; x <= right; x += 1) {
      const pixel = seedY * width + x;
      filled[pixel] = 1;
      data[pixel * 4] = fill[0];
      data[pixel * 4 + 1] = fill[1];
      data[pixel * 4 + 2] = fill[2];
      data[pixel * 4 + 3] = fill[3];
      if (seedY > 0 && open(x, seedY - 1)) stack.push([x, seedY - 1]);
      if (seedY < height - 1 && open(x, seedY + 1)) stack.push([x, seedY + 1]);
    }
  }

  return next;
}
