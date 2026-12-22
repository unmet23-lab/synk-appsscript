'use strict';

// At the 5 ms/file boundary, sample both sides equally. Never take the
// better run: pool all measurements and trim 20% per tail just once.
function measureBatches(measure) {
  const batches = Array.from({ length: 5 }, () => measure(96));
  const mean = () => {
    const trim = batches.length / 5;
    const middle = [...batches].sort((a, b) => a - b).slice(trim, -trim);
    return middle.reduce((sum, x) => sum + x, 0) / middle.length;
  };
  const first = mean();
  if (first >= 4.5 && first <= 5.5) {
    for (let i = 0; i < 5; i++) batches.push(measure(96));
  }
  return { batches, first, avg: mean() };
}

module.exports = { measureBatches };
