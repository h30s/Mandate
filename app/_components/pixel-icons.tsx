interface PixelGridProps {
  rows: string[];
  palette: Record<string, string>;
  size?: number;
  className?: string;
}

/**
 * Renders a grid of characters as crisp square pixels — '.' is transparent,
 * any other character looks itself up in `palette` for a fill color.
 * This is how every icon/mascot below is drawn: no external image assets,
 * no network fetch, just inline SVG rects.
 */
function PixelGrid({ rows, palette, size = 32, className }: PixelGridProps) {
  const cols = Math.max(...rows.map((r) => r.length));
  const cellRects: React.ReactNode[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || !ch || !palette[ch]) continue;
      cellRects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={palette[ch]} />);
    }
  });

  return (
    <svg
      viewBox={`0 0 ${cols} ${rows.length}`}
      width={size}
      height={size}
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {cellRects}
    </svg>
  );
}

const INK = '#1c1f26';
const ACCENT = '#4f46e5';
const OK = '#15803d';
const PAPER = '#faf6ec';

export function PixelShield({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '.KKKKKKKKKK.',
    'KAAAAAAAAAAK',
    'KAAAAAAAAAAK',
    'KAAKKKKKKAAK',
    'KAAKPPPPKAAK',
    'KAAKPKKPKAAK',
    'KAAKPPPPKAAK',
    '.KAAKKKKAAK.',
    '.KAAAAAAAK.',
    '..KAAAAAK..',
    '...KAAAK...',
    '....KAK....',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: ACCENT, P: PAPER }} size={size} className={className} />;
}

export function PixelBolt({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '.....KK.',
    '....KAAK',
    '...KAAK.',
    '..KAAK..',
    '.KAAKKKK',
    'KAAAAAAK',
    '...KAAK.',
    '..KAAK..',
    '.KAAK...',
    'KAAK....',
    'KAK.....',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: '#d97706' }} size={size} className={className} />;
}

export function PixelHandshake({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    'KK.....KK',
    'KAK...KAK',
    'KAAK.KAAK',
    '.KAAAAAK.',
    '..KAAAAK.',
    '.KAAKAAAK',
    'KAAK.KAAK',
    'KAK...KAK',
    'KK.....KK',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: ACCENT }} size={size} className={className} />;
}

export function PixelScroll({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '.KKKKKKKK.',
    'KPPPPPPPPK',
    'KPKKKKKKPK',
    'KPKKKKKKPK',
    'KPKKKKKKPK',
    'KPKKKKKKPK',
    'KPKKKKKKPK',
    'KPPPPPPPPK',
    '.KKKKKKKK.',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, P: PAPER }} size={size} className={className} />;
}

export function PixelLock({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '..KKKK..',
    '.KAAAAK.',
    '.KA..AK.',
    'KKKKKKKK',
    'KAAAAAAK',
    'KAAKKAAK',
    'KAAKKAAK',
    'KAAAAAAK',
    'KKKKKKKK',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: ACCENT }} size={size} className={className} />;
}

export function PixelPause({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    'KK.KK',
    'KA.AK',
    'KA.AK',
    'KA.AK',
    'KA.AK',
    'KK.KK',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: '#d97706' }} size={size} className={className} />;
}

export function PixelCheck({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '.......K',
    '......KO',
    '.....KO.',
    'K....KO.',
    'KO..KO..',
    '.KO.KO..',
    '..KOKO..',
    '...KO...',
    '...K....',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, O: OK }} size={size} className={className} />;
}

export function PixelCoin({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '.KKKKKK.',
    'KAAAAAAK',
    'KAKKKKAK',
    'KAKAAKAK',
    'KAKAAKAK',
    'KAKKKKAK',
    'KAAAAAAK',
    '.KKKKKK.',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: '#d97706' }} size={size} className={className} />;
}

export function PixelRepeat({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '.KKKKKAK',
    'KAAAAAKK',
    'KA...AK.',
    'KA...AK.',
    '.KA...AK',
    '.KA...AK',
    '.KAAAAAK',
    'KAKKKKK.',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: ACCENT }} size={size} className={className} />;
}

export function PixelLink({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '.KKK....',
    'KAAAK...',
    'KAKAKKK.',
    'KAKAAAK.',
    '.KKAAAK.',
    '.KAAAKAK',
    '.KAAAKAK',
    '...KAAAK',
    '....KKK.',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: ACCENT }} size={size} className={className} />;
}

export function PixelEye({ size = 32, className }: { size?: number; className?: string }) {
  const rows = [
    '..KKKKKK..',
    '.KAAAAAAK.',
    'KAAKKKKAAK',
    'KAKOOOOKAK',
    'KAKOKKOKAK',
    'KAKOOOOKAK',
    'KAAKKKKAAK',
    '.KAAAAAAK.',
    '..KKKKKK..',
  ];
  return <PixelGrid rows={rows} palette={{ K: INK, A: '#f1efe6', O: ACCENT }} size={size} className={className} />;
}

/** Hero mascot: a small pixel-art agent character holding a receipt scroll. */
export function PixelAgentMascot({ size = 200, className }: { size?: number; className?: string }) {
  const rows = [
    '......KKKKKKKK......',
    '....KKAAAAAAAAKK....',
    '...KAAOOAAAAOOAAK...',
    '...KAAOKAAAAKOAAK...',
    '...KAAOOAAAAOOAAK...',
    '...KAAAAKKKKAAAAK...',
    '....KAAAAAAAAAAK....',
    '.....KKAAAAAAKK.....',
    '..KKK..KAAAAK..KKK..',
    '.KPPPK.KKAAKK.KPPPK.',
    '.KPPPKK......KKPPPK.',
    '.KPPPKAAKKKKAAKPPPK.',
    '..KKK.KAPPPPAK.KKK..',
    '......KAPPPPAK......',
    '......KAPPPPAK......',
    '.......KAAAAK.......',
    '.......KA..AK.......',
    '......KAK..KAK......',
    '......KKK..KKK......',
  ];
  return (
    <PixelGrid
      rows={rows}
      palette={{ K: INK, A: ACCENT, O: PAPER, P: '#fde68a' }}
      size={size}
      className={className}
    />
  );
}
