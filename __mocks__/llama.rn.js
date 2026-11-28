module.exports = {
  initLlama: jest.fn().mockResolvedValue({
    completion: jest.fn().mockResolvedValue({ text: '{"tool": "wifi", "args": {"enabled": true}}' }),
    release: jest.fn().mockResolvedValue(undefined),
  }),
  LlamaContext: class {},
};
