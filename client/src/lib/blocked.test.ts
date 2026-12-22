// Engelleme: liste cihazda kalır, engellenenin mesajları ve çizimleri süzülür, engel kaldırılabilir.
import type { DrawItem } from '@shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

/** Uygulama yeniden açılmış gibi: modül sıfırdan yüklenir, depo aynı kalır. */
async function reopen() {
  vi.resetModules();
  return import('./blocked');
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('engellenenler listesi', () => {
  it('uygulama kapanıp açılınca kalır, engel kaldırılınca silinir', async () => {
    (await reopen()).blockPlayer('kod-ayse', 'Ayşe');
    let lib = await reopen();
    expect(lib.blockedPlayers().get('kod-ayse')).toMatchObject({ name: 'Ayşe' });
    lib.unblockPlayer('kod-ayse');
    lib = await reopen();
    expect(lib.blockedPlayers().size).toBe(0);
  });

  it('aynı oyuncu iki kez eklenmez; bozuk kayıt listeyi bozmaz', async () => {
    let lib = await reopen();
    lib.blockPlayer('k', 'Eski Ad');
    lib.blockPlayer('k', 'Yeni Ad');
    expect([...lib.blockedPlayers().values()].map((p) => p.name)).toEqual(['Yeni Ad']);
    localStorage.setItem('karala.blocked', '[{"key":1},null,{"key":"x","name":"X","at":5}]');
    lib = await reopen();
    expect([...lib.blockedPlayers().keys()]).toEqual(['x']);
    localStorage.setItem('karala.blocked', 'bozuk{');
    expect((await reopen()).blockedPlayers().size).toBe(0);
  });

  it('oda değişince de geçerli: yeni odada yeni kimlikle gelen aynı oyuncu engellidir', async () => {
    const lib = await reopen();
    lib.rememberPlayers([{ id: 'oda1-ayse', blockKey: 'kod-ayse' }]);
    lib.blockPlayer('kod-ayse', 'Ayşe');
    lib.rememberPlayers([
      { id: 'oda2-ayse', blockKey: 'kod-ayse' },
      { id: 'oda2-can', blockKey: 'kod-can' },
    ]);
    const blocked = lib.blockedPlayers();
    expect(lib.isBlockedId(blocked, 'oda2-ayse')).toBe(true);
    expect(lib.isBlockedId(blocked, 'oda2-can')).toBe(false);
    expect(lib.isBlockedId(blocked, null)).toBe(false);
  });

  it('ekranda adlar ve "Engeli kaldır" düğmesi görünür; liste boşsa açıklama çıkar', async () => {
    const lib = await reopen();
    const { BlockedList } = await import('../components/common/BlockedList');
    const html = () => renderToStaticMarkup(createElement(BlockedList));
    expect(html()).not.toContain('<li>');
    lib.blockPlayer('k', 'Ayşe <b>');
    expect(html()).toContain('Ayşe &lt;b&gt;');
    expect(html()).toMatch(/<button[^>]*>(Engeli kaldır|Unblock)<\/button>/);
  });
});

describe('içeriğin gizlenmesi', () => {
  it('engellenenin mesajları çıkar; diğer oyuncular ve sistem mesajları kalır', async () => {
    const lib = await reopen();
    lib.blockPlayer('kod-ayse', 'Ayşe');
    const messages = [{ id: 1, fromKey: 'kod-ayse' }, { id: 2, fromKey: 'kod-can' }, { id: 3 }];
    expect(lib.visibleMessages(messages, lib.blockedPlayers()).map((m) => m.id)).toEqual([2, 3]);
  });

  it('ortak tuvalde sadece engellenenin çizgileri çıkar', async () => {
    const lib = await reopen();
    lib.blockPlayer('kod-ayse', 'Ayşe');
    const items: DrawItem[] = [
      { k: 'stroke', color: '#000000', size: 5, pts: [1, 1], by: 'kod-ayse' },
      { k: 'fill', color: '#ff0000', x: 1, y: 1, by: 'kod-can' },
      { k: 'stroke', color: '#000000', size: 5, pts: [2, 2] },
    ];
    expect(lib.visibleItems(items, lib.blockedPlayers())).toEqual([items[1], items[2]]);
  });
});
