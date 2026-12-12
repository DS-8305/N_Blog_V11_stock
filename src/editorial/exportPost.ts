import { mkdir, mkdtemp, lstat, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { acquireJobLock } from '../browser/runLock.js';
import { readJobState, writeJobState } from '../state/jobStore.js';
import { compilePost, folderName, imageExtension, validateBundle } from './compileDraft.js';
import { sha256 } from './fingerprint.js';
import { loadBundle } from './loadBundle.js';
import { forbidden } from './publicText.js';
import type { Comparison } from './repetition.js';
import { jobFile } from '../state/paths.js';
import { imageLayoutFor } from '../domain/imageLayout.js';

type Post = ReturnType<typeof compilePost>;
const number = (i:number) => String(i+1).padStart(2,'0');
const cell = (s:string) => s.replace(/\|/g,'\\|').replace(/\s+/g,' ').trim() || '—';
function publicUrl(value:string|null) {
  if (!value) return '해당 없음';
  const url = new URL(value);
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password || /[\n\r]/.test(value)
    || [...url.searchParams.keys(), ...new URLSearchParams(url.hash.slice(1)).keys()]
      .some(k=>/token|password|secret|signature|api[_-]?key|credential|cookie|sessionid|^auth$|^key$/i.test(k))) {
    throw Error('unsafe_source_url');
  }
  return value;
}

function documents(post:Post, names:string[], repetition:Comparison) {
  const body = post.body(names);
  const candidates = post.candidates.map((t,i)=>(i+1)+'. '+t).join('\n');
  const sources = post.images.map((image,i)=>[
    names[i]+' ('+image.sourceName+')',
    '- 이미지: '+publicUrl(image.imageUrl),
    '- 출처: '+publicUrl(image.pageUrl)
  ].join('\n')).join('\n\n');
  const text = ['[제목]\n'+post.title, '[본문]\n'+body, '[제목 후보]\n'+candidates, '[이미지 출처 URL]\n'+sources].join('\n\n')+'\n';
  const table = post.images.map((image,i)=>{
    const row = [number(i),names[i]!,image.position,image.caption,image.sourceName,publicUrl(image.pageUrl)];
    return '| '+row.map(cell).join(' | ')+' |';
  });
  const checklist = [
    '# 발행 전 점검표', '',
    '- [ ] 제목을 `title_candidates.txt`와 비교해 최종 선택했다.',
    '- [ ] 도입 첫 문단을 직접 고쳐 쓰고 내 해석이나 관점 1~2문장을 넣었다.',
    '- [ ] 도입·소제목·마무리 문장이 최근 글과 겹치지 않는다.',
    '- [ ] 제목 끝맺음과 출처 직전 문장이 최근 글과 겹치지 않는다.',
    '- [ ] 본문에 제목 후보, 선택 표시, 프레임, 작업용 문구가 없다.',
    '- [ ] 숫자와 기준일이 출처 화면과 맞다.',
    '- [ ] 이미지 번호와 본문의 `[image_NN.ext]` 위치가 맞다.',
    '- [ ] 이미지가 해당 종목의 자료이고 글 안에서 중복되지 않는다.',
    '- [ ] 외부 링크나 제휴 링크가 본문에 들어가지 않았다.',
    '- [ ] 태그 수와 내용이 적절하다.',
    '- [ ] `[본문]` 구역만 붙여 넣고 `[제목 후보]`와 `[이미지 출처 URL]`은 제외했다.',
    '', '## 최근 글 비교', '',
    '최근 '+repetition.compared+'개 글과 비교했습니다. 유사도 기준은 '+Math.round(repetition.similarity*100)+'%입니다.',
    '', '- 중복 오류 없음',
    ...(repetition.warnings.length ? repetition.warnings.map(w=>'- 주의 — '+w.message) : ['- 경고 없음']),
    '', '## 이미지 배치', '',
    '파일명 표시를 이미지로 바꾸고 필요한 사진 설명만 설명칸에 넣으세요. `>`가 붙은 소제목은 인용구로 바꾸세요.', '',
    '| 번호 | 파일명 | 위치 | 사진 설명 | 출처 | 출처 페이지 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...table, ''
  ].join('\n');
  const files = {'post.txt':text,'title_candidates.txt':candidates+'\n','checklist.md':checklist};
  if (Object.values(files).some(forbidden)) throw Error('editorial_marker');
  return files;
}

async function ensureNew(dir:string) {
  try { await lstat(dir); }
  catch (e) { if ((e as NodeJS.ErrnoException).code==='ENOENT') return; throw e; }
  throw Error('export_exists: 동명 폴더가 있습니다. --out으로 다른 상위 폴더를 지정하세요.');
}

export async function exportPost(jobPath:string, out = 'workspaces') {
  const root = resolve(out);
  const unlock = await acquireJobLock(jobPath);
  try {
    const state = await readJobState(jobPath);
    const bundle = await loadBundle(jobPath);
    const jobId = bundle.request.jobId;
    if (state.jobId !== jobId) throw Error('job_identity_mismatch');
    const report = await validateBundle(jobPath,bundle,root);
    const {repetition} = report;
    if (report.errors.length) return {status:'validation_failed' as const,jobId,report,repetition};
    const post = compilePost(bundle,report);
    const exportDir = join(root, folderName(post.title,jobId));
    await ensureNew(exportDir);
    const images = [];
    for (const [i,{asset}] of post.images.entries()) {
      const bytes = await readFile(await jobFile(jobPath,asset.relativePath));
      if (sha256(bytes) !== asset.sha256) throw Error('asset_hash_mismatch');
      const name = 'image_'+number(i)+'.'+await imageExtension(bytes);
      images.push({name,bytes});
    }
    const files = documents(post,images.map(img=>img.name),repetition);
    await mkdir(root,{recursive:true});
    const temp = await mkdtemp(join(root,'.post-'));
    try {
      for (const [name,text] of Object.entries(files)) await writeFile(join(temp,name),text,'utf8');
      for (const {name,bytes} of images) await writeFile(join(temp,name),bytes);
      await ensureNew(exportDir);
      await rename(temp,exportDir);
    } catch (error) {
      await rm(temp,{recursive:true,force:true});
      throw error;
    }
    // Preserve the phase and receipts of old jobs that reached the editor.
    if (state.saveAttempt.status==='not_attempted' && state.lastAcknowledgedEvent<0) {
      await writeJobState(jobPath,{...state,phase:'exported',exportedTextHash:sha256(Buffer.from(files['post.txt'])),error:null});
    }
    return {status:'exported' as const,jobId,exportDir,textFile:join(exportDir,'post.txt'),title:post.title,
      imageCount:images.length,reviewed:imageLayoutFor(bundle.request)==='stock_sources_five_v1',repetition,warnings:report.warnings};
  } finally { await unlock(); }
}
