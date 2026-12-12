import {parsePostDocument} from '../../src/domain/post.js';
import {it,expect} from 'vitest';import {fixtureBundle} from '../helpers/bundle.js';import {fingerprint} from '../../src/editorial/fingerprint.js';
it('preserves the legacy manuscript fingerprint from origin/main',async()=>{const b=await fixtureBundle();
// Reconstruct the original stored record, independently of today's suggested headings.
const old=['이 회사는 어떤 곳인가요?','기업 규모는 어느 정도인가요?','최근 1년 주가는 어떻게 움직였나요?','회사는 어떤 사업으로 돈을 버나요?','앞으로 어떤 점을 보면 될까요?'];
for (const block of b.post.blocks) if (block.kind==='heading') block.text=old.shift()!;
expect(fingerprint(parsePostDocument(b.post))).toBe('cecbdc5ad7cab7bd356ce9951cde27e8739cc4dd5d2645ad58e0f1a6e6b6488f');});
