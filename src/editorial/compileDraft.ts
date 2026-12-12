import sharp from 'sharp';
import type { CapturedAsset, ValidationReport } from '../domain/bundle.js';
import type { loadBundle } from './loadBundle.js';
import { validateAssets } from './assetValidation.js';
import { validatePost } from './postValidation.js';
import { fingerprint } from './fingerprint.js';
import { articleOf } from './history.js';
import { checkRepetition, type Comparison } from './repetition.js';
import { plainTitle } from './publicText.js';
import { validatePostReview } from './postReview.js';
import { factValues } from '../domain/stock.js';
type Bundle = Awaited<ReturnType<typeof loadBundle>>;

function bundleFingerprint(bundle:Bundle, assetFingerprint?:string):string {
  const assetsReport = assetFingerprint ?? fingerprint({
    facts:bundle.facts, manifest:bundle.assets, sourceFingerprint:bundle.sourceFingerprint,
    actualHashes:Object.fromEntries(bundle.assets.assets.map(a=>[a.assetId,a.sha256]))
  });
  return fingerprint({rendererVersion:1,bundle,assetsReport});
}

export async function validateBundle(jobPath:string, bundle:Bundle, out?:string):Promise<ValidationReport & {repetition:Comparison}> {
  const assets = await validateAssets(jobPath,bundle.facts,bundle.assets);
  const post = validatePost(bundle.request,bundle.facts,bundle.assets,bundle.post);
  const repetition = await checkRepetition(jobPath,bundle.post,out);
  return {
    errors:[...assets.errors, ...post.errors, ...await validatePostReview(jobPath,bundle), ...repetition.errors],
    warnings:[...assets.warnings, ...post.warnings, ...repetition.warnings],
    fingerprint:bundleFingerprint(bundle,assets.fingerprint), repetition
  };
}

export function folderName(title:string, jobId:string) {
  const cleaned = title.replace(/[<>:"/\\|?*\p{Cc}]/gu,' ').trim().replace(/\s+/gu,' ');
  const name = [...cleaned].slice(0,120).join('').replace(/[. ]+$/,'');
  return !name || /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/i.test(name) ? jobId : name;
}

export async function imageExtension(bytes:Buffer) {
  const {format} = await sharp(bytes).metadata();
  if (format === 'jpeg') return 'jpg';
  if (format === 'png' || format === 'webp') return format;
  throw Error('unsupported_image_format');
}

function origin(asset:CapturedAsset, bundle:Bundle) {
  const screen = asset.capture;
  const pageUrl = screen?.parentUrl ?? asset.sourceUrl;
  const imageUrl = screen?.frameUrl ?? asset.sourceUrl;
  const fact = factValues(bundle.facts).find(f=>f.sourceUrl===pageUrl);
  const sourceName = screen?.sourceName ?? fact?.sourceName ?? (pageUrl ? new URL(pageUrl).hostname : 'AI 생성 콘셉트 이미지');
  return {sourceName, pageUrl, imageUrl};
}

// Candidate titles and captions have no route into the article body.
export function compilePost(bundle:Bundle, report:ValidationReport) {
  if (report.errors.length) throw Error('validation_failed');
  if (report.fingerprint !== bundleFingerprint(bundle)) throw Error('stale_validation');
  const {post} = bundle;
  const images = [];
  const parts:(string|number)[] = [];
  let section = '도입';
  for (const block of post.blocks) {
    if (block.kind === 'image') {
      const asset = bundle.assets.assets.find(a=>a.assetId===block.assetId)!;
      const caption = post.blocks.find(b=>b.kind==='caption' && b.assetId===asset.assetId);
      parts.push(images.length);
      images.push({asset, position:section+' · 본문 '+(parts.length)+'번째 항목',
        caption:caption?.kind==='caption' ? caption.text : '', ...origin(asset,bundle)});
    } else if (block.kind === 'heading') {
      section = block.text.trim();
      parts.push('> '+section);
    } else if (block.kind !== 'caption' && block.kind !== 'source') {
      parts.push(block.text.trim().replace(/\r\n?/g,'\n'));
    }
  }
  const source = articleOf(post).source;
  if (source) parts.push(source);
  if (post.tags.length) parts.push(post.tags.map(t=>'#'+t).join(' '));
  function body(names:string[]) {
    if (names.length !== images.length) throw Error('image_count_mismatch');
    return parts.map(p=>typeof p==='number' ? '['+names[p]+']' : p).join('\n\n');
  }
  return {title:post.selectedTitle, candidates:post.titleCandidates.map(plainTitle), images, body, source};
}
