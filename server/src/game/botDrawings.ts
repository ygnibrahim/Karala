// Deneme odasındaki botun hazır çizimleri. Her çizimin iki dilde adı vardır; adlar kelime listelerinde bulunur (test denetler).
import type { DrawItem, DrawOp, Lang, ShapeKind } from '@shared';

export interface BotDrawing {
  name: Record<Lang, string>;
  items: DrawItem[];
}

type Point = [number, number];

const INK = '#1f1b3a';
const RED = '#e03131';
const ORANGE = '#f08c00';
const YELLOW = '#ffd43b';
const GREEN = '#37b24d';
const BLUE = '#1c7ed6';
const PURPLE = '#7048e8';
const PINK = '#f783ac';
const BROWN = '#a0522d';
const GREY = '#868e96';

/** Çizginin elle çizilmiş gibi ilerlemesi için noktalar en fazla bu kadar aralıklı konur. */
const STEP = 14;

/** Noktalardan geçen kalem çizgisi. */
function pen(color: string, size: number, ...points: Point[]): DrawItem {
  const pts: number[] = points[0].map(Math.round);
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / STEP));
    for (let k = 1; k <= n; k++) pts.push(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n));
  }
  return { k: 'stroke', color, size, pts };
}

/** Yay noktaları. Açılar derece; 0 sağ, 90 aşağı. */
function arc(cx: number, cy: number, rx: number, ry: number, from = 0, to = 360): Point[] {
  const n = Math.max(6, Math.ceil(Math.abs(to - from) / 12));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
}

const dot = (x: number, y: number, size = 16, color = INK): DrawItem => ({ k: 'stroke', color, size, pts: [x, y] });
const fill = (color: string, x: number, y: number): DrawItem => ({ k: 'fill', color, x, y });
const shape = (kind: ShapeKind, color: string, x1: number, y1: number, x2: number, y2: number, size = 8): DrawItem => ({
  k: 'shape',
  shape: kind,
  color,
  size,
  x1,
  y1,
  x2,
  y2,
});

const sunRays = Array.from({ length: 8 }, (_, i) => {
  const [inner] = arc(400, 300, 150, 150, i * 45, i * 45);
  const [outer] = arc(400, 300, 215, 215, i * 45, i * 45);
  return pen(ORANGE, 12, inner, outer);
});

const petals = Array.from({ length: 6 }, (_, i) => {
  const [[cx, cy]] = arc(400, 210, 88, 88, i * 60, i * 60);
  return [pen(PINK, 8, ...arc(cx, cy, 40, 40)), fill(PINK, Math.round(cx), Math.round(cy))];
}).flat();

const rainbowBands = [RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE].map((color, i) =>
  pen(color, 26, ...arc(400, 440, 290 - i * 25, 290 - i * 25, 180, 360)),
);

const cloud = (cx: number, cy: number): DrawItem[] => [
  pen(
    GREY,
    8,
    ...arc(cx - 45, cy, 38, 32, 90, 270),
    ...arc(cx, cy - 26, 44, 38, 190, 350),
    ...arc(cx + 45, cy, 38, 32, 270, 450),
    [cx - 45, cy + 32],
  ),
  fill('#f1f3f5', cx, cy),
];

