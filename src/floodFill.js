function matches(data, index, target, tolerance) {
  return Math.abs(data[index] - target[0]) <= tolerance
    && Math.abs(data[index + 1] - target[1]) <= tolerance
    && Math.abs(data[index + 2] - target[2]) <= tolerance
    && Math.abs(data[index + 3] - target[3]) <= tolerance;
}

function sameColor(a, b) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

export function floodFill(imageData, startX, startY, fillRgba, tolerance = 0) {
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

  const visited = new Uint8Array(width * height);
  const canFill = (px, py) => {
    const pixelIdx = py * width + px;
    return !visited[pixelIdx] && matches(data, pixelIdx * 4, target, tol);
  };

  const stack = [[x0, y0]];
  while (stack.length) {
    const [seedX, seedY] = stack.pop();
    if (!canFill(seedX, seedY)) continue;

    let left = seedX;
    while (left >= 0 && canFill(left, seedY)) {
      left -= 1;
    }
    left += 1;

    let right = seedX;
    while (right < width && canFill(right, seedY)) {
      right += 1;
    }
    right -= 1;

    for (let x = left; x <= right; x += 1) {
      visited[seedY * width + x] = 1;
      const fillIndex = (seedY * width + x) * 4;
      data[fillIndex] = fill[0];
      data[fillIndex + 1] = fill[1];
      data[fillIndex + 2] = fill[2];
      data[fillIndex + 3] = fill[3];
    }

    let inUpSpan = false;
    let inDownSpan = false;
    for (let x = left; x <= right; x += 1) {
      if (seedY > 0) {
        if (canFill(x, seedY - 1)) {
          if (!inUpSpan) {
            stack.push([x, seedY - 1]);
            inUpSpan = true;
          }
        } else {
          inUpSpan = false;
        }
      }
      if (seedY < height - 1) {
        if (canFill(x, seedY + 1)) {
          if (!inDownSpan) {
            stack.push([x, seedY + 1]);
            inDownSpan = true;
          }
        } else {
          inDownSpan = false;
        }
      }
    }
  }

  return next;
}
