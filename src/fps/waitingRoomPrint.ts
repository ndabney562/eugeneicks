import * as THREE from 'three';

/**
 * Every printed face in the Waiting Room (signs, notices, posters, the television picture), drawn into one
 * canvas so they share a texture. Nothing here glows: they are ink on paper, vinyl and laminate.
 */

const SIZE = 2048;
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const HAND = '"Bradley Hand", "Segoe Print", "Marker Felt", cursive';
const TEAL = '#1f5c5b';
const INK = '#26302f';

type Ctx = CanvasRenderingContext2D;
type Draw = (c: Ctx, w: number, h: number) => void;

let seed = 7;
const rnd = (): number => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

function text(c: Ctx, s: string, x: number, y: number, px: number, o: { w?: number; font?: string; fill?: string; align?: CanvasTextAlign; track?: number; fit?: number } = {}): void {
  const set = (size: number): void => {
    c.font = `${o.w ?? 400} ${size}px ${o.font ?? SANS}`;
    if ('letterSpacing' in c) c.letterSpacing = `${(o.track ?? 0) * size}px`;
  };
  set(px);
  if (o.fit) {
    const wide = c.measureText(s).width;
    if (wide > o.fit) set((px * o.fit) / wide);
  }
  c.fillStyle = o.fill ?? INK;
  c.textAlign = o.align ?? 'left';
  c.textBaseline = 'alphabetic';
  c.fillText(s, x, y);
}

/** Handling: uneven tone, a few scuffs and a slightly grubby edge. */
function age(c: Ctx, w: number, h: number, strength = 1): void {
  for (let i = 0; i < 5; i++) {
    const [x, y, r] = [rnd() * w, rnd() * h, (0.25 + rnd() * 0.4) * Math.max(w, h)];
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(110,92,58,${0.05 * strength})`);
    g.addColorStop(1, 'rgba(110,92,58,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  c.lineWidth = 1;
  for (let i = 0; i < 9 * strength; i++) {
    const [x, y, a] = [rnd() * w, rnd() * h, rnd() * 6.3];
    c.strokeStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '60,56,48'},${0.05 + rnd() * 0.09})`;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30);
    c.stroke();
  }
}

function arrow(c: Ctx, x: number, y: number, s: number, turn: number, fill: string): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.strokeStyle = fill;
  c.lineWidth = s * 0.16;
  c.lineCap = 'butt';
  c.beginPath();
  c.moveTo(0, s * 0.45);
  c.lineTo(0, -s * 0.36);
  c.moveTo(-s * 0.34, -s * 0.06);
  c.lineTo(0, -s * 0.4);
  c.lineTo(s * 0.34, -s * 0.06);
  c.stroke();
  c.restore();
}

function cross(c: Ctx, x: number, y: number, s: number, fill: string): void {
  c.fillStyle = fill;
  c.fillRect(x - s * 0.17, y - s / 2, s * 0.34, s);
  c.fillRect(x - s / 2, y - s * 0.17, s, s * 0.34);
}

const paper = (c: Ctx, w: number, h: number, fill = '#ece8dd'): void => {
  c.fillStyle = fill;
  c.fillRect(0, 0, w, h);
};

/** Misty hills in flat inks: the sort of print a clinic buys by the dozen. */
/** A pressed-leaf study, for walls that already have a landscape. */
function sprig(stem: string, tones: string[], mount: string): Draw {
  return (c, w, h) => {
    paper(c, w, h, '#ece8de');
    const m = w * 0.12;
    c.fillStyle = mount;
    c.fillRect(m, m, w - m * 2, h - m * 2);
    c.save();
    c.translate(w / 2, h * 0.84);
    c.lineCap = 'round';
    for (let i = 0; i < 13; i++) {
      const y = -h * (0.1 + i * 0.044);
      const side = i % 2 ? 1 : -1;
      const long = h * 0.155 * Math.sin(((i + 2.5) / 16) * Math.PI);
      c.save();
      c.translate(Math.sin(i * 0.22) * w * 0.03, y);
      c.rotate(side * (1.02 - i * 0.035));
      c.fillStyle = tones[i % tones.length];
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(-long * 0.34, -long * 0.4, -long * 0.2, -long * 0.85, 0, -long * 1.25);
      c.bezierCurveTo(long * 0.2, -long * 0.85, long * 0.34, -long * 0.4, 0, 0);
      c.fill();
      c.strokeStyle = mount;
      c.lineWidth = w * 0.004;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -long * 1.1);
      c.stroke();
      c.restore();
    }
    c.strokeStyle = stem;
    c.lineWidth = w * 0.008;
    c.beginPath();
    c.moveTo(0, 0);
    for (let i = 0; i <= 14; i++) c.lineTo(Math.sin(i * 0.22) * w * 0.03, -h * (0.06 + i * 0.044));
    c.stroke();
    c.restore();
  };
}

