// Socket.IO olaylarının imzaları: istemci ve sunucu bu sözleşmeye göre konuşur.
import type { DrawItem, DrawOp } from './drawing';
import type { ErrorCode } from './messages';
import type {
  Avatar,
  ChatMessage,
  GalleryItem,
  ImpostorRole,
  Lang,
  ReactionKind,
  ReportReason,
  RevealData,
  RoomState,
  Settings,
  TeamId,
  TelephoneTask,
} from './types';

export interface JoinPayload {
  name: string;
  avatar: Avatar;
  /** Tarayıcı sekmesine özel gizli oturum anahtarı. Asla başka oyunculara gönderilmez. */
  sessionId: string;
  code?: string;
  /** Oyuncunun arayüz dili: yeni odanın kelime dili buna göre başlar. */
  lang?: Lang;
  /** Bu cihazda son görülen kelimeler: yeni kurulan odada da önce bunlar gösterilmesin. */
  recentWords?: string[];
}

export type AckResult = { ok: true; code: string; playerId: string } | { ok: false; error: ErrorCode };

export interface ClientToServer {
  'room:create': (p: JoinPayload, ack: (r: AckResult) => void) => void;
  /** Tek başına deneme: botlu özel bir oda kurar, oyun hemen başlar. */
  'room:practice': (p: JoinPayload, ack: (r: AckResult) => void) => void;
  'room:join': (p: JoinPayload, ack: (r: AckResult) => void) => void;
  'room:leave': () => void;
  'room:settings': (s: Partial<Settings>) => void;
  /** Oda sahibi bir oyuncuyu odadan çıkarır. */
  'room:kick': (playerId: string) => void;
  /** Bir oyuncuyu uygunsuz davranış için bildirir. */
  'player:report': (playerId: string, reason: ReportReason) => void;
  'game:start': () => void;
  'game:restart': () => void;
  'word:choose': (index: number) => void;
  'draw:op': (op: DrawOp) => void;
  /** Çizim tahtası ekrana gelince mevcut çizimi ister (sayfa yenilendiyse kaçırılmış olabilir). */
  'draw:sync': () => void;
  /** Oyun sonu galerisini iste (sadece gameEnd'de yanıtlanır). */
  'gallery:get': () => void;
  'chat:send': (text: string) => void;
  react: (kind: ReactionKind) => void;
  /** Kırık Telefon: yazma/tahmin adımında metni, çizim adımında "bitti"yi gönderir. */
  'tp:submit': (step: number, text?: string) => void;
  /** Kırık Telefon: çizim adımında kendi tuvaline çizim işlemi (başkasına iletilmez). */
  'tp:draw': (step: number, op: DrawOp) => void;
  /** Kırık Telefon gösterimi: oda sahibi sonraki adıma geçer. */
  'tp:next': () => void;
  /** Kırık Telefon gösterimi: açık olan adıma 😂. */
  'tp:laugh': () => void;
  /** Sahtekâr: sırası gelen oyuncu çizgisini bitirdi. */
  'imp:done': () => void;
  /** Sahtekâr: oylamada bir oyuncuyu seçer. */
  'imp:vote': (targetId: string) => void;
  /** Sahtekâr: yakalanan sahtekârın kelime tahmini. */
  'imp:guess': (text: string) => void;
  /** Çizim Yarışı (lobide): oyuncu kendi takımını seçer. */
  'team:join': (team: TeamId) => void;
  /** Çizim Yarışı (lobide): oda sahibi takımları rastgele dağıtır. */
  'team:shuffle': () => void;
}

export interface ServerToClient {
  'room:state': (s: RoomState) => void;
  /** Sadece oda sahibine: özel kelime listesi. */
  'room:customWords': (words: string[]) => void;
  /** Bu oyuncu oda sahibi tarafından çıkarıldı. */
  'room:kicked': () => void;
  'word:choices': (words: string[]) => void;
  'word:secret': (word: string) => void;
  'draw:op': (op: DrawOp) => void;
  'draw:history': (items: DrawItem[]) => void;
  'game:gallery': (items: GalleryItem[]) => void;
  'chat:message': (m: ChatMessage) => void;
  /** Geri dönen oyuncuya: odadaki son herkese açık mesajlar (sayfa yenilenince sohbet kaybolmasın). */
  'chat:history': (messages: ChatMessage[]) => void;
  reaction: (r: { kind: ReactionKind; name: string; fromKey: string }) => void;
  /** Kırık Telefon: bu oyuncunun bu adımdaki görevi. */
  'tp:task': (task: TelephoneTask) => void;
  /** Kırık Telefon gösterimi: açık zincirin içeriği. */
  'tp:reveal': (data: RevealData) => void;
  /** Sahtekâr: bu oyuncunun bu turdaki rolü. */
  'imp:role': (role: ImpostorRole) => void;
}
