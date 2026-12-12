/** Axonometric stack with a projected grid and cut-glass edges. */
export function Artwork() {
  const tiles = Array.from({ length: 7 }, (_, i) => (i + 1) * 20)
  const anchors = [
    [-218, 19],
    [-155, -60],
    [161, -65],
    [212, 25],
    [-129, 78],
    [127, 75],
  ]
  return (
    <svg className="art" viewBox="-320 -135 640 270" aria-hidden="true">
      <defs>
        <linearGradient id="top" x1="0" y1="0" x2=".95" y2=".6">
          <stop stopColor="#ffc17a" />
          <stop offset=".46" stopColor="#ff853a" />
          <stop offset="1" stopColor="#ff5609" />
        </linearGradient>
        <linearGradient id="edge">
          <stop stopColor="#ff7c20" />
          <stop offset=".04" stopColor="#ff9a4a" />
          <stop offset=".49" stopColor="#ff5c0c" />
          <stop offset=".505" stopColor="#ff954a" />
          <stop offset=".52" stopColor="#f54500" />
          <stop offset=".96" stopColor="#ff600c" />
          <stop offset="1" stopColor="#ff9047" />
        </linearGradient>
        <linearGradient id="line">
          <stop stopColor="#ffb167" stopOpacity=".1" />
          <stop offset=".5" stopColor="#ff6600" />
          <stop offset="1" stopColor="#ffb167" stopOpacity=".1" />
        </linearGradient>
        <radialGradient id="fade">
          <stop stopColor="white" offset=".25" />
          <stop stopColor="white" stopOpacity="0" offset="1" />
        </radialGradient>
        <mask id="cut">
          <ellipse rx="330" ry="138" fill="url(#fade)" />
        </mask>
        <pattern id="grid" width="70" height="35" patternUnits="userSpaceOnUse">
          <path d="M0 0 70 35 M0 35 70 0" fill="none" stroke="currentColor" strokeWidth=".7" opacity=".27" />
          <circle cx="35" cy="17.5" r="1.25" fill="currentColor" opacity=".35" />
        </pattern>
        <pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".7" fill="#ec4200" opacity=".6" />
        </pattern>
        <filter id="shade" x="-60%" y="-90%" width="220%" height="300%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <path id="plate" d="M-94 -4 -9-48Q0-52 9-48L94-4Q103 1 94 6L9 50Q0 54-9 50L-94 6Q-103 1-94-4Z" />
        <g id="layer">
          <path
            d="M-98.5 0v15q0 3 5 5l84.5 44q9 4.7 18 0L94 20q4-2 4.5-5V0"
            fill="url(#edge)"
            stroke="#ff5a0a"
          />
          <use href="#plate" y="12" fill="none" stroke="#fff1cd" opacity=".55" />
          <use href="#plate" fill="url(#top)" stroke="#ff8533" strokeWidth="1.5" />
          <use
            href="#plate"
            fill="none"
            stroke="white"
            opacity=".95"
            strokeWidth="1.2"
            transform="scale(.985)"
          />
          <use href="#plate" fill="none" stroke="#ffdea1" strokeWidth=".8" transform="scale(.925)" />
          <path d="M-96 6-9 51Q0 55 9 51L96 6" fill="none" stroke="#ffe0a6" strokeWidth="1.4" />
        </g>
        <g id="cube" strokeLinejoin="round">
          <path d="m0-16 17 8v19L0 20l-17-9V-8z" fill="#ff8133" stroke="#ff6711" />
          <path d="M0 1 17-8V11L0 20Z" fill="#fe540b" />
          <path d="m0-17 17 9-17 9-17-9z" fill="#ffb16e" />
          <path d="M-17-8 0 1 17-8M0 1v18" fill="none" stroke="#ffdcaa" strokeWidth="1" />
        </g>
        <g id="wire" stroke="currentColor" strokeWidth="1" strokeLinejoin="round">
          <path d="m0-16 17 8v19L0 20l-17-9V-8zM-17-8 0 1 17-8M0 1v19" fill="var(--bg)" fillOpacity=".8" />
          <path d="M0-16V2l17 9M0 2l-17 9" opacity=".6" strokeDasharray="2 2" fill="none" />
        </g>
      </defs>
      <g mask="url(#cut)">
        <path fill="url(#grid)" d="M-320-135h640v270h-640z" />
        <g fill="none" stroke="url(#line)" strokeWidth="1.3">
          <path d="M-300-75-164-7-70-54 70 16 210-54 330 6" strokeDasharray="4 4" />
          <path d="M-310 65-218 19-120 68 10 3 120 58 210 13 300 58" />
          <path d="M-300-10 0 140 300-10" strokeDasharray="3 4" />
        </g>
      </g>
      {anchors.map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r={2.6} fill="#ff813e" />
      ))}
      <use href="#plate" y="50" filter="url(#shade)" fill="#ff6c14" opacity=".33" />
      <use href="#plate" y="59" fill="url(#dots)" opacity=".7" />
      {[22, -12, -46].map((y, i) => (
        <g transform={'translate(0 ' + y + ')'} key={y}>
          <use href="#layer" />
          <g transform="translate(0,-46) matrix(.598 .297 -.598 .297 0 0)">
            {tiles.map((n) => (
              <path
                key={n}
                d={`M${n} 0v160M0 ${n}h160`}
                fill="none"
                stroke="#fff"
                strokeWidth="1"
                opacity=".24"
              />
            ))}
            {i === 2 && (
              <g stroke="white" fill="none" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M56 43q-12 0-12 13v12q0 12-13 12 13 0 13 12v12q0 13 12 13M104 43q12 0 12 13v12q0 12 13 12-13 0-13 12v12q0 13-12 13" />
                <path d="M81 79v2" strokeWidth="13" />
              </g>
            )}
          </g>
          {i !== 2 && <use href="#plate" y="-8" fill="#c63700" opacity=".31" filter="url(#shade)" />}
        </g>
      ))}
      <use href="#wire" transform="translate(-176 -13) scale(1.05)" />
      <use href="#cube" transform="translate(-127 44) scale(.67)" />
      <use href="#cube" transform="translate(142 -38) scale(.92)" />
      <use href="#wire" transform="translate(177 21) scale(1.3)" />
      <use href="#wire" transform="translate(-102 -73) scale(.6)" />
      <use href="#cube" transform="translate(92 69) scale(.43)" />
      <use href="#wire" transform="translate(232 -25) scale(.48)" />
      <use href="#cube" transform="translate(-230 -39) scale(.39)" />
    </svg>
  )
}
