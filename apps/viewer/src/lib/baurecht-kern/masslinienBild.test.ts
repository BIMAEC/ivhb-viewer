/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '@ifc-lite/renderer/core';
import { neben, beide, beschriftungsStelle, entflechte, entflechteBeschriftungen, imRahmen, schildBreite, schildVon, stelleImBild, stuecke, verdeckerAus, verdeckt } from './masslinienBild';

/** A wall: the square x = 0, y 0..10, z -5..5 (two triangles), seen from x = -20. */
const wand = { ifcType: 'IfcWall', positions: [0, 0, -5, 0, 10, -5, 0, 10, 5, 0, 0, 5], indices: [0, 1, 2, 0, 2, 3] };
const auge = { x: -20, y: 5, z: 0 };

describe('DAR.3 Masslinien: occlusion by the building', () => {
  it('hides a point behind the wall, not one in front or beside it', () => {
    const v = verdeckerAus([wand]);
    assert.equal(verdeckt(v, { x: 5, y: 5, z: 0 }, auge), true);
    assert.equal(verdeckt(v, { x: -5, y: 5, z: 0 }, auge), false);
    assert.equal(verdeckt(v, { x: 5, y: 5, z: 20 }, auge), false);
  });

  it('does not hide a line on the wall itself (spare 0.3 m)', () => {
    assert.equal(verdeckt(verdeckerAus([wand]), { x: 0.1, y: 5, z: 0 }, auge), false);
  });

  it('only the building hides: Site, terrain, windows and see-through parts do not', () => {
    for (const ifcType of ['IfcSite', 'IfcGeographicElement', 'IfcWindow', 'IfcSpace']) assert.equal(verdeckerAus([{ ...wand, ifcType }]).teile.length, 0, ifcType);
    assert.equal(verdeckerAus([{ ...wand, color: [1, 1, 1, 0.2] }]).teile.length, 0);
  });

  it('uses the origin of a mesh (viewer space = positions + origin)', () => {
    const v = verdeckerAus([{ ...wand, origin: [10, 0, 0] }]);
    assert.equal(verdeckt(v, { x: 5, y: 5, z: 0 }, auge), false);
    assert.equal(verdeckt(v, { x: 15, y: 5, z: 0 }, auge), true);
  });

  it('orthographic: parallel rays along the view direction', () => {
    const v = verdeckerAus([wand]);
    assert.equal(verdeckt(v, { x: 5, y: 5, z: 0 }, auge, { x: 1, y: 0, z: 0 }), true);
    assert.equal(verdeckt(v, { x: 5, y: 5, z: 0 }, auge, { x: 0, y: 0, z: 1 }), false);
  });

  it('splits a line into seen and hidden pieces; the label goes to the longest seen piece', () => {
    // from in front of the wall (x = -10) to behind it (x = 10), at the height of the eye
    const s = stuecke(verdeckerAus([wand]), { x: -10, y: 5, z: 0 }, { x: 10, y: 5, z: 0 }, auge, undefined, 20);
    assert.deepEqual(s.map((x) => x.sichtbar), [true, false]);
    assert.equal(s[0].a, 0);
    assert.equal(s.at(-1)!.b, 1);
    assert.ok(Math.abs(s[0].b - 0.525) < 1e-9, String(s[0].b));   // up to the wall (0.5) and the spare 0.3 m, half a step
    assert.ok(beschriftungsStelle(s) < 0.5);
    assert.equal(beschriftungsStelle([{ a: 0, b: 1, sichtbar: false }]), 0.5);
  });
});

describe('DAR.3 Masslinien: labels apart', () => {
  it('keeps labels that do not touch, moves one that covers another up or down', () => {
    const frei = entflechte([{ x: 0, y: 0, b: 80, h: 20 }, { x: 200, y: 0, b: 80, h: 20 }]);
    assert.deepEqual(frei, [{ x: 0, y: 0 }, { x: 200, y: 0 }]);
    const [a, b] = entflechte([{ x: 0, y: 0, b: 80, h: 20 }, { x: 10, y: 5, b: 80, h: 20 }]);
    assert.deepEqual(a, { x: 0, y: 0 });
    assert.equal(b.x, 10);
    assert.equal(b.y, 22);   // below the first: 20 high, 2 px air
  });

  it('three labels on one spot end up in a column, none covering another', () => {
    const s = [0, 1, 2].map(() => ({ x: 50, y: 100, b: 100, h: 20 }));
    const ys = entflechte(s).map((p) => p.y).sort((p, q) => p - q);
    assert.deepEqual(ys, [78, 100, 122]);
  });

  it('David 16.12.: many labels on one spot stay at their lines instead of a long column', () => {
    const s = Array.from({ length: 14 }, () => ({ x: 50, y: 100, b: 100, h: 20 }));
    assert.ok(entflechte(s).every((p) => Math.abs(p.y - 100) <= 44));
  });
});

