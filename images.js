import {createHash, randomUUID} from 'node:crypto'
import {imageLimit, pixelLimit} from './visuals.js'

// Native support is optional. Never pass XML, PDF or arbitrary buffers to a general loader.
let codec
export async function imagesEnabled() {
  codec ??= import('sharp').then(m => m.default, () => null)
  return !!(await codec)
}
function formatOf(bytes) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg'
  if (bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a') {
    for (let i=8; i+12<=bytes.length; i+=12+bytes.readUInt32BE(i)) {
      if (bytes.toString('latin1',i+4,i+8)==='acTL') throw Error('不接受动态图片')
    }
    return 'png'
  }
  if (bytes.toString('latin1',0,4)==='RIFF' && bytes.toString('latin1',8,12)==='WEBP') {
    for (let i=12; i+8<=bytes.length;) {
      if (['ANIM','ANMF'].includes(bytes.toString('latin1',i,i+4))) throw Error('不接受动态图片')
      const n=bytes.readUInt32LE(i+4); i+=8+n+(n%2)
    }
    return 'webp'
  }
  throw Error('仅支持静态 PNG、JPEG 和 WebP')
}
const options={limitInputPixels:pixelLimit, failOn:'warning'}
export async function processImage(bytes) {
  if (!bytes.length || bytes.length>imageLimit) throw Error('图片为空或超过 8 MiB')
  const format=formatOf(bytes)
  if (!await imagesEnabled()) throw Error('本机未启用图片解码')
  let output
  try {
    const image=(await codec)(bytes,options)
    const meta=await image.metadata()
    if (meta.format!==format || (meta.pages??1)!==1) throw Error()
    output=await image.autoOrient().toFormat(format).toBuffer({resolveWithObject:true})
  } catch { throw Error('图片解码失败，请使用不超过 1600 万像素的有效静态图片') }
  const {data,info:{width,height}}=output
  if (data.length>imageLimit) throw Error('处理后图片超过 8 MiB')
  const item={kind:'image',source:'user',id:randomUUID(),width,height,format,caption:'',size:data.length,
    sha256:createHash('sha256').update(data).digest('hex')}
  return {item,data}
}

const thumbs=new Map()
export async function renderImage(item,bytes,thumbnail) {
  if(formatOf(bytes)!==item.format) throw Error('图片格式不匹配')
  if(!thumbnail) return {format:item.format,bytes}
  // The caller has checked the original bytes against the current manifest, even on cache hits.
  const key=`${item.sha256}:192:v1`
  if(!thumbs.has(key)) {
    if(!await imagesEnabled()) throw Error('缩略图不可用')
    const small=await (await codec)(bytes,options).resize(192,192,{fit:'inside',withoutEnlargement:true}).webp().toBuffer()
    if(thumbs.size>=128) thumbs.delete(thumbs.keys().next().value)
    thumbs.set(key,small)
  }
  return {format:'webp',bytes:thumbs.get(key)}
}
