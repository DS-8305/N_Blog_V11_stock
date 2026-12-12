import { expect, it } from 'vitest';
import { openCollectionSession } from '../../src/browser/session.js';
import type { Browser } from 'playwright';

it('only closes pages it created and releases the capture lock once',async()=>{
  let detached = 0, unlocked = 0;
  const existing = {closed:false};
  const page = {closed:false, isClosed:()=>page.closed, close:async()=>{page.closed=true;}};
  const context = {newPage:async()=>page, pages:()=>[existing,page]};
  const session = await openCollectionSession(
    {cdpEndpoint:'http://127.0.0.1:9223',profilePath:'test',jobId:'job'},
    {connect:async()=>({contexts:()=>[context],close:async()=>{detached++;}} as unknown as Browser),
     lock:async()=>async()=>{unlocked++;}}
  );
  expect(session.pages).toHaveLength(0);
  expect(await session.newPage()).toBe(page);
  await session.release();
  await session.release();
  expect([existing.closed,page.closed,detached,unlocked]).toEqual([false,true,1,1]);
  await expect(session.newPage()).rejects.toThrow('session_released');
});
