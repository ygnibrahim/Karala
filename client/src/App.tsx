// Uygulamanın kökü: sunucu bağlantısını ve oyun durumunu yönetir, uygun ekranı gösterir.
import type { AckResult, ChatMessage, ImpostorRole, JoinPayload, RevealData, RoomState, TelephoneTask } from '@shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messageFx, stateFx } from './effects/gameFx';
import { getLang, useT } from './i18n';
import { blockedPlayers, rememberPlayers, visibleMessages } from './lib/blocked';
import { keepServerAwake, reconnectOnReturn, watchOffline } from './lib/connection';
import { useInviteLinks } from './lib/inviteLinks';
import { useNativeBack } from './lib/nativeBack';
import {
  getActiveRoom,
  getSessionId,
  loadProfile,
  loadRecentWords,
  type Profile,
  rememberWord,
  roomFromUrl,
  saveProfile,
  setActiveRoom,
  setUrlRoom,
} from './lib/session';
import { socket } from './lib/socket';
import Game from './screens/Game';
import GameEnd from './screens/GameEnd';
import Home, { type HomeError } from './screens/Home';
import Impostor from './screens/Impostor';
import Lobby from './screens/Lobby';
import Reveal from './screens/Reveal';
import TeamRace from './screens/TeamRace';
import Telephone from './screens/Telephone';
import type { GameData } from './types';

/** Oda kurma/katılma isteğine bu sürede yanıt gelmezse vazgeçilir. */
const ACK_TIMEOUT_MS = 10_000;

/** Sohbette tutulan en fazla mesaj. */
const MAX_MESSAGES = 150;

const sessionId = getSessionId();

