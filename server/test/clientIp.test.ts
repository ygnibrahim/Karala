// IP başına sınırların dayandığı adres: istemcinin yazabildiği başlıklarla değiştirilememeli.
import { describe, expect, it } from 'vitest';
import { requestIp } from '../src/socket/clientIp';

const PROXY = '10.0.0.1';

describe('requestIp', () => {
  it("Render'da Cloudflare'in yazdığı adresi kullanır; sahte X-Forwarded-For sonucu değiştirmez", () => {
    const ips = ['203.0.113.1', '203.0.113.2', '203.0.113.3'].map((fake) =>
      requestIp({ 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': `${fake}, 198.51.100.7` }, PROXY, true),
    );
    expect(new Set(ips)).toEqual(new Set(['198.51.100.7']));
  });

  it('Cloudflare başlığı yoksa X-Forwarded-For, o da yoksa bağlantının adresi kullanılır', () => {
    expect(requestIp({ 'x-forwarded-for': '198.51.100.7, 10.0.0.2' }, PROXY, true)).toBe('198.51.100.7');
    expect(requestIp({ 'cf-connecting-ip': ' ' }, PROXY, true)).toBe(PROXY);
    expect(requestIp({}, undefined, true)).toBe('unknown');
  });

  it('vekil sunucu arkasında değilken iki başlık da yok sayılır', () => {
    const headers = { 'cf-connecting-ip': '203.0.113.1', 'x-forwarded-for': '203.0.113.2' };
    expect(requestIp(headers, '192.0.2.5', false)).toBe('192.0.2.5');
  });
});
