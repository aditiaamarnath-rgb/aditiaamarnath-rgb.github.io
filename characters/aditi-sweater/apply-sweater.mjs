// Assemble only the imagegen sweater patches over the untouched original pixels.
// Pillow is used solely as an image codec; registration and compositing run here.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('.', import.meta.url));
const TILE = 360;
function decode(path) {
  const code = "from PIL import Image; import sys,struct; im=Image.open(sys.argv[1]).convert('RGBA'); sys.stdout.buffer.write(struct.pack('<II',*im.size)+im.tobytes())";
  const r = spawnSync('python3', ['-c', code, path], { maxBuffer: 30e6 });
  if (r.status !== 0) throw Error(r.stderr.toString());
  return { width: r.stdout.readUInt32LE(0), height: r.stdout.readUInt32LE(4), data: r.stdout.subarray(8) };
}
function encode(path, width, height, data) {
  const code = "from PIL import Image; import sys; im=Image.frombytes('RGBA',(int(sys.argv[2]),int(sys.argv[3])),sys.stdin.buffer.read()); im.save(sys.argv[1],lossless=True,exact=True,method=6)";
  const r = spawnSync('python3', ['-c', code, path, String(width), String(height)], { input: data, maxBuffer: 30e6 });
  if (r.status !== 0) throw Error(r.stderr.toString());
}
function bodyBounds(image, col, row) {
  // Largest connected opaque region excludes floating reaction symbols.
  const visited = new Uint8Array(TILE * TILE);
  let best = null;
  for (let i = 0; i < visited.length; i++) {
    if (visited[i]) continue;
    const alpha = (p) => image.data[((row * TILE + Math.floor(p / TILE)) * image.width + col * TILE + p % TILE) * 4 + 3];
    visited[i] = 1;
    if (alpha(i) < 128) continue;
    const queue = [i];
    let minX = TILE, minY = TILE, maxX = 0, maxY = 0;
    for (let k = 0; k < queue.length; k++) {
      const p = queue[k], x = p % TILE, y = Math.floor(p / TILE);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (const q of [x > 0 ? p - 1 : -1, x < TILE - 1 ? p + 1 : -1, y > 0 ? p - TILE : -1, y < TILE - 1 ? p + TILE : -1]) {
        if (q < 0 || visited[q]) continue;
        visited[q] = 1;
        if (alpha(q) >= 128) queue.push(q);
      }
    }
    if (!best || queue.length > best.area) best = { minX, minY, maxX, maxY, area: queue.length };
  }
  return best;
}
function sample(image, x, y) {
  if (x < 0 || y < 0 || x >= image.width - 1 || y >= image.height - 1) return [0, 0, 0, 0];
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const result = [0, 0, 0, 0];
  for (const [dx, dy, weight] of [[0, 0, (1-fx)*(1-fy)], [1, 0, fx*(1-fy)], [0, 1, (1-fx)*fy], [1, 1, fx*fy]]) {
    const p = ((iy + dy) * image.width + ix + dx) * 4;
    for (let c = 0; c < 4; c++) result[c] += image.data[p+c] * weight;
  }
  return result;
}
function purple(r, g, b) { return r > 65 && b > 55 && b-g > 5 && r-g > 7 && r-b < 45; }
function cream(r, g, b) { return r > 115 && g > 105 && b > 90 && Math.max(r,g,b)-Math.min(r,g,b) < 65; }