export default function App() {
  const t = useT();
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [meId, setMeId] = useState('');
  const [stateAt, setStateAt] = useState(0);
  const [secret, setSecret] = useState<string | null>(null);
  const [choices, setChoices] = useState<string[]>([]);
  const [customWords, setCustomWords] = useState<string[]>([]);
  const [task, setTask] = useState<TelephoneTask | null>(null);
  const [reveal, setReveal] = useState<RevealData | null>(null);
  const [role, setRole] = useState<ImpostorRole | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  /** Bağlantı uzun süredir yok: ancak o zaman ekranda söylenir. */
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<HomeError | null>(null);
  const [busy, setBusy] = useState(false);
  /** Davet linkindeki oda kodu (?oda=KOD). */
  const [inviteCode, setInviteCode] = useState(roomFromUrl);
  const lastState = useRef<RoomState | null>(null);
  const meIdRef = useRef('');
  /** Kullanıcı odadan çıktı: sunucunun çıkıştan önce yolladığı (geç gelen) oda durumu ekranı geri açmasın. */
  const leftRef = useRef(false);
  /** Yanıtı beklenen katılma isteğinin oda kodu: aynı davet linki iki kez gelirse ikinci istek gönderilmez. */
  const joiningRef = useRef<string | null>(null);

  const handleAck = useCallback((res: AckResult) => {
    setBusy(false);
    if (res.ok) {
      meIdRef.current = res.playerId;
      setMeId(res.playerId);
      setActiveRoom(res.code);
      setUrlRoom(res.code);
      setError(null);
    } else {
      setError(res.error);
      setActiveRoom(null);
    }
  }, []);

  /** Odadan çıkınca (kendi isteğiyle ya da atılınca) yerel durumu temizler. */
  const resetRoom = useCallback(() => {
    setActiveRoom(null);
    setUrlRoom(null);
    setInviteCode(null);
    setRoom(null);
    lastState.current = null;
    setMessages([]);
    setSecret(null);
    setCustomWords([]);
  }, []);

  useEffect(() => {
    const onConnect = () => {
      // Sayfa yenilendi ya da bağlantı koptuysa odaya otomatik geri dön.
      const code = getActiveRoom();
      if (!code) return;
      leftRef.current = false;
      // Kullanıcı başka bir odanın davet linkiyle geldiyse eski odaya dönme: davet öncelikli.
      const invite = roomFromUrl();
      if (invite && invite !== code) {
        setActiveRoom(null);
        return;
      }
      socket
        .timeout(ACK_TIMEOUT_MS)
        .emit(
          'room:join',
          { ...loadProfile(), sessionId, code, lang: getLang(), recentWords: loadRecentWords() },
          (err: Error | null, res?: AckResult) => {
            if (!err && res?.ok) return handleAck(res);
            if (err) return; // yanıt gelmedi: bağlantı geri gelince yeniden denenir
            // Oda artık yok (ör. sunucu yeniden başladı): uyarı göstermeden ana ekrana dön.
            setActiveRoom(null);
            if (roomFromUrl() === code) {
              setUrlRoom(null);
              setInviteCode(null);
            }
            setRoom(null);
            lastState.current = null;
          },
        );
    };
    const onState = (s: RoomState) => {
      if (leftRef.current) return;
      // Davet linkiyle başka odaya geçildi: önceki odanın sohbeti ve kelimesi ekranda kalmasın.
      if (lastState.current && lastState.current.code !== s.code) {
        lastState.current = null;
        setMessages([]);
        setSecret(null);
        setCustomWords([]);
      }
      stateFx(lastState.current, s, meIdRef.current);
      // Takım modunda yeni tur: önceki turun kelimesi silinsin (yeni çizenlere kelime bu durumdan sonra gelir).
      if (s.teams?.race && lastState.current?.teams?.race?.turn !== s.teams.race.turn) setSecret(null);
      lastState.current = s;
      rememberPlayers(s.players);
      setRoom(s);
      setStateAt(Date.now());
      if (s.phase === 'choosing' || s.phase === 'lobby') setSecret(null);
      if (s.phase !== 'telephone') setTask(null);
      if (s.phase !== 'reveal') setReveal(null);
      if (s.phase !== 'impostor') setRole(null);
    };
    const onKicked = () => {
      leftRef.current = true;
      resetRoom();
      setError('kickedByHost');
    };
    const onMessage = (m: ChatMessage) => {
      // Engellenen oyuncunun mesajı sesle de haber verilmez.
      if (visibleMessages([m], blockedPlayers()).length > 0) messageFx(m);
      // Turun kelimesi açıklandı: bu cihaz hatırlasın, sonraki odalarda önce bu kelime gelmesin.
      if (m.kind === 'system' && typeof m.vars?.word === 'string') rememberWord(m.vars.word);
      setMessages((list) => [...list.slice(-MAX_MESSAGES), m]);
    };
    // Odaya geri dönünce sunucu son herkese açık mesajları gönderir. Bağlantı kısa kopup döndüyse ekrandaki
    // mesajlar (sana özel uyarılar dahil) korunur; eksikler eklenip sırayla dizilir.
    const onHistory = (history: ChatMessage[]) => {
      setMessages((list) => {
        const byId = new Map(list.map((m) => [m.id, m]));
        for (const m of history) if (!byId.has(m.id)) byId.set(m.id, m);
        return [...byId.values()].sort((a, b) => a.id - b.id).slice(-MAX_MESSAGES);
      });
    };

    socket.on('connect', onConnect);
    socket.on('room:state', onState);
    socket.on('room:customWords', setCustomWords);
    socket.on('word:choices', setChoices);
    socket.on('word:secret', setSecret);
    socket.on('chat:message', onMessage);
    socket.on('chat:history', onHistory);
    socket.on('room:kicked', onKicked);
    socket.on('tp:task', setTask);
    socket.on('tp:reveal', setReveal);
    socket.on('imp:role', setRole);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('room:state', onState);
      socket.off('room:customWords', setCustomWords);
      socket.off('word:choices', setChoices);
      socket.off('word:secret', setSecret);
      socket.off('chat:message', onMessage);
      socket.off('chat:history', onHistory);
      socket.off('room:kicked', onKicked);
      socket.off('tp:task', setTask);
      socket.off('tp:reveal', setReveal);
      socket.off('imp:role', setRole);
    };
  }, [handleAck, resetRoom]);

  useEffect(() => reconnectOnReturn(), []);
  useEffect(() => watchOffline(socket, setOffline), []);

  // Odadayken sunucu uyumasın.
  const inRoom = room !== null;
  useEffect(() => (inRoom ? keepServerAwake() : undefined), [inRoom]);

  const enter = (mode: 'create' | 'practice' | 'join', code?: string) => {
    saveProfile(profile);
    leftRef.current = false;
    // Bağlantı henüz kurulmadıysa istek bekler, kurulunca gider: o sırada eski odaya otomatik dönülmesin.
    setActiveRoom(null);
    joiningRef.current = code ?? null;
    setBusy(true);
    setMessages([]);
    const payload: JoinPayload = { ...profile, sessionId, code, lang: getLang(), recentWords: loadRecentWords() };
    // Yanıt hiç gelmezse buton takılı kalmasın.
    socket.timeout(ACK_TIMEOUT_MS).emit(`room:${mode}`, payload, (err: Error | null, res?: AckResult) => {
      joiningRef.current = null;
      if (err || !res) {
        setBusy(false);
        setError('unreachable');
      } else handleAck(res);
    });
  };

  /** Odadayken gelen davet: sunucu yeni odaya girebilince eskisinden çıkarır; giremezse oyuncu yerinde kalır. */
  const switchRoom = (code: string) => {
    joiningRef.current = code;
    const payload: JoinPayload = { ...profile, sessionId, code, lang: getLang(), recentWords: loadRecentWords() };
    socket.timeout(ACK_TIMEOUT_MS).emit('room:join', payload, (err: Error | null, res?: AckResult) => {
      joiningRef.current = null;
      if (!err && res?.ok) handleAck(res);
      else window.alert(t(`error.${err || !res || res.ok ? 'unreachable' : res.error}`));
    });
  };

  // Uygulama davet linkiyle açıldı: takma ad kayıtlıysa doğrudan odaya gir, değilse adını sorup kodu hazır tut.
  useInviteLinks((code) => {
    const current = lastState.current?.code;
    if (current === code || joiningRef.current === code) return;
    if (current) {
      if (window.confirm(t('game.switchConfirm', { code }))) switchRoom(code);
      return;
    }
    setActiveRoom(null);
    setUrlRoom(code);
    setInviteCode(code);
    if (profile.name.trim()) enter('join', code);
  });

  const leave = () => {
    leftRef.current = true;
    socket.emit('room:leave');
    resetRoom();
  };

  // Android uygulamasında geri tuşu: pencereyi kapat / odadan çıkmayı sor / arka plana al.
  useNativeBack({ inRoom, confirmText: t('game.leaveConfirm'), leave });

  let screen: React.ReactNode;
  if (!room) {
    screen = (
      <Home
        profile={profile}
        onProfile={setProfile}
        initialCode={inviteCode}
        busy={busy}
        error={error}
        onCreate={() => enter('create')}
        onPractice={() => enter('practice')}
        onJoin={(code) => enter('join', code)}
      />
    );
  } else {
    const data: GameData = { room, stateAt, meId, secret, choices, messages, customWords, task, reveal, role, leave };
    if (room.phase === 'lobby') screen = <Lobby data={data} />;
    else if (room.phase === 'gameEnd') screen = <GameEnd data={data} />;
    else if (room.phase === 'telephone') screen = <Telephone data={data} />;
    else if (room.phase === 'reveal') screen = <Reveal data={data} />;
    else if (room.phase === 'impostor') screen = <Impostor data={data} />;
    else if (room.phase === 'teams') screen = <TeamRace data={data} />;
    else screen = <Game data={data} />;
  }

  return (
    <>
      {offline && <div className="banner">{t('common.offline')}</div>}
      {screen}
    </>
  );
}
