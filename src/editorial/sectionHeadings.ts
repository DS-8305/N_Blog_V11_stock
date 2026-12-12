import type { FactDocument } from '../domain/stock.js';

// Section order is tied to the five asset roles. Wording can change during review.
export function sectionHeadings(facts:FactDocument):string[] {
  const { issuerName:name, exchange } = facts.identity;
  const [first, second] = facts.business.value.segments;
  return [
    name + '의 제품과 고객',
    exchange + '에서 본 ' + name + '의 시가총액',
    name + ' 주가가 움직인 범위',
    first!.name + (second ? ' · ' + second.name : '') + ' 사업의 역할',
    name + '의 다음 실적에서 살필 변수'
  ];
}