function hills(hues: string[], sky: [string, string], sun: string): Draw {
  return (c, w, h) => {
    paper(c, w, h, '#e9e5da');
    const m = w * 0.13;
    c.save();
    c.beginPath();
    c.rect(m, m, w - m * 2, h - m * 2);
    c.clip();
    const g = c.createLinearGradient(0, m, 0, h * 0.7);
    g.addColorStop(0, sky[0]);
    g.addColorStop(1, sky[1]);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = sun;
    c.beginPath();
    c.arc(w * 0.62, h * 0.36, w * 0.09, 0, 7);
    c.fill();
    hues.forEach((hue, i) => {
      const base = h * (0.46 + i * 0.085);
      const p = rnd() * 9;
      const ridge = (x: number): number => base + h * 0.045 * Math.sin(x / (w * 0.13) + p) + h * 0.028 * Math.sin(x / (w * 0.05) + p * 3) + h * 0.006 * Math.sin(x / (w * 0.012) + p);
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w; x += 3) c.lineTo(x, ridge(x));
      c.lineTo(w, h);
      const f = c.createLinearGradient(0, base - h * 0.05, 0, base + h * 0.22);
      f.addColorStop(0, hue);
      f.addColorStop(1, sky[1]);
      c.fillStyle = f;
      c.fill();
    });
    c.restore();
    // Bevel of the cut mount
    c.strokeStyle = 'rgba(70,60,40,0.35)';
    c.lineWidth = 2;
    c.strokeRect(m, m, w - m * 2, h - m * 2);
    text(c, '14/200', m, h - m * 0.62, w * 0.022, { font: HAND, fill: '#7a756a' });
  };
}

function brochure(title: string, sub: string, top: string, seedHue: string): Draw {
  return (c, w, h) => {
    paper(c, w, h, '#efece4');
    c.fillStyle = top;
    c.fillRect(0, 0, w, h * 0.34);
    text(c, title, w * 0.08, h * 0.17, w * 0.15, { w: 700, fill: '#f6f3ea', fit: w * 0.84 });
    text(c, sub, w * 0.08, h * 0.27, w * 0.08, { fill: '#f6f3ea', fit: w * 0.84 });
    const g = c.createLinearGradient(0, h * 0.36, w, h * 0.8);
    g.addColorStop(0, seedHue);
    g.addColorStop(1, '#d9cfbd');
    c.fillStyle = g;
    c.fillRect(0, h * 0.36, w, h * 0.42);
    c.fillStyle = 'rgba(255,250,240,0.35)';
    c.beginPath();
    c.arc(w * 0.62, h * 0.62, w * 0.24, 0, 7);
    c.fill();
    for (let i = 0; i < 4; i++) {
      c.fillStyle = 'rgba(60,64,62,0.4)';
      c.fillRect(w * 0.08, h * (0.83 + i * 0.035), w * (0.8 - (i % 3) * 0.16), h * 0.011);
    }
  };
}

const NEWS = 'Clinic staff remain inside a second night   •   Officials ask residents to keep windows boarded   •   ';

interface Cell {
  size: [number, number];
  draw: Draw;
}

function doorPlate(label: string): Cell {
  const title = label.toLowerCase().replace(/(^|[\s-])\w/g, (m) => m.toUpperCase());
  return {
    size: [420, 150],
    draw(c, w, h) {
      paper(c, w, h, '#2d3c3c');
      text(c, title, 26, 78, 58, { w: 600, fill: '#f1eee4', fit: w - 52 });
      text(c, 'Authorized staff only', 27, 118, 27, { fill: '#c9d3cd' });
      age(c, w, h, 0.6);
    },
  };
}

