'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { parentPort, workerData } = require('node:worker_threads');
const pageParagraphs = require('./office-bizplan-pdf-layout.cjs');
const paintedRules = require('./office-bizplan-pdf-rules.cjs');

const fail = code => Object.assign(new Error(code), { code });
const vendor = path.join(__dirname, 'vendor', 'pdfjs');
const MAX_ITEMS = 240000;
const MAX_PAGES = 1200;
const pageNumber = /^(?:(?:page|쪽)\s*)?[-–—·\s]*\d{1,4}(?:\s*(?:\/|of)\s*\d{1,4})?[-–—·\s]*(?:쪽)?$/iu;
const namedDate = /^(?:작성일자?|발행일|기준일|날짜)\s*[:：]?\s*[\d\s.:/년월일시분초–—-]*$/u;
const calendarDate = /^\d{4}\s*[./년-]\s*\d{1,2}\s*[./월-]\s*\d{1,2}\s*[.일]?$/u;
const bareNumber = text => /^\d+$/u.test(text.trim());
const folio = text => pageNumber.test(text.trim()) && (!bareNumber(text) || Number(text)<=MAX_PAGES);
function planTitle(text) {
  const name = text.normalize('NFKC').trim().replace(/\s/gu,'');
  if (name.length > 90) return false;
  if (/^(?:계획서|사업계획서?|신청서|신청서작성안내|모집안내)$/u.test(name)) return true;
  const qualified = name.replace(/\([\p{L}\p{N}]{1,16}\)/gu,'');
  return /^(?:20\d{2}|모집|[\p{L}\p{N}]*사업(?:추진|참여|지원))[\p{L}\p{N}]*(?:사업계획서?|신청서작성안내)$/u.test(qualified);
}
const receiptFields = /^(?:접수|문서|공고|신청|발급|관리)\s*번호\s*[:：#]?\s*([A-Z0-9]+(?:[./_-][A-Z0-9]+)*)(?:\s+(?:\(주\)|㈜|주식회사)\s*(.+))?$/iu;
function issuerRole(issuer) {
  const words = issuer.split(/\s+/u);
  const nameWord = /^\p{L}[\p{L}\p{N}]*(?:[.&·-][\p{L}\p{N}]+)*$/u;
  if (words.length===1 && /^[\p{L}\p{N}]+(?:[.&·-][\p{L}\p{N}]+)*$/u.test(issuer)) {
    return /[.·].+[다요]$/u.test(issuer) ? 'caption' : 'name';
  }
  const ending = /(?:[은는이가을를와과의에다요함됨임중]|에서|에게|으로|부터|까지)$/u;
  if (words.length<2 || !words.every(w=>nameWord.test(w) && !ending.test(w) && !/^[a-z]+(?:ed|ing)$/u.test(w))) return 'caption';
  return words.every(w=>/^[A-Z]/u.test(w)) || words.every(w=>/^[가-힣]/u.test(w)) ? 'name' : 'possibleIssuer';
}
function receiptRole(text, nearEdge = false, singleField = false) {
  if (text === '대외비' || text === '기밀') return 'stamp';
  const fields = receiptFields.exec(text);
  if (!fields) return null;
  const [,identifier,issuer] = fields;
  if (!issuer) return 'stamp';
  const role = issuerRole(issuer);
  if (role==='name' && !/\s/u.test(issuer)) return 'stamp';
  if (!nearEdge || !/\d/u.test(identifier)) return null;
  return role==='name' ? (singleField ? 'stamp' : 'possibleIssuer') : role;
}
const isReceiptStamp = (text,nearEdge) => receiptRole(text,nearEdge)==='stamp';
function receiptLines(cells) {
  if (cells.length<2 || cells.some(c=>c.inTable)) return [cells];
  const fields = cells.map(c=>receiptFields.exec(c.text));
  if (!fields.some(Boolean)) return [cells];
  // A complete stamped issuer already ends in its own printed field. Text
  // in the next field, or in a distinct author-tagged paragraph, stands alone.
  if (fields.some(f=>f?.[2]) || cells.some(c=>c.block!==cells[0].block)) {
    return cells.map((c,i)=>[{...c,besideReceipt:!fields[i]}]);
  }
  return [cells];
}
const substantive = text => /[\p{L}\p{N}]/u.test(text) && !folio(text) && !isReceiptStamp(text) &&
  !namedDate.test(text) && !calendarDate.test(text) && !/^(?:page|of|쪽)$/iu.test(text.trim());

function marginLineSignature(text,page) {
  const value = text.trim().replace(/\s+/gu,' ');
  if (/^\d{1,4}$/u.test(value)) return ['folio',Number(value)-page];
  const labelled = /\s*\(\s*(?:쪽|page)\s*(\d{1,4})\s*\)$/iu.exec(value);
  if (labelled) return ['labelled',value.slice(0,labelled.index),Number(labelled[1])-page];
  const fraction = /\s+(?:(page|쪽)\s*)?([1-9]\d{0,3})\s*\/\s*([1-9]\d{0,3})(?:\s*(쪽))?$/iu.exec(value);
  if (!fraction) return value;
  const prefix = value.slice(0,fraction.index);
  // Without a folio label, only recognize the fraction attached to a company
  // imprint. An equally formatted result or identifier remains document text.
  if (!fraction[1] && !fraction[4] && !/^(?:\(주\)|㈜|주식회사)\s*[\p{L}\p{N}&.-]+$/u.test(prefix)) return value;
  const current = Number(fraction[2]), total = Number(fraction[3]);
  if (current > total) return value;
  // An excerpt can start at 3/10. Match only when the numerator advances
  // with the physical page and the denominator and surrounding text agree.
  return [prefix,fraction[1] || '',current-page,total,fraction[4] || ''];
}

function marginEntry(cell,text,page,viewport) {
  const [x,y] = viewport.convertToViewportPoint(...cell.start);
  return {signature:marginLineSignature(text,page),x:x/viewport.width,y:y/viewport.height};
}

function recordMargin(signatures, entries, readableAlone = true) {
  const key = JSON.stringify(entries.map(entry=>entry.signature));
  const placements = signatures.get(key) || [];
  // Small variations in printing or PDF rounding may shift a running line.
  // Compare its position on the displayed sheet as well as its contents.
  const match = placements.find(p => p.entries.every((a,i) =>
    Math.abs(a.x-entries[i].x)<=0.02 && Math.abs(a.y-entries[i].y)<=0.01));
  if (match) match.count++;
  else placements.push({entries,count:1,readableAlone});
  signatures.set(key,placements);
}

// The text-only core retains image placement without requesting pixel data.
async function pageImageCoverage(page, pdfjs, items) {
  const { fnArray, argsArray } = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE });
  const {OPS:ops,Util} = pdfjs;
  const [x0,y0,x1,y1] = page.view, width=x1-x0, height=y1-y0;
  const pageArea=width*height;
  if (!(pageArea>0) || !Number.isFinite(pageArea)) return {total:0,confirmed:0,coversSpan:()=>false};
  const identity=[1,0,0,1,0,0], stack=[];
  let matrix=identity, clip=page.view, uncertainClip=false, alpha=1, softMask=false;
  let pendingClip=false, largest=0, placements=0;
  let remainingImages=[], sawImage=false, white=false, simplePaint=true, optionalDepth=0;
  let sawText=false, textBounds, remainingText;
  const maxRegions=64;
  let textDraws=[], textCovers=[], textOrigin;
  const fontExtents=new Map();
  function extendBounds(bounds,[l,b,r,t]) {
    bounds[0]=Math.min(bounds[0],l); bounds[1]=Math.min(bounds[1],b);
    bounds[2]=Math.max(bounds[2],r); bounds[3]=Math.max(bounds[3],t);
    return bounds;
  }
  // Look for a complete cover of every prior text run, not individual glyphs.
  // For unknown font bounds or non-horizontal runs require a full sheet cover.
  // Expand both ends of a horizontal baseline by the font's full glyph extent.
  function textFrame(item) {
    const [a,b,c,d,x,y]=item.transform;
    if (a<=0 || d<=0 || b!==0 || c!==0 || item.dir!=='ltr') return page.view;
    if (!fontExtents.has(item.fontName)) {
      const font=page.commonObjs.has(item.fontName) && page.commonObjs.get(item.fontName);
      if (!font?.bbox?.every(Number.isFinite) || !font.fontMatrix?.every(Number.isFinite) || font.isType3Font) return page.view;
      const frame=[Infinity,Infinity,-Infinity,-Infinity];
      Util.axialAlignedBoundingBox(font.bbox,font.fontMatrix,frame);
      fontExtents.set(item.fontName,Math.max(1,...frame.map(Math.abs)));
    }
    const pad=fontExtents.get(item.fontName)*Math.max(a,d,Math.abs(item.height));
    return [Math.max(x0,x-pad),Math.max(y0,y-pad),Math.min(x1,x+Math.abs(item.width)+pad),Math.min(y1,y+pad)];
  }
  function printedTextBounds() {
    const bounds=[Infinity,Infinity,-Infinity,-Infinity];
    for(const item of items) if (item.str.trim()) extendBounds(bounds,textFrame(item));
    if (!bounds.every(Number.isFinite)) return page.view;
    const [l,b,r,t]=bounds;
    return [Math.max(x0,l),Math.max(y0,b),Math.min(x1,r),Math.min(y1,t)];
  }
  function subtractCover(regions, cover) {
    const next=[];
    for(const area of regions) {
      const [l,b,r,t]=area;
      const x=Math.max(l,cover[0]), y=Math.max(b,cover[1]);
      const right=Math.min(r,cover[2]), top=Math.min(t,cover[3]);
      if (right<=x || top<=y) next.push(area);
      else {
        if (l<x) next.push([l,b,x,t]);
        if (right<r) next.push([right,b,r,t]);
        if (b<y) next.push([x,b,right,y]);
        if (top<t) next.push([x,top,right,t]);
      }
      if (next.length>maxRegions) return regions;
    }
    return next;
  }
  function intersects(a,b) {return a[0]<b[2] && a[1]<b[3] && a[2]>b[0] && a[3]>b[1];}
  function textVisibility() {
    if (!sawText || textCovers?.length===0) return {};
    const candidates=items.map((item,index)=>({item,index})).filter(({item})=>item.str.trim());
    // PDF.js may split a single draw into several words. Require its exact
    // decoded text and starting position, and consume words in source order.
    if (!textDraws || !textCovers || candidates.length>maxRegions*4) return {uncertainText:true};
    let cursor=0;
    const positions=[];
    for (const draw of textDraws) {
      const first=candidates[cursor]?.item;
      if (!first || !draw.origin || Math.abs(draw.origin[0]-first.transform[4])>=0.01 ||
          Math.abs(draw.origin[1]-first.transform[5])>=0.01) return {uncertainText:true};
      let offset=0;
      while (offset<draw.text.length) {
        const item=candidates[cursor++]?.item;
        if (!item || item.fontName!==first.fontName) return {uncertainText:true};
        const word=item.str.normalize('NFC').replace(/\s+/gu,'');
        if (!draw.text.startsWith(word,offset)) return {uncertainText:true};
        positions.push(draw.position);
        offset+=word.length;
      }
    }
    if (cursor!==candidates.length) return {uncertainText:true};
    const hiddenItems=new Set();
    let uncertainText=false;
    for (let i=0;i<candidates.length;i++) {
      const {item,index}=candidates[i];
      let regions=[textFrame(item)], touched=false;
      for (const {position,box} of textCovers) {
        if (position>positions[i] && regions.some(r=>intersects(r,box))) {
          regions=subtractCover(regions,box);
          touched=true;
        }
      }
      if (!regions.length) hiddenItems.add(index);
      else if (touched) uncertainText=true;
    }
    return {hiddenItems,uncertainText,allMappedHidden:candidates.length>0 && hiddenItems.size===candidates.length};
  }
  function restrict(box) {
    const visible=[Infinity,Infinity,-Infinity,-Infinity];
    Util.axialAlignedBoundingBox(box,matrix,visible);
    clip=[Math.max(clip[0],visible[0]),Math.max(clip[1],visible[1]),
      Math.min(clip[2],visible[2]),Math.min(clip[3],visible[3])];
  }
  function axisAligned(m) {return (m[1]===0 && m[2]===0) || (m[0]===0 && m[3]===0);}
  function rectangularPath(path) {
    // The text core encodes one PDF rectangle as M L L L Z.
    if(path?.length!==13 || path[0]!==0 || path[3]!==1 || path[6]!==1 || path[9]!==1 || path[12]!==4) return false;
    return (path[2]===path[5] && path[4]===path[7] && path[8]===path[11] && path[10]===path[1]) ||
      (path[1]===path[4] && path[5]===path[8] && path[7]===path[10] && path[11]===path[2]);
  }
  // Preserve each image's own area, and approximate the union independently
  // using 32 scanlines with 32 sample points each. Overprints count once.
  const grid=32, mask=new Uint32Array(grid), covered=new Uint32Array(grid);
  const columns=(begin,end)=>end>begin ? ((0xffffffff<<begin)&(0xffffffff>>>(grid-end)))>>>0 : 0;
  function coversSpan(x,y,endX,endY) {
    if (![x,y,endX,endY].every(Number.isFinite) || Math.min(x,endX)<x0 || Math.max(x,endX)>=x1 ||
      Math.min(y,endY)<y0 || Math.max(y,endY)>=y1) return false;
    const col=px=>Math.floor((px-x0)/width*grid), row=py=>Math.floor((py-y0)/height*grid);
    const bits=columns(col(Math.min(x,endX)),col(Math.max(x,endX))+1);
    for (let r=row(Math.min(y,endY)); r<=row(Math.max(y,endY)); r++) {
      if (((covered[r]&bits)>>>0)!==bits) return false;
    }
    return true;
  }
  function fraction(bitmap) {
    let n=0;
    for(let bits of bitmap) while(bits){n++;bits=(bits&(bits-1))>>>0;}
    return n/(grid*grid);
  }
  function include(m) {
    if (++placements>50000) throw fail('PDF_LIMIT');
    if (alpha===0) return;
    const confident=alpha===1 && !softMask && !uncertainClip && !pendingClip;
    const [a,b,c,d,e,f]=m, det=a*d-b*c;
    if (!Number.isFinite(det) || !det) return;
    const rawLeft=e+Math.min(0,a)+Math.min(0,c), rawRight=e+Math.max(0,a)+Math.max(0,c);
    const rawLow=f+Math.min(0,b)+Math.min(0,d), rawHigh=f+Math.max(0,b)+Math.max(0,d);
    const left=Math.max(clip[0],rawLeft), right=Math.min(clip[2],rawRight);
    const low=Math.max(clip[1],rawLow), high=Math.min(clip[3],rawHigh);
    if (!(right>left && high>low)) return;
    sawImage=true;
    remainingImages.push([left,low,right,high]);
    if (remainingImages.length>maxRegions) remainingImages=[remainingImages.reduce(extendBounds,[Infinity,Infinity,-Infinity,-Infinity])];
    const orthogonal=axisAligned(m);
    const inside=left===rawLeft && right===rawRight && low===rawLow && high===rawHigh;
    const gx0=(left-x0)/width*grid, gx1=(right-x0)/width*grid;
    const gy0=(low-y0)/height*grid, gy1=(high-y0)/height*grid;
    if(confident && orthogonal) {
      const coveredCols=columns(Math.ceil(gx0),Math.floor(gx1));
      for(let row=Math.ceil(gy0);row<Math.floor(gy1);row++) covered[row]|=coveredCols;
    }
    if (confident && (orthogonal || inside)) largest=Math.max(largest,(orthogonal?(right-left)*(high-low):Math.abs(det))/pageArea);
    const first=Math.max(0,Math.ceil((low-y0)/height*grid-0.5));
    const last=Math.min(grid,Math.ceil((high-y0)/height*grid-0.5));
    for(let row=first;row<last;row++){
      let lo=left, hi=right;
      if(!orthogonal){
        const y=y0+(row+0.5)*height/grid;
        // Inverse affine transform: intersect each 0..1 image-axis range
        // with the current scanline in page coordinates.
        const coordinates=[[d/det,-c*(y-f)/det],[-b/det,a*(y-f)/det]];
        for(const [slope,intercept] of coordinates){
          if(!slope){if(intercept<0 || intercept>1) hi=lo; continue;}
          const xA=e-intercept/slope, xB=e+(1-intercept)/slope;
          lo=Math.max(lo,Math.min(xA,xB)); hi=Math.min(hi,Math.max(xA,xB));
        }
      }
      const begin=Math.max(0,Math.ceil((lo-x0)/width*grid-0.5));
      const end=Math.min(grid,Math.ceil((hi-x0)/width*grid-0.5));
      if(end<=begin) continue;
      const bits=columns(begin,end);
      mask[row]|=bits;
    }
  }
  // Accumulate only simple opaque white rectangles in their paint order.
  // A partial cover on its own does not establish that the image disappeared.
  function clearCoveredImages(args,position) {
    if (!sawImage || !simplePaint || !white || optionalDepth || uncertainClip || !axisAligned(matrix) ||
        !(args[0]===ops.fill || args[0]===ops.eoFill) || args[1]?.length!==1 || !rectangularPath(args[1][0])) return;
    const path=args[1][0], bounds=[Infinity,Infinity,-Infinity,-Infinity];
    Util.axialAlignedBoundingBox([Math.min(path[1],path[7]),Math.min(path[2],path[8]),
      Math.max(path[1],path[7]),Math.max(path[2],path[8])],matrix,bounds);
    const cover=[Math.max(bounds[0],clip[0]),Math.max(bounds[1],clip[1]),
      Math.min(bounds[2],clip[2]),Math.min(bounds[3],clip[3])];
    if (sawText) {
      textBounds ??= printedTextBounds();
      remainingText=subtractCover(remainingText || [textBounds],cover);
      if (textCovers && intersects(textBounds,cover)) {
        if (textCovers.length===maxRegions) textCovers=null;
        else textCovers.push({position,box:cover});
      }
    }
    if (!remainingImages.some(r=>intersects(r,cover))) return;
    remainingImages=subtractCover(remainingImages,cover);
    largest=0;
    if (!remainingImages.length) {
      covered.fill(0);
      mask.fill(0);
    } else {
      // The sampled grid loses covered sample points. A confirmed cell
      // remains a lower bound only when the cover does not touch it at all.
      const [l,b,r,t]=cover;
      const gx=(x)=>(x-x0)*grid/width, gy=(y)=>(y-y0)*grid/height;
      const sample=(v)=>Math.max(0,Math.min(grid,Math.ceil(v-0.5)));
      const sampled=columns(sample(gx(l)),sample(gx(r)));
      const touched=columns(Math.max(0,Math.floor(gx(l))),Math.min(grid,Math.ceil(gx(r))));
      for(let row=sample(gy(b));row<sample(gy(t));row++) mask[row]&=~sampled;
      for(let row=Math.max(0,Math.floor(gy(b)));row<Math.min(grid,Math.ceil(gy(t)));row++) covered[row]&=~touched;
    }
  }
  if(fnArray.length>1000000) throw fail('PDF_LIMIT');
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i], args = argsArray[i];
    if (fn === ops.save || fn === ops.beginGroup || fn === ops.paintFormXObjectBegin) {
      stack.push([matrix,clip,uncertainClip,alpha,softMask,pendingClip,white,simplePaint]);
      if(fn!==ops.save) simplePaint=false;
      if(fn===ops.beginGroup && args[0]?.smask) uncertainClip=true;
      if(fn===ops.paintFormXObjectBegin) {
        if(args[0]) matrix=Util.transform(matrix,args[0]);
        if(args[1]) {restrict(args[1]);if(!axisAligned(matrix)) uncertainClip=true;}
      }
    }
    else if (fn===ops.restore || fn===ops.paintFormXObjectEnd || fn===ops.endGroup)
      [matrix,clip,uncertainClip,alpha,softMask,pendingClip,white,simplePaint]=stack.pop() || [identity,page.view,false,1,false,false,false,true];
    else if (fn===ops.beginMarkedContent || fn===ops.beginMarkedContentProps) {
      // Only an /OC BDC controls visibility. Count its nested marks until its EMC.
      if (optionalDepth || (fn===ops.beginMarkedContentProps && args[0]==='OC')) optionalDepth++;
    }
    else if (fn===ops.endMarkedContent && optionalDepth) optionalDepth--;
    else if (fn===ops.setTextMatrix) {
      const m=args[0], [a,b,c,d,x,y]=matrix;
      textOrigin=[a*m[4]+c*m[5]+x,b*m[4]+d*m[5]+y];
    }
    else if (fn===ops.beginText || fn===ops.moveText || fn===ops.setLeadingMoveText || fn===ops.nextLine) textOrigin=undefined;
    else if (fn===ops.showText || fn===ops.showSpacedText || fn===ops.nextLineShowText ||
             fn===ops.nextLineSetSpacingShowText) {
      sawText=true;
      remainingText=undefined;
      if (textDraws) {
        const glyphs=args[0];
        if (textDraws.length===maxRegions || !Array.isArray(glyphs) || glyphs.length>8192 ||
            glyphs.some(g=>typeof g!=='number' && typeof g?.unicode!=='string')) textDraws=null;
        else {
          const text=glyphs.map(g=>typeof g==='number'?'':g.unicode).join('').normalize('NFC').replace(/\s+/gu,'');
          if (text) textDraws.push({text,origin:fn===ops.showText?textOrigin:undefined,position:i});
        }
      }
      textOrigin=undefined;
    }
    else if (fn === ops.transform) matrix=Util.transform(matrix,args);
    else if (fn===ops.clip || fn===ops.eoClip) pendingClip=true;
    else if (pendingClip && fn===ops.constructPath) {
      if(args[2]) restrict(args[2]);
      if(!args[2] || !axisAligned(matrix) || !rectangularPath(args[1]?.[0])) uncertainClip=true;
      pendingClip=false;
    }
    else if(fn===ops.constructPath) clearCoveredImages(args,i);
    else if(fn===ops.setFillRGBColor) white=args[0]==='#ffffff';
    else if(fn===ops.setFillColorN || fn===ops.setFillTransparent || fn===ops.setFillColorSpace ||
            fn===ops.setFillColor || fn===ops.setFillGray || fn===ops.setFillCMYKColor) white=false;
    else if(fn===ops.setTextRenderingMode && args[0]>=4) simplePaint=false;
    else if(fn===ops.setGState){
      // ExtGState can select a blend mode, overprinting, alpha or a soft mask.
      // A fill in that state does not prove that the earlier image disappeared.
      simplePaint=false;
      for(const [key,value] of args[0]){
        if(key==='ca') alpha=value;
        if(key==='SMask') softMask=Boolean(value);
      }
    }
    else if (fn === ops.paintImageXObject) include(matrix);
    else if (fn === ops.paintImageXObjectRepeat) {
      const [,sx,sy,offsets]=args;
      for(let j=0;j+1<offsets.length;j+=2) include(Util.transform(matrix,[sx,0,0,sy,offsets[j],offsets[j+1]]));
    }
  }
  largest=Math.min(1,largest);
  const possibleArea=remainingImages.reduce((total,[l,b,r,t])=>total+(r-l)*(t-b),0)/pageArea;
  const visibility=textVisibility();
  // Sampling may round coverage up. Discard text only on the lower bound.
  return {total:Math.min(possibleArea,Math.max(largest,fraction(mask))),confirmed:Math.max(largest,fraction(covered)),coversSpan,
    hiddenItems:visibility.hiddenItems,uncertainText:visibility.uncertainText,
    allTextCovered:visibility.allMappedHidden || (!remainingImages.length && remainingText?.length===0)};
}