describe('UI.1b: each label place goes to its own line', () => {
  it('the size of a label is that of its text; none without text', () => {
    assert.deepEqual(schildVon({ sx: 5, sy: 6, text: 'abc' }), { x: 5, y: 6, b: 33, h: 20 });
    assert.deepEqual(schildVon({ sx: 5, sy: 6, text: '' }), { x: 5, y: 6, b: 0, h: 0 });
  });

  it('moves the covering label of the same line, keeps the others; works on the lines themselves', () => {
    const l = [
      { key: 'a', sx: 0, sy: 0, text: 'Grenzabstand', lx: 0, ly: 0 },
      { key: 'b', sx: 500, sy: 0, text: 'fern', lx: 500, ly: 0 },
      { key: 'c', sx: 10, sy: 5, text: 'Gebäudeabstand', lx: 10, ly: 5 },
    ];
    entflechteBeschriftungen(l);
    assert.deepEqual(l.map((x) => [x.key, x.lx, x.ly]), [['a', 0, 0], ['b', 500, 0], ['c', 10, 22]]);
    // the anchor stays: only lx/ly change
    assert.deepEqual(l.map((x) => [x.sx, x.sy]), [[0, 0], [500, 0], [10, 5]]);
  });

  it('an empty list stays empty', () => {
    const l: Array<{ sx: number; sy: number; text: string; lx: number; ly: number }> = [];
    entflechteBeschriftungen(l);
    assert.equal(l.length, 0);
  });
});

describe('DAR.4 Beschriftung im Bild', () => {
  // a line on the screen from x = 0 to x = 1000 at y = 100; the picture (frame) is x 0..400
  const bei = (s: number) => ({ x: 1000 * s, y: 100 });
  const rahmen = { x0: 0, y0: 0, x1: 400, y1: 300 };
  const nah = (a: number, b: number, d = 0.02) => Math.abs(a - b) < d;

  it('splits the line into a piece in the frame and one outside', () => {
    const r = imRahmen(bei, rahmen);
    assert.deepEqual(r.map((x) => x.sichtbar), [true, false]);
    assert.ok(nah(r[0].b, 0.4));
  });

  it('a point off the screen (null) is outside', () => {
    assert.deepEqual(imRahmen(() => null, rahmen, 4).map((x) => x.sichtbar), [false]);
  });

  it('puts the label in the picture when the middle of the line is outside (Waldabstandslinie)', () => {
    const s = stelleImBild(undefined, imRahmen(bei, rahmen));
    assert.ok(nah(s, 0.2), String(s));          // middle of 0..0.4, not 0.5
    assert.ok(bei(s).x <= 400);
  });

  it('prefers the piece both seen and in the picture', () => {
    // the building hides 0..0.25: seen and in the picture is 0.25..0.4
    const gesehen = [{ a: 0, b: 0.25, sichtbar: false }, { a: 0.25, b: 1, sichtbar: true }];
    assert.ok(nah(stelleImBild(gesehen, imRahmen(bei, rahmen)), 0.325));
  });

  it('a line hidden in the picture: the label in the picture all the same; a line all in the picture: as before', () => {
    const versteckt = [{ a: 0, b: 0.5, sichtbar: false }, { a: 0.5, b: 1, sichtbar: true }];
    assert.ok(nah(stelleImBild(versteckt, imRahmen(bei, rahmen)), 0.2));
    const ganz = imRahmen((s) => ({ x: 100 + 200 * s, y: 100 }), rahmen);
    assert.equal(stelleImBild(undefined, ganz), 0.5);
    assert.equal(stelleImBild([{ a: 0, b: 1, sichtbar: true }], ganz), 0.5);
  });

  it('beide: the pieces of two lists', () => {
    const b = beide([{ a: 0, b: 0.5, sichtbar: true }, { a: 0.5, b: 1, sichtbar: false }], [{ a: 0, b: 0.3, sichtbar: false }, { a: 0.3, b: 1, sichtbar: true }]);
    assert.deepEqual(b.map((x) => [x.a, x.b, x.sichtbar]), [[0, 0.3, false], [0.3, 0.5, true], [0.5, 1, false]]);
    assert.equal(beschriftungsStelle(b), 0.4);
  });

  it('labels moved apart keep the gap asked for (4 px: 24 between two labels of 20)', () => {
    const l = [{ sx: 0, sy: 0, text: '8,68 m (Soll 8,50 m)', lx: 0, ly: 0 }, { sx: 0, sy: 0, text: '8,68 m (Soll 13,50 m)', lx: 0, ly: 0 }];
    entflechteBeschriftungen(l, 4);
    assert.equal(Math.abs(l[1].ly - l[0].ly), 24);
  });
});

