import { describe, it, expect } from 'vitest';
import {
  POW_VERSION,
  DEFAULT_POW_DIFFICULTY,
  sha256Hex,
  sha256Bytes,
  countLeadingZeroBits,
  buildPowInput,
  solvePow,
  verifyPow,
  powTimeBucket,
} from '../../shared/pow';

/** 标准 SHA-256 向量（NIST / 常用回归值），确保手写实现与规范一致 */
describe('SHA-256 标准向量', () => {
  it('空串摘要正确', () => {
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('"abc" 摘要正确', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('跨 64 字节块边界的多块输入摘要正确', () => {
    // 55/56/64 字节是补位与多块处理的关键边界
    expect(sha256Hex('a'.repeat(55))).toBe(
      '9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318',
    );
    expect(sha256Hex('a'.repeat(56))).toBe(
      'b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a',
    );
    expect(sha256Hex('a'.repeat(64))).toBe(
      'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb',
    );
  });

  it('sha256Bytes 与 sha256Hex 结果一致', () => {
    const bytes = sha256Bytes(new TextEncoder().encode('hello world'));
    let hex = '';
    for (const b of bytes) hex += b.toString(16).padStart(2, '0');
    expect(hex).toBe(sha256Hex('hello world'));
  });
});

describe('前导零位数统计', () => {
  it('按比特正确计数', () => {
    expect(countLeadingZeroBits(new Uint8Array([0x00]))).toBe(8);
    expect(countLeadingZeroBits(new Uint8Array([0x01]))).toBe(7);
    expect(countLeadingZeroBits(new Uint8Array([0x80]))).toBe(0);
    expect(countLeadingZeroBits(new Uint8Array([0x00, 0x00, 0x40]))).toBe(17);
    expect(countLeadingZeroBits(new Uint8Array([0x00, 0x01]))).toBe(15);
  });
});

describe('工作量证明 solve / verify 往返', () => {
  it('默认难度下求解出的 nonce 可通过校验', () => {
    const input = buildPowInput('python-3.14.6', 'a'.repeat(32), powTimeBucket());
    const nonce = solvePow(input, DEFAULT_POW_DIFFICULTY);
    expect(nonce).toBeGreaterThanOrEqual(0);
    expect(verifyPow(input, nonce, DEFAULT_POW_DIFFICULTY)).toBe(true);
  });

  it('低难度可稳定求解并可验证', () => {
    const input = buildPowInput('vscode', 'device-1', powTimeBucket());
    const nonce = solvePow(input, 8);
    expect(nonce).toBeGreaterThanOrEqual(0);
    expect(verifyPow(input, nonce, 8)).toBe(true);
  });

  it('不同输入（换设备 / 换软件）的解不可复用', () => {
    const bucket = powTimeBucket();
    const inputA = buildPowInput('python-3.14.6', 'a'.repeat(32), bucket);
    const inputB = buildPowInput('python-3.14.6', 'b'.repeat(32), bucket);
    const nonce = solvePow(inputA, 8);
    expect(verifyPow(inputA, nonce, 8)).toBe(true);
    expect(verifyPow(inputB, nonce, 8)).toBe(false);
  });

  it('未达标的 nonce 校验失败，非法 nonce 直接拒绝', () => {
    const input = buildPowInput('python-3.14.6', 'a'.repeat(32), powTimeBucket());
    // 难度 0 表示关闭，任何 nonce 都通过
    expect(verifyPow(input, 0, 0)).toBe(true);
    // 超高难度下 nonce=0 几乎必然不达标
    expect(verifyPow(input, 0, 255)).toBe(false);
    expect(verifyPow(input, -1, 8)).toBe(false);
    expect(verifyPow(input, 1.5, 8)).toBe(false);
  });

  it('POW_VERSION 与时间桶参与输入构造', () => {
    expect(buildPowInput('x', 'y', 123)).toBe(`${POW_VERSION}:x:y:123`);
  });

  it('跨时间桶的解不可复用（防长期重放）', () => {
    const bucket = powTimeBucket();
    const current = buildPowInput('python-3.14.6', 'a'.repeat(32), bucket);
    const previous = buildPowInput('python-3.14.6', 'a'.repeat(32), bucket - 2);
    const nonce = solvePow(current, 8);
    expect(verifyPow(current, nonce, 8)).toBe(true);
    expect(verifyPow(previous, nonce, 8)).toBe(false);
  });
});