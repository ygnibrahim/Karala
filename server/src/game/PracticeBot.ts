// Deneme odasındaki bot: tek başına gelen oyuncuyla klasik oyunu oynar. Sırası gelince hazır bir resim çizer; oyuncu
// çizerken birkaç yanlış tahminden sonra kelimeyi söyler (resmi gerçekten tanımaz). Kurallar ve puanlar Room'dadır.
import type { DrawOp } from '@shared';
import { BOT } from '../config';

/** Botun odada yapabildikleri. */
export interface BotActions {
  chooseWord(): void;
  draw(op: DrawOp): void;
  say(text: string): void;
  /** Oyuncu bu turda bir şey çizdi mi? */
  hasDrawing(): boolean;
}

export class PracticeBot {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    readonly playerId: string,
    private readonly actions: BotActions,
  ) {}

  /** Kelimesini kısa bir "düşünme" süresinden sonra seçer. */
  choose(): void {
    this.after(BOT.chooseMs, () => this.actions.chooseWord());
  }

  /** İşlemleri elle çiziliyormuş gibi sırayla gönderir. */
  draw(ops: readonly DrawOp[]): void {
    const next = (i: number) => {
      const op = ops[i];
      if (!op) return;
      // Kalem kaldırılınca (yeni çizgi, şekil, boya) kısa bir duraklama.
      this.after(op.t === 'move' ? BOT.strokeMs : BOT.strokeMs * 5, () => {
        this.actions.draw(op);
        next(i + 1);
      });
    };
    next(0);
  }

  /** Oyuncu çizmeye başlayınca tahminleri aralıklı söyler; sonuncusu doğru kelimedir. */
  guess(lines: readonly string[]): void {
    const next = (i: number) => {
      if (i >= lines.length) return;
      this.after(BOT.guessMs, () => {
        if (!this.actions.hasDrawing()) return next(i);
        this.actions.say(lines[i]);
        next(i + 1);
      });
    };
    next(0);
  }

  /** Bekleyen hareketini bırakır (tur bitti, oda kapandı). */
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private after(ms: number, fn: () => void): void {
    this.stop();
    this.timer = setTimeout(fn, ms);
  }
}