function doorNote(cost: number): Cell {
  return {
    size: [250, 324],
    draw(c, w, h) {
      paper(c, w, h, '#ece8dc');
      c.fillStyle = 'rgba(214,204,170,0.9)';
      c.fillRect(w / 2 - 34, 0, 68, 24);
      text(c, 'LOCKED', w / 2, 84, 50, { w: 800, fill: '#a5241c', align: 'center' });
      text(c, 'Release fee', w / 2, 132, 28, { align: 'center' });
      text(c, `$${cost}`, w / 2, 218, 84, { w: 800, align: 'center' });
      text(c, 'in copays', w / 2, 256, 28, { align: 'center' });
      age(c, w, h, 1.4);
    },
  };
}

const CELLS: Record<string, Cell> = {
  // The wall sign's own faces are cut out separately; everything else is a rectangle
  directory: {
    size: [1000, 180],
    draw(c, w, h) {
      paper(c, w, h, '#2d3c3c');
      arrow(c, 82, 90, 88, 0, '#eeebe0');
      text(c, 'Main Hallways', 170, 84, 66, { w: 600, fill: '#f1eee4' });
      text(c, 'Laboratory    Exam Rooms    Power', 172, 142, 40, { fill: '#c9d3cd' });
      age(c, w, h, 0.6);
    },
  },
  entrance: {
    size: [700, 128],
    draw(c, w, h) {
      paper(c, w, h, '#2d3c3c');
      text(c, 'Main Entrance', w / 2, 84, 64, { w: 600, fill: '#f1eee4', align: 'center' });
      age(c, w, h, 0.6);
    },
  },
  elevator: {
    size: [360, 90],
    draw(c, w, h) {
      paper(c, w, h, '#2d3c3c');
      text(c, 'Elevator', w / 2, 60, 46, { w: 600, fill: '#f1eee4', align: 'center' });
    },
  },
  exit: {
    size: [320, 190],
    draw(c, w, h) {
      // LED sign: a smoked face, so only the letters and their bleed glow through the emissive map
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0d1c15');
      g.addColorStop(1, '#07110c');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.save();
      c.shadowColor = 'rgba(70,255,150,0.95)';
      c.shadowBlur = 26;
      text(c, 'EXIT', w / 2, 142, 132, { w: 700, fill: '#3dff93', align: 'center', fit: w * 0.86 });
      c.shadowBlur = 8;
      text(c, 'EXIT', w / 2, 142, 132, { w: 700, fill: '#c8ffe0', align: 'center', fit: w * 0.86 });
      c.restore();
      c.strokeStyle = 'rgba(80,255,160,0.35)';
      c.lineWidth = 4;
      c.strokeRect(8, 8, w - 16, h - 16);
    },
  },
  hands: {
    size: [600, 800],
    draw(c, w, h) {
      paper(c, w, h, '#e8e6dc');
      c.fillStyle = TEAL;
      c.fillRect(0, 0, w, 214);
      text(c, 'Clean hands', 44, 98, 82, { w: 700, fill: '#f3f0e6' });
      text(c, 'protect everyone.', 44, 172, 62, { w: 300, fill: '#f3f0e6' });
      const steps = ['Wet hands and apply soap', 'Rub palm to palm', 'Between the fingers', 'Backs of hands and thumbs', 'Rinse, then dry with a towel'];
      steps.forEach((s, i) => {
        const y = 292 + i * 84;
        c.fillStyle = '#d8793a';
        c.beginPath();
        c.arc(76, y - 12, 30, 0, 7);
        c.fill();
        text(c, String(i + 1), 76, y + 3, 40, { w: 700, fill: '#fbf7ee', align: 'center' });
        text(c, s, 130, y + 2, 38, { w: 500, fit: 430 });
        c.fillStyle = 'rgba(40,60,58,0.18)';
        c.fillRect(130, y + 30, w - 174, 2);
      });
      text(c, 'Take 20 seconds, every time.', 44, h - 56, 34, { w: 700, fill: TEAL });
      cross(c, w - 66, h - 68, 44, TEAL);
      age(c, w, h);
    },
  },
  copay: {
    size: [600, 800],
    draw(c, w, h) {
      paper(c, w, h, '#eeebe2');
      cross(c, 74, 84, 52, '#a5402f');
      text(c, 'EUGENELAND URGENT CARE', 120, 97, 32, { w: 600, track: 0.03, fit: 440 });
      text(c, 'Copays are due', 44, 236, 76, { font: SERIF, fit: 510 });
      text(c, 'at check-in.', 44, 318, 76, { font: SERIF });
      c.fillStyle = INK;
      c.fillRect(44, 362, w - 88, 3);
      [['Office visit', '$30'], ['After-hours visit', '$45'], ['X-ray', '$60'], ['Lab panel', '$25']].forEach(([a, b], i) => {
        const y = 428 + i * 62;
        text(c, a, 44, y, 37);
        text(c, b, w - 44, y, 37, { w: 700, align: 'right' });
        c.fillStyle = 'rgba(40,48,46,0.25)';
        c.fillRect(44, y + 18, w - 88, 1.5);
      });
      text(c, 'Cash, card and check accepted.', 44, 706, 31, { fill: '#59615f' });
      text(c, 'Ask at the desk about payment plans.', 44, 748, 31, { fill: '#59615f' });
      age(c, w, h);
    },
  },
  hillsA: { size: [520, 680], draw: hills(['#9fb0ad', '#7b9492', '#577675', '#3a5a5b', '#274446'], ['#e6d9c1', '#efe6d4'], '#e0a56c') },
  hillsB: { size: [520, 680], draw: sprig('#4b5a3f', ['#6d7f5c', '#54684a', '#879470'], '#dcd8c8') },
  hillsC: { size: [520, 680], draw: hills(['#aab49a', '#8a9a7c', '#677c60', '#4a6049', '#324637'], ['#d3dcd9', '#ece7d5'], '#f0dcae') },
  cork: {
    size: [900, 600],
    draw(c, w, h) {
      paper(c, w, h, '#a87f54');
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = `rgba(${rnd() < 0.5 ? '70,44,22' : '214,176,128'},${0.12 + rnd() * 0.25})`;
        c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 2 + rnd() * 4);
      }
      const sheet = (x: number, y: number, sw: number, sh: number, tilt: number, fill: string, draw: Draw): void => {
        c.save();
        c.translate(x, y);
        c.rotate(tilt);
        c.shadowColor = 'rgba(30,18,6,0.55)';
        c.shadowBlur = 12;
        c.shadowOffsetX = 4;
        c.shadowOffsetY = 8;
        c.fillStyle = fill;
        c.fillRect(0, 0, sw, sh);
        c.shadowColor = 'transparent';
        c.beginPath();
        c.rect(0, 0, sw, sh);
        c.clip();
        draw(c, sw, sh);
        c.restore();
      };
      const lines = (from: number, n: number): Draw => (k, sw) => {
        k.fillStyle = 'rgba(50,54,56,0.55)';
        for (let i = 0; i < n; i++) k.fillRect(16, from + i * 15, (sw - 32) * (0.68 + 0.32 * rnd()), 4);
      };
      sheet(40, 46, 210, 272, -0.025, '#ece9df', (k, sw) => {
        text(k, 'Flu shots', 16, 46, 36, { w: 700, fill: '#a5402f' });
        text(k, 'Walk in, any weekday', 16, 74, 18);
        lines(100, 7)(k, sw, 0);
        k.fillStyle = '#d9cdb4';
        k.fillRect(16, 212, sw - 32, 44);
      });
      sheet(290, 34, 196, 254, 0.03, '#e3e8ea', (k, sw) => {
        text(k, 'Patient rights', 14, 40, 27, { w: 700, fill: TEAL });
        lines(62, 12)(k, sw, 0);
      });
      sheet(530, 60, 320, 214, -0.012, '#f0ece0', (k, sw) => {
        text(k, 'DECEMBER', sw / 2, 34, 24, { w: 700, align: 'center', track: 0.08 });
        k.strokeStyle = 'rgba(50,54,56,0.5)';
        for (let i = 0; i <= 7; i++) k.strokeRect(14 + (i * (sw - 28)) / 7, 48, 0.5, 152);
        for (let i = 0; i <= 5; i++) k.strokeRect(14, 48 + i * 30.4, sw - 28, 0.5);
        for (let i = 0; i < 31; i++) text(k, String(i + 1), 20 + (((i + 1) % 7) * (sw - 28)) / 7, 62 + Math.floor((i + 1) / 7) * 30.4, 11);
        k.strokeStyle = '#b03a2a';
        k.lineWidth = 3;
        k.beginPath();
        k.ellipse(122, 142, 21, 14, 0.2, 0, 7);
        k.stroke();
      });
      sheet(70, 352, 168, 200, 0.045, '#f3e9a8', (k) => {
        text(k, 'Night shift:', 16, 48, 27, { font: HAND });
        text(k, 'count the', 16, 88, 27, { font: HAND });
        text(k, 'bottles before', 16, 126, 25, { font: HAND });
        text(k, 'handover!', 16, 164, 27, { font: HAND });
      });
      sheet(282, 326, 214, 240, -0.03, '#ebe7dd', (k, sw) => {
        k.fillStyle = '#3c6d8c';
        k.fillRect(0, 0, sw, 62);
        text(k, 'Blood drive', 14, 42, 31, { w: 700, fill: '#f2efe6' });
        lines(84, 8)(k, sw, 0);
      });
      sheet(545, 312, 290, 224, 0.018, '#e9e4d8', (k, sw) => {
        text(k, 'Fire exits & assembly', 14, 32, 22, { w: 700 });
        k.strokeStyle = '#4a5354';
        k.lineWidth = 3;
        k.strokeRect(22, 50, sw - 44, 150);
        k.strokeRect(22, 50, 96, 84);
        k.strokeRect(118, 50, 74, 60);
        k.strokeRect(192, 110, 76, 90);
        k.strokeStyle = '#b03a2a';
        k.setLineDash([8, 6]);
        k.beginPath();
        k.moveTo(150, 160);
        k.lineTo(70, 160);
        k.lineTo(70, 200);
        k.stroke();
        k.setLineDash([]);
      });
    },
  },
  closed: {
    size: [330, 420],
    draw(c, w, h) {
      paper(c, w, h, '#eeebe1');
      text(c, 'THIS DOOR', w / 2, 90, 48, { w: 800, align: 'center', fit: w - 50 });
      text(c, 'STAYS BOARDED', w / 2, 146, 48, { w: 800, align: 'center', fit: w - 50 });
      text(c, 'Do not remove planks.', w / 2, 212, 27, { align: 'center' });
      text(c, 'Use the ambulance bay.', w / 2, 250, 27, { align: 'center' });
      text(c, 'they come back at night', w / 2, 340, 28, { font: HAND, fill: '#9b2f22', align: 'center' });
      age(c, w, h, 1.6);
    },
  },
  outOfService: {
    size: [330, 250],
    draw(c, w, h) {
      paper(c, w, h, '#f0e3a4');
      text(c, 'OUT OF', w / 2, 92, 66, { w: 800, align: 'center' });
      text(c, 'SERVICE', w / 2, 158, 66, { w: 800, align: 'center' });
      text(c, 'Please use the stairs', w / 2, 210, 26, { align: 'center' });
      age(c, w, h, 1.6);
    },
  },
  aed: {
    size: [240, 240],
    draw(c, w, h) {
      paper(c, w, h, '#b3271f');
      c.fillStyle = '#f2efe8';
      c.beginPath();
      c.moveTo(120, 128);
      c.bezierCurveTo(20, 66, 74, 6, 120, 48);
      c.bezierCurveTo(166, 6, 220, 66, 120, 128);
      c.fill();
      c.fillStyle = '#b3271f';
      c.beginPath();
      c.moveTo(128, 34);
      c.lineTo(100, 80);
      c.lineTo(119, 80);
      c.lineTo(110, 114);
      c.lineTo(142, 66);
      c.lineTo(122, 66);
      c.fill();
      text(c, 'AED', w / 2, 212, 84, { w: 800, fill: '#f2efe8', align: 'center' });
    },
  },
  fire: {
    size: [60, 170],
    draw(c, w, h) {
      paper(c, w, h, '#a5241c');
      'FIRE'.split('').forEach((l, i) => text(c, l, w / 2, 42 + i * 38, 38, { w: 700, fill: '#f0ece4', align: 'center' }));
    },
  },
  gloves: {
    size: [260, 130],
    draw(c, w, h) {
      paper(c, w, h, '#e9ecec');
      c.fillStyle = '#3f6f9e';
      c.fillRect(0, 0, w, 40);
      text(c, 'NITRILE EXAM GLOVES', 10, 29, 24, { w: 700, fill: '#f2f2ee', fit: 240 });
      text(c, 'Large   100 pcs', 10, 72, 21);
      c.fillStyle = '#1b1f20';
      c.beginPath();
      c.ellipse(178, 92, 54, 20, 0, 0, 7);
      c.fill();
      c.fillStyle = '#5f86b8';
      c.beginPath();
      c.ellipse(180, 90, 36, 13, 0.1, 0, 7);
      c.fill();
    },
  },
  dispatch: {
    size: [360, 150],
    draw(c, w, h) {
      paper(c, w, h, '#e9e5d8');
      text(c, 'EMS DISPATCH', 18, 54, 42, { w: 800, fill: '#a5241c', fit: 324 });
      text(c, 'Ambulance pickup on', 18, 92, 26);
      text(c, 'rounds 5, 10 and 15', 18, 124, 26);
      age(c, w, h);
    },
  },
  dial: {
    size: [360, 150],
    draw(c, w, h) {
      paper(c, w, h, '#1d2021');
      c.fillStyle = '#0b0d0d';
      for (let y = 0; y < 9; y++) for (let x = 0; x < 11; x++) {
        c.beginPath();
        c.arc(24 + x * 14, 20 + y * 14, 4, 0, 7);
        c.fill();
      }
      c.fillStyle = '#8f9f74';
      c.fillRect(196, 18, 142, 52);
      text(c, '155.340', 206, 58, 36, { w: 600, fill: '#1c2416' });
      for (let i = 0; i < 4; i++) {
        c.fillStyle = '#3a3f40';
        c.fillRect(196 + i * 37, 90, 30, 20);
      }
      text(c, 'PWR   CH    VOL', 200, 136, 18, { fill: '#9aa09e' });
    },
  },
  label: {
    size: [120, 50],
    draw(c, w, h) {
      paper(c, w, h, '#efece2');
      text(c, 'PATIENT RECORDS', 8, 22, 12, { w: 600 });
      c.fillStyle = 'rgba(50,54,56,0.6)';
      c.fillRect(8, 32, 80, 4);
    },
  },
  broA: { size: [150, 300], draw: brochure('Diabetes', 'Living well', '#3b6f82', '#b9c9c4') },
  broB: { size: [150, 300], draw: brochure('Asthma', 'Know your triggers', '#8b4a36', '#d6b79a') },
  broC: { size: [150, 300], draw: brochure('Vaccines', 'What to expect', '#5b7049', '#c3ccac') },
  broD: { size: [150, 300], draw: brochure('Stress', 'Simple first steps', '#6b5a7c', '#c9bfcd') },
};

