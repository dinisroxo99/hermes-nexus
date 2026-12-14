const extension = /\.(?:tsx?|jsx?|cs|py|go|rs|java)$/i;
const convention = /(?:^|\/)(?:__tests__|tests?|specs?)(?:\/|$)|\.(?:test|spec)\.|Tests?\.cs$|(?:^|\/)test_|_test\.go$/i;

export function isTestPath(file) {
  return extension.test(file) && convention.test(file);
}
