/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DAR.5: how the dimension lines and their labels are drawn over the 3D view (taken out of IvhbRueckmeldung, `Masslinien3D`, so the
 * drawing can be tested without a browser). Where the lines and labels are is decided there; here they are only drawn.
 */

import { SCHILD_HOEHE, schildBreite } from './masslinienBild';

export type Bildlinie = {
  key: string; x1: number; y1: number; x2: number; y2: number; text: string; farbe: string; textFarbe: string; nurText?: boolean; pfad?: string; gestrichelt?: boolean; /** DAR.9: a body, filled as one */ koerper?: true;
  /** David 18.12.: die Fläche ist zum Teil vom Gebäude verdeckt: Pfad der Teile, die man sieht (leer: nichts); der Rest ist blasser. */
  sicht?: string;
  /** DAR.3 (A3): the line in pieces seen and hidden by the building (only when a piece is hidden). */
  teile?: Array<{ x1: number; y1: number; x2: number; y2: number; sichtbar: boolean }>;
  /** DAR.3 (A2): the place of the label on the line (sx, sy) and where it is drawn (lx, ly), moved apart from others. */
  sx: number; sy: number; lx: number; ly: number;
  /** DAR.3 (A3): the building hides the whole line; its label is drawn faint too. */
  ganzVerdeckt?: boolean;
  /** KOR.4: Ringe nur als Kanten (ohne Füllung) */
  kante?: boolean;
  /** LEN.2: hervorgehobene Seite bzw. dünner Umriss des Rechtecks */
  dick?: true; duenn?: true;
  satt?: true;
  /** David 17.12.: nur ein Hauch Fläche, ohne Rand */
  blass?: true;
  /** KOR.4 (David 12.12.), David 02.01.2027: Schild und Linie sind klickbar (Zoom auf einen Problemfall, Kachel der Messung öffnen) */
  klick?: () => void;
};
/** DAR.3 (A3): opacity of a piece the building hides. */
export const VERDECKT_DECKKRAFT = 0.35;
/** DAR.3 (A3): opacity of the label of a line the building hides entirely (still readable). */
export const VERDECKT_SCHILD = 0.55;
/** David 18.12.: Anteil der Deckkraft, den eine vom Gebäude verdeckte Fläche behält. */
export const VERDECKT_FLAECHE = 0.25;

export function MasslinienSvg({ bild, klammer, rad }: { /** Mausrad über einer klickbaren Messung: weiter an die 3D-Ansicht */ rad?: (e: WheelEvent) => void; bild: readonly Bildlinie[]; /** UI.4: CSS clip-path auf das 3D-Fenster, damit nichts ins Seitenpanel ragt */ klammer?: string }) {
  return (
    <svg className="pointer-events-none fixed inset-0 z-[35] h-full w-full" style={klammer ? { clipPath: klammer } : undefined}>
      {/* DAR.4: first the lines and areas of all items, then all labels on top: an area drawn later no longer covers an earlier label */}
      {bild.map((l, ix) => {
        const lang = Math.hypot(l.x2 - l.x1, l.y2 - l.y1) || 1;
        // Short ticks across the line at both ends.
        const nx = (-(l.y2 - l.y1) / lang) * 6;
        const ny = ((l.x2 - l.x1) / lang) * 6;
        // A3: a piece the building hides is faint and dashed
        const verdecktAm = (ende: 0 | 1) => l.teile && !(ende === 0 ? l.teile[0] : l.teile.at(-1))!.sichtbar;
        const blass = (aus?: boolean) => (aus ? { strokeOpacity: VERDECKT_DECKKRAFT } : {});
        return (
          <g key={`${l.key}-linie`} stroke={l.farbe} strokeWidth={l.dick ? 5 : l.duenn ? 1 : 2}>
            {l.pfad && l.sicht !== undefined && !l.koerper && (() => {
              const v = l.satt ? 0.35 : 0.15, h = v * VERDECKT_FLAECHE, s = 1 - (1 - v) / (1 - h);
              return (
                <>
                  <clipPath id={`sicht-${ix}`}><path d={l.sicht} /></clipPath>
                  <path d={l.pfad} fill={l.kante ? 'none' : l.farbe} fillOpacity={h} fillRule="evenodd" strokeWidth={l.kante ? 1.5 : undefined} strokeOpacity={VERDECKT_DECKKRAFT * VERDECKT_FLAECHE + 0.1} {...(l.blass ? { stroke: 'none' } : {})} />
                  <g clipPath={`url(#sicht-${ix})`}><path d={l.pfad} fill={l.kante ? 'none' : l.farbe} fillOpacity={s} fillRule="evenodd" strokeWidth={l.kante ? 1.5 : undefined} {...(l.blass ? { stroke: 'none' } : {})} /></g>
                </>
              );
            })()}
            {l.pfad && !(l.sicht !== undefined && !l.koerper) && <path d={l.pfad} fill={l.kante ? 'none' : l.farbe} fillOpacity={l.satt || l.koerper ? 0.35 : 0.15} strokeWidth={l.kante ? 1.5 : undefined} fillRule={l.koerper ? 'nonzero' : 'evenodd'} {...(l.koerper || l.blass ? { stroke: 'none' } : {})} />}
            {!l.nurText && (
              <>
                {l.teile
                  ? l.teile.map((t, i) => (
                    <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeDasharray={!t.sichtbar ? '4 4' : l.gestrichelt ? '6 4' : undefined} {...blass(!t.sichtbar)} />
                  ))
                  : <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeDasharray={l.gestrichelt ? '6 4' : undefined} />}
                {/* unsichtbare, breitere Linie: so ist auch die Messlinie gut zu treffen */}
                {l.klick && <line data-testid="messlinie-klick" x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="transparent" strokeWidth={14} style={{ pointerEvents: 'stroke', cursor: 'pointer' }} onClick={l.klick} onWheel={(e) => rad?.(e.nativeEvent)} />}
                <line x1={l.x1 - nx} y1={l.y1 - ny} x2={l.x1 + nx} y2={l.y1 + ny} {...blass(verdecktAm(0))} />
                <line x1={l.x2 - nx} y1={l.y2 - ny} x2={l.x2 + nx} y2={l.y2 + ny} {...blass(verdecktAm(1))} />
              </>
            )}
          </g>
        );
      })}
      {bild.map((l) => {
        const breit = schildBreite(l.text);
        const verschoben = Math.abs(l.ly - l.sy) > 1;
        return (
          <g key={`${l.key}-schild`} stroke={l.farbe} strokeWidth={2} {...(l.klick ? { style: { pointerEvents: 'auto' as const, cursor: 'pointer' }, onClick: l.klick, onWheel: (e: React.WheelEvent) => rad?.(e.nativeEvent) } : {})}>
            {/* A2: a moved label keeps a thin line to its place on the measuring line */}
            {l.text !== '' && verschoben && <line x1={l.sx} y1={l.sy} x2={l.lx} y2={l.ly + (l.ly > l.sy ? -SCHILD_HOEHE / 2 : SCHILD_HOEHE / 2)} strokeWidth={1} />}
            {l.text !== '' && <rect opacity={l.ganzVerdeckt ? VERDECKT_SCHILD : undefined} x={l.lx - breit / 2} y={l.ly - SCHILD_HOEHE / 2} width={breit} height={SCHILD_HOEHE} rx={4} fill={l.farbe} stroke="none" />}
            <text opacity={l.ganzVerdeckt ? VERDECKT_SCHILD : undefined} x={l.lx} y={l.ly + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill={l.textFarbe} stroke="none">{l.text}</text>
          </g>
        );
      })}
    </svg>
  );
}