describe('DAR.5 Bildzeit und Schildbreite', () => {
  const rahmen = { x0: 0, y0: 0, x1: 400, y1: 300 };
  it('a line with both ends in the frame needs 2 points, not 49', () => {
    let n = 0;
    const r = imRahmen((s) => { n++; return { x: 100 + 200 * s, y: 100 }; }, rahmen);
    assert.deepEqual(r, [{ a: 0, b: 1, sichtbar: true }]);
    assert.equal(n, 2);
  });
  it('a line leaving the frame is still sampled (49 points + the 2 ends)', () => {
    let n = 0;
    const r = imRahmen((s) => { n++; return { x: 1000 * s, y: 100 }; }, rahmen);
    assert.deepEqual(r.map((x) => x.sichtbar), [true, false]);
    assert.equal(n, 51);
  });
  it('an end behind the camera (null) is not in the frame, even with the other end inside', () => {
    const r = imRahmen((s) => (s === 1 ? null : { x: 100, y: 100 }), rahmen, 4);
    assert.deepEqual(r.map((x) => x.sichtbar), [true, false]);
  });
  it('schildBreite: one rule for the frame, the drawing and entflechte', () => {
    assert.equal(schildBreite(''), 0);
    assert.equal(schildBreite('8,68 m'), 6 * 7 + 12);
    assert.equal(schildVon({ sx: 0, sy: 0, text: '8,68 m' }).b, schildBreite('8,68 m'));
  });
});

describe('TST.6 imRahmen: Annahme hinter der Abkürzung «beide Enden im Bild»', () => {
  const rahmen = { x0: 0, y0: 0, x1: 400, y1: 300 };
  // Die Abkürzung (DAR.5) tastet nicht ab, wenn beide Enden im Bild liegen. Eine Mitte, die null ist (hinter der Kamera), bliebe
  // dann unbemerkt. Dieser Test hält fest, dass imRahmen sie nicht sucht: die Annahme liegt bei der Projektion.
  it('beide Enden im Bild, Mitte null (simuliert): kein Abtasten, die ganze Linie gilt als sichtbar', () => {
    let n = 0;
    const r = imRahmen((s) => { n++; return s === 0 || s === 1 ? { x: 100 + 200 * s, y: 100 } : null; }, rahmen);
    assert.deepEqual(r, [{ a: 0, b: 1, sichtbar: true }]);
    assert.equal(n, 2);
  });
  // Mit projectToScreen (packages/renderer/src/camera-projection.ts:100-112) kommt der Fall nicht vor: clipW und clipZ sind entlang
  // einer Strecke linear; sind sie an beiden Enden gültig (clipW > 0, ndcZ in [-1, 1]), dann auch an jedem Punkt dazwischen.
  // Darum ist eine Mitte null nur möglich, wenn schon ein Ende null ist, und dann tastet imRahmen ab.
  it('mit der echten Kamera: beide Enden nicht null, dann ist kein Punkt dazwischen null', () => {
    const c = new Camera();
    c.setAspect(400 / 300); c.setPosition(-20, 5, 0); c.setTarget(0, 5, 0);
    let z = 12345;
    const zufall = () => { z = (z * 1103515245 + 12345) % 2147483648; return z / 2147483648; };
    const punkt = () => ({ x: -60 + 120 * zufall(), y: -55 + 120 * zufall(), z: -60 + 120 * zufall() });
    let beideDa = 0, einEndeNull = 0;
    for (let i = 0; i < 2000; i++) {
      const p = punkt(), q = punkt();
      const bei = (s: number) => c.projectToScreen({ x: p.x + (q.x - p.x) * s, y: p.y + (q.y - p.y) * s, z: p.z + (q.z - p.z) * s }, 400, 300);
      const a = bei(0), b = bei(1);
      if (!a || !b) { if (!!a !== !!b) einEndeNull++; continue; }
      beideDa++;
      for (let k = 1; k < 48; k++) assert.ok(bei(k / 48), `Strecke ${i}: Punkt ${k}/48 null, obwohl beide Enden projiziert werden`);
    }
    assert.ok(beideDa > 100, `genug Strecken mit beiden Enden (${beideDa})`);
    assert.ok(einEndeNull > 100, `genug Strecken durch die Ebene der Kamera (${einEndeNull})`);
  });
});

it('neben: waagrechte Linie → Etikett darüber, senkrechte → rechts daneben, Linie bleibt frei', () => {
  assert.deepEqual(neben(100, 0, 'ab'), { x: 0, y: -16 });
  assert.deepEqual(neben(0, 100, 'ab'), { x: 19, y: 0 });
  assert.deepEqual(neben(20, 12, '0,45 m bis Baulinie (eingehalten)'), { x: 0, y: -22 });
  assert.deepEqual(neben(10, 0, ''), { x: 0, y: 0 });
});