export class PrintSheet {
  readonly texture: THREE.CanvasTexture;
  /** What the television shows: its own picture, sharp enough to read across the room. */
  readonly broadcast: THREE.CanvasTexture;
  private readonly at: Record<string, [number, number, number, number]> = {};
  private readonly ctx: Ctx;
  /** Rows of the sheet: top, height, and how far along each is filled. */
  private readonly rows: { y: number; h: number; x: number }[] = [];

  constructor(anisotropy: number, footage: CanvasImageSource, footageSize: [number, number], doors: { label: string; cost: number }[]) {
    seed = 7;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    this.ctx = canvas.getContext('2d')!;
    const broadcast: Draw = (c, w, h) => {
      const [fw, fh] = footageSize;
      const cut = (fw * h) / w;
      c.drawImage(footage, 0, fh * 0.4, fw, cut, 0, 0, w, h);
      // The broadcast camera opens up for the dark
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 0.9;
      c.drawImage(footage, 0, fh * 0.4, fw, cut, 0, 0, w, h);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
      // Picture falls off to the corners, so the captions sit on it instead of floating over a grey field
      const dim = c.createLinearGradient(0, 0, 0, h);
      dim.addColorStop(0, 'rgba(4,10,18,0.55)');
      dim.addColorStop(0.3, 'rgba(4,10,18,0)');
      dim.addColorStop(0.55, 'rgba(4,10,18,0)');
      dim.addColorStop(0.72, 'rgba(4,10,18,0.7)');
      c.fillStyle = dim;
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(190,24,20,1)';
      c.fillRect(48, 40, 92, 38);
      text(c, 'LIVE', 94, 69, 28, { w: 700, fill: '#fff', align: 'center' });
      c.fillStyle = 'rgba(244,243,238,0.96)';
      c.fillRect(48, 372, w - 96, 92);
      c.fillStyle = '#8f1d18';
      c.fillRect(48, 372, 14, 92);
      text(c, 'Urgent care stays sealed for a second night', 84, 412, 36, { w: 700, fill: '#1c2224', fit: w - 190 });
      text(c, 'Eugeneland, outside the ambulance bay', 84, 449, 26, { fill: '#42494b' });
      c.fillStyle = '#0f2233';
      c.fillRect(0, 484, w, 56);
      c.fillStyle = '#e0b23a';
      c.fillRect(0, 481, w, 4);
      text(c, NEWS, 24, 522, 29, { w: 700, fill: '#f4f6f6' });
      c.fillStyle = '#0d151b';
      c.fillRect(w - 118, 484, 118, 56);
      text(c, '11:42', w - 22, 522, 29, { w: 700, fill: '#fff', align: 'right' });
    };
    const cells: [string, Cell][] = Object.entries(CELLS);
    doors.forEach((d, i) => cells.push([`door${i}-plate`, doorPlate(d.label)], [`door${i}-note`, doorNote(d.cost)]));
    cells.sort((a, b) => b[1].size[1] - a[1].size[1]);
    for (const [name, { size, draw }] of cells) this.cell(name, size, draw, size[1] >= 250 || name.startsWith('door') ? 0.8 : 0.9);
    const tv = document.createElement('canvas');
    tv.width = 1280;
    tv.height = 720;
    const tvCtx = tv.getContext('2d')!;
    tvCtx.scale(1280 / 960, 720 / 540);
    broadcast(tvCtx, 960, 540);
    this.broadcast = new THREE.CanvasTexture(tv);
    this.broadcast.colorSpace = THREE.SRGBColorSpace;
    this.broadcast.anisotropy = anisotropy;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = anisotropy;
  }

