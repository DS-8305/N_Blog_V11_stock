import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { PostDocument, ValidationIssue } from '../domain/bundle.js';

// esbuild places the CLI in dist/. Keep the JSON editable after the build.
const project = resolve(import.meta.dirname, basename(import.meta.dirname) === 'dist' ? '..' : '../..');
export const rules: {
  similarity:number;
  questionWarningCount:number; bannedPhrases:string[];
} = JSON.parse(readFileSync(resolve(project, 'config/repetition-rules.json'), 'utf8').replace(/^\uFEFF/, ''));
if (!(rules.similarity > 0 && rules.similarity <= 1)) throw Error('invalid_similarity');

export const normalize = (s:string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{Cf}]/gu, '');
export const plainTitle = (title:string) => title.replace(/^(?:(?:\[[^\]\r\n]+\]|\(선택\))\s*)+/, '').trim();
export const forbidden = (s:string) => normalize(s).includes('고ctr');

export function checkPublicText(post:PostDocument):ValidationIssue[] {
  const errors:ValidationIssue[] = [];
  const add = (code:string, path:string, message:string) => errors.push({code,path,message});
  const marker = /제목\s*후보|\(\s*선택\s*\)|\[[^\]\n]*(?:형|프레임|메모|작업용|제목|본문|이미지 출처 URL)\s*\]|(?:작업(?:용)?\s*메모|선정\s*이유|내부\s*메모|사진\s*설명)\s*[:：]|^\s*\[image_\d+\.[^\]]+\]/im;
  function check(text:string, path:string) {
    if (forbidden(text) || marker.test(text)) add('editorial_marker',path,'작업용 문구를 제거하세요.');
  }
  check(post.selectedTitle, 'selectedTitle');
  if (/[\n\r]/.test(post.selectedTitle)) add('invalid_title','selectedTitle','제목은 한 줄로 작성하세요.');
  post.tags.forEach((tag,i) => check(tag,'tags.'+i));
  for (const [i,title] of post.titleCandidates.entries()) {
    if (forbidden(title) || !plainTitle(title) || /[\r\n]/.test(title)) add('editorial_marker','titleCandidates.'+i,'제목 후보를 확인하세요.');
  }
  for (const [i,b] of post.blocks.entries()) {
    if (!('text' in b)) continue;
    const path = 'blocks.'+i;
    check(b.text,path);
    if (b.kind === 'heading' && /[\r\n]/.test(b.text)) add('invalid_heading',path,'소제목은 한 줄로 작성하세요.');
    if (b.kind === 'paragraph' || b.kind === 'heading') {
      const text = normalize(b.text);
      if (rules.bannedPhrases.some(p => text.includes(normalize(p)))) {
        add('banned_phrase',path,'반복 금지 문구를 종목에 맞는 표현으로 바꾸세요.');
      }
    }
  }
  return errors;
}
