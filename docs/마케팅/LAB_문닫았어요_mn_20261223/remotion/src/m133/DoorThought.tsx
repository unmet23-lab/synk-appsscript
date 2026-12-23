import React from 'react';

// 3번에 먼저 보인 닫힌 문을 7번에서 몽글이 다르게 해석한다.
export const DoorThought: React.FC<{ crossed: boolean }> = ({crossed}) => (
  <svg width="405" height="492" viewBox="0 0 290 352" xmlns="http://www.w3.org/2000/svg"
       style={{position:'absolute', left:91, top:404, filter:'drop-shadow(1px 6px 4px rgba(39,20,12,.24))'}}>
    <g fill="#fff6db" stroke="#43261f" strokeWidth="7" strokeLinejoin="round">
      <path d="M65 225 C11 224 3 172 23 146 C-1 115 12 66 55 62 C57 19 105 2 137 23 C170 1 223 17 226 58 C265 53 290 96 267 132 C298 166 275 211 237 213 C229 248 177 258 149 238 C119 267 73 254 65 225Z"/>
      <ellipse cx="186" cy="280" rx="18" ry="15"/>
      <ellipse cx="210" cy="318" rx="10" ry="9" strokeWidth="5"/>
    </g>
    <g stroke="#4d2c22" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round">
      <path d="M87 209V51H204V209" fill="#bd7745"/>
      <path d="M101 207V65H190V207Z" fill="#95502c"/>
      <path d="M112 77H179V146H112Z" fill="#94c3cd" strokeWidth="5"/>
      <path d="M124 112L146 90 M137 124L165 96" stroke="#e5eeea" strokeWidth="6"/>
      <path d="M113 166H177V195H113Z" fill="#ab6236" strokeWidth="4"/>
      <path d="M71 210H221" strokeWidth="10"/>
      <path d="M152 153H190" strokeWidth="15"/>
      <path d="M152 153H190" stroke="#ffcf66" strokeWidth="7"/>
      <path d="M92 204V57H198V204" fill="none" stroke="#f4c78a" strokeWidth="2.2" strokeDasharray="4 6"/>
    </g>
    {crossed && <g fill="none" strokeLinecap="round">
      <path d="M66 65L224 206M220 61L68 204" stroke="#fff6db" strokeWidth="29"/>
      <path d="M66 65L224 206M220 61L68 204" stroke="#b43a29" strokeWidth="17"/>
      <path d="M66 65L224 206M220 61L68 204" stroke="#ffb28d" strokeWidth="2.6" strokeDasharray="5 7"/>
    </g>}
  </svg>
);
