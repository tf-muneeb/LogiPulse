/**
 * Flat delivery illustrations for the landing page, drawn in SVG so they stay sharp, weigh a few KB
 * and follow the theme: scenery uses theme tokens, people and vehicles use fixed colours so they
 * read the same on light and dark backgrounds. All decorative (aria-hidden); text carries meaning.
 */
import { AREAS } from "@/lib/geo";

// Fixed character palette.
const SKIN = "#c98b65";
const SKIN_2 = "#8d5a3b";
const NAVY = "#2b3448";
const NAVY_DARK = "#1b2130";
const SHOE = "#11151c";
const KRAFT = "#c8915c";
const TAPE = "#a7733f";
const LIME = "#c6f13c";
const LIME_DARK = "#9fca1c";
const TYRE = "#1d2026";
const HUB = "#9aa1ab";

function Parcel({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={4} fill={KRAFT} />
      <rect x={x} y={y} width={w} height={h * 0.22} rx={4} fill={TAPE} opacity={0.35} />
      <rect x={x + w / 2 - 5} y={y} width={10} height={h} fill={TAPE} opacity={0.55} />
    </g>
  );
}

function Wheel({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={TYRE} />
      <circle cx={cx} cy={cy} r={r * 0.45} fill={HUB} />
      <circle cx={cx} cy={cy} r={r * 0.15} fill={TYRE} />
    </g>
  );
}

/** Courier in a cap, standing and holding a parcel at chest height. Feet at (x, groundY). */
function Courier({ x, groundY, flip }: { x: number; groundY: number; flip?: boolean }) {
  const g = groundY;
  return (
    <g transform={flip ? `translate(${2 * x} 0) scale(-1 1)` : undefined}>
      {/* legs + shoes */}
      <rect x={x - 22} y={g - 104} width={18} height={100} rx={8} fill={NAVY_DARK} />
      <rect x={x + 4} y={g - 104} width={18} height={100} rx={8} fill={NAVY_DARK} />
      <rect x={x - 28} y={g - 10} width={26} height={11} rx={5} fill={SHOE} />
      <rect x={x + 2} y={g - 10} width={26} height={11} rx={5} fill={SHOE} />
      {/* torso with a lime stripe */}
      <rect x={x - 32} y={g - 206} width={64} height={110} rx={22} fill={NAVY} />
      <rect x={x - 32} y={g - 150} width={64} height={9} fill={LIME} />
      {/* neck + head + cap */}
      <rect x={x - 7} y={g - 222} width={14} height={20} rx={5} fill={SKIN_2} />
      <circle cx={x} cy={g - 238} r={24} fill={SKIN} />
      <path d={`M${x - 25} ${g - 240} a25 25 0 0 1 50 0 z`} fill={LIME} />
      <rect x={x - 2} y={g - 246} width={42} height={8} rx={4} fill={LIME_DARK} />
      <circle cx={x + 9} cy={g - 232} r={2.6} fill={NAVY_DARK} />
      {/* parcel held in front, hands on the sides */}
      <rect x={x + 10} y={g - 196} width={34} height={20} rx={10} fill={NAVY} transform={`rotate(28 ${x + 10} ${g - 196})`} />
      <Parcel x={x + 6} y={g - 186} w={74} h={58} />
      <circle cx={x + 6} cy={g - 156} r={9} fill={SKIN} />
      <circle cx={x + 80} cy={g - 156} r={9} fill={SKIN} />
    </g>
  );
}

