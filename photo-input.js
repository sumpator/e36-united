import {compressImageBlob} from './member/media.js?v=20260928-flow1';
import {IMAGE_UPLOAD_TYPES} from './image-upload.js?v=20260827-garage-photos';
import {validatePhotoInput,PHOTO_INPUT_MAX_BYTES,PHOTO_OUTPUT_MAX_BYTES,PHOTO_MAX_PIXELS,PHOTO_MAX_EDGE} from './photo-limits.js?v=20260928-flow1';

const heif=file=>/^image\/hei[cf]$/i.test(file?.type)||(!file?.type||file.type==='application/octet-stream')&&/\.hei[cf]$/i.test(file?.name);
export const supportsPhoto=file=>IMAGE_UPLOAD_TYPES.includes(file?.type)||heif(file);
const converted=new WeakSet();
const options={maxInputBytes:PHOTO_INPUT_MAX_BYTES,maxPixels:PHOTO_MAX_PIXELS,maxEdge:PHOTO_MAX_EDGE};
const invalid='HEIC se nepodařilo načíst. Zkus fotografii uložit jako JPG.';
function dimensions(width,height){
  if(!width||!height)throw new Error(invalid);
  if(width>PHOTO_MAX_EDGE||height>PHOTO_MAX_EDGE||width*height>PHOTO_MAX_PIXELS)
    throw new Error('Fotografie přesahuje 80 megapixelů nebo 16 384 px na stranu.');
}
// Walk only the image property containers, never interpret pixel payload as metadata.
async function checkHeif(file){
  const bytes=new Uint8Array(await file.slice(0,2*1024*1024).arrayBuffer()),view=new DataView(bytes.buffer);
  const tag=at=>String.fromCharCode(...bytes.subarray(at,at+4));
  if(tag(4)!=='ftyp'||!['heic','heix','hevc','hevx','mif1','msf1'].includes(tag(8)))throw new Error(invalid);
  let found=false;
  function boxes(start,end,level){
    for(let i=start;i+8<=end;){
      const size=view.getUint32(i),type=tag(i+4);
      if(size<8||i+size>end)break;
      if(type===['meta','iprp','ipco'][level])boxes(i+(level===0?12:8),i+size,level+1);
      if(level===3&&type==='ispe'&&size>=20){
        dimensions(view.getUint32(i+12),view.getUint32(i+16));found=true;
      }
      i+=size;
    }
  }
  boxes(0,bytes.length,0);
  if(!found)throw new Error(invalid);
}
function checked(blob){
  if(!blob?.size||blob.size>PHOTO_OUTPUT_MAX_BYTES)throw new Error('Fotografii se nepodařilo zmenšit pod 8 MiB.');
  return blob;
}
async function convertHeif(file){
  await checkHeif(file);
  let bitmap,timer;
  try{
    const {heicTo}=await import('./vendor/heic-to-1.6.7.js');
    bitmap=await Promise.race([heicTo({blob:file,type:'bitmap'}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(invalid)),30000)})]);
    dimensions(bitmap.width,bitmap.height);
    const canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const jpeg=checked(await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86)));
    const photo=new File([jpeg],(file.name.replace(/\.[^.]*$/,'')||'united')+'.jpg',{type:'image/jpeg',lastModified:file.lastModified});
    converted.add(photo);
    return photo;
  }catch{throw new Error(invalid)}
  finally{clearTimeout(timer);bitmap?.close()}
}
let queue=Promise.resolve();
export async function preparePhoto(file){
  if(!supportsPhoto(file))throw new Error('Vyber JPG, PNG, WebP nebo HEIC.');
  if(!file.size||file.size>PHOTO_INPUT_MAX_BYTES)throw new Error('Fotka může mít nejvýše 50 MiB.');
  if(heif(file)){
    const task=queue.then(()=>convertHeif(file));
    queue=task.then(()=>{},()=>{});
    return task;
  }
  await validatePhotoInput(file);
  return file;
}
export async function photoForUpload(file){
  return converted.has(file)?file:checked(await compressImageBlob(file,1800,.82,options));
}
export async function prepareEvidence(file){
  const input=await preparePhoto(file);
  if(input.size<=PHOTO_OUTPUT_MAX_BYTES)return input;
  return new File([await photoForUpload(input)],input.name.replace(/\.[^.]*$/,'')+'.jpg',{type:'image/jpeg'});
}