  private cell(name: string, [fullW, fullH]: [number, number], draw: Draw, scale = 1): void {
    const [w, h] = [Math.round(fullW * scale), Math.round(fullH * scale)];
    const gap = 6;
    let row = this.rows.find((o) => o.h >= h && o.x + w <= SIZE);
    if (!row) {
      const last = this.rows[this.rows.length - 1];
      row = { y: last ? last.y + last.h + gap : 0, h, x: 0 };
      if (row.y + h > SIZE) throw new Error(`print sheet is full at ${name}`);
      this.rows.push(row);
    }
    const { x, y } = row;
    row.x += w + gap;
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    c.scale(scale, scale);
    draw(c, fullW, fullH);
    c.restore();
    this.at[name] = [x, y, w, h];
  }

  /** A w by h metre sheet facing +z, showing one cell. */
  face(name: string, w: number, h: number): THREE.BufferGeometry {
    const [x, y, cw, ch] = this.at[name];
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < 4; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (cw - 2)) / SIZE, 1 - (y + 1 + (1 - uv.getY(i)) * (ch - 2)) / SIZE);
    return g;
  }
}

/**
 * Sign over the wall dispenser: a plain equipment schematic on laminate, line work and callouts in two greys, so
 * it reads as a clinic notice rather than an advert. The margin stays clear, as the panel is smaller than its plane.
 */