/** A customer with arms out, ready to receive. Feet at (x, groundY). */
function Customer({ x, groundY }: { x: number; groundY: number }) {
  const g = groundY;
  return (
    <g>
      <rect x={x - 20} y={g - 100} width={17} height={96} rx={8} fill="#3f4a5e" />
      <rect x={x + 3} y={g - 100} width={17} height={96} rx={8} fill="#3f4a5e" />
      <rect x={x - 26} y={g - 10} width={24} height={11} rx={5} fill={SHOE} />
      <rect x={x + 2} y={g - 10} width={24} height={11} rx={5} fill={SHOE} />
      <path d={`M${x - 34} ${g - 96} q0 -100 34 -104 q34 4 34 104 z`} fill="#e6e9ef" />
      <rect x={x - 6} y={g - 214} width={12} height={18} rx={5} fill={SKIN_2} />
      <path d={`M${x - 26} ${g - 226} q0 -38 26 -38 q26 0 26 38 q0 34 -8 44 h-36 q-8 -10 -8 -44z`} fill="#2a1d17" />
      <circle cx={x} cy={g - 232} r={20} fill={SKIN} />
      <path d={`M${x - 22} ${g - 238} q4 -26 24 -24 q18 2 20 22 q-22 -6 -44 2z`} fill="#2a1d17" />
      <rect x={x - 60} y={g - 176} width={46} height={16} rx={8} fill="#e6e9ef" transform={`rotate(-14 ${x - 14} ${g - 168})`} />
      <circle cx={x - 60} cy={g - 160} r={8} fill={SKIN} />
    </g>
  );
}

/** Rider on a lime scooter with a parcel on the rear rack. Wheels sit on groundY. */
function ScooterRider({ x, groundY }: { x: number; groundY: number }) {
  const g = groundY;
  const r = 27;
  return (
    <g>
      {/* speed lines */}
      <g stroke="currentColor" className="text-line-strong" strokeWidth={5} strokeLinecap="round">
        <path d={`M${x - 150} ${g - 70} h46`} />
        <path d={`M${x - 168} ${g - 46} h60`} />
        <path d={`M${x - 140} ${g - 22} h34`} />
      </g>
      {/* parcel on the rack */}
      <Parcel x={x - 92} y={g - 128} w={58} h={50} />
      {/* rear body, deck, front shield, handlebar */}
      <path d={`M${x - 100} ${g - 30} q0 -46 50 -48 h62 q14 0 14 14 v34 z`} fill={LIME} />
      <rect x={x - 46} y={g - 90} width={64} height={13} rx={6} fill={NAVY_DARK} />
      <path d={`M${x + 24} ${g - 26} h46 l26 -96 h-16 z`} fill={LIME_DARK} />
      <path d={`M${x + 60} ${g - 124} l26 -6`} stroke={NAVY_DARK} strokeWidth={7} strokeLinecap="round" />
      <rect x={x - 54} y={g - 40} width={130} height={14} rx={7} fill={LIME_DARK} />
      <Wheel cx={x - 60} cy={g - r} r={r} />
      <Wheel cx={x + 82} cy={g - r} r={r} />
      {/* rider */}
      <rect x={x - 26} y={g - 104} width={60} height={20} rx={10} fill={NAVY_DARK} />
      <rect x={x + 18} y={g - 104} width={18} height={66} rx={8} fill={NAVY_DARK} />
      <rect x={x + 14} y={g - 46} width={30} height={10} rx={5} fill={SHOE} />
      <rect x={x - 32} y={g - 196} width={52} height={100} rx={20} fill={NAVY} transform={`rotate(10 ${x} ${g - 146})`} />
      <rect x={x + 4} y={g - 176} width={72} height={16} rx={8} fill={NAVY} transform={`rotate(24 ${x + 4} ${g - 168})`} />
      <circle cx={x + 70} cy={g - 132} r={8} fill={SKIN} />
      <circle cx={x + 2} cy={g - 218} r={21} fill={SKIN} />
      <path d={`M${x - 22} ${g - 216} a24 24 0 0 1 48 -4 l-2 8 h-46 z`} fill={LIME} />
      <rect x={x + 6} y={g - 214} width={22} height={7} rx={3} fill={LIME_DARK} />
    </g>
  );
}

