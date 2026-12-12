import { captureBundle } from '../helpers/captureBundle.js';
import { postReviewBasis, approvePost } from '../../src/editorial/postReview.js';
import { loadBundle } from '../../src/editorial/loadBundle.js';
import { expect, it, afterEach } from 'vitest';
import { join } from 'node:path';
import { readFile, readdir, rm, writeFile, mkdir, utimes } from 'node:fs/promises';
import { runCli } from '../../src/cli/main.js';
import { readJobState } from '../../src/state/jobStore.js';
import { exportJob } from '../helpers/exportJob.js';

async function cli(...argv:string[]) {
  const { exitCode, output } = await runCli(argv);
  return { exitCode, output: output as Record<string, any> };
}
const roots:string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, {recursive:true,force:true});
});

async function fixture(reviewed = true) {
  const b = await exportJob(reviewed);
  roots.push(b.root);
  const out = join(b.root, '수동 발행');
  return {...b, out, run: () => cli('post:export','--job',b.jobPath,'--out',out)};
}

it('offers local export with collection and review, and rejects obsolete commands', async () => {
  const help = JSON.stringify((await cli('help')).output);
  for (const name of ['post:export','collect:run','draft:check','capture:run']) expect(help).toContain(name);
  for (const name of ['draft:run','draft:resume','draft:login','draft:verify']) {
    expect(help).not.toContain(name);
    expect((await cli(name)).exitCode).not.toBe(0);
  }
});

it('exports only approved article blocks and five byte-identical images in manuscript order', async () => {
  const b = await fixture();
  const checked = await cli('draft:check','--job',b.jobPath);
  expect(checked.exitCode).toBe(0);
  expect(JSON.stringify(checked.output)).not.toMatch(/events|cdpEndpoint|preparedDraft|blogId/);
  const {exitCode,output} = await b.run();
  expect(output).toMatchObject({status:'exported',title:b.post.selectedTitle,imageCount:5,reviewed:true,repetition:{compared:0,errors:[]}});
  expect(exitCode).toBe(0);
  expect(output.exportDir).toBe(join(b.out,b.post.selectedTitle.replace(/[?]/g,'').trim()));
  expect(output.textFile).toBe(join(output.exportDir,'post.txt'));
  const names = ['image_01.png','image_02.png','image_03.png','image_04.png','image_05.png'];
  expect((await readdir(output.exportDir)).sort()).toEqual(['checklist.md', ...names, 'post.txt', 'title_candidates.txt']);
  const text = await readFile(output.textFile,'utf8');
  expect(text.startsWith('[제목]\n'+b.post.selectedTitle+'\n\n[본문]\n')).toBe(true);
  const body = text.split('[본문]\n')[1]!.split('\n\n[제목 후보]')[0]!;
  expect(body).not.toMatch(/제목 후보|선택\)|고CTR|\[숫자 대비형\]|사진 설명:|https?:/);
  expect(body).toContain('> '+b.post.blocks.flatMap(x=>x.kind==='heading'?[x.text]:[])[0]!);
  expect(body.endsWith(b.post.tags.map(t=>'#'+t).join(' '))).toBe(true);
  expect(body.match(/image_\d+\.png/g)).toEqual(names);
  const list = await readFile(join(output.exportDir,'title_candidates.txt'),'utf8');
  expect(list).toContain('1. ');
  expect(text).toContain('[제목 후보]\n1. '+b.post.titleCandidates[0]!);
  expect(text).toContain('[이미지 출처 URL]\nimage_01.png (');
  const checklist = await readFile(join(output.exportDir,'checklist.md'),'utf8');
  expect(checklist.match(/^- \[ \]/gm)!.length).toBeGreaterThanOrEqual(11);
  expect(checklist).toContain('최근 0개');
  expect(text+list+checklist).not.toContain('고CTR');
  const roles = ['company_intro','market_overview','price_history','business_structure','performance_context'];
  for (const [n,role] of roles.entries()) {
    const a = b.assets.assets.find(asset=>asset.role===role)!;
    expect(await readFile(join(output.exportDir,names[n]!))).toEqual(await readFile(join(b.jobPath,a.relativePath)));
    expect(body).not.toContain(a.caption);
    expect(checklist).toContain(a.caption);
    expect(checklist).toContain(names[n]!);
    expect(text).toContain('- 이미지: '+a.sourceUrl);
    expect(text).toContain('- 출처: '+a.capture!.parentUrl);
  }
  expect((await readJobState(b.jobPath)).phase).toBe('exported');
  expect((await readdir(b.jobPath))).not.toContain('prepared-draft.json');
});

it('refuses unreviewed manuscripts and does not create the target parent', async () => {
  const b = await fixture(false);
  const {exitCode, output} = await b.run();
  expect(exitCode).not.toBe(0);
  expect(JSON.stringify(output)).toContain('post_review_required');
  await expect(readdir(b.out)).rejects.toMatchObject({code:'ENOENT'});
});

