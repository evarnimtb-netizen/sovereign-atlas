import { describe, expect, it } from 'vitest';
import { classifyHardware, type HardwareFacts } from '../map/graphicsQuality.ts';

function makeFacts(overrides: Partial<HardwareFacts> = {}): HardwareFacts {
  return {
    webgl2: true,
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)',
    maxTextureSize: 16384,
    maxRenderbufferSize: 16384,
    maxTextureImageUnits: 16,
    maxVertexUniformVectors: 1024,
    cores: 8,
    memoryGb: 8,
    ...overrides,
  };
}

describe('classifyHardware', () => {
  it('recommends high for Apple M3 and generic Safari Apple GPU', () => {
    const m3 = classifyHardware(makeFacts());
    expect(m3.recommended).toBe('high');
    expect(m3.isWeak).toBe(false);
    expect(m3.reason).toBeNull();

    const safariApple = classifyHardware(
      makeFacts({ renderer: 'Apple GPU', memoryGb: null, cores: 8 }),
    );
    expect(safariApple.recommended).toBe('high');
    expect(safariApple.isWeak).toBe(false);
  });

  it('recommends high for discrete gaming GPUs', () => {
    const rtx = classifyHardware(
      makeFacts({ renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)' }),
    );
    expect(rtx.recommended).toBe('high');
    expect(rtx.isWeak).toBe(false);

    const rx = classifyHardware(
      makeFacts({ renderer: 'AMD Radeon RX 7800 XT' }),
    );
    expect(rx.recommended).toBe('high');
    expect(rx.isWeak).toBe(false);
  });

  it('recommends balanced (without weak warning) for modest laptop/iGPU hardware', () => {
    const uhd = classifyHardware(
      makeFacts({ renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)' }),
    );
    expect(uhd.recommended).toBe('balanced');
    expect(uhd.isWeak).toBe(false);

    const ram4 = classifyHardware(makeFacts({ memoryGb: 4, cores: 8 }));
    expect(ram4.recommended).toBe('balanced');
    expect(ram4.isWeak).toBe(false);
  });

  it('flags missing WebGL2 and software renderers as weak / low-tier', () => {
    const noGl = classifyHardware(makeFacts({ webgl2: false, renderer: null }));
    expect(noGl.recommended).toBe('low');
    expect(noGl.isWeak).toBe(true);

    const swift = classifyHardware(
      makeFacts({ renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))' }),
    );
    expect(swift.recommended).toBe('low');
    expect(swift.isWeak).toBe(true);
  });

  it('flags low texture/shader limits, old integrated GPUs, and constrained RAM/CPU as weak / low-tier', () => {
    expect(classifyHardware(makeFacts({ maxTextureSize: 2048 })).isWeak).toBe(true);
    expect(classifyHardware(makeFacts({ maxVertexUniformVectors: 128 })).isWeak).toBe(true);
    expect(
      classifyHardware(makeFacts({ renderer: 'Intel(R) HD Graphics 4000' })).isWeak,
    ).toBe(true);
    expect(
      classifyHardware(makeFacts({ renderer: 'NVIDIA GeForce GT 710' })).isWeak,
    ).toBe(true);
    expect(
      classifyHardware(makeFacts({ renderer: 'ARM Mali-G52' })).isWeak,
    ).toBe(true);
    expect(classifyHardware(makeFacts({ memoryGb: 2 })).isWeak).toBe(true);
    expect(classifyHardware(makeFacts({ cores: 2 })).isWeak).toBe(true);
    expect(classifyHardware(makeFacts({ memoryGb: 4, cores: 4 })).isWeak).toBe(true);
  });
});