const report = {};
for (const kind of ['directions', 'reactions']) {
  const original = decode(`${folder}${kind}-original.webp`);
  const generated = decode(`${folder}${kind}-generated.png`);
  const ratio = generated.width / original.width;
  const normalized = { width: original.width, height: original.height, data: Buffer.alloc(original.data.length) };
  for (let y=0; y<original.height; y++) for (let x=0; x<original.width; x++) {
    const p=(y*original.width+x)*4, rgba=sample(generated,x*ratio,y*ratio);
    for(let c=0;c<4;c++) normalized.data[p+c]=Math.round(rgba[c]);
  }
  const result = Buffer.from(original.data);
  const mask = Buffer.alloc(result.length);
  const fits = [];
  for (let index=0; index<9; index++) {
    const col=index%3, row=Math.floor(index/3);
    const oldBox=bodyBounds(original,col,row), newBox=bodyBounds(normalized,col,row);
    const points=[];
    for(let y=30;y<225;y+=4) for(let x=40;x<320;x+=4) {
      const p=((row*TILE+y)*original.width+col*TILE+x)*4;
      const a=original.data[p+3]/255;
      points.push([x,y,original.data[p]*a,original.data[p+1]*a,original.data[p+2]*a,a*255]);
    }
    let fit=[1,(newBox.minX+newBox.maxX-oldBox.minX-oldBox.maxX)/2,newBox.minY-oldBox.minY];
    function score([s,tx,ty]) {
      let total=0;
      for(const [x,y,r,g,b,a] of points) {
        const q=sample(generated,(col*TILE+(x-180)*s+180+tx)*ratio,(row*TILE+(y-160)*s+160+ty)*ratio);
        const qa=q[3]/255;
        total+=(q[0]*qa-r)**2+(q[1]*qa-g)**2+(q[2]*qa-b)**2+0.5*(q[3]-a)**2;
      }
      return total/points.length;
    }
    let best=score(fit);
    for(const [ds,dt] of [[0.01,2],[0.005,1],[0.002,0.5],[0.001,0.25]]) {
      for(let iteration=0;iteration<16;iteration++) {
        let changed=false;
        for(let axis=0;axis<3;axis++) for(const sign of [-1,1]) {
          const candidate=fit.slice(); candidate[axis]+=sign*(axis===0?ds:dt);
          if(candidate[0]<0.94||candidate[0]>1.06) continue;
          const value=score(candidate);
          if(value<best) {best=value;fit=candidate;changed=true;}
        }
        if(!changed) break;
      }
    }
    // Find the original garment's highest row. Faces above this are protected.
    let clothingTop=TILE;
    for(let y=225;y<290;y++) for(let x=60;x<300;x++) {
      const p=((row*TILE+y)*original.width+col*TILE+x)*4;
      if(original.data[p+3]>128 && purple(...original.data.subarray(p,p+3))) clothingTop=Math.min(clothingTop,y);
    }
    let changed=0;
    const [s,tx,ty]=fit;
    const editedPixel=(x,y)=>sample(generated,(col*TILE+(x-180)*s+180+tx)*ratio,(row*TILE+(y-160)*s+160+ty)*ratio);
    const originalPixel=(x,y)=>original.data.subarray(((row*TILE+y)*original.width+col*TILE+x)*4,((row*TILE+y)*original.width+col*TILE+x)*4+4);
    const skin=(r,g,b)=>r>80 && r-g>16 && g-b>=-2 && r-b>20;
    // Include the old garment's ink seam where skin meets the V neckline, so
    // that outline does not remain on top of the new rounded knit collar.
    const seam=new Uint8Array(TILE*TILE);
    for(let x=115;x<240;x++) {
      for(let y=clothingTop;y<270;y++) {
        if(!purple(...originalPixel(x,y))) continue;
        if([1,2,3,4].some(d=>skin(...originalPixel(x,y-d)))) {
          for(let yy=y-5;yy<=y+1;yy++) if(yy>=clothingTop) seam[yy*TILE+x]=1;
        }
        break;
      }
    }
    for(let y=clothingTop;y<295;y++) for(let x=50;x<310;x++) {
      const p=((row*TILE+y)*original.width+col*TILE+x)*4;
      const [r,g,b,a]=original.data.subarray(p,p+4);
      if(!a) continue;
      let q=editedPixel(x,y);
      const isGarment=purple(r,g,b);
      const isSeam=seam[y*TILE+x] && r>20;
      const isLowerNeck=skin(r,g,b) && x>110 && x<245 && y<265;
      if(!isGarment && !isSeam && !(isLowerNeck && cream(...q))) continue;
      // If generated hair overlaps an original garment pixel, take nearby
      // generated knit fabric. Never copy that changed hair into the original.
      if((isGarment||isSeam) && !cream(...q)) {
        let replacement=null;
        for(let radius=1;radius<=24 && !replacement;radius++) {
          for(const [dx,dy] of [[radius,0],[-radius,0],[0,radius],[0,-radius],[radius,radius],[-radius,radius]]) {
            const candidate=editedPixel(x+dx,y+dy);
            if(cream(...candidate)) {replacement=candidate;break;}
          }
        }
        if(replacement) q=replacement;
      }
      if(!cream(...q)) continue;
      for(let c=0;c<3;c++) result[p+c]=Math.round(q[c]);
      // Retain the original alpha everywhere, including the existing bottom fade.
      mask[p]=255;mask[p+1]=255;mask[p+2]=255;mask[p+3]=255;
      changed++;
    }
    fits.push({cell:index,scale:+s.toFixed(4),dx:tx,dy:ty,clothingTop,changedPixels:changed});
  }
  for(let p=0;p<result.length;p+=4) {
    if(result[p+3]!==original.data[p+3]) throw Error('Alpha changed');
    if(!mask[p+3]) for(let c=0;c<4;c++) if(result[p+c]!==original.data[p+c]) throw Error('Protected pixel changed');
  }
  encode(`${folder}${kind}.webp`,original.width,original.height,result);
  encode(`${folder}${kind}-clothing-mask.png`,original.width,original.height,mask);
  const decoded=decode(`${folder}${kind}.webp`);
  if(!decoded.data.equals(result)) throw Error('Lossless output failed pixel equality');
  report[kind]={protectedPixelsUnchanged:true,alphaUnchanged:true,fits};
  console.log(kind,JSON.stringify(fits));
}
writeFileSync(`${folder}verification.json`,JSON.stringify(report,null,2)+'\n');
