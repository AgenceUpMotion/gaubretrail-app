import {validTerrainPhoto} from './terrain-work.mjs';
export async function compressPhoto(file) {
  if(!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>12000000)throw Error('Choisissez une photo JPEG, PNG ou WebP de moins de 12 Mo.');
  const url=URL.createObjectURL(file);
  try {
    const img=new Image();img.src=url;await img.decode();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    for(const size of [960,720,480,320]) {
      const ratio=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/jpeg',0.65);if(validTerrainPhoto(data))return data;
    }
    throw Error('Photo trop volumineuse après compression.');
  } finally {URL.revokeObjectURL(url);}
}
