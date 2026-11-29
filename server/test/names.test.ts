// Aynı odada iki oyuncu aynı adı taşımasın: "Deniz bildi!" mesajı kimin olduğu belli olmadan okunmasın.
import type { RoomState } from '@shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { uniqueName } from '../src/game/names';
import { connectClient, create, eventsOf, join, payload, settle, startServer, type TestServer } from './helpers';

describe('uniqueName', () => {
  it('ad boştaysa olduğu gibi bırakır', () => {
    expect(uniqueName('Deniz', ['Ali', 'Ayşe'], 16)).toBe('Deniz');
  });

  it('aynı ad varsa sonuna sıradaki numarayı ekler', () => {
    expect(uniqueName('Deniz', ['Deniz'], 16)).toBe('Deniz 2');
    expect(uniqueName('Deniz', ['Deniz', 'Deniz 2'], 16)).toBe('Deniz 3');
  });

  it('büyük/küçük harf ve Türkçe karakter farkını aynı ad sayar', () => {
    expect(uniqueName('deniz', ['DENİZ'], 16)).toBe('deniz 2');
    expect(uniqueName('Çağrı', ['cagri'], 16)).toBe('Çağrı 2');
  });

  it('numara eklenince uzunluk sınırını aşmaz', () => {
    const long = 'Abcdefghijklmnop';
    const result = uniqueName(long, [long], 16);
    expect(result).toBe('Abcdefghijklmn 2');
    expect(result.length).toBeLessThanOrEqual(16);
  });
});

describe('odaya aynı adla katılma', () => {
  let ts: TestServer;
  beforeEach(async () => {
    ts = await startServer();
  });
  afterEach(async () => {
    await ts.stop();
  });

  it('ikinci "Deniz" odada "Deniz 2" olarak görünür; geri dönen oyuncu adını korur', async () => {
    const host = await connectClient(ts);
    const created = await create(host, payload('Deniz'));
    if (!created.ok) throw new Error(created.error);

    const guest = await connectClient(ts);
    const guestPayload = payload('Deniz', { code: created.code });
    const joined = await join(guest, guestPayload);
    if (!joined.ok) throw new Error(joined.error);
    await settle();

    const names = () => (eventsOf(host, 'room:state').at(-1) as RoomState).players.map((p) => p.name);
    expect(names()).toEqual(['Deniz', 'Deniz 2']);

    // Aynı oturumla yeniden bağlanan oyuncu yeni bir numara almaz.
    guest.disconnect();
    const back = await connectClient(ts);
    await join(back, { ...guestPayload });
    await settle();
    expect(names()).toEqual(['Deniz', 'Deniz 2']);
  });
});
