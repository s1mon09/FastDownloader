// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decryptBytes, decryptText, encryptBytes, encryptText, hashBytes, hashText } from './crypto';

describe('AES-256-GCM 加解密', () => {
  it('文本往返一致，且同一明文两次加密结果不同（随机盐与 IV）', async () => {
    const plain = '敏感文本：hello world 123';
    const first = await encryptText(plain, 'correct horse battery staple');
    const second = await encryptText(plain, 'correct horse battery staple');
    expect(first).not.toBe(second);
    expect(await decryptText(first, 'correct horse battery staple')).toBe(plain);
    expect(await decryptText(second, 'correct horse battery staple')).toBe(plain);
  });

  it('密码错误或密文被篡改时解密失败', async () => {
    const payload = await encryptText('secret', 'password-1');
    await expect(decryptText(payload, 'password-2')).rejects.toThrow('解密失败');
    const altered = payload.slice(0, -4) + 'AAAA';
    await expect(decryptText(altered, 'password-1')).rejects.toThrow();
  });

  it('二进制数据往返一致', async () => {
    const data = new Uint8Array(2048);
    for (let i = 0; i < data.length; i++) data[i] = i & 0xff;
    const encrypted = await encryptBytes(data, 'file-password');
    expect(encrypted.length).toBeGreaterThan(data.length);
    const decrypted = await decryptBytes(encrypted, 'file-password');
    expect(Array.from(decrypted)).toEqual(Array.from(data));
  });
});

describe('哈希计算', () => {
  it('SHA-256 结果与标准测试向量一致', async () => {
    expect(await hashText('SHA-256', 'abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('支持二进制输入', async () => {
    expect(await hashBytes('SHA-1', new Uint8Array([0x61, 0x62, 0x63]))).toBe(
      'a9993e364706816aba3e25717850c26c9cd0d89d',
    );
  });
});