it('rejects a changed image before creating an output tree', async () => {
  const b = await fixture();
  await writeFile(join(b.jobPath,b.assets.assets[0]!.relativePath),'broken');
  const result = await b.run();
  expect(result.exitCode).not.toBe(0);
  expect(JSON.stringify(result.output)).toMatch(/asset_hash_mismatch|capture_png_mismatch/);
  await expect(readdir(b.out)).rejects.toMatchObject({code:'ENOENT'});
});

it('never overwrites an existing package or manual edits', async () => {
  const b = await fixture();
  const dir = join(b.out,b.post.selectedTitle.replace(/[?]/g,'').trim());
  await mkdir(dir,{recursive:true});
  await writeFile(join(dir,'post.txt'),'수동 수정본');
  const result = await b.run();
  expect(JSON.stringify(result.output)).toContain('export_exists');
  expect(await readFile(join(dir,'post.txt'),'utf8')).toBe('수동 수정본');
  expect((await readJobState(b.jobPath)).phase).not.toBe('exported');
});

it('blocks a repeated introduction in a sibling job even with a custom destination', async () => {
  const b = await fixture();
  const dir = join(b.root,'other');
  await mkdir(dir);
  await writeFile(join(dir,'post.json'),JSON.stringify({...b.post, jobId:'other',selectedTitle:'다른 제목'}));
  const result = await b.run();
  expect(result.exitCode).not.toBe(0);
  expect(result.output.repetition).toMatchObject({compared:1});
  expect(JSON.stringify(result.output.repetition)).toContain('repeated_intro');
  await expect(readdir(b.out)).rejects.toMatchObject({code:'ENOENT'});
});

it.each(['고CTR', '(선택)', '[숫자 대비형]', '작업 메모: 나중에 고침', '[제목 후보]'])('rejects editorial residue %s before approval', async marker => {
  const b = await fixture(false);
  const p = b.post.blocks[0]!;
  if (p.kind !== 'paragraph') throw Error('fixture');
  p.text += ' ' + marker;
  await writeFile(join(b.jobPath,'post.json'),JSON.stringify(b.post));
  const report = await cli('draft:check','--job',b.jobPath);
  expect(JSON.stringify(report.output)).toContain('editorial_marker');
});

async function seed(root:string, key:string, title:string, body:string, day:number) {
  const dir = join(root, key);
  await mkdir(dir,{recursive:true});
  const path = join(dir,'post.txt');
  await writeFile(path, '[제목]\n'+title+'\n\n[본문]\n'+body+'\n\n#테스트\n\n[제목 후보]\n1. 제외할 문장\n\n[이미지 출처 URL]\n');
  const when = new Date(Date.UTC(2026,0,day));
  await utimes(path,when,when);
}

it('ignores the eleventh entry, groups job and export copies, checks near headings across positions', async () => {
  const b = await fixture();
  const heading = b.post.blocks.flatMap(x=>x.kind==='heading'?[x.text]:[])[0]!;
  await seed(b.out,'old','과거', '옛 도입\n\n> '+heading+'\n\n옛 결론',1);
  for (let n=2;n<=11;n++) await seed(b.out,'item'+n,'별도 제목 '+n,'지난 이야기 '+n+'\n\n> 낯선 지표\n\n검토 결과 '+n,n);
  const duplicate = join(b.root,'copy');
  await mkdir(duplicate);
  await writeFile(join(duplicate,'post.json'),JSON.stringify({jobId:'copy', selectedTitle:'별도 제목 11',
    blocks:[{kind:'paragraph',text:'지난 이야기 11'},{kind:'heading',text:'낯선 지표'},{kind:'paragraph',text:'검토 결과 11'}]}));
  await seed(b.out,'hot','요즘 이야기','새 글\n\n> 다른 절\n\n> '+heading.split('').join(' ')+'!\n\n확인했습니다.',12);
  const failed = await b.run();
  expect(failed.output.repetition).toMatchObject({compared:10});
  expect(JSON.stringify(failed.output.repetition.errors)).toContain('repeated_heading');
  await rm(join(b.out,'hot'),{recursive:true});
  await seed(b.out,'item2','별도 제목 2','지난 이야기 2\n\n> '+heading+'\n\n검토 결과 2',2);
  expect(JSON.stringify((await b.run()).output.repetition.errors)).toContain('repeated_heading');
  await seed(b.out,'item2','별도 제목 2','지난 이야기 2\n\n검토 결과 2',2);
  expect((await b.run()).output).toMatchObject({status:'exported',repetition:{compared:10}});
});

it('blocks a near match in the final sentence before the footer', async () => {
  const b = await fixture();
  const ending = '사업이 실적으로 이어졌는지 수요와 경쟁 변화를 살펴봐요.';
  await seed(b.out,'item','다른 기업과 자료','간단한 설명.\n\n'+ending.replace('요.','유!')+'\n\n자료 출처: 예시',1);
  expect(JSON.stringify((await b.run()).output.repetition.errors)).toContain('repeated_closing');
});

