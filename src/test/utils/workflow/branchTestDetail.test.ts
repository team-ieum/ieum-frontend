import { describe, expect, it } from 'vitest'
import { branchIfEntryFixture } from '@/mocks/fixtures/nodeCatalog'
import { toBranchTestDetailView, toVisibleNodeOutput } from '@/utils/workflow/branchTestDetail'

// Notion IEUM-FE-89 본문의 노드 테스트 응답 예시 `data.detail`
const DETAIL = {
	picked: ['b_aaaa0001'],
	branches: [
		{
			key: 'b_aaaa0001',
			name: '긴급 처리',
			matched: true,
			rules: [{ left: '[긴급] 서버', operator: 'contains', right: '긴급', passed: true }],
		},
		{
			key: 'b_aaaa0002',
			name: '고액 처리',
			matched: false,
			rules: [{ left: '약 1천', operator: 'greaterThan', right: '100000', passed: false }],
		},
	],
	warnings: ["갈래 '고액 처리' 1번째 조건: '약 1천'을(를) 숫자로 읽지 못해 거짓으로 봤어요."],
}

describe('toBranchTestDetailView', () => {
	it('고른 갈래 이름, 갈래·조건별 통과 여부, 카탈로그 비교 방식 이름, 경고를 만든다', () => {
		expect(toBranchTestDetailView(DETAIL, branchIfEntryFixture)).toEqual({
			pickedNames: ['긴급 처리'],
			branches: [
				{
					key: 'b_aaaa0001',
					name: '긴급 처리',
					matched: true,
					isPicked: true,
					rules: [{ left: '[긴급] 서버', operatorLabel: '포함', right: '긴급', passed: true }],
				},
				{
					key: 'b_aaaa0002',
					name: '고액 처리',
					matched: false,
					isPicked: false,
					rules: [{ left: '약 1천', operatorLabel: '보다 큼', right: '100000', passed: false }],
				},
			],
			warnings: DETAIL.warnings,
		})
	})

	it('그 외로 가면 그 외로, 멈추면 빈 목록으로 고른 갈래를 알리고 모르는 비교 방식은 원문으로 둔다', () => {
		const elseDetail = {
			...DETAIL,
			picked: ['else'],
			branches: [{ ...DETAIL.branches[0], rules: [{ left: 'a', operator: 'sameDay', passed: false }] }],
		}

		const view = toBranchTestDetailView(elseDetail, branchIfEntryFixture)

		expect(view?.pickedNames).toEqual(['그 외'])
		expect(view?.branches[0].rules[0]).toEqual({ left: 'a', operatorLabel: 'sameDay', passed: false })
		expect(toBranchTestDetailView({ ...DETAIL, picked: [] }, branchIfEntryFixture)?.pickedNames).toEqual([])
	})

	it('경고가 없으면 빈 목록이고 숫자 비교값은 문자열로 바꾼다', () => {
		const detail = {
			picked: [],
			branches: [
				{
					key: 'b1',
					name: '',
					matched: false,
					rules: [{ left: 250000, operator: 'greaterThan', right: 100000, passed: true }],
				},
			],
		}

		expect(toBranchTestDetailView(detail, undefined)).toEqual({
			pickedNames: [],
			branches: [
				{
					key: 'b1',
					name: 'b1',
					matched: false,
					isPicked: false,
					rules: [{ left: '250000', operatorLabel: 'greaterThan', right: '100000', passed: true }],
				},
			],
			warnings: [],
		})
	})

	it.each([
		['없는', undefined],
		['picked가 목록이 아닌', { ...DETAIL, picked: 'b1' }],
		[
			'조건 통과 여부가 없는',
			{ ...DETAIL, branches: [{ ...DETAIL.branches[0], rules: [{ left: 'a', operator: 'equals' }] }] },
		],
	])('%s detail은 판단 근거로 읽지 않는다', (_, detail) => {
		expect(toBranchTestDetailView(detail, branchIfEntryFixture)).toBeUndefined()
	})
})

describe('toVisibleNodeOutput', () => {
	it('분기 노드 출력의 _branchKeys를 빼고 참조할 수 있는 출력만 남긴다', () => {
		const output = { branch: '긴급 처리', branches: ['긴급 처리'], matched: true, result: true, _branchKeys: ['b_aaaa0001'] }

		expect(toVisibleNodeOutput(output)).toEqual({ branch: '긴급 처리', branches: ['긴급 처리'], matched: true, result: true })
	})

	it('_branchKeys가 없으면 같은 객체를 돌려준다', () => {
		const output = { ts: '1.2' }

		expect(toVisibleNodeOutput(output)).toBe(output)
	})
})
