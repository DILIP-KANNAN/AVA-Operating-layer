// Minimal RN mock for Jest — NLP tests don't need native modules
module.exports = {
  NativeModules: {},
  NativeEventEmitter: class { addListener() { return { remove: () => {} }; } },
  Platform: { OS: 'android' },
};