it('rejects matching last title clauses independently of article repetition', async () => {
  const b = await fixture();
  await seed(b.out,'title','외국 기업, '+b.post.selectedTitle,'관련 없는 글',1);
  expect(JSON.stringify((await b.run()).output.repetition.errors)).toContain('title_ending_matches_recent');
});

it('warns at seven recent questions and prints the count in the checklist', async () => {
  const b = await fixture();
  for(let n=1;n<=7;n++) await seed(b.out,'question'+n,'무엇이 다른가 '+n+'?', '새 관점 '+n,n);
  const { output } = await b.run();
  expect(output.status).toBe('exported');
  expect(JSON.stringify(output.repetition.warnings)).toContain('question_titles');
  expect(await readFile(join(output.exportDir,'checklist.md'),'utf8')).toContain('질문형');
});

it('permits fact-specific headings, rejects unsupported numbers and banned boilerplate', async () => {
  const b = await fixture(false);
  const heading = b.post.blocks[1]!;
  if (heading.kind !== 'heading') throw Error('fixture');
  const inspect = async (text:string) => {
    heading.text = text;
    await writeFile(join(b.jobPath,'post.json'),JSON.stringify(b.post));
    return cli('post:review-basis','--job',b.jobPath);
  };
  expect((await inspect('가상전자의 제품과 거래 시장')).exitCode).toBe(0);
  expect(JSON.stringify((await inspect('실적 999조 원')).output)).toContain('unmapped_numeric_claim');
  for (const text of ['이 회사는 어떤 곳인가요?', '기업 개요와 시세, 차트, 실적을 살펴볼게요.', '반토막 이후']) {
    expect(JSON.stringify((await inspect(text)).output)).toContain('banned_phrase');
  }
});

it('copies reviewed JPEG and WebP bytes even when filenames are misleading',async()=>{
  const {root,jobPath}=await captureBundle(true,undefined,['jpeg','webp']);
  roots.push(root);
  const b=await loadBundle(jobPath);
  await approvePost(jobPath,postReviewBasis(b),'fixture only');
  const {output}=await cli('post:export','--job',jobPath,'--out',join(root,'published'));
  expect(output.status).toBe('exported');
  const text=await readFile(output.textFile,'utf8');
  for(const [i,name] of ['image_01.jpg','image_02.webp'].entries()){
    expect(text).toContain('['+name+']');
    expect(await readFile(join(output.exportDir,name))).toEqual(await readFile(join(jobPath,b.assets.assets[i]!.relativePath)));
  }
});

it('can re-export the same approved job elsewhere without treating its own package as a previous article',async()=>{
  const b = await fixture();
  const first = await cli('post:export','--job',b.jobPath,'--out',b.root);
  expect(first.output.status).toBe('exported');
  expect((await b.run()).output).toMatchObject({status:'exported',repetition:{compared:0}});
});

it('blocks a work label in a title candidate or a tag before saving any text',async()=>{
  const b = await fixture();
  for (const place of ['tags','titleCandidates'] as const) {
    const post = structuredClone(b.post);
    post[place][0] += '고CTR';
    await writeFile(join(b.jobPath,'post.json'),JSON.stringify(post));
    const result = await b.run();
    expect(JSON.stringify(result.output)).toContain('editorial_marker');
    await expect(readdir(b.out)).rejects.toMatchObject({code:'ENOENT'});
  }
});

it('keeps historical confirmed job state readable and unchanged after local export', async()=>{
  const b = await fixture();
  const jobId = b.request.jobId, fingerprint = 'd'.repeat(64);
  const startedAt = '2026-10-10T01:00:00Z';
  const receipt = {jobId, fingerprint, title:'과거 제목', bodyText:'과거 글',confirmedAt:startedAt,
    imageAssetIds:['photo'], captions:[],sources:['기록'],identity:{siteId:'archive',listText:'과거 제목'}};
  const state = {schemaVersion:1,jobId,phase:'draft_saved',lastAcknowledgedEvent:3,error:null,
    saveAttempt:{status:'confirmed',fingerprint,startedAt,receipt}};
  await writeFile(join(b.jobPath,'state.json'),JSON.stringify(state));
  expect((await b.run()).output.status).toBe('exported');
  expect(await readJobState(b.jobPath)).toEqual(state);
});

it('validates the plain selected stock title even with labeled candidates', async()=>{
  const b = await fixture(false);
  b.post.titleCandidates = b.post.titleCandidates.map(t => '[숫자 대비형] '+t);
  await writeFile(join(b.jobPath,'post.json'),JSON.stringify(b.post));
  const basis = await cli('post:review-basis','--job',b.jobPath);
  expect(basis.output.errors).toEqual([]);
  await approvePost(b.jobPath,basis.output.basisFingerprint,'fixture only');
  const {output}=await b.run();
  expect(output.status).toBe('exported');
  const text = await readFile(output.textFile,'utf8');
  expect(text).not.toContain('[숫자 대비형]');
  expect(text).toContain(b.post.selectedTitle);
});
