'use strict';

// Each filled rectangle has its own path. A paint operation's bounding box
// can also include other rectangles separated by a column gutter.
function filledRule(corners) {
  if (corners.length !== 4) return null;
  const [a,b,c,d] = corners;
  const distance = (p,q) => Math.hypot(q[0]-p[0],q[1]-p[1]);
  const midpoint = (p,q) => [(p[0]+q[0])/2,(p[1]+q[1])/2];
  if (distance(midpoint(a,c),midpoint(b,d)) > 0.01) return null;
  const width = distance(a,b), height = distance(a,d);
  if (Math.min(width,height) > 1.5 || Math.max(width,height) < 3) return null;
  return width > height ? [midpoint(a,d),midpoint(b,c)] : [midpoint(a,b),midpoint(d,c)];
}

// A background is evidence for a table row when it encloses aligned text
// across columns and either repeats, or sits inside an independently ruled table.
function shadedRowRules(rectangles, strokes, {rows,project}) {
  const cells=rows.reduce((count,row)=>count+row.cells.length,0);
  const widest=rows.reduce((count,row)=>Math.max(count,row.cells.length),0);
  if (!rectangles.length || rectangles.length*(rows.length*widest+cells+strokes.length+rectangles.length)>250000) return [];
  const horizontal=strokes.map(segment=>segment.map(project)).filter(([a,b])=>Math.abs(a[1]-b[1])<=1.5);
  const bands=[], backgrounds=[];
  for (const {corners,color} of rectangles) {
    const points=corners.map(project);
    const left=Math.min(...points.map(p=>p[0])), right=Math.max(...points.map(p=>p[0]));
    const top=Math.min(...points.map(p=>p[1])), bottom=Math.max(...points.map(p=>p[1]));
    const height=bottom-top;
    // Four consecutive, perpendicular sides. A parallelogram or a skewed path
    // with the same bounding box does not paint a rectangular row.
    const firstAxis=Math.abs(points[0][0]-points[1][0])<0.01?0:1;
    if (!points.every((p,i)=>{
      const fixed=(firstAxis+i)%2;
      return Math.abs(p[fixed]-points[(i+1)%4][fixed])<0.01;
    })) continue;
    // A white stripe on a white page (or two identical paints on a coloured
    // page) has no visible edge. Compare with the last enclosing solid fill.
    const under = backgrounds.findLast(r=>r.left<=left && r.right>=right && r.top<=top && r.bottom>=bottom);
    backgrounds.push({left,right,top,bottom,color});
    if (color === (under?.color ?? '#ffffff') || height<=1.5 || right-left<height*3) continue;
    const inside=rows.filter(row=>row.y>=top && row.y<bottom);
    if (!inside.length || inside.length>3 || inside.some(row=>height<row.h*0.75 || height>row.h*4 ||
        row.cells.some(c=>c.x<left-2 || c.end>right+2))) continue;
    const nearby=rows.filter(row=>row.y>=top-height*1.5 && row.y<bottom+height*1.5);
    const anchor=nearby.reduce((longest,row)=>row.cells.length>longest.length?row.cells:longest,[]);
    if (anchor.length<2 || anchor[0].x<left-2 || anchor.at(-1).end>right+2) continue;
    const aligned=row=>{
      let i=0;
      for (const cell of row.cells) {
        while (i<anchor.length && Math.abs(cell.x-anchor[i].x)>cell.h &&
            Math.abs(cell.end-anchor[i].end)>cell.h) i++;
        if (i===anchor.length) return false;
        i++;
      }
      return true;
    };
    if (!inside.every(aligned) || nearby.filter(aligned).length<2) continue;
    const cuts=horizontal.filter(([a,b])=>Math.min(a[0],b[0])<=anchor[0].x+2 &&
      Math.max(a[0],b[0])>=anchor.at(-1).end-2).map(([a])=>a[1]);
    const ruled=cuts.some(y=>y<=top+1.5 && y>=top-height*4) && cuts.some(y=>y>=bottom-1.5 && y<=bottom+height*4);
    bands.push({left,right,top,bottom,height,inside,nearby,aligned,ruled});
  }
  // The text coordinate basis is an orthonormal quarter-turn/reflection.
  const u=project([1,0]), v=project([0,1]);
  const point=(x,y)=>[u[0]*x+u[1]*y,v[0]*x+v[1]*y];
  const edges=[];
  for (const band of bands) {
    const {left,right,top,bottom,height,inside,nearby,aligned}=band;
    const peers=bands.filter(b=>b!==band && Math.abs(left-b.left)<2 && Math.abs(right-b.right)<2 &&
      (b.top>=bottom-1 && b.top-bottom<height*1.6 || b.bottom<=top+1 && top-b.bottom<height*1.6));
    if (!band.ruled && !peers.length) continue;
    const cuts=[top,bottom];
    // A zebra stripe can leave the first or last row white. Extend by one row
    // only at the same pitch and with the same column alignment as the stripe.
    if (peers.length && inside.length===1) {
      const first=peers.every(b=>b.top>=bottom-1), last=peers.every(b=>b.bottom<=top+1);
      for (const row of nearby) {
        const delta=row.y-inside[0].y;
        if (row.cells.length<2 || !aligned(row) || Math.abs(Math.abs(delta)-height)>height*0.2) continue;
        if (delta<0 && first) cuts.push(top+delta);
        if (delta>0 && last) cuts.push(bottom+delta);
      }
    }
    for (const y of cuts) edges.push([point(left,y),point(right,y)]);
  }
  return edges;
}

