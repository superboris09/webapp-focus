type ForestSceneProps = {
  night: boolean
  revealed?: boolean
}

function palette(night: boolean, revealed: boolean) {
  if (night && revealed) {
    return {
      skyTop: '#0b3a2c',
      skyBottom: '#041b13',
      hillFar: '#145544',
      hillNear: '#1e6b52',
      tree: '#0a2c22',
      treeLit: '#2f8f6d',
      ground: '#07241b',
      glow: '#f2cc5a',
      mist: 'rgba(105, 219, 178, 0.18)',
      desk: '#c9a15a',
      paper: '#fcf6e4',
    }
  }
  if (night) {
    return {
      skyTop: '#07241b',
      skyBottom: '#04140f',
      hillFar: '#0d3327',
      hillNear: '#114836',
      tree: '#061910',
      treeLit: '#1a4d3c',
      ground: '#051a13',
      glow: '#c78a1f',
      mist: 'rgba(58, 128, 112, 0.16)',
      desk: '#8a7040',
      paper: '#c5d9cc',
    }
  }
  if (revealed) {
    return {
      skyTop: '#fff6d8',
      skyBottom: '#e7f3ec',
      hillFar: '#7fbf9d',
      hillNear: '#3f8f6c',
      tree: '#1e5f4a',
      treeLit: '#51a387',
      ground: '#2f7a5c',
      glow: '#f2cc5a',
      mist: 'rgba(242, 204, 90, 0.22)',
      desk: '#b7843a',
      paper: '#fffdf7',
    }
  }
  return {
    skyTop: '#fcf6e4',
    skyBottom: '#e7f3ec',
    hillFar: '#b7d7c6',
    hillNear: '#7eae96',
    tree: '#235d50',
    treeLit: '#3d7a66',
    ground: '#4f8a72',
    glow: '#d7b15a',
    mist: 'rgba(255, 253, 247, 0.28)',
    desk: '#8d6a38',
    paper: '#fffdf7',
  }
}

function Tree({ x, y, scale, fill, lit }: { x: number; y: number; scale: number; fill: string; lit: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-7" y="-18" width="14" height="78" rx="4" fill={fill} />
      <ellipse cx="0" cy="-48" rx="46" ry="58" fill={fill} />
      <ellipse cx="-18" cy="-28" rx="28" ry="34" fill={lit} opacity="0.55" />
      <ellipse cx="16" cy="-62" rx="24" ry="30" fill={lit} opacity="0.4" />
    </g>
  )
}

export default function ForestScene({ night, revealed = false }: ForestSceneProps) {
  const colors = palette(night, revealed)
  const id = `${night ? 'night' : 'day'}-${revealed ? 'reveal' : 'base'}`
  return (
    <svg className="forest-scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={colors.skyTop} />
          <stop offset="100%" stopColor={colors.skyBottom} />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="78%" cy="28%" r="42%">
          <stop offset="0%" stopColor={colors.glow} stopOpacity={revealed ? 0.85 : 0.28} />
          <stop offset="100%" stopColor={colors.glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill={`url(#${id}-sky)`} />
      <circle cx="1240" cy="210" r={revealed ? 210 : 150} fill={`url(#${id}-glow)`} />
      {revealed ? (
        <g opacity="0.55">
          <polygon points="1180,40 1260,40 980,620 860,620" fill={colors.glow} opacity="0.18" />
          <polygon points="1280,20 1340,20 1120,640 1020,640" fill={colors.glow} opacity="0.12" />
        </g>
      ) : null}
      <path d="M0 430 C 220 360, 420 470, 640 400 C 860 330, 1080 430, 1600 360 L 1600 900 L 0 900 Z" fill={colors.hillFar} />
      <path d="M0 520 C 260 450, 520 560, 780 490 C 1040 420, 1280 540, 1600 470 L 1600 900 L 0 900 Z" fill={colors.hillNear} />
      <ellipse cx="800" cy="610" rx="760" ry="70" fill={colors.mist} />
      <Tree x={180} y={560} scale={1.35} fill={colors.tree} lit={colors.treeLit} />
      <Tree x={340} y={590} scale={1.05} fill={colors.tree} lit={colors.treeLit} />
      <Tree x={1280} y={540} scale={1.5} fill={colors.tree} lit={colors.treeLit} />
      <Tree x={1460} y={590} scale={1.15} fill={colors.tree} lit={colors.treeLit} />
      <Tree x={1120} y={610} scale={0.92} fill={colors.tree} lit={colors.treeLit} />
      <path d="M0 700 C 280 660, 520 740, 820 690 C 1120 640, 1360 730, 1600 680 L 1600 900 L 0 900 Z" fill={colors.ground} />
      {revealed ? (
        <g transform="translate(910 560)">
          <ellipse cx="70" cy="78" rx="92" ry="16" fill={colors.tree} opacity="0.28" />
          <rect x="8" y="42" width="124" height="10" rx="3" fill={colors.desk} />
          <rect x="18" y="52" width="8" height="36" fill={colors.desk} />
          <rect x="114" y="52" width="8" height="36" fill={colors.desk} />
          <rect x="36" y="18" width="52" height="28" rx="2" fill={colors.paper} />
          <rect x="92" y="8" width="10" height="34" rx="2" fill={colors.glow} />
          <circle cx="97" cy="6" r="8" fill={colors.glow} opacity="0.9" />
        </g>
      ) : (
        <g transform="translate(958 578)" opacity="0.35">
          <rect x="8" y="28" width="90" height="8" rx="3" fill={colors.tree} />
          <rect x="28" y="12" width="40" height="18" rx="2" fill={colors.treeLit} />
        </g>
      )}
    </svg>
  )
}