async function extract({ data, maxChars }) {
  // The generic, current-JS build only loads native canvas if asked to render.
  // Loading the core directly also avoids starting a browser worker or fetching a URL.
  const pdfjs = require('./vendor/pdfjs/pdf.min.mjs');
  globalThis.pdfjsWorker = require('./vendor/pdfjs/pdf.worker.mjs');
  let missingMap = false;
  class LocalAssets {
    async fetch({ kind, filename }) {
      const map = kind === 'cMapUrl';
      const allowed = map ? /^[A-Za-z0-9-]+\.bcmap$/.test(filename)
        : kind === 'standardFontDataUrl' && /^[A-Za-z0-9-]+\.(ttf|pfb)$/.test(filename);
      if (!allowed) {
        throw Error('Unsupported PDF resource');
      }
      try {
        return Uint8Array.from(await fs.readFile(path.join(vendor, map ? 'cmaps' : 'standard_fonts', filename)));
      } catch (e) {
        if (map) missingMap = true;
        throw e;
      }
    }
  }
  const load = pdfjs.getDocument({
    data, BinaryDataFactory: LocalAssets, useWorkerFetch: false, cMapPacked: true,
    useSystemFonts: false, disableFontFace: true, isOffscreenCanvasSupported: false,
    useWasm: false, enableXfa: false, enableHWA: false, maxImageSize: 0, stopAtErrors: true, verbosity: 0,
  });
  try {
    const pdf = await load.promise;
    if ((await pdf.getMetadata()).info.EncryptFilterName) throw fail('PDF_ENCRYPTED');
    if (pdf.numPages > MAX_PAGES) throw fail('PDF_LIMIT');
    const paragraphs = [], sparsePages = [], uncertainPages = [];
    let rawChars = 0, outputChars = 0, itemCount = 0;
    let anyText = false, readableBody = false, hasUnreadableImage = false;
    const marginSignatures = new Map();
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      let items = [];
      const marks = [];
      const reader = page.streamTextContent({ includeMarkedContent: true }).getReader();
      let pageDone = false;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) { pageDone = true; break; }
          for (const item of value.items) {
            if (++itemCount > MAX_ITEMS) throw fail('PDF_LIMIT');
            if (typeof item.str !== 'string') {
              if (item.type === 'endMarkedContent') marks.pop();
              else marks.push(item.id || marks.at(-1));
              continue;
            }
            if (!item.str.length) continue;
            rawChars += item.str.length;
            if (rawChars > maxChars) throw fail('PLAN_TOO_LONG');
            if (!item.transform.every(Number.isFinite) || !Number.isFinite(item.width) || !Number.isFinite(item.height)) throw fail('PDF_INVALID');
            item.markId = marks.at(-1);
            items.push(item);
          }
        }
      } finally {
        if (!pageDone) await reader.cancel(new Error('PDF reading stopped')).catch(() => {});
        reader.releaseLock();
      }
      if (missingMap) throw fail('PDF_ENCODING');
      const tree = items.some(i => i.markId) ? await page.getStructTree() : null;
      const readRules = async (rows,project) => paintedRules(await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE }), pdfjs, {rows,project});
      const taggedCells = new Map(), textBlocks = tree ? new Map() : null;
      async function readText() {
        taggedCells.clear();
        textBlocks?.clear();
        const pageText=await pageParagraphs(items,tree,n,readRules,taggedCells,textBlocks);
        let pageLetters=0;
        for(const p of pageText) {
          p.text=p.text.normalize('NFC');
          if (pageLetters<80 && !folio(p.text)) pageLetters+=(p.text.match(/[\p{L}\p{N}]/gu) || []).length;
        }
        return {pageText,pageLetters};
      }
      let {pageText,pageLetters}=await readText();
      let coverage;
      let marginEntries;
      const viewport = page.getViewport({scale:1});
      const inBody = item => {
        const [,y] = viewport.convertToViewportPoint(item.transform[4],item.transform[5]);
        return y > viewport.height*0.1 && y < viewport.height*0.9;
      };
      // A long running header does not by itself provide any body text.
      if (pageLetters < 80 || !items.some(item => inBody(item) && substantive(item.str) && /\p{L}/u.test(item.str)) ||
        pageText.every(p => {
          if (folio(p.text) || planTitle(p.text) || calendarDate.test(p.text) || namedDate.test(p.text)) return true;
          // A long issuer can arrive as many separate PDF.js words. Compare
          // the reconstructed paragraph before skipping the image check.
          const role=receiptRole(p.text,true);
          return role==='stamp' || role==='possibleIssuer';
        })) {
        coverage = await pageImageCoverage(page,pdfjs,items);
        if (coverage.allTextCovered) {
          sparsePages.push(n);
          hasUnreadableImage=true;
          page.cleanup();
          continue;
        }
        if (coverage.hiddenItems?.size) {
          items=items.filter((_,i)=>!coverage.hiddenItems.has(i));
          ({pageText,pageLetters}=await readText());
        }
      }
      let readablePage=pageLetters>0;
      let bodyEvidence=pageLetters>=12 || pageText.some(p=>substantive(p.text) && !planTitle(p.text));
      if (coverage) {
        if (coverage.total > 0.18) {
          const bodyRows = pageParagraphs.scanRows(items,{include:inBody,taggedCells,textBlocks,paragraphs:pageText});
          const inCenter = c => {
            const [,y] = viewport.convertToViewportPoint(...c.start);
            return y > viewport.height*0.15 && y < viewport.height*0.85;
          };
          function columnLabel(cell) {
            const tag=cell.tag;
            const header=tag?.role==='TD' && tag.row?.table?.headers[tag.column];
            return header && header.row!==tag.row && header.row?.columns===tag.row.columns ? header.text.trim() : '';
          }
          function labeledQuantity(cells) {
            const unit=cells.find(c=>c.text==='쪽' && columnLabel(c));
            if (!unit) return false;
            const value=cells.find(c=>c.tag?.role==='TD' && c.tag!==unit.tag && c.tag.row===unit.tag.row && bareNumber(c.text));
            if (!value) return false;
            // Both column headers are available from this table. The unit
            // field can be qualified, or its companion may name the quantity.
            return /단위(?=$|[\s\p{P}])/u.test(columnLabel(unit)) ||
              /(?:수량|분량|매수|부수)(?=$|[\s\p{P}])/u.test(columnLabel(value));
          }
          const edgeIssuers = [];
          const rows = bodyRows.flatMap(receiptLines).map(row => {
            const text = row.map(c=>c.text).join(' ');
            const role = receiptRole(text,row.every(c=>!inCenter(c)),pdf.numPages===1 && row.length===1);
            if (role==='stamp') return [];
            if (role==='possibleIssuer' && row.every(c=>!c.inTable)) {
              edgeIssuers.push(marginEntry(row[0],text,n,viewport));
              return [];
            }
            // PDF authors can emit the prefix, dashes, numbers, slash and
            // suffix of a folio as separate cells. Match the longest explicit
            // folio at each cell; a date or unrelated field can share its line.
            const remaining=[];
            for (let i=0; i<row.length;) {
              let end=i, text='';
              for(let j=i; j<row.length && j<i+8; j++) {
                const part=row[j].text;
                if (!/^(?:[\d\s/·–—-]|page|of|쪽)+$/iu.test(part)) break;
                text+=(j===i?'':' ')+part;
                if (!bareNumber(text) && folio(text)) end=j+1;
              }
              if (end===i) remaining.push(row[i++]);
              else {
                const group=row.slice(i,end);
                if (labeledQuantity(group)) remaining.push(...group);
                i=end;
              }
            }
            if (!namedDate.test(remaining.map(c=>c.text).join(' '))) return remaining;
            // A printed date stamp can be split into a date and a clock. An
            // author-declared data row with two different named fields is a
            // table record, even if joining those values would spell a stamp.
            const date=remaining.find(c=>c.inTable && calendarDate.test(c.text.replace(/^\D+/u,'')));
            if (!date) return [];
            const dateLabel=columnLabel(date);
            const hasSeparateField=remaining.some(c=>{
              if (!c.inTable || c===date) return false;
              if (bareNumber(c.text)) return true;
              const label=columnLabel(c);
              return dateLabel && label && label!==dateLabel && c.tag.row===date.tag.row &&
                /^\d{1,2}:\d{2}(?::\d{2})?$/u.test(c.text);
            });
            return hasSeparateField ? remaining : [];
          });
          const hasTableValues = rows.some(row => {
            const dataCell = c => substantive(c.text) || bareNumber(c.text);
            if (row.some(c=>c.tag?.role==='TD' && dataCell(c))) return true;
            const cells = row.filter(c=>c.inTable);
            return cells.length > 1 && cells.some(c=>dataCell(c) && /\p{N}/u.test(c.text));
          });
          const content = rows.flat().filter(c => {
            if (substantive(c.text)) return true;
            return bareNumber(c.text) && inCenter(c);
          });
          const bodyChars = content.reduce((count,c) => count+(c.text.match(/[\p{L}\p{N}]/gu) || []).length,0);
          const bodyValues = content.filter(c=>!planTitle(c.text));
          const valueChars = bodyValues.length===content.length ? bodyChars :
            bodyValues.reduce((count,c)=>count+(c.text.match(/[\p{L}\p{N}]/gu) || []).length,0);
          if (coverage.total >= 0.5 || valueChars < 12 || pageLetters < 12) sparsePages.push(n);
          // Image coverage alone cannot distinguish an OCR title from a real
          // sentence over a product photo. Keep unrecognized text with a notice.
          const shortHeading = bodyChars <= 12 && content.length === 1 && planTitle(content[0].text);
          if (!hasTableValues) {
            // An isolated numeric cell towards either edge may be the folio of
            // an excerpt. Require consecutive numbers at the same position
            // across pages before using it as evidence of a scan.
            const onlyFolios = bodyValues.length>0 && bodyValues.every(c => {
              if (c.inTable || !/^\d{1,4}$/u.test(c.text)) return false;
              const [,y] = viewport.convertToViewportPoint(...c.start);
              return y<=viewport.height*0.2 || y>=viewport.height*0.8;
            });
            if (!bodyChars || shortHeading || onlyFolios) {
              const marginRows = pageParagraphs.scanRows(items,{include:item=>!inBody(item),taggedCells,textBlocks,paragraphs:pageText});
              marginEntries = edgeIssuers;
              for (const row of marginRows.flatMap(receiptLines)) {
                const cells = row.filter(c=>!c.inTable);
                // A heading and a stamp can share a baseline and still be
                // distinct objects. Joining them would invent a caption.
                if (!cells.some(c=>substantive(c.text) && !planTitle(c.text) && !isReceiptStamp(c.text,true))) continue;
                const text = cells.map(c=>c.text).join(' ');
                const role = receiptRole(text,true,pdf.numPages===1 && cells.length===1);
                if (substantive(text) && !planTitle(text) && role!=='stamp') {
                  const entry = marginEntry(cells[0],text,n,viewport);
                  if (role==='caption' || cells.some(c=>c.besideReceipt)) entry.hasNarrative=true;
                  marginEntries.push(entry);
                }
              }
              if (onlyFolios) for (const c of bodyValues) marginEntries.push(marginEntry(c,c.text,n,viewport));
            }
          }
          const headingOnImage = shortHeading && coverage.confirmed >= 0.75 &&
            coverage.coversSpan(...content[0].start,...content[0].end);
          // A lone company imprint can be the only readable caption. On a
          // full-page scan with a known central cover title it identifies
          // the issuer, provided there is no other margin text.
          if (headingOnImage && coverage.confirmed===1 && inCenter(content[0]) && marginEntries?.length===1) {
            const key = marginEntries[0].signature;
            const name = Array.isArray(key) ? (key[0]==='labelled' ? key[1] : key[0]) : key;
            const issuer = /^(?:\(주\)|㈜|주식회사)\s*(.+)$/u.exec(name);
            if (issuer && issuerRole(issuer[1])==='name') {
              recordMargin(marginSignatures,marginEntries,false);
              marginEntries=[];
            }
          }
          const hasMarginText = Boolean(marginEntries?.length);
          const marginsOnly = !bodyChars && !hasMarginText;
          readablePage = hasTableValues || hasMarginText || ((readablePage || bodyChars > 0) && !marginsOnly && !headingOnImage);
          bodyEvidence = hasTableValues || hasMarginText || (readablePage && !shortHeading);
          if (!readablePage) hasUnreadableImage = true;
        }
        if (coverage.uncertainText) {
          if (sparsePages.at(-1)!==n) sparsePages.push(n);
          if (pageText.some(p=>substantive(p.text))) {
            readablePage=true;
            bodyEvidence=true;
            marginEntries=undefined;
          }
        }
      }
      if (pageText.some(p => (p.pdfRow || p.pdfRows) && p.pdfOrderUncertain !== false)) uncertainPages.push(n);
      let broken=0;
      for(const p of pageText) {
        delete p.pdfOrderUncertain;
        outputChars+=p.text.length;
        if (outputChars>maxChars) throw fail('PLAN_TOO_LONG');
        broken+=(p.text.match(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\uE000-\uF8FF\uFFFD]/g) || []).length;
        paragraphs.push(p);
      }
      if (broken) {
        const glyphs=pageText.reduce((count,p)=>count+p.text.replace(/\s/g,'').length,0);
        if (broken>=glyphs*0.035) throw fail('PDF_ENCODING');
      }
      if (marginEntries?.length && readablePage && !marginEntries.some(e=>e.hasNarrative)) {
        recordMargin(marginSignatures,marginEntries);
      } else {
        anyText ||= readablePage;
        readableBody ||= readablePage && bodyEvidence;
      }
      page.cleanup();
    }
    // A unique margin caption can be meaningful. Only matching margin-only
    // text on separate raster pages supplies evidence of a running header.
    for (const placements of marginSignatures.values()) {
      for (const {count,readableAlone} of placements) {
        if (count === 1 && readableAlone) {anyText = true; readableBody = true;}
        else hasUnreadableImage = true;
      }
    }
    if (!anyText || (hasUnreadableImage && !readableBody)) throw fail('PDF_SCANNED');
    const warnings = sparsePages.length ? [{ code: 'PDF_PARTIAL_TEXT', pages: sparsePages }] : [];
    if (uncertainPages.length) warnings.push({ code: 'PDF_LAYOUT_UNCERTAIN', pages: uncertainPages });
    return { paragraphs, guides: [], warnings };
  } catch (e) {
    if (e.name === 'PasswordException' || /(?:unsupported|unknown) encryption/i.test(e.message)) throw fail('PDF_ENCRYPTED');
    if (missingMap) throw fail('PDF_ENCODING');
    throw e;
  } finally {
    await load.destroy();
  }
}

extract(workerData).then(document => parentPort.postMessage({ document }), e => {
  const code = ['PDF_INVALID', 'PDF_LIMIT', 'PDF_ENCODING', 'PDF_ENCRYPTED', 'PDF_SCANNED', 'PLAN_TOO_LONG'].includes(e.code) ? e.code : 'PDF_INVALID';
  parentPort.postMessage({ code });
});