// Read painted straight lines in PDF coordinates. The caller projects them onto
// the same predominant text baseline as the extracted glyphs.
module.exports = function paintedRules({ fnArray, argsArray }, pdfjs, layout) {
  const { OPS, Util } = pdfjs;
  const stroke = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const rules = [], rectangles = [], stack = [];
  const identity = [1,0,0,1,0,0];
  let matrix = identity, fillColor = '#000000', strokeColor = '#000000', fillAlpha = 1, strokeAlpha = 1, masked = false, coordinates = 0;
  const point = (x,y) => [matrix[0]*x+matrix[2]*y+matrix[4], matrix[1]*x+matrix[3]*y+matrix[5]];
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i], args = argsArray[i];
    if (fn === OPS.save || fn === OPS.paintFormXObjectBegin) {
      stack.push([matrix,fillColor,strokeColor,fillAlpha,strokeAlpha,masked]);
      if (fn === OPS.paintFormXObjectBegin && args[0]) matrix = Util.transform(matrix,args[0]);
    } else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) {
      [matrix,fillColor,strokeColor,fillAlpha,strokeAlpha,masked] = stack.pop() || [identity,'#000000','#000000',1,1,false];
    }
    else if (fn === OPS.transform) matrix = Util.transform(matrix,args);
    else if (fn === OPS.setFillRGBColor) fillColor = args[0];
    else if (fn === OPS.setStrokeRGBColor) strokeColor = args[0];
    else if (fn === OPS.setFillTransparent || fn === OPS.setFillColorN) fillColor = null;
    else if (fn === OPS.setStrokeTransparent || fn === OPS.setStrokeColorN) strokeColor = null;
    else if (fn === OPS.setGState) {
      for (const [key,value] of args[0]) {
        if (key === 'ca') fillAlpha = value;
        if (key === 'CA') strokeAlpha = value;
        if (key === 'SMask') masked = Boolean(value);
      }
    }
    else if (fn === OPS.constructPath && args[2]) {
      const [paint, [path]] = args;
      const stroked = stroke.has(paint) && strokeColor && strokeAlpha>0;
      const filled = (paint === OPS.fill || paint === OPS.eoFill) && fillColor && fillAlpha>0;
      if (!masked && path && (stroked || filled)) {
        coordinates += path.length;
        if (coordinates > 400000) return [];
        let previous, start, corners = [];
        function finishFill() {
          if (corners) {
            const rule = filledRule(corners);
            if (rule) {
              if (fillColor !== '#ffffff') rules.push(rule);
            } else if (layout && fillAlpha===1 && corners.length===4) rectangles.push({corners,color:fillColor});
          }
          corners = null;
        }
        for (let j = 0; j < path.length;) {
          // PDF.js DrawOPS (moveTo, lineTo, curveTo, quadraticCurveTo, closePath).
          const op = path[j++];
          if (op === 0) {
            if (!stroked) finishFill();
            start = previous = point(path[j++],path[j++]);
            corners = stroked ? null : [start];
          }
          else if (op === 1 || op === 4) {
            const next = op === 4 ? start : point(path[j++],path[j++]);
            if (stroked && previous && next) rules.push([previous,next]);
            else if (op === 4) finishFill();
            else if (corners && (next[0] !== start[0] || next[1] !== start[1])) {
              if (corners.length < 4) corners.push(next);
              else corners = null;
            }
            previous = next;
          } else if (op === 2 || op === 3) {
            corners = null;
            j += op === 2 ? 4 : 2;
            previous = point(path[j++],path[j++]);
          } else break;
          if (rules.length+rectangles.length > 2500) return [];
        }
        if (!stroked) finishFill();
      }
      if (rules.length+rectangles.length > 2500) return [];
    }
  }
  const edges=layout?shadedRowRules(rectangles,rules,layout):[];
  return rules.length+edges.length<=2500 ? rules.concat(edges) : rules;
};
