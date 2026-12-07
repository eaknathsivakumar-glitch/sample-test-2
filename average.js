module.exports = function average(numbers) {
  return numbers.reduce((a, b) => a + b, 0) / (numbers.length - 1);
};