export const BOT_DRAWINGS: readonly BotDrawing[] = [
  {
    name: { tr: 'güneş', en: 'sun' },
    items: [
      pen(ORANGE, 10, ...arc(400, 300, 115, 115)),
      fill(YELLOW, 400, 300),
      ...sunRays,
      dot(362, 275),
      dot(438, 275),
      pen(INK, 8, ...arc(400, 310, 50, 40, 20, 160)),
    ],
  },
  {
    name: { tr: 'ağaç', en: 'tree' },
    items: [
      pen(BROWN, 10, [370, 370], [360, 540], [440, 540], [430, 370]),
      pen(
        GREEN,
        10,
        ...arc(300, 300, 80, 75, 60, 250),
        ...arc(350, 190, 80, 75, 190, 290),
        ...arc(455, 195, 80, 75, 250, 370),
        ...arc(505, 300, 80, 75, 290, 480),
        ...arc(400, 330, 90, 55, 40, 140),
        arc(300, 300, 80, 75, 60, 60)[0],
      ),
      fill(GREEN, 400, 260),
      fill(BROWN, 400, 480),
      dot(330, 270, 24, RED),
      dot(420, 210, 24, RED),
      dot(480, 300, 24, RED),
    ],
  },
  {
    name: { tr: 'kardan adam', en: 'snowman' },
    items: [
      pen(INK, 8, ...arc(400, 440, 120, 110)),
      pen(INK, 8, ...arc(400, 235, 82, 82)),
      dot(372, 215),
      dot(428, 215),
      pen(ORANGE, 12, [400, 238], [462, 250], [402, 256]),
      pen(INK, 6, ...arc(400, 258, 36, 26, 30, 150)),
      dot(400, 390),
      dot(400, 440),
      dot(400, 490),
      pen(BROWN, 10, [288, 400], [190, 330]),
      pen(BROWN, 10, [512, 400], [610, 330]),
      shape('rect', INK, 345, 70, 455, 152),
      fill(INK, 400, 110),
      pen(INK, 12, [310, 156], [490, 156]),
    ],
  },
  {
    name: { tr: 'çiçek', en: 'flower' },
    items: [
      pen(ORANGE, 8, ...arc(400, 210, 42, 42)),
      fill(YELLOW, 400, 210),
      ...petals,
      pen(GREEN, 12, [400, 342], [396, 430], [402, 550]),
      pen(GREEN, 8, [400, 480], [450, 420], [530, 410], [480, 470], [402, 486]),
      pen(GREEN, 8, [398, 440], [350, 380], [270, 370], [320, 430], [398, 446]),
    ],
  },
  {
    name: { tr: 'dondurma', en: 'ice cream' },
    items: [
      pen(BROWN, 8, [300, 300], [400, 560], [500, 300], [300, 300]),
      fill('#f4a460', 400, 400),
      pen(BROWN, 5, [340, 304], [434, 470]),
      pen(BROWN, 5, [460, 304], [366, 470]),
      pen(PINK, 8, ...arc(400, 296, 108, 105, 180, 360), [292, 296]),
      fill(PINK, 400, 250),
      pen(BROWN, 8, ...arc(400, 192, 80, 80, 165, 375)),
      dot(400, 92, 34, RED),
      pen(GREEN, 6, [404, 78], [424, 48]),
    ],
  },
  {
    name: { tr: 'şemsiye', en: 'umbrella' },
    items: [
      pen(
        PURPLE,
        10,
        ...arc(400, 300, 220, 190, 180, 360),
        ...arc(547, 300, 73, 32, 360, 180),
        ...arc(400, 300, 74, 32, 360, 180),
        ...arc(253, 300, 73, 32, 360, 180),
      ),
      fill(PURPLE, 400, 180),
      pen(INK, 12, [400, 274], [400, 500], ...arc(362, 500, 38, 40, 0, 180)),
      pen(INK, 10, [400, 108], [400, 78]),
      pen(BLUE, 8, [140, 90], [125, 135]),
      pen(BLUE, 8, [230, 50], [215, 95]),
      pen(BLUE, 8, [600, 60], [585, 105]),
      pen(BLUE, 8, [690, 120], [675, 165]),
    ],
  },
  {
    name: { tr: 'elma', en: 'apple' },
    items: [
      pen(
        RED,
        10,
        [400, 200],
        ...arc(320, 270, 90, 85, 290, 170),
        ...arc(350, 370, 120, 120, 180, 70),
        [400, 474],
        ...arc(450, 370, 120, 120, 110, 0),
        ...arc(480, 270, 90, 85, 10, -110),
        [400, 200],
      ),
      fill(RED, 400, 330),
      pen(BROWN, 12, [400, 204], [404, 160], [424, 120]),
      pen(GREEN, 8, [412, 150], [450, 100], [530, 96], [490, 146], [412, 150]),
      fill(GREEN, 470, 122),
    ],
  },
  {
    name: { tr: 'roket', en: 'rocket' },
    items: [
      pen(INK, 8, [340, 420], [330, 280], [350, 180], [400, 80], [450, 180], [470, 280], [460, 420], [340, 420]),
      pen(INK, 8, ...arc(400, 250, 34, 34)),
      fill('#74c0fc', 400, 250),
      pen(RED, 8, [334, 330], [260, 420], [262, 470], [340, 420]),
      pen(RED, 8, [466, 330], [540, 420], [538, 470], [460, 420]),
      pen(ORANGE, 12, [360, 432], [350, 500], [380, 470], [400, 550], [420, 470], [450, 500], [440, 432]),
      dot(170, 140, 14, YELLOW),
      dot(620, 110, 14, YELLOW),
      dot(660, 300, 14, YELLOW),
      dot(140, 330, 14, YELLOW),
    ],
  },
  {
    name: { tr: 'gökkuşağı', en: 'rainbow' },
    items: [...rainbowBands, ...cloud(165, 455), ...cloud(635, 455)],
  },
  {
    name: { tr: 'mum', en: 'candle' },
    items: [
      shape('rect', INK, 345, 260, 455, 510),
      fill('#ffe8cc', 400, 400),
      pen(INK, 8, [400, 256], [400, 222]),
      pen(ORANGE, 8, [400, 220], [366, 180], [372, 140], [402, 80], [430, 140], [434, 180], [400, 220]),
      fill(YELLOW, 400, 160),
      pen(INK, 10, ...arc(400, 512, 150, 30, 0, 360)),
      pen(YELLOW, 8, [300, 150], [255, 135]),
      pen(YELLOW, 8, [500, 150], [545, 135]),
    ],
  },
];

/** Botun bu dilde çizebildiği kelimeler. */
export const botWords = (lang: Lang): string[] => BOT_DRAWINGS.map((d) => d.name[lang]);

/** Kelimenin çizimini, oyuncuların gördüğü sırayla çizim işlemlerine böler. */
export function botDrawOps(word: string, lang: Lang, pointsPerMove = 3): DrawOp[] {
  const items = BOT_DRAWINGS.find((d) => d.name[lang] === word)?.items ?? [];
  return items.flatMap((it): DrawOp[] => {
    if (it.k === 'fill') return [{ t: 'fill', color: it.color, x: it.x, y: it.y }];
    if (it.k === 'shape') {
      const { k: _k, by: _by, ...rest } = it;
      return [{ t: 'shape', ...rest }];
    }
    const ops: DrawOp[] = [{ t: 'start', color: it.color, size: it.size, x: it.pts[0], y: it.pts[1] }];
    for (let i = 2; i < it.pts.length; i += pointsPerMove * 2)
      ops.push({ t: 'move', pts: it.pts.slice(i, i + pointsPerMove * 2) });
    return ops;
  });
}