function Van({ x, groundY }: { x: number; groundY: number }) {
  const g = groundY;
  return (
    <g>
      <rect x={x} y={g - 128} width={150} height={98} rx={12} fill={LIME} />
      <path d={`M${x + 150} ${g - 108} h34 q12 0 18 12 l18 34 v32 h-70 z`} fill={LIME_DARK} />
      <path d={`M${x + 158} ${g - 98} h22 q8 0 12 8 l12 24 h-46 z`} className="fill-surface" />
      <rect x={x + 14} y={g - 112} width={92} height={26} rx={6} fill="#ffffff" opacity={0.55} />
      <text x={x + 60} y={g - 94} textAnchor="middle" fontSize={13} fontWeight={800} fill="#11150a" fontFamily="var(--font-sans)">
        LOGIPULSE
      </text>
      <rect x={x - 4} y={g - 36} width={228} height={12} rx={6} fill={LIME_DARK} />
      <Wheel cx={x + 40} cy={g - 24} r={24} />
      <Wheel cx={x + 180} cy={g - 24} r={24} />
    </g>
  );
}

function Pin({ x, y, s = 1, className }: { x: number; y: number; s?: number; className: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} className={className}>
      <path d="M0 0 c-14 0 -24 10 -24 24 c0 18 24 40 24 40 s24 -22 24 -40 c0 -14 -10 -24 -24 -24z" fill="currentColor" />
      <circle cx={0} cy={23} r={9} className="fill-surface" />
    </g>
  );
}

/** Hero: courier with a parcel by the van, a scooter rider heading out, pins joined by dashed routes. */
export function HeroScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 640 540" className={className} aria-hidden>
      <path
        d="M118 112 C 196 30, 352 18, 470 64 C 588 110, 640 230, 604 344 C 568 458, 430 520, 300 506 C 168 492, 54 424, 34 306 C 18 214, 58 160, 118 112 Z"
        className="fill-accent/25"
      />
      {/* big location pin */}
      <g transform="translate(330 76)">
        <path d="M0 0 c-74 0 -128 54 -128 124 c0 94 128 214 128 214 s128 -120 128 -214 c0 -70 -54 -124 -128 -124z" className="fill-line-strong" />
        <circle cx={0} cy={122} r={50} className="fill-bg" />
      </g>
      {/* dashed routes to small pins */}
      <path d="M86 300 C 96 210, 170 160, 230 168" className="stroke-muted" strokeWidth={3} strokeDasharray="2 10" strokeLinecap="round" fill="none" />
      <path d="M440 120 C 520 70, 590 120, 590 210" className="stroke-muted" strokeWidth={3} strokeDasharray="2 10" strokeLinecap="round" fill="none" />
      <Pin x={86} y={290} s={0.9} className="text-ink" />
      <Pin x={590} y={204} s={0.9} className="text-accent-text" />
      {/* ground */}
      <path d="M40 476 H 620" className="stroke-line-strong" strokeWidth={4} strokeLinecap="round" />
      <Van x={70} groundY={476} />
      <Courier x={250} groundY={476} />
      <ScooterRider x={470} groundY={476} />
    </svg>
  );
}

/** Who we are: a courier handing a parcel to a customer on their doorstep. */
export function HandoverScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 420" className={className} aria-hidden>
      <rect x={20} y={40} width={480} height={360} rx={40} className="fill-accent/20" />
      {/* doorway */}
      <rect x={300} y={90} width={150} height={270} rx={10} className="fill-surface-3" />
      <rect x={318} y={108} width={114} height={252} rx={6} className="fill-line-strong" />
      <circle cx={418} cy={240} r={6} className="fill-surface" />
      <path d="M40 360 H 480" className="stroke-line-strong" strokeWidth={4} strokeLinecap="round" />
      <Courier x={160} groundY={360} />
      <Customer x={340} groundY={360} />
      {/* tick bubble */}
      <g transform="translate(258 92)">
        <circle r={26} className="fill-ok" />
        <path d="M-11 0 l7 8 l15 -16" stroke="#fff" strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** Delivered carefully: the recipient's phone with the 4-digit code, and a sealed parcel. */
