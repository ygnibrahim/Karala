import type { ChatMessage, RoomState } from '@shared';
import { celebrate, confetti } from './confetti';
import { haptic } from './haptics';
import { play } from './sound';

const revealedCount = (hint: string[] | null) => hint?.filter((c) => c !== '_' && c !== ' ').length ?? 0;

/**
 * Art arda gelen iki oda durumunu karşılaştırıp uygun ses/animasyonu tetikler.
 * Socket olayında doğrudan çağrılır: React birden fazla güncellemeyi birleştirse de ara anlar kaçmaz.
 */
export function stateFx(p: RoomState | null, room: RoomState, meId: string) {
  if (!p || p.code !== room.code) return;

  const meNow = room.players.find((x) => x.id === meId);
  const meBefore = p.players.find((x) => x.id === meId);
  const iJustGuessed = !!meNow?.guessed && !meBefore?.guessed && room.drawerId !== meId;
  if (iJustGuessed) {
    play('correct');
    confetti({ x: 0.5, y: 0.35, count: 90, spread: 120, power: 13 });
    haptic('correct');
  }

  if (room.phase !== p.phase) {
    switch (room.phase) {
      case 'choosing':
        if (room.drawerId === meId) {
          play('yourTurn');
          haptic('turn');
        } else play('turnStart');
        break;
      case 'drawing':
        play('drawStart');
        break;
      case 'telephone':
        play('yourTurn');
        break;
      case 'reveal':
        play('allGuessed');
        break;
      case 'teams':
        play('turnStart');
        break;
      case 'turnEnd':
        if (!iJustGuessed) play(room.turnResult?.reason === 'allGuessed' ? 'allGuessed' : 'timeUp');
        break;
      case 'gameEnd':
        play('victory');
        celebrate();
        haptic('win');
        break;
    }
    return;
  }

  // Sahtekâr: aşama değişimleri ve sıranın bana gelmesi.
  if (room.impostor && p.impostor) {
    const now = room.impostor;
    const before = p.impostor;
    if (now.stage !== before.stage || now.round !== before.round) {
      if (now.stage === 'intro') play('yourTurn');
      else if (now.stage === 'vote') play('turnStart');
      else if (now.stage === 'result') play(now.result?.caught && !now.result.guessedRight ? 'allGuessed' : 'timeUp');
    }
    if (now.stage === 'draw' && now.turnPlayerId === meId && before.turnPlayerId !== meId) {
      play('yourTurn');
      haptic('turn');
    }
    return;
  }

  // Çizim Yarışı: yeni tur, çizim başlangıcı, tur sonu (takımım kazandıysa kutlama), ipucu harfleri.
  if (room.teams?.race && p.teams?.race) {
    const now = room.teams.race;
    const before = p.teams.race;
    const myTeam = room.teams.members[meId];
    if (now.stage !== before.stage || now.turn !== before.turn) {
      if (now.stage === 'intro') {
        if (myTeam && now.drawers[myTeam] === meId) {
          play('yourTurn');
          haptic('turn');
        } else play('turnStart');
      } else if (now.stage === 'draw') play('drawStart');
      else if (now.stage === 'result') {
        const won = !!myTeam && now.result?.winner === myTeam;
        if (won) {
          play('correct');
          confetti({ x: 0.5, y: 0.35, count: 90, spread: 120, power: 13 });
          haptic('correct');
        } else play(now.result?.winner ? 'otherCorrect' : 'timeUp');
      }
    } else if (now.stage === 'draw' && revealedCount(room.hint) > revealedCount(p.hint)) play('hint');
    return;
  }

  // Kırık Telefon: yeni adım başladı.
  if (room.phase === 'telephone' && room.telephone && p.telephone && room.telephone.step !== p.telephone.step) {
    play('turnStart');
    haptic('step');
    return;
  }

  if (room.phase === 'lobby') {
    if (room.players.length > p.players.length) play('join');
    else if (room.players.length < p.players.length) play('leave');
    return;
  }

  if (room.phase === 'drawing') {
    const someoneElseGuessed = room.players.some(
      (x) => x.id !== meId && x.guessed && !p.players.find((y) => y.id === x.id)?.guessed,
    );
    if (someoneElseGuessed && !iJustGuessed) play('otherCorrect');
    if (revealedCount(room.hint) > revealedCount(p.hint)) play('hint');
  }
}

export function messageFx(m: ChatMessage) {
  if (m.kind === 'close') {
    play('close');
    haptic('close');
  } else if (m.kind === 'chat' || m.kind === 'insider') {
    play('message');
  }
}