export function soakerSign(cost: number, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1050;
  canvas.height = 654;
  const c = canvas.getContext('2d')!;
  c.translate(75, 75);
  const [w, h] = [900, 504];
  const LINE = '#3a4341';
  const FAINT = 'rgba(58,67,65,0.35)';
  c.fillStyle = '#d6d3ca';
  c.fillRect(0, 0, w, h);
  // Drafting grid
  c.strokeStyle = 'rgba(70,80,78,0.08)';
  c.lineWidth = 1;
  for (let x = 24; x < w; x += 24) {
    c.beginPath();
    c.moveTo(x, 70);
    c.lineTo(x, 372);
    c.stroke();
  }
  for (let y = 70; y < 372; y += 24) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
  }
  c.fillStyle = '#56615e';
  c.fillRect(0, 0, w, 62);
  text(c, 'EQUIPMENT NOTICE  ·  WALL DISPENSER', 32, 42, 28, { w: 700, fill: '#e4e1d8', track: 0.05 });
  text(c, 'Staff use only', w - 32, 42, 24, { fill: '#d4d1c7', align: 'right' });

  // The sprayer in outline: pale fills, one line weight, the odd hatched section
  const outline = (x: number, y: number, pw: number, ph: number, r: number, fill = '#e7e4dc'): void => {
    c.beginPath();
    c.roundRect(x, y, pw, ph, r);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = LINE;
    c.lineWidth = 3;
    c.stroke();
  };
  c.save();
  c.transform(1, 0, -0.28, 1, 66, 0);
  outline(262, 236, 48, 98, 12, '#cfccc3');
  c.restore();
  outline(128, 204, 128, 52, 20, '#cfccc3');
  outline(236, 190, 268, 58, 14);
  outline(300, 116, 178, 78, 34, '#e9e6dc');
  outline(476, 138, 26, 34, 6, '#cfccc3');
  outline(498, 203, 240, 24, 10);
  outline(520, 226, 132, 34, 14, '#cfccc3');
  outline(730, 196, 40, 38, 6, '#cfccc3');
  c.save();
  c.beginPath();
  c.roundRect(300, 116, 178, 78, 34);
  c.clip();
  c.strokeStyle = FAINT;
  c.lineWidth = 2;
  for (let x = 260; x < 520; x += 12) {
    c.beginPath();
    c.moveTo(x, 200);
    c.lineTo(x + 90, 110);
    c.stroke();
  }
  c.restore();
  c.strokeStyle = LINE;
  c.lineWidth = 3;
  c.beginPath();
  c.arc(338, 252, 24, 0, Math.PI);
  c.stroke();
  // Centre line and an overall length dimension
  c.setLineDash([18, 6, 4, 6]);
  c.strokeStyle = FAINT;
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(110, 218);
  c.lineTo(790, 218);
  c.stroke();
  c.setLineDash([]);
  c.strokeStyle = LINE;
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(128, 352);
  c.lineTo(770, 352);
  for (const x of [128, 770]) {
    c.moveTo(x, 342);
    c.lineTo(x, 362);
  }
  c.stroke();
  text(c, '760 mm', 449, 346, 18, { fill: LINE, align: 'center' });
  // Numbered callouts
  const callouts: [number, number, number, number, string][] = [
    [389, 120, 420, 92, '1'], [600, 214, 640, 160, '2'], [586, 262, 640, 300, '3'], [180, 230, 140, 160, '4'],
  ];
  for (const [x, y, lx, ly, n] of callouts) {
    c.strokeStyle = LINE;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(lx, ly);
    c.stroke();
    c.fillStyle = '#d6d3ca';
    c.beginPath();
    c.arc(lx, ly, 13, 0, 7);
    c.fill();
    c.stroke();
    text(c, n, lx, ly + 6, 17, { w: 700, fill: LINE, align: 'center' });
  }
  const parts = ['1  Reservoir, 2.5 L', '2  Pump barrel', '3  Fore grip', '4  Stock'];
  parts.forEach((p, i) => text(c, p, 812, 104 + i * 30, 17, { fill: '#4b5553', align: 'right' }));

  c.fillStyle = 'rgba(58,67,65,0.5)';
  c.fillRect(32, 378, w - 64, 2);
  text(c, 'BLEACH SOAKER', 32, 432, 50, { w: 700, fill: '#2f3836' });
  text(c, 'Pump-action surface disinfection unit', 34, 470, 24, { fill: '#5a6462' });
  text(c, `$${cost}`, w - 32, 434, 56, { w: 700, fill: '#6a3a33', align: 'right' });
  text(c, 'COPAYS', w - 32, 470, 22, { w: 700, fill: '#6a3a33', align: 'right', track: 0.06 });
  age(c, w, h, 1.6);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

/** The clinic's name, as a cut-out for stacked letter faces. */
export function letterTexture(anisotropy: number, blur: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = blur ? 512 : 2048;
  c.height = c.width / 4;
  const ctx = c.getContext('2d')!;
  ctx.scale(c.width / 2048, c.width / 2048);
  const ink = '#fff';
  if (blur) {
    // Only the shadow lands on the canvas: its caster is drawn a canvas-width away (offsets ignore the scale)
    ctx.shadowColor = ink;
    ctx.shadowBlur = 11;
    ctx.shadowOffsetX = c.width;
    ctx.translate(-2048, 0);
  }
  cross(ctx, 190, 236, 270, ink);
  text(ctx, 'Eugeneland', 390, 300, 280, { w: 700, fill: ink, fit: 1600 });
  text(ctx, 'URGENT CARE CLINIC', 402, 440, 104, { w: 700, fill: ink, track: 0.09, fit: 1500 });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}