export function ProofScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 420" className={className} aria-hidden>
      <path d="M70 90 C 150 20, 360 20, 450 90 C 520 150, 500 330, 400 380 C 300 430, 130 400, 70 320 C 20 250, 20 140, 70 90Z" className="fill-accent/20" />
      <Parcel x={70} y={250} w={140} h={110} />
      {/* phone */}
      <g transform="translate(250 60)">
        <rect width={170} height={310} rx={26} fill={NAVY_DARK} />
        <rect x={10} y={14} width={150} height={282} rx={18} className="fill-surface" />
        <rect x={60} y={24} width={50} height={8} rx={4} className="fill-line-strong" />
        <text x={85} y={78} textAnchor="middle" fontSize={13} fontWeight={600} className="fill-muted" fontFamily="var(--font-sans)">
          Delivery code
        </text>
        {"7319".split("").map((d, i) => (
          <g key={i} transform={`translate(${22 + i * 33} 96)`}>
            <rect width={28} height={40} rx={7} className="fill-surface-2 stroke-line-strong" strokeWidth={1.5} />
            <text x={14} y={28} textAnchor="middle" fontSize={22} fontWeight={700} className="fill-ink" fontFamily="var(--font-mono)">
              {d}
            </text>
          </g>
        ))}
        <circle cx={85} cy={206} r={34} fill={LIME} />
        <path d="M70 206 l10 11 l21 -23" stroke="#11150a" strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <text x={85} y={268} textAnchor="middle" fontSize={14} fontWeight={700} className="fill-ink" fontFamily="var(--font-sans)">
          Delivered
        </text>
      </g>
      {/* shield */}
      <g transform="translate(150 150)">
        <path d="M0 -44 l40 14 v30 c0 30 -22 48 -40 56 c-18 -8 -40 -26 -40 -56 v-30 z" className="fill-ink" />
        <path d="M-14 4 l10 11 l20 -22" stroke={LIME} strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** Rider recruitment: the scooter rider on their own. */
export function RiderScene({ className }: { className?: string }) {
  return (
    <svg viewBox="40 150 360 300" className={className} aria-hidden>
      <circle cx={230} cy={300} r={140} className="fill-accent/25" />
      <path d="M50 420 H 390" className="stroke-line-strong" strokeWidth={4} strokeLinecap="round" />
      <ScooterRider x={230} groundY={420} />
    </svg>
  );
}

// Service-area map: real area coordinates projected onto a stylised Karachi outline.
const LNG = [66.97, 67.21];
const LAT = [24.78, 24.96];
const px = (lng: number) => 40 + ((lng - LNG[0]) / (LNG[1] - LNG[0])) * 520;
const py = (lat: number) => 360 - ((lat - LAT[0]) / (LAT[1] - LAT[0])) * 320;

export function NetworkMap({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 600 400" className={className} aria-hidden>
      <rect width={600} height={400} rx={28} className="fill-surface-2" />
      {/* sea along the south-west */}
      <path d="M0 270 C 80 300, 150 360, 210 400 L0 400 Z" className="fill-info/15" />
      <path d="M0 270 C 80 300, 150 360, 210 400" className="stroke-info/40" strokeWidth={2} fill="none" />
      {/* faint road grid */}
      <g className="stroke-line" strokeWidth={6} strokeLinecap="round" fill="none">
        <path d="M60 330 C 200 300, 330 220, 560 120" />
        <path d="M120 360 C 220 260, 260 170, 300 40" />
        <path d="M40 200 H 560" />
        <path d="M330 380 C 360 280, 450 220, 580 230" />
      </g>
      {AREAS.map((a, i) => (
        <g key={a.name} transform={`translate(${px(a.lng)} ${py(a.lat)})`}>
          <circle r={14} className="fill-accent/30" />
          <circle r={6} className={i % 4 === 0 ? "fill-ink" : "fill-accent-text"} />
        </g>
      ))}
    </svg>
  );
}
